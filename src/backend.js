const { spawn } = require('node:child_process');
const readline = require('node:readline');
const path = require('node:path');
const { readSessions } = require('./sessions');

// Each short-lived connection performs metadata operations only; never starts a turn.
async function withServer(executable, home, action) {
  const child = spawn(executable, ['app-server'], {
    env: { ...process.env, CODEX_HOME: home },
    windowsHide: true, stdio: ['pipe', 'pipe', 'pipe']
  });
  const pending = new Map();
  let nextId = 0;
  let failure;
  const fail = error => {
    failure = error;
    for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(error); }
    pending.clear();
  };
  child.on('error', fail);
  child.on('exit', () => fail(new Error('The Codex management process exited.')));
  child.stdin.on('error', fail);
  child.stderr.resume();
  const lines = readline.createInterface({ input: child.stdout });
  const send = message => child.stdin.write(JSON.stringify(message) + '\n');
  lines.on('line', line => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (message.method) {
      if (message.id !== undefined) send({ id: message.id, error: { code: -32601, message: 'Unsupported client request' } });
      return;
    }
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(message.error.message));
    else entry.resolve(message.result);
  });
  const request = (method, params) => new Promise((resolve, reject) => {
    if (failure) { reject(failure); return; }
    const id = nextId++;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Codex ${method} timed out. Refresh to check the current state.`));
    }, 20000);
    pending.set(id, { resolve, reject, timer });
    send({ id, method, params });
  });
  try {
    await request('initialize', { clientInfo: { name: 'codex_companion', version: require('../package.json').version } });
    send({ method: 'initialized', params: {} });
    return await action(request);
  } finally {
    lines.close();
    child.stdin.end();
    child.kill();
    fail(new Error('Connection closed'));
  }
}

async function listSessions(request, limit, archived = false) {
  const rows = [];
  let cursor = null;
  do {
    const result = await request('thread/list', {
      limit: Math.min(100, limit - rows.length), cursor,
      archived, sortKey: 'updated_at', sourceKinds: [], modelProviders: []
    });
    rows.push(...result.data.map(row => ({
      id: row.id, name: row.name, title: row.name || row.preview || 'Untitled conversation',
      time: row.updatedAt * 1000, rolloutPath: row.path
    })));
    cursor = result.nextCursor;
  } while (cursor && rows.length < limit);
  return rows;
}

async function createNamedSession(request, cwd, name) {
  const { thread } = await request('thread/start', { cwd, ephemeral: false });
  try {
    await request('thread/name/set', { threadId: thread.id, name });
  } catch (error) {
    throw new Error(`Created conversation ${thread.id}, but could not confirm its name: ${error.message}`, { cause: error });
  }
  return thread.id;
}

async function readConversationNames(ids, connect, indexFile) {
  const names = new Map();
  if (!ids.length) return names;
  const missing = new Set(ids);
  try {
    await connect(async request => {
      // Read metadata only, over one connection even when several workspaces share a thread.
      for (let start = 0; start < ids.length; start += 16) {
        await Promise.allSettled(ids.slice(start, start + 16).map(async id => {
          const { thread } = await request('thread/read', { threadId: id, includeTurns: false });
          if (thread.id.toLowerCase() !== id) return;
          missing.delete(id);
          if (thread.name) names.set(id, thread.name);
        }));
      }
    });
  } catch { /* The Codex name index is also available when the local server is offline. */ }
  if (missing.size) {
    const indexed = await readSessions(indexFile, Infinity).catch(() => []);
    for (const row of indexed) {
      const id = row.id.toLowerCase();
      if (missing.has(id) && row.name) names.set(id, row.name);
    }
  }
  return names;
}

async function listActiveSessions(request, home, limit, log = () => {}) {
  const rows = await listSessions(request, limit);
  const listed = new Set(rows.map(row => row.id));
  const cutoff = rows.length >= limit ? rows[rows.length - 1].time : 0;
  // Codex indexes names immediately, but omits empty threads from thread/list.
  let indexed;
  try {
    indexed = await readSessions(path.join(home, 'session_index.jsonl'), Infinity);
  } catch (error) {
    log(`Could not read named conversations: ${error.message}`);
    return rows;
  }
  for (const entry of indexed) {
    if (entry.time < cutoff || rows.length - listed.size >= limit) break;
    if (listed.has(entry.id)) continue;
    let thread;
    try {
      ({ thread } = await request('thread/read', { threadId: entry.id }));
    } catch (error) {
      // Old index entries can outlive their rollouts.
      if (/not found|no rollout found/i.test(error.message)) continue;
      log(`Could not check named conversation ${entry.id}: ${error.message}`);
      break;
    }
    if (thread.preview || !thread.path || path.basename(path.dirname(thread.path)) === 'archived_sessions') continue;
    const name = thread.name || entry.title;
    rows.push({ ...entry, name, title: name, rolloutPath: thread.path });
  }
  return rows.sort((a, b) => b.time - a.time).slice(0, limit);
}

module.exports = { withServer, listSessions, createNamedSession, listActiveSessions, readConversationNames };
