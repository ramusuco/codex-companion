// VS Code's last group is the last leaf in layout order, on the right edge.
// Keep focus, split and open together when several rows are clicked quickly.
function createRightmostOpener(execute, open) {
  let pending = Promise.resolve();
  return route => {
    const next = pending.then(async () => {
      await execute('workbench.action.focusLastEditorGroup');
      await execute('workbench.action.newGroupRight');
      await open(route);
    });
    pending = next.catch(() => {});
    return next;
  };
}

module.exports = { createRightmostOpener };
