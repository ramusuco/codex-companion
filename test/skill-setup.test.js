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
    assert.match(prompt, language === 'ja'
      ? /手動で使う.*このプロジェクト.*全プロジェクト.*返答を待って/
      : /manual use.*this project.*all projects\. Wait for my answer/);
    assert.match(prompt, language === 'ja' ? /手動なら設定ファイルを変更せず/ : /For manual use, leave configuration untouched/);
    assert.match(notice, /Paste it into a Codex chat/);
  }
  const prompts = require('../src/skill-setup-prompts.json');
  const alternateRoot = '/remote home/Another User/$&/extensions/rmsc.codex-companion-1.2.3';
  const remote = { asAbsolutePath: relative => path.posix.join(alternateRoot, ...relative.split(path.sep)) };
  for (const [language, key] of [...Object.keys(prompts).map(key => [key, key]),
    ['ja-JP', 'ja'], ['es-MX', 'es'], ['pt-BR', 'pt'], ['zh-CN', 'zh-Hans'],
    ['zh-TW', 'zh-Hant'], ['zh-HK', 'zh-Hant'], ['sv-SE', 'en'], ['', 'en']]) {
    vscode.env.language = language;
    await copySkillSetupPrompt(remote);
    const [prompt] = events.splice(0);
    const source = alternateRoot + '/docs/codex-work-board/SKILL.md';
    assert.equal(prompt.split('\n')[1], source);
    assert.equal(prompt, prompts[key].replace('{source}', () => source));
    for (const term of ['skills/codex-work-board/SKILL.md', 'CODEX_HOME/AGENTS.md', '~/.codex/AGENTS.md', '$codex-work-board']) {
      assert.ok(prompt.includes(term), language + ' missing ' + term);
    }
  }
  vscode.env.clipboard.writeText = async () => { throw new Error('Clipboard unavailable'); };
  await assert.rejects(copySkillSetupPrompt(context), /Clipboard unavailable/);
  assert.deepEqual(events, []);
});
