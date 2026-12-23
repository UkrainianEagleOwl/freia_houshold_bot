import type { Env, User } from "./env";
import { authenticate, allowedIds, withShownName } from "./auth";
import { encrypt, decrypt } from "./crypto";
import { json, error, HttpError, readJson, str, SECURITY_HEADERS } from "./http";
import { handleWebhook, notify, testNotify, sendProposal, answerProposal, ANSWERS, type Answer } from "./telegram";
import * as todoist from "./todoist";
import { parseIcs } from "./ical";
import { LANGS, asLang, trError } from "./i18n";
import { AREA_COLORS, parsePriority, parseLabels, parseRepeat, parseRemind, parseToday, nextDue, daysBetween } from "./org";

const STATUSES = ["todo", "doing", "later", "done"] as const;
const MOVES = ["rock", "paper", "scissors"];
const BEATS: Record<string, string> = { rock: "scissors", scissors: "paper", paper: "rock" };
const EMOJIS = ["❤️", "👍", "😂", "🙏", "🔥", "😺", "🎉", "😴"];
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const PHOTO_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic" };

type Ctx = { req: Request; env: Env; me: User; url: URL; params: string[]; waitUntil: (p: Promise<unknown>) => void };
type Handler = (c: Ctx) => Promise<Response>;
const routes: { method: string; pattern: RegExp; handler: Handler }[] = [];
const route = (method: string, path: string, handler: Handler) =>
  routes.push({ method, pattern: new RegExp("^" + path.replace(/:id/g, "(\\d+)") + "$"), handler });

const now = () => Date.now();
function dateOrNull(v: unknown): string | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new HttpError(400, "Date must look like 2026-12-31");
  return v;
}
async function partnerOf(env: Env, me: User): Promise<User | null> {
  const otherId = allowedIds(env).find((id) => id !== me.tg_id);
  if (!otherId) return null;
  return withShownName(await env.DB.prepare("SELECT * FROM users WHERE tg_id = ?").bind(otherId).first<User>());
}
async function assigneeOrNull(env: Env, v: unknown): Promise<number | null> {
  if (v === undefined || v === null || v === "") return null;
  const id = Number(v);
  if (!allowedIds(env).includes(id)) throw new HttpError(400, "Unknown person");
  return id;
}
async function getTask(env: Env, id: number) {
  const t = await env.DB.prepare("SELECT * FROM tasks WHERE id = ?").bind(id).first<any>();
  if (!t) throw new HttpError(404, "Task not found");
  return t;
}
const appUrl = (c: Ctx) => `${c.url.origin}/`;

// ---------- me ----------
route("GET", "/api/me", async ({ env, me }) => {
  const partner = await partnerOf(env, me);
  const todoistRow = await env.DB.prepare("SELECT 1 FROM integrations WHERE user_id = ? AND kind = 'todoist'").bind(me.tg_id).first();
  const icalRow = await env.DB.prepare("SELECT 1 FROM integrations WHERE user_id = ? AND kind = 'ical'").bind(me.tg_id).first();
  return json({
    me: { id: me.tg_id, name: me.first_name, custom_name: !!me.display_name, lang: asLang(me.lang), can_notify: !!me.can_notify,
      // Default: the first allowed person calls the partner tab "Кохана", the second "Коханий".
      partner_word: (me as any).partner_word ?? (allowedIds(env)[0] === me.tg_id ? "f" : "m") },
    partner: partner
      ? { id: partner.tg_id, name: partner.first_name }
      : { id: allowedIds(env).find((id) => id !== me.tg_id) ?? null, name: "💞" },
    todoist_connected: !!todoistRow,
    calendar_connected: !!icalRow,
    emojis: EMOJIS,
  });
});

route("PATCH", "/api/me", async ({ req, env, me }) => {
  const body = await readJson(req);
  if (body.lang !== undefined) {
    const lang = str(body.lang, "lang", 5);
    if (!LANGS.includes(lang as any)) throw new HttpError(400, "Unknown language");
    await env.DB.prepare("UPDATE users SET lang = ? WHERE tg_id = ?").bind(lang, me.tg_id).run();
  }
  if (body.name !== undefined) {
    // Empty name = back to the Telegram name.
    const name = str(body.name, "name", 40, false).trim();
    await env.DB.prepare("UPDATE users SET display_name = ? WHERE tg_id = ?").bind(name || null, me.tg_id).run();
  }
  // Set after the person allowed messages in the app (Telegram's requestWriteAccess).
  if (body.can_notify === true) await env.DB.prepare("UPDATE users SET can_notify = 1 WHERE tg_id = ?").bind(me.tg_id).run();
  if (body.partner_word !== undefined) {
    if (!["f", "m", "name"].includes(body.partner_word as string)) throw new HttpError(400, "Unknown option");
    await env.DB.prepare("UPDATE users SET partner_word = ? WHERE tg_id = ?").bind(body.partner_word, me.tg_id).run();
  }
  return json({ ok: true });
});

route("POST", "/api/me/test-notify", async (c) => {
  const err = await testNotify(c.env, appUrl(c), c.me);
  if (!err) await c.env.DB.prepare("UPDATE users SET can_notify = 1 WHERE tg_id = ?").bind(c.me.tg_id).run();
  return json({ ok: !err, error: err });
});

// ---------- tasks ----------
const TASK_SELECT = `SELECT t.*,
       (SELECT COUNT(*) FROM comments c WHERE c.task_id = t.id) AS comment_count,
       (SELECT json_group_array(json_object('emoji', r.emoji, 'user_id', r.user_id)) FROM reactions r WHERE r.task_id = t.id) AS reactions,
       (SELECT json_group_array(m.user_id) FROM rps_moves m WHERE m.task_id = t.id) AS rps_moved,
       (SELECT COUNT(*) FROM checklist_items k WHERE k.task_id = t.id) AS checklist_total,
       (SELECT COUNT(*) FROM checklist_items k WHERE k.task_id = t.id AND k.done = 1) AS checklist_done,
       (SELECT COUNT(*) FROM shopping_items s WHERE s.list_id = t.shop_list_id AND s.done = 0) AS shop_open
     FROM tasks t`;
const shapeTask = (t: any) => ({
  ...t,
  reactions: JSON.parse(t.reactions || "[]"),
  rps_moved: JSON.parse(t.rps_moved || "[]"),
  labels: JSON.parse(t.labels || "[]"),
});

route("GET", "/api/tasks", async ({ env, url }) => {
  const scope = url.searchParams.get("scope") ?? "all";
  let where = "1=1";
  const binds: unknown[] = [];
  // "home" shows every task of the household (shared and personal); the person tabs filter.
  if (scope === "home") where = "1=1";
  else if (/^\d+$/.test(scope)) { where = "t.assignee_id = ?"; binds.push(Number(scope)); }
  const { results } = await env.DB.prepare(
    `${TASK_SELECT} WHERE ${where}
     ORDER BY CASE t.status WHEN 'doing' THEN 0 WHEN 'todo' THEN 1 WHEN 'later' THEN 2 ELSE 3 END,
              t.due_date IS NULL, t.due_date, t.position, t.priority, t.updated_at DESC
     LIMIT 1000`
  ).bind(...binds).all<any>();
  return json(results.map(shapeTask));
});

// Drag and drop: the ids of one date group in their new order.
route("POST", "/api/tasks/reorder", async ({ req, env }) => {
  const body = await readJson(req);
  const ids = Array.isArray(body.ids) ? body.ids.map(Number).filter((n: number) => Number.isSafeInteger(n) && n > 0).slice(0, 200) : [];
  if (ids.length) await env.DB.batch(ids.map((id: number, i: number) => env.DB.prepare("UPDATE tasks SET position = ? WHERE id = ?").bind(i + 1, id)));
  return json({ ok: true });
});

route("GET", "/api/tasks/:id", async ({ env, params }) => {
  const t = await env.DB.prepare(`${TASK_SELECT} WHERE t.id = ?`).bind(Number(params[0])).first<any>();
  if (!t) throw new HttpError(404, "Task not found");
  return json(shapeTask(t));
});

async function areaOrNull(env: Env, v: unknown): Promise<number | null> {
  if (v === undefined || v === null || v === "") return null;
  const id = Number(v);
  const a = await env.DB.prepare("SELECT id FROM areas WHERE id = ?").bind(id).first();
  if (!a) throw new HttpError(400, "Area not found");
  return id;
}

async function shopListOrNull(env: Env, v: unknown): Promise<number | null> {
  if (v === undefined || v === null || v === "") return null;
  const id = Number(v);
  const l = await env.DB.prepare("SELECT id FROM shopping_lists WHERE id = ?").bind(id).first();
  if (!l) throw new HttpError(400, "List not found");
  return id;
}

route("POST", "/api/tasks", async (c) => {
  const { req, env, me } = c;
  const body = await readJson(req);
  const title = str(body.title, "title", 200);
  const notes = str(body.notes, "notes", 2000, false);
  const assignee = await assigneeOrNull(env, body.assignee_id);
  const due = dateOrNull(body.due_date);
  const area = await areaOrNull(env, body.area_id);
  const priority = body.priority === undefined ? 4 : parsePriority(body.priority);
  const labels = parseLabels(body.labels);
  const repeat = parseRepeat(body.repeat_rule);
  const remind = parseRemind(body.remind_at);
  const shopList = await shopListOrNull(env, body.shop_list_id);
  const t = now();
  const row = await env.DB.prepare(
    `INSERT INTO tasks (title, notes, assignee_id, created_by, due_date, area_id, priority, labels, repeat_rule, remind_at, shop_list_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`
  ).bind(title, notes, assignee, me.tg_id, due, area, priority, labels, repeat, remind, shopList, t, t).first<any>();
  if (Array.isArray(body.checklist)) {
    const items = body.checklist.filter((x: unknown) => typeof x === "string" && x.trim()).slice(0, 50);
    if (items.length) await env.DB.batch(items.map((text: string, i: number) =>
      env.DB.prepare("INSERT INTO checklist_items (task_id, text, position, created_at) VALUES (?, ?, ?, ?)")
        .bind(row.id, text.trim().slice(0, 200), i, t)));
  }
  if (assignee && assignee !== me.tg_id) {
    const partner = await partnerOf(env, me);
    c.waitUntil(notify(env, appUrl(c), partner, "newTask", { name: me.first_name }, { id: row.id, title, due_date: due }));
  }
  return json(shapeTask(row), 201);
});

route("PATCH", "/api/tasks/:id", async (c) => {
  const { req, env, me, params } = c;
  const task = await getTask(env, Number(params[0]));
  const body = await readJson(req);
  const has = (k: string) => body[k] !== undefined;
  const title = has("title") ? str(body.title, "title", 200) : task.title;
  const notes = has("notes") ? str(body.notes, "notes", 2000, false) : task.notes;
  const assignee = has("assignee_id") ? await assigneeOrNull(env, body.assignee_id) : task.assignee_id;
  let due: string | null = has("due_date") ? dateOrNull(body.due_date) : task.due_date;
  const area = has("area_id") ? await areaOrNull(env, body.area_id) : task.area_id;
  const priority = has("priority") ? parsePriority(body.priority) : task.priority;
  const labels = has("labels") ? parseLabels(body.labels) : task.labels;
  const repeat = has("repeat_rule") ? parseRepeat(body.repeat_rule) : task.repeat_rule;
  let remind: number | null = has("remind_at") ? parseRemind(body.remind_at) : task.remind_at;
  let reminded = has("remind_at") ? 0 : task.reminded;
  const shopList = has("shop_list_id") ? await shopListOrNull(env, body.shop_list_id) : task.shop_list_id;
  let status = task.status;
  if (has("status")) {
    if (!STATUSES.includes(body.status as any)) throw new HttpError(400, "Unknown status");
    status = body.status;
  }

  // Finishing a repeating task schedules the next round instead (like Todoist).
  let repeatedTo: string | null = null;
  const extra: D1PreparedStatement[] = [];
  if (status === "done" && task.status !== "done" && repeat) {
    const today = parseToday(body.today);
    const next = nextDue(due, repeat, today);
    if (remind && due) remind += daysBetween(due, next) * 86400000;
    else if (remind) remind = null;
    due = next; repeatedTo = next; status = "todo"; reminded = 0;
    extra.push(env.DB.prepare("UPDATE checklist_items SET done = 0 WHERE task_id = ?").bind(task.id));
  }

  const row = await env.DB.prepare(
    `UPDATE tasks SET title = ?, notes = ?, assignee_id = ?, due_date = ?, status = ?, area_id = ?, priority = ?, labels = ?,
       repeat_rule = ?, remind_at = ?, reminded = ?, shop_list_id = ?, updated_at = ? WHERE id = ? RETURNING *`
  ).bind(title, notes, assignee, due, status, area, priority, labels, repeat, remind, reminded, shopList, now(), task.id).first<any>();
  if (extra.length) await env.DB.batch(extra);

  const partner = await partnerOf(env, me);
  if (partner && assignee === partner.tg_id && task.assignee_id !== partner.tg_id) {
    c.waitUntil(notify(env, appUrl(c), partner, "newTask", { name: me.first_name }, { id: task.id, title, due_date: due }));
  } else if (partner && (status === "done" || repeatedTo) && task.status !== "done" && task.created_by === partner.tg_id) {
    c.waitUntil(notify(env, appUrl(c), partner, "done", { name: me.first_name }, { id: task.id, title }));
  }
  return json({ ...shapeTask(row), repeated_to: repeatedTo });
});

route("DELETE", "/api/tasks/:id", async ({ env, params }) => {
  const id = Number(params[0]);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM comments WHERE task_id = ?").bind(id),
    env.DB.prepare("DELETE FROM reactions WHERE task_id = ?").bind(id),
    env.DB.prepare("DELETE FROM rps_moves WHERE task_id = ?").bind(id),
    env.DB.prepare("DELETE FROM checklist_items WHERE task_id = ?").bind(id),
    env.DB.prepare("DELETE FROM tasks WHERE id = ?").bind(id),
  ]);
  return json({ ok: true });
});

// ---------- checklist inside a task ----------
route("GET", "/api/tasks/:id/checklist", async ({ env, params }) => {
  const { results } = await env.DB.prepare("SELECT * FROM checklist_items WHERE task_id = ? ORDER BY position, id").bind(Number(params[0])).all();
  return json(results);
});

route("POST", "/api/tasks/:id/checklist", async ({ req, env, params }) => {
  const task = await getTask(env, Number(params[0]));
  const body = await readJson(req);
  const text = str(body.text, "text", 200);
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM checklist_items WHERE task_id = ?").bind(task.id).first<{ n: number }>();
  if ((count?.n ?? 0) >= 50) throw new HttpError(400, "Too many items");
  const row = await env.DB.prepare(
    "INSERT INTO checklist_items (task_id, text, position, created_at) VALUES (?, ?, ?, ?) RETURNING *"
  ).bind(task.id, text, count?.n ?? 0, now()).first();
  return json(row, 201);
});

route("PATCH", "/api/checklist/:id", async ({ req, env, params }) => {
  const id = Number(params[0]);
  const item = await env.DB.prepare("SELECT * FROM checklist_items WHERE id = ?").bind(id).first<any>();
  if (!item) throw new HttpError(404, "Not found");
  const body = await readJson(req);
  const text = body.text !== undefined ? str(body.text, "text", 200) : item.text;
  const done = body.done !== undefined ? (body.done ? 1 : 0) : item.done;
  await env.DB.prepare("UPDATE checklist_items SET text = ?, done = ? WHERE id = ?").bind(text, done, id).run();
  return json({ ok: true });
});

route("DELETE", "/api/checklist/:id", async ({ env, params }) => {
  await env.DB.prepare("DELETE FROM checklist_items WHERE id = ?").bind(Number(params[0])).run();
  return json({ ok: true });
});

// ---------- areas (projects) ----------
route("GET", "/api/areas", async ({ env }) => {
  const { results } = await env.DB.prepare(
    `SELECT a.*, (SELECT COUNT(*) FROM tasks t WHERE t.area_id = a.id AND t.status != 'done') AS open_count
     FROM areas a ORDER BY a.position, a.id`
  ).all();
  return json(results);
});

function areaFields(body: Record<string, unknown>, current?: any) {
  const name = body.name !== undefined ? str(body.name, "name", 40) : current.name;
  const emoji = body.emoji !== undefined ? str(body.emoji, "emoji", 16) : current?.emoji ?? "📁";
  const color = body.color !== undefined ? str(body.color, "color", 10) : current?.color ?? "peach";
  if (!AREA_COLORS.includes(color)) throw new HttpError(400, "Unknown color");
  return { name, emoji, color };
}

route("POST", "/api/areas", async ({ req, env }) => {
  const f = areaFields(await readJson(req));
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM areas").first<{ n: number }>();
  if ((count?.n ?? 0) >= 50) throw new HttpError(400, "Too many items");
  const row = await env.DB.prepare("INSERT INTO areas (name, emoji, color, position, created_at) VALUES (?, ?, ?, ?, ?) RETURNING *")
    .bind(f.name, f.emoji, f.color, count?.n ?? 0, now()).first();
  return json(row, 201);
});

route("PATCH", "/api/areas/:id", async ({ req, env, params }) => {
  const id = Number(params[0]);
  const a = await env.DB.prepare("SELECT * FROM areas WHERE id = ?").bind(id).first<any>();
  if (!a) throw new HttpError(404, "Area not found");
  const f = areaFields(await readJson(req), a);
  await env.DB.prepare("UPDATE areas SET name = ?, emoji = ?, color = ? WHERE id = ?").bind(f.name, f.emoji, f.color, id).run();
  return json({ ok: true });
});

route("DELETE", "/api/areas/:id", async ({ env, params }) => {
  const id = Number(params[0]);
  await env.DB.batch([
    env.DB.prepare("UPDATE tasks SET area_id = NULL WHERE area_id = ?").bind(id),
    env.DB.prepare("DELETE FROM areas WHERE id = ?").bind(id),
  ]);
  return json({ ok: true });
});

// ---------- comments ----------
route("GET", "/api/tasks/:id/comments", async ({ env, params }) => {
  const { results } = await env.DB.prepare(
    `SELECT c.*, COALESCE(u.display_name, u.first_name) AS author_name, u.mascot AS author_mascot
     FROM comments c LEFT JOIN users u ON u.tg_id = c.author_id
     WHERE c.task_id = ? ORDER BY c.created_at`
  ).bind(Number(params[0])).all();
  return json(results);
});

route("POST", "/api/tasks/:id/comments", async (c) => {
  const { req, env, me, params } = c;
  const task = await getTask(env, Number(params[0]));
  const body = await readJson(req);
  const text = str(body.text, "text", 1000);
  const row = await env.DB.prepare(
    "INSERT INTO comments (task_id, author_id, text, created_at) VALUES (?, ?, ?, ?) RETURNING *"
  ).bind(task.id, me.tg_id, text, now()).first();
  const partner = await partnerOf(env, me);
  if (partner && (task.assignee_id === partner.tg_id || task.created_by === partner.tg_id || task.assignee_id === null)) {
    c.waitUntil(notify(env, appUrl(c), partner, "comment", { name: me.first_name }, { id: task.id, title: task.title, comment: text }));
  }
  return json(row, 201);
});

// ---------- reactions (toggle) ----------
route("POST", "/api/tasks/:id/reactions", async ({ req, env, me, params }) => {
  const task = await getTask(env, Number(params[0]));
  const body = await readJson(req);
  const emoji = str(body.emoji, "emoji", 16);
  if (!EMOJIS.includes(emoji)) throw new HttpError(400, "Unknown emoji");
  const existing = await env.DB.prepare("SELECT 1 FROM reactions WHERE task_id = ? AND user_id = ? AND emoji = ?")
    .bind(task.id, me.tg_id, emoji).first();
  if (existing) {
    await env.DB.prepare("DELETE FROM reactions WHERE task_id = ? AND user_id = ? AND emoji = ?").bind(task.id, me.tg_id, emoji).run();
  } else {
    await env.DB.prepare("INSERT INTO reactions (task_id, user_id, emoji) VALUES (?, ?, ?)").bind(task.id, me.tg_id, emoji).run();
  }
  return json({ on: !existing });
});


// ---------- rock-paper-scissors: the loser does the task ----------
route("POST", "/api/tasks/:id/rps", async (c) => {
  const { req, env, me, params } = c;
  const task = await getTask(env, Number(params[0]));
  const body = await readJson(req);
  const move = str(body.move, "move", 10);
  if (!MOVES.includes(move)) throw new HttpError(400, "Unknown move");
  const partner = await partnerOf(env, me);
  if (!partner) throw new HttpError(400, "Unknown person");

  const theirs = await env.DB.prepare("SELECT move FROM rps_moves WHERE task_id = ? AND user_id = ?")
    .bind(task.id, partner.tg_id).first<{ move: string }>();
  if (!theirs) {
    await env.DB.prepare(
      `INSERT INTO rps_moves (task_id, user_id, move, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(task_id, user_id) DO UPDATE SET move = excluded.move, created_at = excluded.created_at`
    ).bind(task.id, me.tg_id, move, now()).run();
    c.waitUntil(notify(env, appUrl(c), partner, "rpsChallenge", { name: me.first_name }, { id: task.id, title: task.title }));
    return json({ waiting: true });
  }

  // Both have played: settle it and clear the moves so a new game can start.
  await env.DB.prepare("DELETE FROM rps_moves WHERE task_id = ?").bind(task.id).run();
  if (theirs.move === move) {
    c.waitUntil(notify(env, appUrl(c), partner, "rpsTie", {}, { id: task.id, title: task.title }));
    return json({ result: "tie", mine: move, theirs: theirs.move });
  }
  const iWin = BEATS[move] === theirs.move;
  const loser = iWin ? partner.tg_id : me.tg_id;
  await env.DB.prepare("UPDATE tasks SET assignee_id = ?, status = CASE WHEN status = 'done' THEN 'done' ELSE 'todo' END, updated_at = ? WHERE id = ?")
    .bind(loser, now(), task.id).run();
  c.waitUntil(notify(env, appUrl(c), partner, iWin ? "rpsYouLose" : "rpsYouWin", { name: me.first_name }, { id: task.id, title: task.title }));
  return json({ result: iWin ? "win" : "lose", mine: move, theirs: theirs.move, assignee_id: loser });
});

// ---------- shopping lists ----------
route("GET", "/api/shopping/lists", async ({ env }) => {
  const { results } = await env.DB.prepare(
    `SELECT l.*,
       (SELECT COUNT(*) FROM shopping_items s WHERE s.list_id = l.id AND s.done = 0) AS open_count,
       (SELECT json_group_array(json_object('id', t.id, 'title', t.title)) FROM tasks t
          WHERE t.shop_list_id = l.id AND t.status != 'done') AS tasks
     FROM shopping_lists l ORDER BY l.position, l.id`
  ).all<any>();
  return json(results.map((l) => ({ ...l, tasks: JSON.parse(l.tasks || "[]") })));
});

route("POST", "/api/shopping/lists", async ({ req, env }) => {
  const body = await readJson(req);
  const name = str(body.name, "name", 40);
  const emoji = body.emoji !== undefined ? str(body.emoji, "emoji", 16, false) || "🛒" : "🛒";
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM shopping_lists").first<{ n: number }>();
  if ((count?.n ?? 0) >= 30) throw new HttpError(400, "Too many items");
  const row = await env.DB.prepare("INSERT INTO shopping_lists (name, emoji, position, created_at) VALUES (?, ?, ?, ?) RETURNING *")
    .bind(name, emoji, count?.n ?? 0, now()).first();
  return json(row, 201);
});

route("PATCH", "/api/shopping/lists/:id", async ({ req, env, params }) => {
  const id = Number(params[0]);
  const l = await env.DB.prepare("SELECT * FROM shopping_lists WHERE id = ?").bind(id).first<any>();
  if (!l) throw new HttpError(404, "List not found");
  const body = await readJson(req);
  const name = body.name !== undefined ? str(body.name, "name", 40) : l.name;
  const emoji = body.emoji !== undefined ? str(body.emoji, "emoji", 16, false) || "🛒" : l.emoji;
  await env.DB.prepare("UPDATE shopping_lists SET name = ?, emoji = ? WHERE id = ?").bind(name, emoji, id).run();
  return json({ ok: true });
});

// Deleting a list removes its items (and their photos) and unlinks tasks. The last list stays.
route("DELETE", "/api/shopping/lists/:id", async ({ env, params }) => {
  const id = Number(params[0]);
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM shopping_lists").first<{ n: number }>();
  if ((count?.n ?? 0) <= 1) throw new HttpError(400, "Keep at least one list");
  const { results } = await env.DB.prepare("SELECT id, photo_key FROM shopping_items WHERE list_id = ?").bind(id).all<any>();
  await deleteItems(env, results);
  await env.DB.batch([
    env.DB.prepare("UPDATE tasks SET shop_list_id = NULL WHERE shop_list_id = ?").bind(id),
    env.DB.prepare("DELETE FROM shopping_lists WHERE id = ?").bind(id),
  ]);
  return json({ ok: true });
});

async function listIdOrFirst(env: Env, v: unknown): Promise<number> {
  if (v !== undefined && v !== null && v !== "") {
    const id = Number(v);
    if (await env.DB.prepare("SELECT id FROM shopping_lists WHERE id = ?").bind(id).first()) return id;
    throw new HttpError(400, "List not found");
  }
  const first = await env.DB.prepare("SELECT id FROM shopping_lists ORDER BY position, id LIMIT 1").first<{ id: number }>();
  if (!first) throw new HttpError(400, "List not found");
  return first.id;
}

// ---------- shopping items ----------
route("GET", "/api/shopping", async ({ env, url }) => {
  const list = url.searchParams.get("list");
  const listId = list && /^\d+$/.test(list) ? Number(list) : await listIdOrFirst(env, null);
  const { results } = await env.DB.prepare(
    "SELECT id, list_id, name, qty, done, photo_key IS NOT NULL AS has_photo, added_by, created_at FROM shopping_items WHERE list_id = ? ORDER BY done, created_at DESC LIMIT 500"
  ).bind(listId).all();
  return json(results);
});

route("POST", "/api/shopping", async ({ req, env, me }) => {
  const body = await readJson(req);
  const name = str(body.name, "name", 120);
  const qty = str(body.qty, "qty", 40, false);
  const listId = await listIdOrFirst(env, body.list_id);
  const done = body.done ? 1 : 0; // an item added and ticked while offline arrives already done
  const row = await env.DB.prepare(
    "INSERT INTO shopping_items (list_id, name, qty, done, added_by, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id, list_id, name, qty, done, 0 AS has_photo, added_by, created_at"
  ).bind(listId, name, qty, done, me.tg_id, now()).first();
  await rememberStmt(env, name).run();
  return json(row, 201);
});

// Suggestions: remember what was bought, so the next time it's one tap.
const historyKey = (name: string) => name.trim().toLowerCase();
const rememberStmt = (env: Env, name: string) => env.DB.prepare(
  "INSERT INTO shop_history (name_key, name, uses, last_used) VALUES (?, ?, 1, ?) ON CONFLICT(name_key) DO UPDATE SET name = excluded.name, uses = uses + 1, last_used = excluded.last_used"
).bind(historyKey(name), name.trim(), now());

route("GET", "/api/shopping/history", async ({ env }) => {
  const { results } = await env.DB.prepare("SELECT name, uses FROM shop_history ORDER BY uses DESC, last_used DESC LIMIT 400").all();
  return json(results);
});

route("DELETE", "/api/shopping/history", async ({ env, url }) => {
  const name = url.searchParams.get("name") ?? "";
  await env.DB.prepare("DELETE FROM shop_history WHERE name_key = ?").bind(historyKey(name)).run();
  return json({ ok: true });
});

route("PATCH", "/api/shopping/:id", async ({ req, env, params }) => {
  const id = Number(params[0]);
  const item = await env.DB.prepare("SELECT * FROM shopping_items WHERE id = ?").bind(id).first<any>();
  if (!item) throw new HttpError(404, "Item not found");
  const body = await readJson(req);
  const name = body.name !== undefined ? str(body.name, "name", 120) : item.name;
  const qty = body.qty !== undefined ? str(body.qty, "qty", 40, false) : item.qty;
  const done = body.done !== undefined ? (body.done ? 1 : 0) : item.done;
  const listId = body.list_id !== undefined ? await listIdOrFirst(env, body.list_id) : item.list_id;
  await env.DB.prepare("UPDATE shopping_items SET name = ?, qty = ?, done = ?, list_id = ? WHERE id = ?").bind(name, qty, done, listId, id).run();
  return json({ ok: true });
});

async function deleteItems(env: Env, rows: { id: number; photo_key: string | null }[]) {
  const keys = rows.map((r) => r.photo_key).filter((k): k is string => !!k);
  if (keys.length) await env.PHOTOS.delete(keys);
  if (rows.length) await env.DB.batch(rows.map((r) => env.DB.prepare("DELETE FROM shopping_items WHERE id = ?").bind(r.id)));
}

route("DELETE", "/api/shopping/:id", async ({ env, params }) => {
  const { results } = await env.DB.prepare("SELECT id, photo_key FROM shopping_items WHERE id = ?").bind(Number(params[0])).all<any>();
  await deleteItems(env, results);
  return json({ ok: true });
});

route("POST", "/api/shopping/clear-done", async ({ env, url }) => {
  const list = url.searchParams.get("list");
  const { results } = list && /^\d+$/.test(list)
    ? await env.DB.prepare("SELECT id, photo_key FROM shopping_items WHERE done = 1 AND list_id = ?").bind(Number(list)).all<any>()
    : await env.DB.prepare("SELECT id, photo_key FROM shopping_items WHERE done = 1").all<any>();
  await deleteItems(env, results);
  return json({ removed: results.length });
});

// Photo upload: raw image body. Stored in the PRIVATE bucket under a random key.
route("PUT", "/api/shopping/:id/photo", async ({ req, env, params }) => {
  const id = Number(params[0]);
  const item = await env.DB.prepare("SELECT * FROM shopping_items WHERE id = ?").bind(id).first<any>();
  if (!item) throw new HttpError(404, "Item not found");
  const type = (req.headers.get("Content-Type") ?? "").split(";")[0].trim().toLowerCase();
  const ext = PHOTO_TYPES[type];
  if (!ext) throw new HttpError(415, "Only JPEG, PNG, WebP or HEIC photos");
  const len = Number(req.headers.get("Content-Length") ?? "0");
  if (len > MAX_PHOTO_BYTES) throw new HttpError(413, "Photo is too big (max 8 MB)");
  const buf = await req.arrayBuffer();
  if (buf.byteLength === 0 || buf.byteLength > MAX_PHOTO_BYTES) throw new HttpError(413, "Photo is empty or too big (max 8 MB)");
  const key = `shopping/${crypto.randomUUID()}.${ext}`;
  await env.PHOTOS.put(key, buf, { httpMetadata: { contentType: type } });
  if (item.photo_key) await env.PHOTOS.delete(item.photo_key);
  await env.DB.prepare("UPDATE shopping_items SET photo_key = ? WHERE id = ?").bind(key, id).run();
  return json({ ok: true });
});

route("GET", "/api/shopping/:id/photo", async ({ env, params }) => {
  const item = await env.DB.prepare("SELECT photo_key FROM shopping_items WHERE id = ?").bind(Number(params[0])).first<any>();
  if (!item?.photo_key) throw new HttpError(404, "No photo");
  const obj = await env.PHOTOS.get(item.photo_key);
  if (!obj) throw new HttpError(404, "No photo");
  return new Response(obj.body, {
    headers: { ...SECURITY_HEADERS, "Content-Type": obj.httpMetadata?.contentType ?? "application/octet-stream", "Cache-Control": "private, max-age=3600" },
  });
});

// Add several items at once (e.g. ingredients of a dish from the weekly menu).
route("POST", "/api/shopping/bulk", async ({ req, env, me }) => {
  const body = await readJson(req);
  const listId = await listIdOrFirst(env, body.list_id);
  const names = (Array.isArray(body.names) ? body.names : [])
    .filter((x: unknown): x is string => typeof x === "string" && !!x.trim()).slice(0, 40).map((x: string) => x.trim().slice(0, 120));
  if (names.length) await env.DB.batch(names.flatMap((n: string) => [
    env.DB.prepare("INSERT INTO shopping_items (list_id, name, qty, added_by, created_at) VALUES (?, ?, '', ?, ?)").bind(listId, n, me.tg_id, now()),
    rememberStmt(env, n)]));
  return json({ added: names.length, list_id: listId }, 201);
});

// ---------- cooking ideas ----------
function ingredientsText(v: unknown): string {
  if (v === undefined || v === null) return "";
  const text = str(v, "ingredients", 2000, false);
  return text.split(/\n|,/).map((x) => x.trim()).filter(Boolean).slice(0, 40).join("\n");
}

route("GET", "/api/ideas", async ({ env }) => {
  const { results } = await env.DB.prepare(
    "SELECT i.*, (SELECT group_concat(user_id) FROM idea_votes v WHERE v.idea_id = i.id) AS votes FROM cook_ideas i ORDER BY done, COALESCE(cooked_at, created_at) DESC LIMIT 300"
  ).all<any>();
  for (const r of results) r.votes = r.votes ? String(r.votes).split(",").map(Number) : [];
  return json(results);
});

route("POST", "/api/ideas", async ({ req, env, me }) => {
  const body = await readJson(req);
  const dish = str(body.dish, "dish", 120);
  const cook = await assigneeOrNull(env, body.cook_id);
  const row = await env.DB.prepare("INSERT INTO cook_ideas (dish, ingredients, cook_id, added_by, created_at) VALUES (?, ?, ?, ?, ?) RETURNING *")
    .bind(dish, ingredientsText(body.ingredients), cook, me.tg_id, now()).first();
  return json(row, 201);
});

route("PATCH", "/api/ideas/:id", async ({ req, env, params }) => {
  const id = Number(params[0]);
  const item = await env.DB.prepare("SELECT * FROM cook_ideas WHERE id = ?").bind(id).first<any>();
  if (!item) throw new HttpError(404, "Dish not found");
  const body = await readJson(req);
  const dish = body.dish !== undefined ? str(body.dish, "dish", 120) : item.dish;
  const ingredients = body.ingredients !== undefined ? ingredientsText(body.ingredients) : item.ingredients;
  const cook = body.cook_id !== undefined ? await assigneeOrNull(env, body.cook_id) : item.cook_id;
  const done = body.done !== undefined ? (body.done ? 1 : 0) : item.done;
  const cookedAt = done && !item.done ? now() : done ? item.cooked_at : null;
  await env.DB.prepare("UPDATE cook_ideas SET dish = ?, ingredients = ?, cook_id = ?, done = ?, cooked_at = ? WHERE id = ?")
    .bind(dish, ingredients, cook, done, cookedAt, id).run();
  if (done && !item.done) await env.DB.prepare("DELETE FROM idea_votes WHERE idea_id = ?").bind(id).run(); // cooked: next time, vote again
  return json({ ok: true });
});

// "😋 Хочу": tap to vote for a dish, tap again to take the vote back.
route("POST", "/api/ideas/:id/vote", async ({ env, me, params }) => {
  const id = Number(params[0]);
  const item = await env.DB.prepare("SELECT id FROM cook_ideas WHERE id = ?").bind(id).first();
  if (!item) throw new HttpError(404, "Dish not found");
  const had = await env.DB.prepare("DELETE FROM idea_votes WHERE idea_id = ? AND user_id = ? RETURNING user_id").bind(id, me.tg_id).first();
  if (!had) await env.DB.prepare("INSERT INTO idea_votes (idea_id, user_id, created_at) VALUES (?, ?, ?)").bind(id, me.tg_id, now()).run();
  const { results } = await env.DB.prepare("SELECT user_id FROM idea_votes WHERE idea_id = ?").bind(id).all<{ user_id: number }>();
  return json({ voted: !had, votes: results.map((r) => r.user_id) });
});

route("DELETE", "/api/ideas/:id", async ({ env, params }) => {
  await env.DB.prepare("DELETE FROM idea_votes WHERE idea_id = ?").bind(Number(params[0])).run();
  await env.DB.prepare("DELETE FROM cook_ideas WHERE id = ?").bind(Number(params[0])).run();
  return json({ ok: true });
});

// Put the dish's ingredients on a shopping list (default: the first list, "Їжа").
route("POST", "/api/ideas/:id/shop", async ({ req, env, me, params }) => {
  const item = await env.DB.prepare("SELECT * FROM cook_ideas WHERE id = ?").bind(Number(params[0])).first<any>();
  if (!item) throw new HttpError(404, "Dish not found");
  const body = await readJson(req);
  const listId = await listIdOrFirst(env, body.list_id);
  const names = String(item.ingredients || "").split("\n").filter(Boolean);
  if (names.length) await env.DB.batch(names.flatMap((n: string) => [
    env.DB.prepare("INSERT INTO shopping_items (list_id, name, qty, added_by, created_at) VALUES (?, ?, '', ?, ?)").bind(listId, n, me.tg_id, now()),
    rememberStmt(env, n)]));
  return json({ added: names.length, list_id: listId });
});

// ---------- proposals ("Ти, я і кебаб?") ----------
route("GET", "/api/proposals", async ({ env }) => {
  const { results } = await env.DB.prepare(
    "SELECT id, from_id, to_id, text, answer, created_at, answered_at FROM proposals ORDER BY created_at DESC LIMIT 20").all();
  return json(results);
});

route("POST", "/api/proposals", async (c) => {
  const { req, env, me } = c;
  const body = await readJson(req);
  const text = str(body.text, "text", 200);
  const partner = await partnerOf(env, me);
  const toId = partner?.tg_id ?? allowedIds(env).find((id) => id !== me.tg_id);
  if (!toId) throw new HttpError(400, "Unknown person");
  const row = await env.DB.prepare("INSERT INTO proposals (from_id, to_id, text, created_at) VALUES (?, ?, ?, ?) RETURNING id")
    .bind(me.tg_id, toId, text, now()).first<{ id: number }>();
  const id = row!.id;
  c.waitUntil((async () => {
    const msgId = await sendProposal(env, appUrl(c), partner, me.first_name, id, text);
    if (msgId) await env.DB.prepare("UPDATE proposals SET msg_id = ? WHERE id = ?").bind(msgId, id).run();
  })());
  return json({ id, sent: !!partner?.can_notify }, 201);
});

route("POST", "/api/proposals/:id/answer", async (c) => {
  const { req, env, me, params } = c;
  const body = await readJson(req);
  if (!ANSWERS.includes(body.answer as Answer)) throw new HttpError(400, "Unknown option");
  const id = Number(params[0]);
  const p = await env.DB.prepare("SELECT to_id, answer FROM proposals WHERE id = ?").bind(id).first<any>();
  if (!p || p.to_id !== me.tg_id) throw new HttpError(404, "Proposal not found");
  if (p.answer) throw new HttpError(400, "Already answered");
  const ok = await answerProposal(env, appUrl(c), me, id, body.answer as Answer);
  if (!ok) throw new HttpError(400, "Already answered");
  return json({ ok: true });
});

// ---------- Todoist (one-way import) ----------
async function todoistToken(env: Env, me: User): Promise<string> {
  const row = await env.DB.prepare("SELECT enc_token FROM integrations WHERE user_id = ? AND kind = 'todoist'").bind(me.tg_id).first<any>();
  if (!row) throw new HttpError(400, "Connect Todoist first");
  return decrypt(env, row.enc_token);
}

route("PUT", "/api/todoist/token", async ({ req, env, me }) => {
  const body = await readJson(req);
  const token = str(body.token, "token", 200);
  await todoist.listProjects(token); // check it works before saving
  await env.DB.prepare(
    `INSERT INTO integrations (user_id, kind, enc_token, updated_at) VALUES (?, 'todoist', ?, ?)
     ON CONFLICT(user_id, kind) DO UPDATE SET enc_token = excluded.enc_token, updated_at = excluded.updated_at`
  ).bind(me.tg_id, await encrypt(env, token), now()).run();
  return json({ ok: true });
});

route("DELETE", "/api/todoist/token", async ({ env, me }) => {
  await env.DB.prepare("DELETE FROM integrations WHERE user_id = ? AND kind = 'todoist'").bind(me.tg_id).run();
  return json({ ok: true });
});

route("GET", "/api/todoist/projects", async ({ env, me }) => json(await todoist.listProjects(await todoistToken(env, me))));

route("POST", "/api/todoist/import", async ({ req, env, me }) => {
  const body = await readJson(req);
  const projectId = str(body.project_id, "project_id", 64);
  const projectName = str(body.project_name, "project_name", 40, false);
  const assignee = await assigneeOrNull(env, body.assignee_id);
  const tasks = await todoist.listTasks(await todoistToken(env, me), projectId);
  const t = now();

  // The Todoist project becomes an area with the same name (re-used if it already exists).
  let areaId: number | null = null;
  if (projectName) {
    const found = await env.DB.prepare("SELECT id FROM areas WHERE name = ?").bind(projectName).first<{ id: number }>();
    areaId = found?.id ?? (await env.DB.prepare(
      "INSERT INTO areas (name, emoji, color, position, created_at) VALUES (?, '📥', 'sky', (SELECT COUNT(*) FROM areas), ?) RETURNING id"
    ).bind(projectName, t).first<{ id: number }>())!.id;
  }

  // Top-level Todoist tasks become tasks; their sub-tasks become checklist items.
  const top = tasks.filter((x) => x.title && (!x.parentId || !tasks.some((p) => p.id === x.parentId)));
  const stmts = top.map((x) =>
    env.DB.prepare(
      `INSERT INTO tasks (title, notes, assignee_id, created_by, due_date, area_id, priority, labels, repeat_rule, todoist_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(todoist_id) DO NOTHING`
    ).bind(x.title, x.notes, assignee, me.tg_id, x.due, areaId, x.priority, parseLabels(x.labels), x.repeat, x.id, t, t)
  );
  let imported = 0;
  for (let i = 0; i < stmts.length; i += 50) {
    const res = await env.DB.batch(stmts.slice(i, i + 50));
    imported += res.reduce((n, r) => n + (r.meta.changes ?? 0), 0);
  }

  const subs = tasks.filter((x) => x.parentId && top.some((p) => p.id === x.parentId)).sort((a, b) => a.order - b.order);
  const subStmts = subs.map((x) =>
    env.DB.prepare(
      `INSERT INTO checklist_items (task_id, text, position, created_at)
       SELECT id, ?, ?, ? FROM tasks WHERE todoist_id = ? AND created_at = ?`
    ).bind(x.title, x.order, t, x.parentId, t)
  );
  for (let i = 0; i < subStmts.length; i += 50) await env.DB.batch(subStmts.slice(i, i + 50));

  return json({ found: top.length, imported });
});


// ---------- calendars: each person's private iCal link, read-only ----------
const MAX_ICS_BYTES = 5 * 1024 * 1024;
const icsCache = new Map<string, { at: number; text: string }>(); // per-instance, 5 minutes

async function fetchIcs(url: string): Promise<string> {
  const hit = icsCache.get(url);
  if (hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.text;
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: "text/calendar" }, redirect: "follow", signal: AbortSignal.timeout(10000) });
  } catch {
    throw new HttpError(502, "Calendar is not responding");
  }
  if (!res.ok) throw new HttpError(400, "Calendar link does not work");
  const len = Number(res.headers.get("Content-Length") ?? "0");
  if (len > MAX_ICS_BYTES) throw new HttpError(400, "Calendar is too big");
  const text = await res.text();
  if (text.length > MAX_ICS_BYTES || !text.includes("BEGIN:VCALENDAR")) throw new HttpError(400, "Calendar link does not work");
  icsCache.set(url, { at: Date.now(), text });
  return text;
}

function parseCalendarUrl(v: unknown): string {
  const raw = str(v, "url", 1000).replace(/^webcal:\/\//i, "https://");
  let u: URL;
  try { u = new URL(raw); } catch { throw new HttpError(400, "Calendar link does not work"); }
  if (u.protocol !== "https:") throw new HttpError(400, "Calendar link does not work");
  return u.toString();
}

route("PUT", "/api/calendar/link", async ({ req, env, me }) => {
  const url = parseCalendarUrl((await readJson(req)).url);
  await fetchIcs(url); // make sure it works before saving
  await env.DB.prepare(
    `INSERT INTO integrations (user_id, kind, enc_token, updated_at) VALUES (?, 'ical', ?, ?)
     ON CONFLICT(user_id, kind) DO UPDATE SET enc_token = excluded.enc_token, updated_at = excluded.updated_at`
  ).bind(me.tg_id, await encrypt(env, url), now()).run();
  return json({ ok: true });
});

route("DELETE", "/api/calendar/link", async ({ env, me }) => {
  await env.DB.prepare("DELETE FROM integrations WHERE user_id = ? AND kind = 'ical'").bind(me.tg_id).run();
  return json({ ok: true });
});

route("GET", "/api/calendar", async ({ env, url }) => {
  const from = Number(url.searchParams.get("from"));
  const to = Number(url.searchParams.get("to"));
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from || to - from > 45 * 86400000) throw new HttpError(400, "Please fill in all fields");
  const { results } = await env.DB.prepare("SELECT user_id, enc_token FROM integrations WHERE kind = 'ical'").all<{ user_id: number; enc_token: string }>();
  const people = await Promise.all(allowedIds(env).map(async (id) => {
    const row = results.find((r) => r.user_id === id);
    if (!row) return { user_id: id, connected: false, events: [] };
    try {
      const events = parseIcs(await fetchIcs(await decrypt(env, row.enc_token)), from, to).map((e) => e.allDay
        ? { title: e.title, all_day: true, date: new Date(e.start).toISOString().slice(0, 10), end_date: new Date(e.end - 1).toISOString().slice(0, 10) }
        : { title: e.title, all_day: false, start: e.start, end: e.end });
      return { user_id: id, connected: true, events };
    } catch {
      return { user_id: id, connected: true, error: true, events: [] };
    }
  }));
  return json({ people });
});

// ---------- the eagle-owl's reminders (cron, every 5 minutes) ----------
async function sendReminders(env: Env, appUrlStr: string) {
  const { results } = await env.DB.prepare(
    `SELECT id, title, due_date, assignee_id FROM tasks WHERE reminded = 0 AND remind_at IS NOT NULL AND remind_at <= ? AND status != 'done' LIMIT 50`
  ).bind(now()).all<{ id: number; title: string; due_date: string | null; assignee_id: number | null }>();
  if (!results.length) return;
  const { results: users } = await env.DB.prepare("SELECT * FROM users").all<User>();
  for (const task of results) {
    const targets = task.assignee_id ? users.filter((u) => u.tg_id === task.assignee_id) : users;
    for (const u of targets) await notify(env, appUrlStr, u, "reminder", {}, { id: task.id, title: task.title, due_date: task.due_date });
  }
  await env.DB.batch(results.map((r) => env.DB.prepare("UPDATE tasks SET reminded = 1 WHERE id = ?").bind(r.id)));
}

// ---------- entry ----------
export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    let lang = asLang("uk");
    try {
      if (url.pathname === "/telegram/webhook" && req.method === "POST") {
        return await handleWebhook(req, env, `${url.origin}/`);
      }
      if (url.pathname.startsWith("/api/")) {
        const me = await authenticate(req, env);
        lang = asLang(me.lang);
        for (const r of routes) {
          if (r.method !== req.method) continue;
          const m = url.pathname.match(r.pattern);
          if (m) return await r.handler({ req, env, me, url, params: m.slice(1), waitUntil: (p) => ctx.waitUntil(p) });
        }
        return error(404, trError(lang, "Not found"));
      }
      return env.ASSETS.fetch(req);
    } catch (e) {
      if (e instanceof HttpError) {
        // Log the English reason only (never tokens or user data), visible with `npx wrangler tail`.
        if (e.status === 401 || e.status === 403 || e.status === 500) console.log(`${e.status} ${url.pathname}: ${e.message}`);
        return error(e.status, trError(lang, e.message));
      }
      console.log("Unexpected error", e instanceof Error ? e.message : String(e));
      return error(500, trError(lang, "Something went wrong"));
    }
  },
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    // APP_URL is optional; without it the reminder button opens the bot's own Mini App link.
    ctx.waitUntil(sendReminders(env, env.APP_URL || ""));
  },
} satisfies ExportedHandler<Env>;
