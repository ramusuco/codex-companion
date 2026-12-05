const fs = require('node:fs/promises');
const path = require('node:path');
const { UUID } = require('./sessions');
const columnsSetting = 'codexCompanion.workBoard.columns';
const defaultColumns = require('../package.json').contributes.configuration.properties[columnsSetting].default;

async function readJson(file) {
  try {
    const text = await fs.readFile(file, 'utf8');
    const value = JSON.parse(text.replace(/^\uFEFF/, ''));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch (error) {
    // The agent can be in the middle of saving a file when the view refreshes.
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
  }
}

async function entries(dir) {
  try { return await fs.readdir(dir, { withFileTypes: true }); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

async function stat(file) {
  try { return await fs.stat(file); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function readSession(root, id) {
  const dir = path.join(root, id);
  const contents = await entries(dir);
  const hasRecords = contents.some(entry =>
    (entry.isFile() && entry.name === 'session.json') ||
    (entry.isDirectory() && entry.name === 'tasks'));
  if (!hasRecords) return;
  const data = await readJson(path.join(dir, 'session.json'));
  const session = { id, dir };
  if (typeof data?.repo === 'string' && typeof data.branch === 'string') {
    session.legacyTask = { repo: data.repo, branch: data.branch, title: data.title };
  }
  return session;
}

async function listSessions(root) {
  if (!root) return [];
  const dirs = (await entries(root)).filter(entry => entry.isDirectory() && UUID.test(entry.name));
  const sessions = await Promise.all(dirs.map(entry => readSession(root, entry.name)));
  return sessions.filter(Boolean);
}

function taskRecord(session, id, dir, data) {
  return { ...data, id, dir, session, stateFile: path.join(dir, 'state.json') };
}

async function listTasks(session) {
  const tasks = [];
  if (session.legacyTask) {
    const data = await readJson(path.join(session.dir, 'task.json'));
    tasks.push(taskRecord(session, 'legacy', session.dir, { title: session.legacyTask.title, ...data }));
  }
  const tasksDir = path.join(session.dir, 'tasks');
  for (const entry of await entries(tasksDir)) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(tasksDir, entry.name);
    const data = await readJson(path.join(dir, 'task.json'));
    if (data) tasks.push(taskRecord(session, entry.name, dir, data));
  }
  return tasks;
}

function declaredWorktreePath(task, directory) {
  if (typeof directory !== 'string' || path.isAbsolute(directory)) return;
  const cwd = path.resolve(task.dir, directory);
  const relative = path.relative(path.join(task.dir, 'worktrees'), cwd);
  if (relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)) return cwd;
}

async function listWorktrees(task) {
  const worktrees = new Map();
  if (task.id === 'legacy' && task.session.dir === task.dir) {
    const { repo, branch } = task.session.legacyTask;
    const cwd = path.join(task.dir, 'worktree');
    worktrees.set(cwd, { repo, branch, cwd });
  }
  const records = path.join(task.dir, 'repositories');
  for (const entry of await entries(records)) {
    if (!entry.isFile() || !/^[a-f0-9]{12}\.json$/.test(entry.name)) continue;
    const data = await readJson(path.join(records, entry.name));
    if (typeof data?.repo !== 'string' || typeof data.branch !== 'string') continue;
    const name = path.basename(data.repo).slice(0, 32) + '-' + path.basename(entry.name, '.json');
    const cwd = path.join(task.dir, 'worktrees', name);
    worktrees.set(cwd, { repo: data.repo, branch: data.branch, cwd });
  }
  for (const data of Array.isArray(task.worktrees) ? task.worktrees : []) {
    if (typeof data?.repo !== 'string' || typeof data.branch !== 'string') continue;
    const cwd = declaredWorktreePath(task, data.directory);
    if (cwd) worktrees.set(cwd, { repo: data.repo, branch: data.branch, cwd });
  }
  const rows = await Promise.all([...worktrees.values()].map(async worktree => ({
    ...worktree,
    available: Boolean((await stat(path.join(worktree.cwd, '.git')))?.isFile())
  })));
  return rows.sort((a, b) => a.repo.localeCompare(b.repo) || a.branch.localeCompare(b.branch));
}

function configuredColumns(setting) {
  const columns = new Map();
  for (const column of Array.isArray(setting) ? setting : defaultColumns) {
    if (typeof column?.name !== 'string' || !column.name.trim() ||
        typeof column.instruction !== 'string' || !column.instruction.trim() || columns.has(column.name)) continue;
    columns.set(column.name, column.instruction);
  }
  return columns;
}

async function readBoardTask(task, columns) {
  const [worktrees, state] = await Promise.all([listWorktrees(task), readJson(task.stateFile)]);
  const rows = worktrees.map(({ repo, branch, available, cwd }) => ({
    label: path.basename(repo), value: available ? branch : branch + ' · worktree missing',
    hint: cwd, worktree: true
  }));
  for (const [label, hint] of columns) {
    const value = state && Object.hasOwn(state, label) ? state[label] : undefined;
    rows.push({ label, value: value == null || value === '' ? '—' : String(value), hint });
  }
  return { dir: task.dir, title: task.title || task.id, rows };
}

async function readBoard(roots, getConversationNames = () => new Map(), getColumns = () => undefined) {
  const groups = await Promise.all(roots.map(async root => {
    const sessions = await listSessions(root);
    const columns = configuredColumns(getColumns(root));
    return sessions.map(session => ({ ...session, columns }));
  }));
  const sessions = groups.flat();
  const ids = [...new Set(sessions.map(session => session.id.toLowerCase()))];
  const names = await getConversationNames(ids);
  return Promise.all(sessions.map(async session => {
    const tasks = await listTasks(session);
    return { id: session.id, dir: session.dir, title: names.get(session.id.toLowerCase()) || session.id,
      tasks: await Promise.all(tasks.map(task => readBoardTask(task, session.columns))) };
  }));
}

module.exports = { readJson, listSessions, listTasks, listWorktrees, readBoard, columnsSetting };
