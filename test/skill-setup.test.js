const { test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const fs = require('node:fs/promises');

test('setup copies a localized prompt pointing to the bundled skill before confirming', async t => {
  const events = [];
  const vscode = {
    env: { language: 'en', clipboard: { async writeText(value) { events.push(value); } } },
    window: { showInformationMessage(message) { events.push(message); } }
  };
  const load = Module._load;
  const stub = t.mock.method(Module, '_load', function (id, ...args) {
    return id === 'vscode' ? vscode : load.call(this, id, ...args);
  });
  const { copySkillSetupPrompt } = require('../src/work-board');
  stub.mock.restore();
  const context = { asAbsolutePath: relative => path.resolve(__dirname, '..', relative) };
  for (const language of ['en', 'ja']) {
    vscode.env.language = language;
    await copySkillSetupPrompt(context);
    const [prompt, notice] = events.splice(0);
    const source = prompt.split('\n')[1];
    assert.match(await fs.readFile(source, 'utf8'), /^---\r?\nname: codex-work-board/);
    assert.match(prompt, /skills\/codex-work-board\/SKILL\.md/);
    assert.match(prompt, language === 'ja' ? /上書き前に確認/ : /ask before replacing/);
    assert.match(notice, /Paste it into a Codex chat/);
  }
  vscode.env.clipboard.writeText = async () => { throw new Error('Clipboard unavailable'); };
  await assert.rejects(copySkillSetupPrompt(context), /Clipboard unavailable/);
  assert.deepEqual(events, []);
});
