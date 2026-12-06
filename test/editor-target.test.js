const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createRightmostOpener } = require('../src/editor-target');

function simulateOpens(groups, active = 0) {
  return createRightmostOpener(() => groups.some(group => group.length > 0), async command => {
    if (command === 'workbench.action.focusLastEditorGroup') active = groups.length - 1;
    else {
      assert.equal(command, 'workbench.action.newGroupRight');
      groups.splice(++active, 0, []);
    }
  }, async route => { groups[active].push(route); });
}

test('rapid clicks from an empty window open in place first and then split', async () => {
  const groups = [[]];
  const open = simulateOpens(groups);
  await Promise.all([open('first'), open('second')]);
  assert.deepEqual(groups, [['first'], ['second']]);
});

test('an empty active group still splits on the far right when another group has a tab', async () => {
  const groups = [[], ['file']];
  await simulateOpens(groups)('conversation');
  assert.deepEqual(groups, [[], ['file'], ['conversation']]);
});

test('rapid clicks on an open conversation each append a group, starting from the far right', async () => {
  const groups = [['file'], ['conversation']];
  const open = simulateOpens(groups);
  await Promise.all([open('conversation'), open('conversation')]);
  assert.deepEqual(groups, [['file'], ['conversation'], ['conversation'], ['conversation']]);
});

test('a failed split does not block the next open', async () => {
  let fail = true;
  const opened = [];
  const open = createRightmostOpener(() => true, async () => {
    if (fail) { fail = false; throw new Error('split failed'); }
  }, route => opened.push(route));
  await assert.rejects(open('first'), /split failed/);
  await open('second');
  assert.deepEqual(opened, ['second']);
});
