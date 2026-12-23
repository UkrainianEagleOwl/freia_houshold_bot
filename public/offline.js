// Offline mode: keeps the last copy of lists and tasks on this phone, and queues changes
// (tick, add, edit, delete shopping items; task status; cooked dishes) until the network is back.
// Stored only in this Telegram app's local storage, per Telegram account; no photos, comments or tokens.

const tgUser = () => { try { return window.Telegram?.WebApp?.initDataUnsafe?.user?.id || "anon"; } catch { return "anon"; } };
const CACHE_KEY = () => `ourhome.cache.v1.${tgUser()}`;
const QUEUE_KEY = () => `ourhome.queue.v1.${tgUser()}`;
const TIMEOUT_MS = 8000;

const CACHEABLE = [/^\/api\/me$/, /^\/api\/areas$/, /^\/api\/shopping\/lists$/, /^\/api\/shopping\?list=\d+$/, /^\/api\/tasks\?scope=[\w-]+$/, /^\/api\/ideas$/, /^\/api\/shopping\/history$/];
const QUEUEABLE = [["POST", /^\/api\/shopping$/], ["PATCH", /^\/api\/shopping\/-?\d+$/], ["DELETE", /^\/api\/shopping\/-?\d+$/],
  ["PATCH", /^\/api\/tasks\/\d+$/], ["PATCH", /^\/api\/ideas\/\d+$/]];

const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const save = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch {} };

let cache = load(CACHE_KEY(), {});
let queue = load(QUEUE_KEY(), []);
const idMap = new Map(); // temporary id of an item added offline -> real id after sync
let offline = false, syncing = false, onStatus = () => {}, onSynced = () => {};

const status = () => onStatus({ offline, pending: queue.length, syncing });
const saveCache = () => save(CACHE_KEY(), cache);
const saveQueue = () => { save(QUEUE_KEY(), queue); status(); };

export class OfflineError extends Error {}

/** fetch with a time limit; a hang in a bad supermarket network counts as offline. */
async function send(method, path, headers, payload) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    return await fetch(path, { method, headers, body: payload, signal: ctl.signal });
  } catch {
    throw new OfflineError("offline");
  } finally { clearTimeout(timer); }
}

// ---------- local (optimistic) changes ----------
const listKeys = () => Object.keys(cache).filter((k) => k.startsWith("/api/shopping?list="));
function findItem(id) {
  for (const k of listKeys()) { const i = cache[k].findIndex((x) => x.id === id); if (i >= 0) return [k, i]; }
  return [null, -1];
}
function bumpCount(listId, delta) {
  const lists = cache["/api/shopping/lists"];
  const l = lists?.find((x) => x.id === listId);
  if (l) l.open_count = Math.max(0, (l.open_count || 0) + delta);
}
function applyLocal(method, path, body, meId) {
  let m;
  if (method === "POST" && path === "/api/shopping") {
    const listId = body.list_id ?? cache["/api/shopping/lists"]?.[0]?.id;
    const item = { id: -Date.now(), list_id: listId, name: String(body.name || "").trim(), qty: body.qty || "", done: 0, has_photo: 0, added_by: meId, created_at: Date.now(), pending: true };
    const key = `/api/shopping?list=${listId}`;
    cache[key] = [item, ...(cache[key] || [])];
    bumpCount(listId, 1);
    return item;
  }
  if ((m = path.match(/^\/api\/shopping\/(-?\d+)$/))) {
    const id = Number(m[1]);
    const [k, i] = findItem(id);
    if (k) {
      const item = cache[k][i];
      if (method === "DELETE") { cache[k].splice(i, 1); if (!item.done) bumpCount(item.list_id, -1); }
      else {
        const wasOpen = !item.done;
        if (body.done !== undefined) item.done = body.done ? 1 : 0;
        if (body.name !== undefined) item.name = body.name;
        if (body.qty !== undefined) item.qty = body.qty;
        if (wasOpen !== !item.done) bumpCount(item.list_id, item.done ? -1 : 1);
        if (body.list_id !== undefined && body.list_id !== item.list_id) {
          cache[k].splice(i, 1);
          if (!item.done) { bumpCount(item.list_id, -1); bumpCount(body.list_id, 1); }
          item.list_id = body.list_id;
          const nk = `/api/shopping?list=${body.list_id}`;
          cache[nk] = [item, ...(cache[nk] || [])];
        }
      }
    }
    return { ok: true, offline: true };
  }
  if ((m = path.match(/^\/api\/tasks\/(\d+)$/))) {
    for (const k of Object.keys(cache).filter((x) => x.startsWith("/api/tasks?"))) {
      const t = cache[k].find((x) => x.id === Number(m[1]));
      if (!t) continue;
      if (body.status) t.status = body.status;
      if (body.assignee_id !== undefined) { t.assignee_id = body.assignee_id; }
    }
    return { ok: true, offline: true };
  }
  if ((m = path.match(/^\/api\/ideas\/(\d+)$/))) {
    const it = cache["/api/ideas"]?.find((x) => x.id === Number(m[1]));
    if (it && body.done !== undefined) it.done = body.done ? 1 : 0;
    return { ok: true, offline: true };
  }
  return { ok: true, offline: true };
}

function enqueue(method, path, body) {
  const m = path.match(/^\/api\/shopping\/(-\d+)$/);
  if (m) {
    // An item that was itself added offline: change the queued "add" instead of sending a second request.
    const add = queue.find((q) => q.tempId === Number(m[1]));
    if (add) {
      if (method === "DELETE") queue = queue.filter((q) => q !== add);
      else Object.assign(add.body, body);
      saveQueue();
      return;
    }
  }
  const entry = { method, path, body };
  if (method === "POST" && path === "/api/shopping") entry.tempId = body.__tempId;
  delete body?.__tempId;
  queue.push(entry);
  saveQueue();
}

/** Sends waiting changes in order. Stops at the first network failure; drops changes the server refuses. */
export async function flush(headersFn) {
  if (syncing || !queue.length) return;
  syncing = true; status();
  try {
    while (queue.length) {
      const q = queue[0];
      const res = await send(q.method, q.path, { ...headersFn(), "Content-Type": "application/json" }, q.body ? JSON.stringify(q.body) : undefined);
      if (res.status === 401) break;            // login too old: keep the changes, the next app start sends them
      if (q.tempId && res.ok) { try { const made = await res.json(); idMap.set(q.tempId, made.id); } catch {} }
      queue.shift(); saveQueue();               // done, or refused (e.g. item already deleted by the partner)
    }
    offline = false;
  } catch (e) {
    if (e instanceof OfflineError) offline = true; else throw e;
  } finally {
    syncing = false; status();
  }
  if (!queue.length) onSynced();
}

/** Wraps the app's API call with the cache and the queue. */
export async function call(method, path, body, rawType, headers, meId) {
  path = path.replace(/^\/api\/shopping\/(-\d+)/, (all, id) => (idMap.has(Number(id)) ? `/api/shopping/${idMap.get(Number(id))}` : all));
  const cacheable = method === "GET" && CACHEABLE.some((r) => r.test(path));
  const queueable = !rawType && QUEUEABLE.some(([mm, r]) => mm === method && r.test(path));

  // Keep the order of changes: while older changes wait, new ones wait behind them.
  if (queueable && queue.length) await flush(() => headers).catch(() => {});
  if (queueable && (queue.length || offline)) return queueLocal(method, path, body, meId);

  if (cacheable && queue.length) await flush(() => headers).catch(() => {});
  let res;
  try {
    let payload;
    const hdrs = { ...headers };
    if (rawType) { hdrs["Content-Type"] = rawType; payload = body; }
    else if (body !== undefined) { hdrs["Content-Type"] = "application/json"; payload = JSON.stringify(body); }
    res = await send(method, path, hdrs, payload);
  } catch (e) {
    offline = true; status();
    if (cacheable && cache[path] !== undefined && !queue.length) return structuredClone(cache[path]);
    if (cacheable && cache[path] !== undefined) return structuredClone(cache[path]);
    if (queueable) return queueLocal(method, path, body, meId);
    throw e;
  }
  if (offline) { offline = false; status(); }
  if (!res.ok) {
    let msg = "🙀";
    try { msg = (await res.json()).error || msg; } catch {}
    throw new Error(msg);
  }
  const type = res.headers.get("Content-Type") || "";
  const data = type.includes("application/json") ? await res.json() : await res.blob();
  if (cacheable) { cache[path] = data; saveCache(); }
  return data;
}

function queueLocal(method, path, body, meId) {
  const copy = body ? structuredClone(body) : undefined;
  const result = applyLocal(method, path, copy || {}, meId);
  if (method === "POST" && path === "/api/shopping") copy.__tempId = result.id;
  enqueue(method, path, copy);
  saveCache();
  return result;
}

export function init(headersFn, handlers) {
  onStatus = handlers.onStatus || onStatus;
  onSynced = handlers.onSynced || onSynced;
  const tryFlush = () => flush(headersFn).catch(() => {});
  window.addEventListener("online", tryFlush);
  setInterval(() => { if (queue.length) tryFlush(); }, 15000);
  status();
  tryFlush();
}
export const pendingCount = () => queue.length;
