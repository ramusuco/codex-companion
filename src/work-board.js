const vscode = require('vscode');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { readBoard, columnsSetting } = require('./work-board-data');

const workspaceSessions = '.codex-companion/sessions';
const setupPrompts = require('./skill-setup-prompts.json');
const storageSetting = 'codexCompanion.workBoard.storageDirectory';

function setupPromptFor(language) {
  try {
    const locale = new Intl.Locale(language);
    const key = locale.language === 'zh' ? 'zh-' + locale.maximize().script : locale.language;
    return setupPrompts[key] ?? setupPrompts.en;
  } catch (error) {
    if (!(error instanceof RangeError || error instanceof TypeError)) throw error;
    return setupPrompts.en;
  }
}

async function copySkillSetupPrompt(context) {
  const source = context.asAbsolutePath(path.join('docs', 'codex-work-board', 'SKILL.md'));
  const prompt = setupPromptFor(vscode.env.language).replace('{source}', () => source);
  await vscode.env.clipboard.writeText(prompt);
  vscode.window.showInformationMessage('Setup prompt copied. Paste it into a Codex chat on this machine and send it to install the user skill.');
}

function configuredSessionsRoot(folder, value) {
  if (typeof value !== 'string' || !value.trim()) return path.join(folder, workspaceSessions);
  const base = value.trim().replace(/^~(?=$|[\\/])/, () => os.homedir());
  const absolute = path.resolve(folder);
  const identity = process.platform === 'win32' ? absolute.toLowerCase() : absolute;
  const id = createHash('sha256').update(identity).digest('hex').slice(0, 16);
  return path.resolve(folder, base, id, 'sessions');
}

function boardScopes(context) {
  const folders = vscode.workspace.workspaceFolders || [];
  const scopes = new Map();
  for (const { uri } of folders) {
    const directory = vscode.workspace.getConfiguration(undefined, uri).get(storageSetting);
    scopes.set(configuredSessionsRoot(uri.fsPath, directory), uri);
    scopes.set(path.join(uri.fsPath, workspaceSessions), uri);
  }
  if (context.storageUri) {
    // Old workspace-storage boards have no folder identity in a multi-root window.
    scopes.set(path.join(context.storageUri.fsPath, 'sessions'), folders.length === 1 ? folders[0].uri : undefined);
  }
  return scopes;
}

function readWorkspaceBoard(context, getConversationNames) {
  const scopes = boardScopes(context);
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
  const watchers = [];
  function watch(pattern) {
    const watcher = vscode.workspace.createFileSystemWatcher(pattern);
    watcher.onDidCreate(refresh);
    watcher.onDidChange(refresh);
    watcher.onDidDelete(refresh);
    watchers.push(watcher);
  }
  function clearWatchers() {
    for (const watcher of watchers.splice(0)) watcher.dispose();
  }
  function bind() {
    clearWatchers();
    for (const root of boardScopes(context).keys()) {
      const parent = path.dirname(root);
      for (const suffix of ['', '/*', '/*/*.json', '/*/tasks', '/*/tasks/*', '/*/tasks/*/*.json',
        '/*/tasks/*/repositories/*.json', '/*/repositories/*.json']) {
        watch(new vscode.RelativePattern(parent, 'sessions' + suffix));
      }
    }
  }
  bind();
  context.subscriptions.push(
    { dispose() { clearWatchers(); clearTimeout(timer); } },
    vscode.workspace.onDidChangeWorkspaceFolders(() => { bind(); refresh(); }),
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration(storageSetting)) { bind(); refresh(); }
      else if (event.affectsConfiguration(columnsSetting)) refresh();
    })
  );
  return refresh;
}

module.exports = { readWorkspaceBoard, watchBoard, configureBoardColumns, configuredSessionsRoot, copySkillSetupPrompt };
