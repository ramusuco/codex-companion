const { test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const { columnsSetting } = require('../src/work-board-data');

test('Column Settings opens the JSON file that owns the setting', async t => {
  const folder = name => ({ name, uri: { fsPath: path.resolve(name) } });
  const one = folder('frontend'), two = folder('backend');
  const foldersWithOverrides = new Set();
  const commands = [], editors = [], pickers = [];
  const keyRange = { start: { line: 8, character: 2 }, end: { line: 8, character: 34 } };
  let shared = {}, pick, symbols = [{ name: columnsSetting, selectionRange: keyRange }];
  const vscode = {
    Uri: { joinPath: (uri, ...parts) => ({ fsPath: path.join(uri.fsPath, ...parts) }) },
    workspace: {
      workspaceFolders: [one],
      getConfiguration: (_section, uri) => ({
        inspect(key) {
          assert.equal(key, columnsSetting);
          return { ...shared, workspaceFolderValue: foldersWithOverrides.has(uri) ? [] : undefined };
        }
      }),
      openTextDocument: async uri => ({ uri })
    },
    window: {
      async showQuickPick(items) { pickers.push(items); return items.find(item => item.label === pick); },
      async showTextDocument(doc, options) { editors.push({ doc, options }); }
    },
    commands: {
      async executeCommand(id, arg) {
        commands.push([id, arg]);
        if (id === 'vscode.executeDocumentSymbolProvider') return symbols;
      }
    }
  };
  const load = Module._load;
  const stub = t.mock.method(Module, '_load', function (id, ...args) {
    return id === 'vscode' ? vscode : load.call(this, id, ...args);
  });
  const { configureBoardColumns } = require('../src/work-board');
  stub.mock.restore();
  const reveal = { revealSetting: { key: columnsSetting } };

  await configureBoardColumns();
  assert.deepEqual(commands.pop(), ['workbench.action.openWorkspaceSettingsFile', reveal]);
  shared = { workspaceValue: [], globalValue: [] };
  await configureBoardColumns();
  assert.deepEqual(commands.pop(), ['workbench.action.openWorkspaceSettingsFile', reveal]);
  shared = { globalValue: [] };
  await configureBoardColumns();
  assert.deepEqual(commands.pop(), ['workbench.action.openSettingsJson', reveal]);
  shared.globalRemoteValue = [];
  await configureBoardColumns();
  assert.deepEqual(commands.pop(), ['workbench.action.openRemoteSettingsFile', reveal]);
  assert.equal(pickers.length, 0);

  shared = {};
  vscode.workspace.workspaceFolders = [];
  await configureBoardColumns();
  assert.deepEqual(commands.pop(), ['workbench.action.openSettingsJson', reveal]);
  vscode.workspace.workspaceFile = { fsPath: 'shop.code-workspace' };
  await configureBoardColumns();
  assert.deepEqual(commands.pop(), ['workbench.action.openWorkspaceSettingsFile', reveal]);

  vscode.workspace.workspaceFolders = [one];
  foldersWithOverrides.add(one.uri);
  await configureBoardColumns();
  const uri = vscode.Uri.joinPath(one.uri, '.vscode', 'settings.json');
  assert.deepEqual(editors.pop(), { doc: { uri }, options: { preview: false, selection: keyRange } });
  assert.deepEqual(commands.pop(), ['vscode.executeDocumentSymbolProvider', uri]);
  assert.equal(pickers.length, 0);

  vscode.workspace.workspaceFolders = [one, two];
  await configureBoardColumns();
  assert.deepEqual(pickers.at(-1).map(item => item.label), ['Workspace Settings', 'frontend']);
  assert.equal(editors.length, 0);
  assert.equal(commands.length, 0);
  pick = 'frontend';
  symbols = undefined;
  await configureBoardColumns();
  assert.deepEqual(editors.pop(), { doc: { uri }, options: { preview: false, selection: undefined } });
  pick = 'Workspace Settings';
  await configureBoardColumns();
  assert.deepEqual(commands.pop(), ['workbench.action.openWorkspaceSettingsFile', reveal]);
});
