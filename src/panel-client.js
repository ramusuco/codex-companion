/* Runs inside the isolated VS Code webview. No external resources. */
(() => {
  const vscode = acquireVsCodeApi();
  const list = document.getElementById('sessions');
  const rows = new Map();
  const search = document.getElementById('search');
  const normalize = value => value.normalize('NFKC').toLocaleLowerCase();
  function filterRows() {
    const terms = normalize(search.value).trim().split(/\s+/).filter(Boolean);
    let count = 0;
    for (const row of rows.values()) {
      row.hidden = !terms.every(term => normalize(row.querySelector('.title').textContent).includes(term));
      if (!row.hidden) count++;
    }
    document.getElementById('no-matches').hidden = !rows.size || count > 0;
  }
  search.addEventListener('input', () => { closeActions(); filterRows(); });
  let selectedId;
  const icons = {
    'sync~spin': ['responding', ''],
    'pass-filled': ['complete', '✓'],
    'debug-pause': ['paused', 'Ⅱ'],
    history: ['unknown-activity', '◷'],
    question: ['unknown', '?']
  };
  const actionButtons = [
    ['togglePin', 'pin', 'Pin'],
    ['rename', 'edit', 'Rename'],
    ['archivePrompt', 'archive', 'Archive']
  ].map(([action, icon, label]) => `<button data-action="${action}" aria-label="${label}">
    <span class="codicon codicon-${icon}" aria-hidden="true"></span>
    <span class="action-label" aria-hidden="true">${label}</span>
  </button>`).join('\n');
  function closeActions() {
    for (const row of rows.values()) {
      row.querySelector('.confirmation').hidden = true;
      row.querySelector('[data-action="menu"]').setAttribute('aria-expanded', 'false');
    }
  }
  function focusActions(row) {
    if (!row) return;
    const menu = row.querySelector('[data-action="menu"]');
    (menu.offsetWidth ? menu : row.querySelector('[data-action="archivePrompt"]')).focus();
  }
  function makeRow(id) {
    const row = document.createElement('div');
    row.className = 'session';
    row.dataset.id = id;
    row.innerHTML = `<div class="session-main">
      <button class="open" data-action="open">
        <span class="state" aria-hidden="true"></span><span class="title"></span>
        <span class="pin codicon codicon-pinned" aria-hidden="true" hidden></span><span class="context"></span>
      </button>
      <button class="action-toggle" data-action="menu" aria-label="Conversation actions" aria-expanded="false">
        <span class="codicon codicon-ellipsis" aria-hidden="true"></span>
      </button>
      <div class="actions">${actionButtons}</div>
      </div>
      <div class="confirmation" hidden><span>Archive?</span><button class="confirm" data-action="archive">Confirm</button><button data-action="cancel">Cancel</button></div>`;
    for (const label of row.querySelectorAll('.action-label')) label.parentElement.title = label.textContent;
    return row;
  }
  window.addEventListener('message', event => {
    const data = event.data;
    if (data?.type === 'focusSearch') {
      search.focus(); search.select();
      vscode.postMessage({ action: 'searchFocused' });
      return;
    }
    if (data?.type !== 'update') return;
    const allowance = document.getElementById('allowance');
    // Only trusted, escaped HTML produced by the extension host enters this slot.
    if (allowance.innerHTML !== data.allowance) allowance.innerHTML = data.allowance;
    const ids = new Set(data.sessions.map(session => session.id));
    for (const [id, row] of rows) {
      if (!ids.has(id)) { row.remove(); rows.delete(id); }
    }
    data.sessions.forEach((session, index) => {
      let row = rows.get(session.id);
      if (!row) { row = makeRow(session.id); rows.set(session.id, row); }
      row.querySelector('.title').textContent = session.title;
      row.querySelector('.context').textContent = session.description;
      row.querySelector('.pin').hidden = !session.pinned;
      const pin = row.querySelector('[data-action="togglePin"]');
      pin.title = session.pinned ? 'Unpin' : 'Pin';
      pin.setAttribute('aria-label', pin.title);
      pin.querySelector('.action-label').textContent = pin.title;
      pin.classList.toggle('is-pinned', session.pinned);
      row.querySelector('.open').setAttribute('aria-label',
        `${session.pinned ? 'Pinned, ' : ''}${session.title}, ${session.stateLabel}, ${session.description}`);
      row.querySelector('[data-action="menu"]').setAttribute('aria-label', `Actions for ${session.title}`);
      const [kind, glyph] = icons[session.icon] || icons.question;
      const icon = row.querySelector('.state');
      icon.className = `state ${kind}`;
      icon.textContent = glyph;
      row.classList.toggle('selected', session.id === selectedId);
      if (list.children[index] !== row) list.insertBefore(row, list.children[index] || null);
    });
    document.getElementById('empty').hidden = data.sessions.length !== 0;
    filterRows();
  });
  document.addEventListener('click', event => {
    const button = event.target.closest('button[data-action]');
    if (!button || button.disabled) { closeActions(); return; }
    const action = button.dataset.action;
    const row = button.closest('.session');
    if (action === 'menu') {
      const opening = button.getAttribute('aria-expanded') === 'false';
      closeActions();
      button.setAttribute('aria-expanded', String(opening));
      return;
    }
    closeActions();
    if (action === 'archivePrompt') {
      row.querySelector('.confirmation').hidden = false;
      row.querySelector('[data-action="archive"]').focus();
      return;
    }
    if (action === 'cancel') { focusActions(row); return; }
    if (action === 'open') {
      selectedId = row.dataset.id;
      for (const [id, item] of rows) item.classList.toggle('selected', id === selectedId);
    }
    if (row && action !== 'open' && !button.offsetWidth) focusActions(row);
    vscode.postMessage({ action, id: row?.dataset.id });
  });
  document.addEventListener('keydown', event => {
    if (document.activeElement === search) {
      if (event.key === 'Escape') { search.value = ''; filterRows(); }
      if (event.key === 'Enter') {
        const row = [...list.children].find(row => !row.hidden);
        if (row) vscode.postMessage({ action: 'open', id: row.dataset.id });
      }
      return;
    }
    if (event.key === 'Escape') {
      const focused = document.activeElement;
      closeActions();
      if (!focused.offsetWidth) focusActions(focused.closest('.session'));
    }
  });
  vscode.postMessage({ action: 'ready' });
})();
