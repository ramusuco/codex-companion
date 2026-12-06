const vscode = require('vscode');
const path = require('node:path');
const { readJson, listSessions, listTasks, listWorktrees } = require('./work-board-data');

const workspaceSessions = '.codex-companion/sessions';

function sessionItem(session, title) {
  const item = new vscode.TreeItem(title, vscode.TreeItemCollapsibleState.Expanded);
  item.id = 'session/' + session.dir;
  item.tooltip = session.dir;
  item.session = session;
  item.iconPath = new vscode.ThemeIcon('comment-discussion');
  return item;
}

function taskItem(task) {
  const item = new vscode.TreeItem(task.title || task.id, vscode.TreeItemCollapsibleState.Collapsed);
  item.id = 'task/' + task.dir;
  item.task = task;
  item.iconPath = new vscode.ThemeIcon('tasklist');
  return item;
}

function worktreeItem(worktree) {
  const name = path.basename(worktree.repo);
  const item = new vscode.TreeItem(name);
  item.iconPath = new vscode.ThemeIcon('git-branch');
  item.description = worktree.available ? worktree.branch : worktree.branch + ' · worktree がありません';
  item.tooltip = name + ' · ' + item.description + '\n' + worktree.cwd;
  return item;
}

function registerBoard(context, getConversationTitle) {
  const legacyRoot = context.storageUri && path.join(context.storageUri.fsPath, 'sessions');
  const changed = new vscode.EventEmitter();

  const tree = {
    onDidChangeTreeData: changed.event,
    getTreeItem: item => item,
    async getChildren(parent) {
      if (!parent) {
        const roots = (vscode.workspace.workspaceFolders || []).map(folder => path.join(folder.uri.fsPath, workspaceSessions));
        if (legacyRoot) roots.push(legacyRoot);
        const groups = await Promise.all(roots.map(listSessions));
        return groups.flat().map(session => sessionItem(session, session.title || getConversationTitle(session.id) || session.id));
      }
      if (parent.session) return (await listTasks(parent.session)).map(taskItem);
      if (!parent.task) return [];
      const task = parent.task;
      const [worktrees, columns, state] = await Promise.all([
        listWorktrees(task), readJson(task.session.columnsFile), readJson(task.stateFile)
      ]);
      const values = Object.entries(columns || {}).map(([name, definition]) => {
        const item = new vscode.TreeItem(name);
        const value = state?.[name];
        item.description = value == null || value === '' ? '—' : String(value);
        if (typeof definition === 'string') item.tooltip = definition;
        return item;
      });
      return [...worktrees.map(worktreeItem), ...values];
    }
  };

  const refresh = () => changed.fire();
  context.subscriptions.push(
    changed,
    vscode.window.registerTreeDataProvider('codexCompanion.board', tree),
    vscode.commands.registerCommand('codexCompanion.refreshBoard', refresh),
    vscode.workspace.onDidChangeWorkspaceFolders(refresh)
  );
  function watch(pattern) {
    const watcher = vscode.workspace.createFileSystemWatcher(pattern);
    watcher.onDidCreate(refresh);
    watcher.onDidChange(refresh);
    watcher.onDidDelete(refresh);
    context.subscriptions.push(watcher);
  }
  // Watch the board records and their directories without watching files inside the Git worktrees.
  for (const suffix of ['', '/*', '/*/*.json', '/*/tasks', '/*/tasks/*', '/*/tasks/*/*.json',
    '/*/tasks/*/repositories/*.json', '/*/repositories/*.json']) {
    watch('**/' + workspaceSessions + suffix);
    if (legacyRoot) watch(new vscode.RelativePattern(context.storageUri, 'sessions' + suffix));
  }
}

module.exports = { registerBoard };
