const vscode = require('vscode');
const path = require('node:path');
const { readBoard, columnsSetting } = require('./work-board-data');

const workspaceSessions = '.codex-companion/sessions';

function readWorkspaceBoard(context, getConversationNames) {
  const folders = vscode.workspace.workspaceFolders || [];
  const scopes = new Map(folders.map(({ uri }) => [path.join(uri.fsPath, workspaceSessions), uri]));
  if (context.storageUri) {
    // Old workspace-storage boards have no folder identity in a multi-root window.
    scopes.set(path.join(context.storageUri.fsPath, 'sessions'), folders.length === 1 ? folders[0].uri : undefined);
  }
  return readBoard([...scopes.keys()], getConversationNames, root =>
    vscode.workspace.getConfiguration(undefined, scopes.get(root)).get(columnsSetting));
}

function configureBoardColumns() {
  return vscode.commands.executeCommand('workbench.action.openSettings', '@id:' + columnsSetting);
}

function watchBoard(context, onChange) {
  let timer;
  const refresh = () => {
    clearTimeout(timer);
    timer = setTimeout(onChange, 100);
  };
  context.subscriptions.push(
    { dispose() { clearTimeout(timer); } },
    vscode.workspace.onDidChangeWorkspaceFolders(refresh),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration(columnsSetting)) refresh();
    })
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

module.exports = { readWorkspaceBoard, watchBoard, configureBoardColumns };
