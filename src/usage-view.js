const { randomBytes } = require('node:crypto');
const { describeWindow } = require('./limits');
const { describeTelemetry } = require('./telemetry');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const codiconFont = readFileSync(path.join(__dirname, 'media', 'codicon.ttf')).toString('base64');

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

function renderBoardTask(task) {
  const rows = task.rows.map(({ label, value, hint, worktree }) => `<div title="${escapeHtml(hint)}">
    <dt>${worktree ? '<span class="codicon codicon-branch" aria-hidden="true"></span>' : ''}${escapeHtml(label)}</dt>
    <dd>${escapeHtml(value)}</dd></div>`).join('');
  return `<details class="board-task" data-key="task/${escapeHtml(task.dir)}">
    <summary>${escapeHtml(task.title)}</summary>
    ${rows ? '<dl>' + rows + '</dl>' : '<p class="board-empty">No task details yet.</p>'}
  </details>`;
}

function renderBoard(sessions) {
  if (!sessions.length) return `<p class="board-empty">No work recorded yet. To install the Work Board skill, paste the setup prompt into a Codex chat.</p>
    <button type="button" class="skill-setup" data-action="copySkillSetupPrompt">Copy Skill Setup Prompt</button>`;
  return sessions.map(session => `<details class="board-session" data-key="session/${escapeHtml(session.dir)}" open>
    <summary title="${escapeHtml(session.dir)}">${escapeHtml(session.title)}</summary>
    ${session.tasks.length ? session.tasks.map(renderBoardTask).join('') : '<p class="board-empty">No tasks yet.</p>'}
  </details>`).join('');
}

function renderAllowance({ limits, error, refreshing }, now = Date.now()) {
  const windows = limits?.windows || [];
  const cards = windows.map(window => {
    const display = describeWindow(window, limits.fetchedAt, error, now);
    const remaining = window.remaining;
    const known = typeof remaining === 'number' && Number.isFinite(remaining) && remaining >= 0 && remaining <= 100;
    const reset = window.resetsAt === null ? 'Reset time unavailable'
      : `Resets ${new Date(window.resetsAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}`;
    return `<section class="card">
      ${windows.length > 1 ? `<div class="label">${escapeHtml(window.label)}</div>` : ''}
      <div class="amount">${known ? escapeHtml(remaining) + '<span class="percent">%</span>' : '—'} <span class="remaining">remaining</span></div>
      <div class="meter${display.stale || !known || remaining <= 20 ? ' caution' : ''}"
        role="progressbar" aria-label="${escapeHtml(window.label)} remaining"
        aria-valuemin="0" aria-valuemax="100" ${known ? `aria-valuenow="${remaining}"` : 'aria-valuetext="Unavailable"'}>
        <div class="fill" style="width:${known ? remaining : 0}%"></div>
      </div>
      <div class="reset">${escapeHtml(reset)}</div>
      ${display.stale ? '<div class="notice">Last known value · awaiting refresh</div>' : ''}
    </section>`;
  }).join('');
  return `${limits?.usageBlocked ? '<div class="notice">Standard usage is currently restricted.</div>' : ''}
    ${cards || `<div class="empty">${refreshing ? 'Loading allowance…' : error ? 'Allowance unavailable.' : 'No allowance data returned.'}</div>`}
    ${error ? '<div class="status" role="status">Refresh failed. Use the panel refresh button to retry.</div>' : ''}`;
}

function renderUsage(state, nonce, now = Date.now()) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; style-src-attr 'unsafe-inline'; font-src data:;">
    <style nonce="${nonce}">
    @font-face { font-family:Codicon; src:url(data:font/ttf;base64,${codiconFont}) format('truetype'); }
    .codicon { display:inline-block; font:normal 16px/1 Codicon; }
    .codicon-pin::before { content:'\\eb2b'; }
    .codicon-pinned::before, .is-pinned .codicon-pin::before { content:'\\eba0'; }
    .codicon-edit::before { content:'\\ea73'; }
    .codicon-archive::before { content:'\\ea98'; }
    .codicon-ellipsis::before { content:'\\ea7c'; }
    .codicon-branch::before { content:'\\ea68'; }
    :root { color-scheme: light dark; }
    html, body { height:100%; }
    body { margin:0; display:flex; flex-direction:column; overflow:hidden; color:var(--vscode-foreground); background:var(--vscode-sideBar-background); font:var(--vscode-font-size,13px) var(--vscode-font-family, sans-serif); }
    .allowance { padding:12px 16px; flex:0 1 auto; max-height:45%; overflow:auto; border-bottom:1px solid var(--vscode-widget-border, #8884); }
    .panel-header { flex:none; display:flex; align-items:center; flex-wrap:wrap; gap:0 8px; padding:0 12px; border-bottom:1px solid var(--vscode-widget-border, #8884); }
    .tabs { display:flex; gap:12px; }
    .tabs button { padding:6px 3px; min-height:32px; border-bottom:2px solid transparent; color:var(--vscode-descriptionForeground); }
    .tabs button[aria-selected="true"] { color:var(--vscode-foreground); border-bottom-color:var(--vscode-panelTitle-activeBorder,var(--vscode-focusBorder)); }
    #column-settings { margin:3px 0 3px auto; padding:3px 8px; min-height:24px; border:1px solid var(--vscode-button-border, transparent); border-radius:3px; background:var(--vscode-button-secondaryBackground, #5554); color:var(--vscode-button-secondaryForeground, var(--vscode-foreground)); }
    #column-settings:hover { background:var(--vscode-button-secondaryHoverBackground, var(--vscode-toolbar-hoverBackground)); }
    .tab-page { flex:1; min-height:0; }
    #chats-page { display:flex; flex-direction:column; }
    #board-page { overflow:auto; padding:6px 12px; }
    #board-page summary { cursor:pointer; padding:5px 2px; overflow-wrap:anywhere; }
    #board-page summary:hover { background:var(--vscode-list-hoverBackground); }
    #board-page summary:focus-visible { outline:1px solid var(--vscode-focusBorder); outline-offset:-1px; }
    .board-session > summary { font-weight:600; }
    .board-session + .board-session { margin-top:4px; }
    .board-task { margin-inline-start:14px; }
    .board-task dl { margin:2px 0 8px 6px; padding-inline-start:12px; border-inline-start:1px solid var(--vscode-tree-indentGuidesStroke,#8884); }
    .board-task dl > div { display:grid; grid-template-columns:minmax(0,min(38%,12rem)) minmax(0,1fr); gap:10px; padding:3px 0; }
    .board-task dt, .board-task dd { margin:0; overflow-wrap:anywhere; }
    .board-task dt, .board-empty { color:var(--vscode-descriptionForeground); }
    .board-task dd { white-space:pre-wrap; }
    .board-task .codicon { margin-inline-end:4px; font-size:13px; vertical-align:-2px; }
    .board-empty { margin:6px 0; line-height:1.5; }
    .skill-setup { padding:4px 8px; border-radius:3px; color:var(--vscode-button-secondaryForeground); background:var(--vscode-button-secondaryBackground); }
    .skill-setup:hover { background:var(--vscode-button-secondaryHoverBackground); }
    .board-session .board-empty { margin-inline-start:16px; }
    .search-box { padding:10px 12px 8px; flex:none; }
    #search { box-sizing:border-box; width:100%; padding:5px 7px; color:var(--vscode-input-foreground); background:var(--vscode-input-background); border:1px solid var(--vscode-input-border, transparent); font:inherit; }
    #search:focus { outline:1px solid var(--vscode-focusBorder); }
    .pin { color:var(--vscode-descriptionForeground); font-size:13px; flex-shrink:0; }
    #sessions { flex:1; min-height:0; overflow:auto; scrollbar-gutter:stable; padding:0 6px 8px; }
    button { font:inherit; color:inherit; background:transparent; border:0; cursor:pointer; }
    button:focus-visible { outline:1px solid var(--vscode-focusBorder); outline-offset:-1px; }
    button:hover { background:var(--vscode-toolbar-hoverBackground); }
    .session { border-radius:4px; }
    .session:not(.selected):hover { background:var(--vscode-list-hoverBackground); }
    .session.selected { background:var(--vscode-list-inactiveSelectionBackground); }
    .session-main { display:grid; grid-template-columns:minmax(0,1fr) auto; align-items:center; }
    .open { display:flex; align-items:center; gap:7px; min-width:0; overflow:hidden; text-align:left; padding:5px 6px; }
    .open:hover { background:transparent; }
    .title { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .context { color:var(--vscode-descriptionForeground); opacity:.8; font-size:11px; white-space:nowrap; flex-shrink:0; }
    .state { width:14px; height:14px; flex-shrink:0; display:inline-flex; align-items:center; justify-content:center; }
    .state.responding { color:var(--vscode-charts-blue); }
    .state.responding::before { content:''; width:10px; height:10px; border:1.5px solid currentColor; border-right-color:transparent; border-radius:50%; animation:spin 1s linear infinite; }
    .state.complete { color:var(--vscode-charts-green); }
    .state.paused, .state.unknown-activity { color:var(--vscode-charts-yellow); }
    .state.unknown { color:var(--vscode-disabledForeground); }
    @keyframes spin { to { transform:rotate(360deg); } }
    @media (prefers-reduced-motion:reduce) { .state.responding::before { animation:none; } }
    .actions { display:flex; gap:2px; }
    .actions button, .action-toggle {
      display:inline-flex; align-items:center; justify-content:center;
      width:28px; height:28px; padding:0; border-radius:4px;
      color:var(--vscode-icon-foreground,var(--vscode-foreground));
    }
    .actions button.is-pinned { color:var(--vscode-textLink-foreground); }
    .action-toggle, .action-label { display:none; }
    .confirmation { display:flex; flex-wrap:wrap; justify-content:flex-end; align-items:center; gap:4px; padding:3px 0 6px; }
    .confirmation button { padding:3px 7px; border-radius:4px; font-size:11px; }
    .confirm { color:var(--vscode-errorForeground); background:color-mix(in srgb, var(--vscode-errorForeground) 15%, transparent); }
    [hidden] { display:none !important; }
    @media (width < 600px) {
      .action-toggle { display:inline-flex; }
      .action-label { display:inline; }
      .actions { grid-column:1 / -1; flex-wrap:wrap; gap:4px; padding:3px 6px 6px 27px; }
      .actions button { width:auto; gap:5px; padding:0 7px; font-size:11px; }
      .action-toggle[aria-expanded="false"] + .actions { display:none; }
      .confirmation { justify-content:flex-start; padding-inline-start:27px; }
    }
    .card + .card { margin-top:14px; padding-top:14px; border-top:1px solid var(--vscode-widget-border, #8884); }
    .label { font-weight:600; overflow-wrap:anywhere; }
    .amount { font-size:32px; font-weight:600; line-height:1.2; margin:0 0 10px; font-variant-numeric:tabular-nums; }
    .percent { font-size:20px; }
    .remaining { font-size:12px; color:var(--vscode-descriptionForeground); font-weight:400; }
    .meter { height:6px; background:var(--vscode-progressBar-background, #007acc); background:color-mix(in srgb, var(--vscode-foreground) 12%, transparent); border-radius:4px; overflow:hidden; }
    .fill { height:100%; background:var(--vscode-charts-green, #2ea043); border-radius:4px; }
    .caution .fill { background:var(--vscode-charts-yellow, #cca700); }
    .reset, .status { margin-top:8px; color:var(--vscode-descriptionForeground); font-size:11px; line-height:1.5; overflow-wrap:anywhere; }
    .notice { margin-top:8px; font-size:11px; color:var(--vscode-editorWarning-foreground, #cca700); }
    .empty { color:var(--vscode-descriptionForeground); line-height:1.5; padding:4px 0; }
    body.vscode-high-contrast .meter, body.vscode-high-contrast-light .meter { outline:1px solid var(--vscode-contrastBorder); }
    </style></head><body>
    <header class="panel-header">
      <div class="tabs" role="tablist" aria-label="codex-companion">
        <button id="chats-tab" role="tab" aria-controls="chats-page" aria-selected="true">Conversations</button>
        <button id="board-tab" role="tab" aria-controls="board-page" aria-selected="false" tabindex="-1">Work Board</button>
      </div>
      <button id="column-settings" type="button" data-action="configureBoardColumns" aria-label="Open Column Settings in settings.json" hidden>Column Settings</button>
    </header>
    <section id="chats-page" class="tab-page" role="tabpanel" aria-labelledby="chats-tab">
      <section class="allowance" aria-label="Account allowance">
        <div id="allowance">${renderAllowance(state, now)}</div>
      </section>
      <div class="search-box"><input id="search" type="search" placeholder="Search conversations" aria-label="Search conversations" autocomplete="off"></div>
      <div id="sessions" aria-label="Conversations"></div>
      <div id="no-matches" class="empty" style="padding:8px 16px" hidden>No matching conversations.</div>
      <div id="empty" class="empty" style="padding:8px 16px" hidden>No saved conversations yet. <button data-action="new">New conversation</button></div>
    </section>
    <section id="board-page" class="tab-page" role="tabpanel" aria-labelledby="board-tab" hidden>
      <p class="board-empty" role="status">Loading work board…</p>
    </section>
    <script nonce="${nonce}">${readFileSync(path.join(__dirname, 'panel-client.js'), 'utf8')}</script>
    </body></html>`;
}

const GLOBAL_ACTIONS = new Set(['new', 'refreshLimits', 'configureBoardColumns', 'copySkillSetupPrompt']);
const SESSION_ACTIONS = new Set(['open', 'rename', 'archive', 'togglePin']);

class UsageView {
  constructor(getState, onVisible, onAction = () => {}, onError = () => {}, board = {}) {
    this.getState = getState; this.onVisible = onVisible; this.onAction = onAction; this.onError = onError;
    this.readBoard = board.read || (async () => []);
    this.onTabChange = board.onTabChange || (() => {});
    this.boardRequest = 0;
  }
  get visible() { return Boolean(this.view?.visible); }
  resolveWebviewView(view) {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [] };
    const messages = view.webview.onDidReceiveMessage(message => {
      if (this.view !== view) return;
      if (message?.action === 'ready') {
        this.selectTab(message.tab === 'board' ? 'board' : 'chats');
        this.update();
        if (this.searchPending) this.requestSearch();
        return;
      }
      if (message?.action === 'searchFocused') { this.searchPending = false; return; }
      this.handleAction(message).catch(this.onError);
    });
    view.webview.html = renderUsage(this.getState(), randomBytes(16).toString('hex'));
    const subscription = view.onDidChangeVisibility(() => {
      if (view.visible) { this.update(); this.onVisible(); }
      this.refreshBoard();
    });
    view.onDidDispose(() => {
      subscription.dispose();
      messages.dispose();
      if (this.view === view) {
        clearTimeout(this.boardTimer);
        this.view = undefined;
      }
    });
    if (view.visible) this.onVisible();
  }
  async handleAction(message) {
    if (!message || typeof message.action !== 'string') return;
    if (message.action === 'selectTab' && (message.tab === 'chats' || message.tab === 'board')) {
      return this.selectTab(message.tab);
    }
    if (GLOBAL_ACTIONS.has(message.action)) return this.onAction(message.action);
    if (!SESSION_ACTIONS.has(message.action) || typeof message.id !== 'string') return;
    const row = (this.getState().sessions || []).find(row => row.id === message.id);
    if (row) return this.onAction(message.action, row);
  }
  selectTab(tab) {
    if (this.activeTab !== tab) {
      this.activeTab = tab;
      Promise.resolve(this.onTabChange(tab)).catch(this.onError);
    }
    return this.refreshBoard();
  }
  async refreshBoard() {
    clearTimeout(this.boardTimer);
    if (!this.visible || this.activeTab !== 'board') return;
    const view = this.view;
    const request = ++this.boardRequest;
    let html, loaded = false;
    try {
      const sessions = await this.readBoard();
      html = renderBoard(sessions);
      loaded = true;
    }
    catch (error) {
      html = `<p class="notice" role="status">Could not load the work board. Select Refresh Work Board to try again.<br>${escapeHtml(error.message || error)}</p>`;
    }
    if (this.view === view && this.visible && this.activeTab === 'board' && request === this.boardRequest) {
      Promise.resolve(view.webview.postMessage({ type: 'board', html })).catch(this.onError);
      if (loaded) {
        // Also pick up a first session if its external directory did not exist when watching began.
        this.boardTimer = setTimeout(() => this.refreshBoard(), 30000);
        this.boardTimer.unref();
      }
    }
  }
  requestSearch() {
    this.searchPending = true;
    if (this.view) Promise.resolve(this.view.webview.postMessage({ type: 'focusSearch' })).catch(this.onError);
  }
  update() {
    if (!this.view) return;
    const state = this.getState();
    const sessions = (state.sessions || []).map(row => ({
      id: row.id, title: row.title || 'Untitled conversation', pinned: Boolean(row.pinned),
      ...describeTelemetry(row.telemetry)
    })).sort((a, b) => Number(b.pinned) - Number(a.pinned));
    Promise.resolve(this.view.webview.postMessage({
      type: 'update', allowance: renderAllowance(state), sessions
    })).catch(this.onError);
  }
}

module.exports = { UsageView, renderUsage, renderAllowance, renderBoard };
