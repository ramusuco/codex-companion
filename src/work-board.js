const vscode = require('vscode');
const path = require('node:path');
const { readBoard } = require('./work-board-data');

const workspaceSessions = '.codex-companion/sessions';

function readWorkspaceBoard(context, getConversationNames) {
  const roots = (vscode.workspace.workspaceFolders || []).map(folder => path.join(folder.uri.fsPath, workspaceSessions));
  if (context.storageUri) roots.push(path.join(context.storageUri.fsPath, 'sessions'));
  return readBoard(roots, getConversationNames);
}

function watchBoard(context, onChange) {
  let timer;
  const refresh = () => {
    clearTimeout(timer);
    timer = setTimeout(onChange, 100);
  };
  context.subscriptions.push(
    { dispose() { clearTimeout(timer); } },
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
    if (context.storageUri) watch(new vscode.RelativePattern(context.storageUri, 'sessions' + suffix));
  }
  return refresh;
}

module.exports = { readWorkspaceBoard, watchBoard };
