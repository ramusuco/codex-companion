const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRightmostOpener } = require('../src/editor-target');

test('rapid clicks on an open conversation each append a group, starting from the far right', async () => {
  const groups = [['file'], ['conversation']];
  let active = 0;
  const open = createRightmostOpener(async command => {
    if (command === 'workbench.action.focusLastEditorGroup') active = groups.length - 1;
    else {
      assert.equal(command, 'workbench.action.newGroupRight');
      groups.splice(++active, 0, []);
    }
  }, async route => { groups[active].push(route); });
  await Promise.all([open('conversation'), open('conversation')]);
  assert.deepEqual(groups, [['file'], ['conversation'], ['conversation'], ['conversation']]);
});

test('a failed split does not block the next open', async () => {
  let fail = true;
  const opened = [];
  const open = createRightmostOpener(async () => {
    if (fail) { fail = false; throw new Error('split failed'); }
  }, route => opened.push(route));
  await assert.rejects(open('first'), /split failed/);
  await open('second');
  assert.deepEqual(opened, ['second']);
});
