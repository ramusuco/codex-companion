const { test } = require('node:test');
const assert = require('node:assert/strict');
const { renderUsage, renderAllowance, renderBoard, UsageView } = require('../src/usage-view');
const { parseLimits } = require('../src/limits');
const now = 1792500000000;
const limits = parseLimits({ rateLimits: {
  limitName: '<img src=x onerror=alert(1)>',
  primary: { usedPercent: 24, windowDurationMins: 10080, resetsAt: now / 1000 + 3600 }
} }, now);

test('the view uses the extension display name when moved to the bottom panel', () => {
  const manifest = require('../package.json');
  const view = manifest.contributes.views.explorer.find(view => view.id === 'codexCompanion.sessions');
  assert.equal(view.contextualTitle, manifest.displayName);
});

test('combined panel escapes service labels and restricts scripts with a nonce', () => {
  const html = renderUsage({ limits }, 'testnonce', now);
  assert.match(html, /aria-valuenow="76"/);
  assert.match(html, /width:76%/);
  assert.match(html, /role="progressbar"/);
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img|title=/);
  assert.match(html, /default-src 'none'/);
  assert.match(html, /script-src 'nonce-testnonce'/);
  assert.match(html, /nonce="testnonce"/);
  assert.match(html, /id="sessions"/);
  assert.match(html, /<html lang="en">/);
  assert.match(html, />Conversations<\/button>/);
  assert.match(html, />Work Board<\/button>/);
  assert.match(html, /<button id="column-settings"[^>]*data-action="configureBoardColumns"[^>]*>Column Settings<\/button>/);
  assert.equal((html.match(/<script/g) || []).length, 1);
});
test('loading, missing allowance and stale data render explicit states without a full bar', () => {
  assert.match(renderUsage({ refreshing: true }, 'n', now), /Loading allowance/);
  assert.match(renderUsage({ error: 'offline' }, 'n', now), /Allowance unavailable/);
  const missing = parseLimits({ rateLimits: { primary: {} } }, now);
  const html = renderAllowance({ limits: missing }, now);
  assert.match(html, /aria-valuetext="Unavailable"/);
  assert.doesNotMatch(html, /aria-valuenow=/);
  assert.match(html, /width:0%/);
  assert.match(renderUsage({ limits, error: 'offline' }, 'n', now), /Last known value/);
  assert.match(renderUsage({ limits }, 'n', now + 3600001), /Last known value/);
});
test('webview sends data updates without replacing its document, resyncs on ready, and detaches', () => {
  let onVisibility, onDispose, onMessage, visibleCalls = 0, disposed = 0;
  const updates = [];
  let state = { refreshing: true };
  const provider = new UsageView(() => state, () => visibleCalls++);
  const view = {
    visible: true, webview: {
      postMessage(message) { updates.push(message); return Promise.resolve(true); },
      onDidReceiveMessage(fn) { onMessage = fn; return { dispose() { disposed++; } }; }
    },
    onDidChangeVisibility(fn) { onVisibility = fn; return { dispose() { disposed++; } }; },
    onDidDispose(fn) { onDispose = fn; }
  };
  provider.resolveWebviewView(view);
  assert.equal(view.webview.options.enableScripts, true);
  assert.deepEqual(view.webview.options.localResourceRoots, []);
  assert.equal(visibleCalls, 1);
  const initialHtml = view.webview.html;
  state = { limits, sessions: [
    { id: 'recent', title: 'Recent' },
    { id: 'favorite', title: 'Favorite', pinned: true }
  ] };
  onMessage({ action: 'ready' });
  provider.update();
  assert.equal(updates.length, 2);
  assert.match(updates[0].allowance, /aria-valuenow="76"/);
  assert.deepEqual(updates[0].sessions.map(row => row.id), ['favorite', 'recent']);
  assert.equal(updates[0].sessions[0].pinned, true);
  assert.equal(view.webview.html, initialHtml);
  view.visible = false; onVisibility();
  assert.equal(provider.visible, false);
  onDispose();
  assert.equal(disposed, 2);
  provider.update();
  assert.equal(updates.length, 2);
});
test('webview only dispatches allowed actions for currently listed conversations', async () => {
  const row = { id: 'saved-session', title: '<script>unsafe title</script>' };
  let state = { sessions: [row] };
  const calls = [];
  const provider = new UsageView(() => state, () => {}, (...args) => calls.push(args));
  await provider.handleAction({ action: 'rename', id: row.id, title: 'forged' });
  await provider.handleAction({ action: 'resumeConversation', id: row.id });
  await provider.handleAction({ action: 'promote', id: row.id });
  await provider.handleAction({ action: 'openBeside', id: row.id });
  await provider.handleAction({ action: 'archive', id: row.id });
  await provider.handleAction({ action: 'refreshLimits' });
  await provider.handleAction({ action: 'configureBoardColumns', id: row.id, path: 'ignored' });
  await provider.handleAction({ action: 'copySkillSetupPrompt', path: 'ignored' });
  await provider.handleAction({ action: 'executeCommand', id: row.id });
  await provider.handleAction({ action: '__proto__', id: row.id });
  await provider.handleAction({ action: 'archive', id: 'not-in-list' });
  await provider.handleAction(null);
  state = { sessions: [] };
  await provider.handleAction({ action: 'archive', id: row.id });
  assert.deepEqual(calls, [['rename', row], ['archive', row], ['refreshLimits'], ['configureBoardColumns'], ['copySkillSetupPrompt']]);
});

test('the board escapes agent-written labels, directories, definitions and values', () => {
  const text = '<img src=x onerror="bad">';
  const html = renderBoard([{ dir: text, title: text, tasks: [{ dir: text, title: text,
    rows: [{ label: text, value: text, hint: text, worktree: true }] }] }]);
  assert.doesNotMatch(html, /<img|onerror="bad"/);
  assert.match(html, /&lt;img/);
  assert.match(html, /codicon-branch/);
  assert.match(renderBoard([]), /No work recorded yet/);
  assert.match(renderBoard([]), /data-action="copySkillSetupPrompt">Copy Skill Setup Prompt/);
  assert.doesNotMatch(html, /data-action="copySkillSetupPrompt"/);
});

test('only the active board receives current disk reads, including after a failed refresh', async () => {
  const pending = [], updates = [], tabs = [];
  const board = { read: () => new Promise((resolve, reject) => pending.push({ resolve, reject })), onTabChange: tab => tabs.push(tab) };
  const provider = new UsageView(() => ({}), () => {}, undefined, undefined, board);
  provider.view = { visible: true, webview: { postMessage: message => updates.push(message) } };
  await provider.refreshBoard();
  assert.equal(pending.length, 0);
  const first = provider.selectTab('board');
  const second = provider.refreshBoard();
  pending[1].reject(new Error('unreadable'));
  await second;
  assert.match(updates[0].html, /unreadable/);
  pending[0].resolve([]);
  await first;
  assert.equal(updates.length, 1);
  const retry = provider.refreshBoard();
  pending[2].resolve([{ title: 'Saved session', dir: '/s', tasks: [] }]);
  await retry;
  assert.match(updates.at(-1).html, /Saved session/);
  const late = provider.refreshBoard();
  await provider.selectTab('chats');
  pending[3].resolve([]);
  await late;
  assert.equal(updates.length, 2);
  assert.deepEqual(tabs, ['board', 'chats']);
});

test('a visible board picks up a missed rename and stops polling when hidden or on the chats tab', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const updates = [];
  let title = 'Original conversation';
  let reads = 0;
  const board = { async read() { reads++; return [{ dir: '/same-thread', title, tasks: [] }]; } };
  const provider = new UsageView(() => ({}), () => {}, undefined, undefined, board);
  const view = { visible: true, webview: { postMessage: message => updates.push(message) } };
  provider.view = view;
  const tick = async () => {
    t.mock.timers.tick(30000);
    await new Promise(resolve => setImmediate(resolve));
  };
  await provider.selectTab('board');
  assert.match(updates.at(-1).html, /Original conversation/);
  title = 'Renamed in Codex';
  await tick();
  assert.match(updates.at(-1).html, /Renamed in Codex/);
  assert.equal(reads, 2);
  view.visible = false;
  await provider.refreshBoard();
  await tick();
  assert.equal(reads, 2);
  view.visible = true;
  await provider.selectTab('board');
  await provider.selectTab('chats');
  await tick();
  assert.equal(reads, 3);
});
