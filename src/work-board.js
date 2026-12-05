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

async function configureBoardColumns() {
  const { workspaceFile, workspaceFolders: folders = [] } = vscode.workspace;
  const settings = vscode.workspace.getConfiguration().inspect(columnsSetting);
  const overrides = workspaceFile ? folders.filter(folder =>
    vscode.workspace.getConfiguration(undefined, folder.uri).inspect(columnsSetting)?.workspaceFolderValue !== undefined) : [];
  const files = overrides.map(folder => ({
    label: folder.name, description: folder.uri.fsPath, uri: vscode.Uri.joinPath(folder.uri, '.vscode', 'settings.json')
  }));
  if (!files.length || overrides.length < folders.length || settings?.workspaceValue !== undefined) {
    if ((workspaceFile || folders.length) && (settings?.workspaceValue !== undefined || settings?.globalValue === undefined)) {
      files.unshift({ label: 'Workspace Settings', command: 'workbench.action.openWorkspaceSettingsFile' });
    } else if (settings?.globalRemoteValue !== undefined) {
      files.unshift({ label: 'Remote Settings', command: 'workbench.action.openRemoteSettingsFile' });
    } else {
      files.unshift({ label: 'User Settings', command: 'workbench.action.openSettingsJson' });
    }
  }
  const file = files.length === 1 ? files[0] : await vscode.window.showQuickPick(files, {
    placeHolder: 'Choose the column settings file to open'
  });
  if (!file) return;
  if (file.command) {
    return vscode.commands.executeCommand(file.command, { revealSetting: { key: columnsSetting } });
  }
  // The native folder settings command always asks for a folder, even when its URI is known.
  const document = await vscode.workspace.openTextDocument(file.uri);
  const setting = await vscode.commands.executeCommand('vscode.executeDocumentSymbolProvider', document.uri)
    .then(symbols => symbols?.find(symbol => symbol.name === columnsSetting), () => undefined);
  return vscode.window.showTextDocument(document, { preview: false, selection: setting?.selectionRange ?? setting?.location?.range });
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
