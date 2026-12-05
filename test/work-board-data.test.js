const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const gitExec = require('node:util').promisify(execFile);
const { readJson, listSessions, listTasks, listWorktrees, readBoard } = require('../src/work-board-data');
const { conversationTitleLookup } = require('../src/sessions');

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
  assert.equal(session.title, 'カート機能の改修');
  assert.deepEqual(await listTasks(session), []);
  assert.deepEqual(await fs.readdir(dir), ['session.json']);
});

test('board headings follow conversation names by ID, including renames and sessions outside the recent list', async t => {
  const dir = await scratch(t);
  const root = path.join(dir, 'sessions');
  const id = randomUUID();
  const sessionDir = path.join(root, id);
  const taskDir = path.join(sessionDir, 'tasks', 'check');
  await fs.mkdir(taskDir, { recursive: true });
  await writeJson(path.join(sessionDir, 'session.json'), { title: '保存済みの見出し' });
  await writeJson(path.join(taskDir, 'task.json'), { title: '表示のテスト' });
  const indexFile = path.join(dir, 'session_index.jsonl');
  const snapshot = async rows => (await readBoard([root], conversationTitleLookup(rows, indexFile)))[0];
  assert.equal((await snapshot([])).title, '保存済みの見出し');
  await writeJson(indexFile, { id, thread_name: '索引の会話名', updated_at: '2026-01-01T12:00:00Z' });
  assert.equal((await snapshot([])).title, '索引の会話名');
  assert.equal((await snapshot([{ id, name: null, title: '最初のメッセージ' }])).title, '索引の会話名');
  for (const name of ['マルチセッション管理', '変更後の会話名']) {
    const session = await snapshot([{ id, name, title: name }]);
    assert.equal(session.title, name);
    assert.deepEqual(session.tasks.map(task => task.title), ['表示のテスト']);
  }
});

test('the board reads four Git worktrees from two agent-written task records', async t => {
  const dir = await scratch(t);
  const repos = await Promise.all(['frontend', 'backend'].map(name => makeRepository(dir, name)));
  const root = path.join(dir, '.codex-companion', 'sessions');
  const sessionDir = path.join(root, randomUUID());
  await fs.mkdir(sessionDir, { recursive: true });
  await writeJson(path.join(sessionDir, 'session.json'), { title: 'カート機能の改修' });
  const columns = { '次の一手': '再開時に最初に行うことを書く' };
  await writeJson(path.join(sessionDir, 'columns.json'), columns);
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
  const [boardSession] = await readBoard([path.join(dir, 'empty'), root]);
  assert.equal(boardSession.title, 'カート機能の改修');
  for (const task of tasks) {
    const visible = boardSession.tasks.find(row => row.title === task.title);
    assert.deepEqual(visible.rows.filter(row => row.worktree).map(row => [row.label, row.value]),
      [['backend', task.branch], ['frontend', task.branch]]);
    assert.deepEqual(visible.rows.find(row => row.label === '次の一手'),
      { label: '次の一手', value: task.next || '—', hint: columns['次の一手'] });
  }
  assert.deepEqual(await readJson(session.columnsFile), columns);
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
