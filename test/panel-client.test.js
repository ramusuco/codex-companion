const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const script = fs.readFileSync(path.join(__dirname, '../src/panel-client.js'), 'utf8');

function setup(savedState) {
  const events = {}, sent = [], nodes = {};
  const element = () => ({
    hidden: false, offsetWidth: 24, dataset: {}, children: [], attributes: {}, classList: { toggle() {} },
    value: '', select() {}, addEventListener(type, fn) { this[type] = fn; }, focus() { this.focused = true; },
    setAttribute(name, value) { this.attributes[name] = value; },
    getAttribute(name) { return this.attributes[name]; },
    querySelectorAll() { return []; }, querySelector(selector) { return this.parts[selector]; },
    parts: {}
  });
  nodes.sessions = element();
  nodes.sessions.insertBefore = row => nodes.sessions.children.push(row);
  nodes.allowance = element();
  nodes.empty = element();
  nodes.search = element();
  nodes['no-matches'] = element();
  for (const id of ['chats-tab', 'board-tab', 'chats-page', 'board-page', 'column-settings']) nodes[id] = element();
  const document = {
    getElementById: id => nodes[id],
    addEventListener: (type, fn) => { events[type] = fn; },
    createElement() {
      const row = element();
      for (const selector of ['.actions', '.confirmation', '.title', '.context', '.open', '.state', '.pin', '[data-action="togglePin"]',
        '[data-action="menu"]', '[data-action="archive"]']) row.parts[selector] = element();
      row.parts['.confirmation'].hidden = true;
      row.parts['[data-action="menu"]'].setAttribute('aria-expanded', 'false');
      row.parts['[data-action="togglePin"]'].parts['.action-label'] = element();
      row.closest = () => row;
      return row;
    }
  };
  vm.runInNewContext(script, {
    acquireVsCodeApi: () => ({
      postMessage: value => sent.push(JSON.parse(JSON.stringify(value))),
      getState: () => savedState, setState: state => { savedState = state; }
    }),
    document, window: { addEventListener: (type, fn) => { events[type] = fn; } }
  });
  const update = () => events.message({ data: { type: 'update', allowance: '<p>Allowance</p>',
    sessions: [{ id: 'one', title: '<img src=x>', description: '~62% context left',
      stateLabel: 'Responding (estimated)', icon: 'sync~spin' }] } });
  update();
  const row = nodes.sessions.children[0];
  const click = action => {
    const button = row.parts[`[data-action="${action}"]`] || element();
    button.dataset.action = action;
    button.closest = () => row;
    events.click({ target: { closest: () => button } });
  };
  document.activeElement = row;
  return { events, sent, update, row, click, nodes, document, saved: () => savedState };
}

test('archive requires an inline confirm; cancellation and Escape never dispatch archive', () => {
  const { row, click, sent, events } = setup();
  const menu = row.parts['[data-action="menu"]'];
  click('menu');
  assert.equal(menu.getAttribute('aria-expanded'), 'true');
  click('archivePrompt');
  assert.equal(menu.getAttribute('aria-expanded'), 'false');
  assert.equal(row.parts['.confirmation'].hidden, false);
  assert.equal(row.parts['[data-action="archive"]'].focused, true);
  assert.deepEqual(sent, [{ action: 'ready', tab: 'chats' }]);
  click('cancel');
  assert.equal(row.parts['.confirmation'].hidden, true);
  click('archivePrompt');
  events.keydown({ key: 'Escape' });
  assert.equal(row.parts['.confirmation'].hidden, true);
  assert.equal(sent.length, 1);
  click('archivePrompt');
  click('archive');
  assert.deepEqual(sent[1], { action: 'archive', id: 'one' });
  assert.equal(row.parts['.confirmation'].hidden, true);
});

test('refresh preserves row and pending confirmation; titles are assigned as text', () => {
  const { row, click, update } = setup();
  click('archivePrompt');
  update();
  assert.equal(row.parts['.confirmation'].hidden, false);
  assert.equal(row.parts['.title'].textContent, '<img src=x>');
  assert.equal(row.parts['.state'].className, 'state responding');
  assert.equal(row.parts['.context'].textContent, '~62% context left');
});


test('inline search handles normalization, refresh, Enter and Escape', () => {
 const {nodes, document, row, update, events, sent} = setup();
 document.activeElement = nodes.search;
 nodes.search.value = '\uFF29\uFF2D\uFF27'; nodes.search.input();
 assert.equal(row.hidden, false);
 events.keydown({key:'Enter'});
 assert.deepEqual(sent.at(-1), {action:'open',id:'one'});
 nodes.search.value='missing'; nodes.search.input(); update();
 assert.equal(row.hidden,true);
 assert.equal(nodes['no-matches'].hidden,false);
 events.keydown({key:'Escape'});
 assert.equal(row.hidden,false);
 assert.equal(nodes.search.value,'');
});

test('pin action targets its conversation', () => {
 const {click, sent} = setup();
 click('togglePin');
 assert.deepEqual(sent.at(-1), {action:'togglePin',id:'one'});
});

test('conversation rows open the existing chat without work-board actions', () => {
  const { click, row, sent } = setup();
  assert.doesNotMatch(row.innerHTML, /data-action="(?:promote|resumeConversation)"/);
  click('open');
  assert.deepEqual(sent.at(-1), { action: 'open', id: 'one' });
});

test('switching tabs preserves the conversation list and search, including a search command from the board', () => {
  const { nodes, events, row, sent, saved, update } = setup();
  nodes.search.value = 'img';
  nodes.search.input();
  nodes['board-tab'].click();
  assert.equal(nodes['chats-page'].hidden, true);
  assert.equal(nodes['board-page'].hidden, false);
  assert.equal(nodes['board-tab'].getAttribute('aria-selected'), 'true');
  assert.equal(saved().tab, 'board');
  assert.deepEqual(sent.at(-1), { action: 'selectTab', tab: 'board' });
  events.message({ data: { type: 'board', html: '<p>Task</p>' } });
  update();
  assert.equal(nodes['board-page'].innerHTML, '<p>Task</p>');
  assert.equal(nodes['board-page'].hidden, false);
  events.message({ data: { type: 'focusSearch' } });
  assert.equal(nodes['chats-page'].hidden, false);
  assert.equal(nodes.search.focused, true);
  assert.equal(nodes.search.value, 'img');
  assert.equal(nodes.sessions.children[0], row);
  assert.deepEqual(sent.slice(-2), [{ action: 'selectTab', tab: 'chats' }, { action: 'searchFocused' }]);
});

test('Column Settings stays available through board updates and opens from the restored tab', () => {
  const { nodes, events, sent } = setup({ tab: 'board' });
  const button = nodes['column-settings'];
  assert.equal(button.hidden, false);
  events.message({ data: { type: 'board', html: '<p>No work recorded yet.</p>' } });
  button.dataset.action = 'configureBoardColumns';
  button.closest = () => null;
  events.click({ target: { closest: () => button } });
  assert.deepEqual(sent.at(-1), { action: 'configureBoardColumns' });
  nodes['chats-tab'].click();
  assert.equal(button.hidden, true);
  nodes['board-tab'].click();
  assert.equal(button.hidden, false);
});

test('the selected tab is restored and keyboard navigation moves selection and focus together', () => {
  const { nodes, sent, saved } = setup({ tab: 'board' });
  assert.deepEqual(sent[0], { action: 'ready', tab: 'board' });
  assert.equal(nodes['board-page'].hidden, false);
  nodes['board-tab'].keydown({ key: 'ArrowLeft', preventDefault() {} });
  assert.equal(nodes['chats-tab'].tabIndex, 0);
  assert.equal(nodes['chats-tab'].focused, true);
  assert.equal(nodes['board-tab'].tabIndex, -1);
  assert.equal(saved().tab, 'chats');
});
