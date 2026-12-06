const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const gitExec = require('node:util').promisify(execFile);
const { readJson, listSessions, listTasks, listWorktrees, readBoard, columnsSetting } = require('../src/work-board-data');
const { readConversationNames } = require('../src/backend');

async function git(cwd, ...args) {
  return (await gitExec('git', args, { cwd, windowsHide: true })).stdout.trim();
}

async function scratch(t) {
  const temp = await fs.realpath(os.tmpdir());
  const dir = await fs.mkdtemp(path.join(temp, 'cc-board-'));
  t.after(async () => {
    const resolved = await fs.realpath(dir);
    assert.equal(path.dirname(resolved), temp);
    assert.ok(path.basename(resolved).startsWith('cc-board-'));
    await fs.rm(resolved, { recursive: true, force: true, maxRetries: 3 });
  });
  return dir;
}

async function makeRepository(parent, name) {
  const repo = path.join(parent, name);
  await fs.mkdir(repo);
  await git(repo, 'init', '-q', '-b', 'main', '--template=');
  await git(repo, 'config', '--local', 'core.hooksPath', path.join(repo, '.git', 'hooks'));
  await git(repo, '-c', 'user.name=Codex Companion Test', '-c', 'user.email=test@example.invalid',
    '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', 'Initial commit');
  return repo;
}

async function writeJson(file, data) {
  await fs.writeFile(file, JSON.stringify(data), 'utf8');
}

test('the skill copied from the extension README matches the standalone file', async () => {
  const project = path.join(__dirname, '..');
  const [readme, skill] = await Promise.all([
    fs.readFile(path.join(project, 'README.md'), 'utf8'),
    fs.readFile(path.join(project, 'docs', 'codex-work-board', 'SKILL.md'), 'utf8')
  ]);
  const block = readme.replaceAll('\r\n', '\n').match(/^````markdown\n([\s\S]*?)\n````$/m);
  assert.ok(block, 'copyable skill in README');
  assert.equal(block[1], skill.replaceAll('\r\n', '\n').trimEnd());
  const defaults = require('../package.json').contributes.configuration.properties[columnsSetting].default;
  for (const { name, instruction } of defaults) assert.ok(block[1].includes('`' + name + '` — ' + instruction));
});

test('reading the board leaves an unused workspace untouched and ignores empty legacy boxes', async t => {
  const workspace = await scratch(t);
  const root = path.join(workspace, '.codex-companion', 'sessions');
  assert.deepEqual(await listSessions(root), []);
  assert.deepEqual(await fs.readdir(workspace), []);

  const dir = path.join(root, randomUUID());
  await fs.mkdir(dir, { recursive: true });
  assert.deepEqual(await listSessions(root), []);
  await writeJson(path.join(dir, 'session.json'), { title: 'カート機能の改修' });
  const [session] = await listSessions(root);
  assert.equal(session.id, path.basename(dir));
  assert.equal(Object.hasOwn(session, 'title'), false);
  assert.deepEqual(await listTasks(session), []);
  assert.deepEqual(await fs.readdir(dir), ['session.json']);
});

test('only the Codex name for the session directory ID can set the heading', async t => {
  const dir = await scratch(t);
  const root = path.join(dir, 'sessions');
  const id = randomUUID();
  const sessionDir = path.join(root, id);
  const taskDir = path.join(sessionDir, 'tasks', 'check');
  await fs.mkdir(taskDir, { recursive: true });
  const boardFile = path.join(sessionDir, 'session.json');
  const oldRecord = { id: randomUUID(), name: 'AI の名前', title: '以前の見出し' };
  await writeJson(boardFile, oldRecord);
  await writeJson(path.join(taskDir, 'task.json'), { title: '表示のテスト' });
  const indexFile = path.join(dir, 'session_index.jsonl');
  let name = '最初の会話名';
  let offline = true;
  const connect = async action => {
    if (offline) throw new Error('offline');
    return action(async (method, params) => {
      assert.equal(method, 'thread/read');
      assert.deepEqual(params, { threadId: id, includeTurns: false });
      return { thread: { id, name, preview: '最初のメッセージ' } };
    });
  };
  const snapshot = async () => (await readBoard([root], ids => readConversationNames(ids, connect, indexFile)))[0];
  assert.equal((await snapshot()).title, id);
  await writeJson(indexFile, { id, thread_name: 'Codex の索引名', updated_at: '2026-01-01T12:00:00Z' });
  assert.equal((await snapshot()).title, 'Codex の索引名');
  offline = false;
  assert.equal((await snapshot()).title, name);
  name = '変更後の会話名';
  const renamed = await snapshot();
  assert.equal(renamed.id, id);
  assert.equal(renamed.title, name);
  assert.deepEqual(renamed.tasks.map(task => task.title), ['表示のテスト']);
  name = null;
  assert.equal((await snapshot()).title, id);
  assert.deepEqual(await readJson(boardFile), oldRecord);
});

test('a rename follows its UUID across workspaces even when two conversations have the same name', async t => {
  const dir = await scratch(t);
  const roots = ['frontend', 'backend'].map(name => path.join(dir, name, 'sessions'));
  const first = randomUUID(), second = randomUUID();
  for (const [root, id] of [[roots[0], first], [roots[1], first.toUpperCase()], [roots[1], second]]) {
    await fs.mkdir(path.join(root, id, 'tasks'), { recursive: true });
  }
  const names = new Map([[first, 'Same name'], [second, 'Same name']]);
  const calls = [];
  const connect = action => action(async (_method, { threadId }) => {
    calls.push(threadId);
    return { thread: { id: threadId, name: names.get(threadId) } };
  });
  const snapshot = () => readBoard(roots, ids => readConversationNames(ids, connect, path.join(dir, 'index.jsonl')));
  assert.deepEqual((await snapshot()).map(row => row.title), ['Same name', 'Same name', 'Same name']);
  assert.deepEqual(calls.sort(), [first, second].sort());
  names.set(first, 'New name');
  const renamed = await snapshot();
  assert.deepEqual(renamed.filter(row => row.id.toLowerCase() === first).map(row => row.title), ['New name', 'New name']);
  assert.equal(renamed.find(row => row.id === second).title, 'Same name');
});

test('column settings apply across sessions, respect folder overrides and refresh an open board', async t => {
  const dir = await scratch(t);
  const [shared, other, storage] = ['shared', 'other', 'storage'].map(name => ({ fsPath: path.join(dir, name) }));
  const state = { Progress: 'Done', Review: 'Approved', Unlisted: 'hidden' };
  const savedFiles = [];
  async function addSession(root) {
    const id = randomUUID();
    const session = path.join(root, id);
    const task = path.join(session, 'tasks', 'one');
    await fs.mkdir(task, { recursive: true });
    await writeJson(path.join(session, 'columns.json'), { Unlisted: 'Old session override' });
    await writeJson(path.join(task, 'task.json'), { title: 'Task' });
    const file = path.join(task, 'state.json');
    await writeJson(file, state);
    savedFiles.push(file);
    return id;
  }
  const root = path.join(shared.fsPath, '.codex-companion', 'sessions');
  const first = await addSession(root), second = await addSession(root);
  const separate = await addSession(path.join(other.fsPath, '.codex-companion', 'sessions'));
  const legacy = await addSession(path.join(storage.fsPath, 'sessions'));
  const defaultBoard = await readBoard([root]);
  assert.deepEqual(defaultBoard[0].tasks[0].rows.map(row => row.label), ['Progress', 'Test Results', 'Merge Status']);

  const personal = [{ name: 'Review', instruction: 'Use the PR decision.' }];
  const folderColumns = new Map([[other.fsPath, []]]);
  const context = { storageUri: storage, subscriptions: [] };
  const noop = () => ({ dispose() {} });
  let configurationChanged;
  let storageDirectory = '';
  const watchedPatterns = new Set();
  const vscode = {
    RelativePattern: class {
      constructor(base, pattern) { this.base = base; this.pattern = pattern; }
    },
    workspace: {
      workspaceFolders: [shared, other].map(uri => ({ uri })),
      getConfiguration(section, uri) {
        assert.equal(section, undefined);
        return { get(key) {
          if (key === 'codexCompanion.workBoard.storageDirectory') return storageDirectory;
          assert.equal(key, columnsSetting);
          return folderColumns.get(uri?.fsPath) ?? personal;
        } };
      },
      onDidChangeWorkspaceFolders: noop,
      onDidChangeConfiguration(listener) { configurationChanged = listener; return noop(); },
      createFileSystemWatcher(pattern) {
        watchedPatterns.add(pattern);
        return { onDidChange: noop, onDidCreate: noop, onDidDelete: noop, dispose() { watchedPatterns.delete(pattern); } };
      }
    }
  };
  const Module = require('node:module');
  const load = Module._load;
  const stub = t.mock.method(Module, '_load', function (id, ...args) {
    return id === 'vscode' ? vscode : load.call(this, id, ...args);
  });
  const { readWorkspaceBoard, watchBoard, configuredSessionsRoot } = require('../src/work-board');
  stub.mock.restore();

  const rows = (board, id) => board.find(session => session.id === id).tasks[0].rows;
  const { UsageView } = require('../src/usage-view');
  let shownBoard, html;
  const panel = new UsageView(() => ({}), () => {}, undefined, undefined, {
    async read() { shownBoard = await readWorkspaceBoard(context); return shownBoard; }
  });
  panel.view = { visible: true, webview: { postMessage(message) { html = message.html; } } };
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.after(() => panel.selectTab('chats'));
  await panel.selectTab('board');
  const before = shownBoard;
  assert.match(html, /title="Use the PR decision\."/);
  for (const id of [first, second, legacy]) {
    assert.deepEqual(rows(before, id), [{ label: 'Review', value: 'Approved', hint: 'Use the PR decision.' }]);
  }
  assert.deepEqual(rows(before, separate), []);

  let refreshed;
  watchBoard(context, () => { refreshed = panel.refreshBoard(); });
  t.after(() => context.subscriptions.forEach(item => item.dispose()));
  configurationChanged({ affectsConfiguration: () => false });
  t.mock.timers.tick(150);
  assert.equal(refreshed, undefined);

  folderColumns.set(shared.fsPath, [
    { name: 'Progress', instruction: 'Record the stage.' }, { name: 'constructor', instruction: 'Custom key.' },
    { name: 'Review', instruction: 'Updated rule.' }, { name: 'Review', instruction: 'Duplicate.' }, null
  ]);
  configurationChanged({ affectsConfiguration: key => key === columnsSetting });
  t.mock.timers.tick(150);
  assert.ok(refreshed);
  await refreshed;
  const updated = shownBoard;
  assert.match(html, /title="Updated rule\."/);
  for (const id of [first, second]) {
    assert.deepEqual(rows(updated, id), [
      { label: 'Progress', value: 'Done', hint: 'Record the stage.' },
      { label: 'constructor', value: '—', hint: 'Custom key.' },
      { label: 'Review', value: 'Approved', hint: 'Updated rule.' }
    ]);
  }
  assert.deepEqual(rows(updated, separate), []);
  assert.deepEqual(rows(updated, legacy), rows(before, legacy));
  storageDirectory = path.join(dir, 'external boards');
  const externalRoot = configuredSessionsRoot(shared.fsPath, storageDirectory);
  assert.equal(path.dirname(path.dirname(externalRoot)), storageDirectory);
  assert.notEqual(externalRoot, configuredSessionsRoot(path.join(dir, 'second', 'shared'), storageDirectory));
  assert.equal(configuredSessionsRoot(shared.fsPath, '../external boards'), externalRoot);
  assert.equal(configuredSessionsRoot(shared.fsPath, '~/boards'), configuredSessionsRoot(shared.fsPath, path.join(os.homedir(), 'boards')));
  const external = await addSession(externalRoot);
  configurationChanged({ affectsConfiguration: key => key === 'codexCompanion.workBoard.storageDirectory' });
  t.mock.timers.tick(150);
  await refreshed;
  assert.deepEqual(rows(shownBoard, external), rows(updated, first));
  assert.deepEqual(rows(shownBoard, first), rows(updated, first));
  assert.ok([...watchedPatterns].some(pattern => pattern.base === path.dirname(externalRoot)));
  storageDirectory = '';
  configurationChanged({ affectsConfiguration: key => key === 'codexCompanion.workBoard.storageDirectory' });
  t.mock.timers.tick(150);
  await refreshed;
  assert.ok(!shownBoard.some(session => session.id === external));
  assert.ok(![...watchedPatterns].some(pattern => pattern.base === path.dirname(externalRoot)));
  vscode.workspace.workspaceFolders = [{ uri: shared }];
  assert.deepEqual(rows(await readWorkspaceBoard(context), legacy), rows(updated, first));
  folderColumns.set(shared.fsPath, []);
  assert.deepEqual(rows(await readWorkspaceBoard(context), first), []);
  folderColumns.delete(shared.fsPath);
  assert.deepEqual(rows(await readWorkspaceBoard(context), first), rows(before, first));
  for (const file of savedFiles) assert.deepEqual(await readJson(file), state);
});

test('the board reads four Git worktrees from two agent-written task records', async t => {
  const dir = await scratch(t);
  const repos = await Promise.all(['frontend', 'backend'].map(name => makeRepository(dir, name)));
  const root = path.join(dir, '.codex-companion', 'sessions');
  const sessionDir = path.join(root, randomUUID());
  await fs.mkdir(sessionDir, { recursive: true });
  await writeJson(path.join(sessionDir, 'session.json'), { title: 'カート機能の改修' });
  const columns = [{ name: '次の一手', instruction: '再開時に最初に行うことを書く' }];
  const legacyFile = path.join(sessionDir, 'columns.json');
  await writeJson(legacyFile, { '次の一手': 'Old rule' });
  const tasks = [
    { id: 'favorites', title: 'お気に入り機能開発', branch: 'feat/favorites', next: 'お気に入りのテストを書く' },
    { id: 'purchase-history', title: '購入履歴', branch: 'feat/purchase-history', next: '' }
  ];
  for (const task of tasks) {
    const taskDir = path.join(sessionDir, 'tasks', task.id);
    await fs.mkdir(path.join(taskDir, 'worktrees'), { recursive: true });
    const worktrees = repos.map(repo => ({ repo, branch: task.branch, directory: 'worktrees/' + path.basename(repo) }));
    await Promise.all(worktrees.map(worktree =>
      git(worktree.repo, 'worktree', 'add', '-b', worktree.branch, path.join(taskDir, worktree.directory), 'HEAD')));
    await writeJson(path.join(taskDir, 'task.json'), { title: task.title, worktrees });
    await writeJson(path.join(taskDir, 'state.json'), { '次の一手': task.next });
  }

  const [session] = await listSessions(root);
  const rows = await listTasks(session);
  assert.deepEqual(rows.map(task => task.title).sort(), tasks.map(task => task.title).sort());
  const checkouts = new Set();
  for (const row of rows) {
    const task = tasks.find(task => task.id === row.id);
    assert.deepEqual(await readJson(row.stateFile), { '次の一手': task.next });
    const worktrees = await listWorktrees(row);
    assert.equal(worktrees.length, 2);
    for (const worktree of worktrees) {
      assert.equal(worktree.available, true);
      assert.equal(worktree.branch, task.branch);
      assert.equal(await git(worktree.cwd, 'branch', '--show-current'), task.branch);
      assert.equal(path.dirname(worktree.cwd), path.join(row.dir, 'worktrees'));
      checkouts.add(worktree.cwd);
    }
  }
  assert.equal(checkouts.size, 4);
  const [boardSession] = await readBoard([path.join(dir, 'empty'), root], undefined, () => columns);
  assert.equal(boardSession.title, session.id);
  for (const task of tasks) {
    const visible = boardSession.tasks.find(row => row.title === task.title);
    assert.deepEqual(visible.rows.filter(row => row.worktree).map(row => [row.label, row.value]),
      [['backend', task.branch], ['frontend', task.branch]]);
    assert.deepEqual(visible.rows.find(row => row.label === '次の一手'),
      { label: '次の一手', value: task.next || '—', hint: columns[0].instruction });
  }
  const [branchesOnly] = await readBoard([root], undefined, () => []);
  for (const task of branchesOnly.tasks) {
    assert.equal(task.rows.length, 2);
    assert.ok(task.rows.every(row => row.worktree));
  }
  assert.deepEqual(await readJson(legacyFile), { '次の一手': 'Old rule' });
  for (const repo of repos) assert.equal(await git(repo, 'branch', '--show-current'), 'main');
});

test('the reader preserves prior formats and tolerates an in-progress agent write', async t => {
  const dir = await scratch(t);
  const repo = await makeRepository(dir, 'frontend');
  const root = path.join(dir, 'sessions');
  const sessionDir = path.join(root, randomUUID());
  await fs.mkdir(sessionDir, { recursive: true });
  await writeJson(path.join(sessionDir, 'session.json'), { title: '既存の会話', repo, branch: 'legacy' });
  await git(repo, 'worktree', 'add', '-b', 'legacy', path.join(sessionDir, 'worktree'), 'HEAD');
  const prior = path.join(sessionDir, 'tasks', randomUUID());
  const key = '123456789abc';
  const cwd = path.join(prior, 'worktrees', 'frontend-' + key);
  await fs.mkdir(path.join(prior, 'repositories'), { recursive: true });
  await fs.mkdir(path.dirname(cwd), { recursive: true });
  await git(repo, 'worktree', 'add', '-b', 'feat/previous', cwd, 'HEAD');
  await writeJson(path.join(prior, 'repositories', key + '.json'), { repo, branch: 'feat/previous' });
  await fs.writeFile(path.join(prior, 'task.json'), '\uFEFF' + JSON.stringify({ title: '以前の作業' }));
  await fs.writeFile(path.join(prior, 'state.json'), '{"次の一手":');
  const [session] = await listSessions(root);
  const [legacy, previous] = await listTasks(session);
  assert.equal(legacy.id, 'legacy');
  assert.equal((await listWorktrees(legacy))[0].available, true);
  assert.equal(previous.title, '以前の作業');
  assert.deepEqual(await listWorktrees(previous), [{ cwd, repo, branch: 'feat/previous', available: true }]);
  assert.equal(await readJson(previous.stateFile), undefined);
});
