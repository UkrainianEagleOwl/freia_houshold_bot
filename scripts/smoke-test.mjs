// Local smoke test: signs fake Telegram logins with the LOCAL test bot token
// from .dev.vars and calls the API of `npm run dev`. Never use a real token here.
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

const vars = Object.fromEntries(readFileSync(".dev.vars", "utf8").split("\n")
  .filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const BASE = process.env.BASE || "http://127.0.0.1:8787";
const [A, B] = vars.ALLOWED_USER_IDS.split(",").map(Number);

function initData(id, name, authDate = Math.floor(Date.now() / 1000), token = vars.BOT_TOKEN) {
  const p = new URLSearchParams({ auth_date: String(authDate), query_id: "test", user: JSON.stringify({ id, first_name: name }) });
  const dcs = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = createHmac("sha256", "WebAppData").update(token).digest();
  p.set("hash", createHmac("sha256", secret).update(dcs).digest("hex"));
  return p.toString();
}
async function call(who, method, path, body, raw) {
  const headers = who ? { Authorization: "tma " + who } : {};
  if (raw) headers["Content-Type"] = raw.type;
  else if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, { method, headers, body: raw ? raw.data : body ? JSON.stringify(body) : undefined });
  const ct = res.headers.get("content-type") || "";
  return { status: res.status, body: ct.includes("json") ? await res.json() : await res.arrayBuffer() };
}
let failed = 0;
function check(name, cond, extra = "") { console.log(`${cond ? "PASS" : "FAIL"}  ${name} ${cond ? "" : extra}`); if (!cond) failed++; }

const me = initData(A, "Dmytro"), her = initData(B, "Wife");
check("no login -> 401", (await call(null, "GET", "/api/me")).status === 401);
check("stranger -> 403", (await call(initData(999, "Eve"), "GET", "/api/me")).status === 403);
check("wrong bot token -> 401", (await call(initData(A, "Dmytro", undefined, "1:fake"), "GET", "/api/me")).status === 401);
check("expired login -> 401", (await call(initData(A, "Dmytro", Math.floor(Date.now() / 1000) - 90000), "GET", "/api/me")).status === 401);
const tampered = me.replace("Dmytro", "Hacker");
check("tampered data -> 401", (await call(tampered, "GET", "/api/me")).status === 401);

const r1 = await call(me, "GET", "/api/me");
check("me works", r1.status === 200 && r1.body.me.id === A, JSON.stringify(r1.body));
await call(her, "GET", "/api/me");

const t = await call(me, "POST", "/api/tasks", { title: "Fix lamp", assignee_id: B, due_date: "2026-12-20" });
check("create task", t.status === 201 && t.body.assignee_id === B, JSON.stringify(t.body));
check("bad date rejected", (await call(me, "POST", "/api/tasks", { title: "x", due_date: "tomorrow" })).status === 400);
check("unknown assignee rejected", (await call(me, "POST", "/api/tasks", { title: "x", assignee_id: 999 })).status === 400);
await call(me, "POST", "/api/tasks", { title: "Water plants" });
const herList = await call(her, "GET", `/api/tasks?scope=${B}`);
check("her list has task", herList.body.some((x) => x.title === "Fix lamp"));
const home = await call(her, "GET", "/api/tasks?scope=home");
check("home list shows all tasks", home.body.length === 2 && home.body.some((x) => x.title === "Water plants") && home.body.some((x) => x.title === "Fix lamp"));
check("partner word default", (await call(me, "GET", "/api/me")).body.me.partner_word === "f");
check("partner word set", (await call(her, "PATCH", "/api/me", { partner_word: "m" })).status === 200 && (await call(her, "GET", "/api/me")).body.me.partner_word === "m");
check("bad partner word", (await call(her, "PATCH", "/api/me", { partner_word: "x" })).status === 400);
check("notify off at first", (await call(her, "GET", "/api/me")).body.me.can_notify === false);
check("turn notify on", (await call(her, "PATCH", "/api/me", { can_notify: true })).status === 200 && (await call(her, "GET", "/api/me")).body.me.can_notify === true);
check("test notify answers", (await call(her, "POST", "/api/me/test-notify")).status === 200);
check("set my name", (await call(me, "PATCH", "/api/me", { name: "Дмитро" })).status === 200);
check("name shown to me", (await call(me, "GET", "/api/me")).body.me.name === "Дмитро");
check("name shown to partner", (await call(her, "GET", "/api/me")).body.partner.name === "Дмитро");
await call(me, "PATCH", "/api/me", { name: "" });
check("reset name", (await call(me, "GET", "/api/me")).body.me.name === "Dmytro");
check("status update", (await call(her, "PATCH", `/api/tasks/${t.body.id}`, { status: "doing" })).body.status === "doing");
check("bad status rejected", (await call(her, "PATCH", `/api/tasks/${t.body.id}`, { status: "nope" })).status === 400);
check("later status", (await call(me, "PATCH", `/api/tasks/${t.body.id}`, { status: "later" })).body.status === "later");
check("errors in Ukrainian by default", (await call(me, "PATCH", `/api/tasks/${t.body.id}`, { status: "nope" })).body.error === "Невідомий статус");
check("switch language to German", (await call(me, "PATCH", "/api/me", { lang: "de" })).status === 200);
check("errors in German", (await call(me, "PATCH", `/api/tasks/${t.body.id}`, { status: "nope" })).body.error === "Unbekannter Status");
check("bad language rejected", (await call(me, "PATCH", "/api/me", { lang: "xx" })).status === 400);
await call(me, "PATCH", "/api/me", { lang: "uk" });

// rock-paper-scissors: my rock vs her scissors -> she does it
check("rps first move waits", (await call(me, "POST", `/api/tasks/${t.body.id}/rps`, { move: "rock" })).body.waiting === true);
const hidden = (await call(her, "GET", `/api/tasks?scope=all`)).body.find((x) => x.id === t.body.id);
check("rps move is hidden", JSON.stringify(hidden.rps_moved) === JSON.stringify([A]) && !JSON.stringify(hidden).includes("rock"));
const g = await call(her, "POST", `/api/tasks/${t.body.id}/rps`, { move: "scissors" });
check("rps result: she loses", g.body.result === "lose" && g.body.assignee_id === B, JSON.stringify(g.body));
check("rps tie", (await call(me, "POST", `/api/tasks/${t.body.id}/rps`, { move: "paper" }), (await call(her, "POST", `/api/tasks/${t.body.id}/rps`, { move: "paper" })).body.result === "tie"));
check("rps bad move rejected", (await call(me, "POST", `/api/tasks/${t.body.id}/rps`, { move: "lizard" })).status === 400);
check("comment", (await call(her, "POST", `/api/tasks/${t.body.id}/comments`, { text: "On it 😺" })).status === 201);
const cs = await call(me, "GET", `/api/tasks/${t.body.id}/comments`);
check("comments list", cs.body.length === 1 && cs.body[0].author_name === "Wife");
check("reaction on", (await call(me, "POST", `/api/tasks/${t.body.id}/reactions`, { emoji: "❤️" })).body.on === true);
check("reaction shown", (await call(me, "GET", `/api/tasks?scope=${B}`)).body[0].reactions.length === 1);
check("reaction off", (await call(me, "POST", `/api/tasks/${t.body.id}/reactions`, { emoji: "❤️" })).body.on === false);
check("odd emoji rejected", (await call(me, "POST", `/api/tasks/${t.body.id}/reactions`, { emoji: "<b>" })).status === 400);

const s = await call(me, "POST", "/api/shopping", { name: "Milk", qty: "2" });
check("shopping add", s.status === 201);
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
check("photo upload", (await call(me, "PUT", `/api/shopping/${s.body.id}/photo`, null, { type: "image/png", data: png })).status === 200);
check("photo bad type rejected", (await call(me, "PUT", `/api/shopping/${s.body.id}/photo`, null, { type: "text/html", data: "<script>" })).status === 415);
const ph = await call(her, "GET", `/api/shopping/${s.body.id}/photo`);
check("photo download (logged in)", ph.status === 200 && ph.body.byteLength === png.length);
check("photo download (no login) -> 401", (await call(null, "GET", `/api/shopping/${s.body.id}/photo`)).status === 401);
check("tick item", (await call(her, "PATCH", `/api/shopping/${s.body.id}`, { done: true })).status === 200);
check("clear bought", (await call(her, "POST", "/api/shopping/clear-done")).body.removed === 1);

const offlineAdd = await call(me, "POST", "/api/shopping", { name: "Offline ticked", done: true });
check("add already-ticked item (offline sync)", offlineAdd.status === 201 && offlineAdd.body.done === 1);
await call(me, "DELETE", `/api/shopping/${offlineAdd.body.id}`);

// several shopping lists, linked to a task
const lists = (await call(me, "GET", "/api/shopping/lists")).body;
check("3 starter lists", Array.isArray(lists) && lists.length === 3, JSON.stringify(lists));
const vet = await call(me, "POST", "/api/shopping/lists", { name: "Аптека", emoji: "💊" });
check("new list", vet.status === 201);
const pill = await call(me, "POST", "/api/shopping", { name: "Vitamins", list_id: vet.body.id });
check("item in list", pill.status === 201 && pill.body.list_id === vet.body.id);
check("other list stays empty", (await call(me, "GET", `/api/shopping?list=${lists[0].id}`)).body.every((i) => i.list_id === lists[0].id));
const shopTask = await call(me, "POST", "/api/tasks", { title: "Go shopping", shop_list_id: vet.body.id });
check("task linked to list", shopTask.status === 201 && shopTask.body.shop_list_id === vet.body.id);
const tl = (await call(me, "GET", `/api/tasks/${shopTask.body.id}`)).body;
check("task shows open count", tl.shop_open === 1, JSON.stringify(tl));
const withTask = (await call(me, "GET", "/api/shopping/lists")).body.find((l) => l.id === vet.body.id);
check("list shows linked task", withTask.tasks.length === 1 && withTask.open_count === 1);
check("bad list rejected", (await call(me, "POST", "/api/tasks", { title: "x", shop_list_id: 9999 })).status === 400);
check("delete list", (await call(me, "DELETE", `/api/shopping/lists/${vet.body.id}`)).status === 200);
check("task unlinked", (await call(me, "GET", `/api/tasks/${shopTask.body.id}`)).body.shop_list_id === null);
await call(me, "DELETE", `/api/tasks/${shopTask.body.id}`);

// drag and drop order inside one date
const d1 = await call(me, "POST", "/api/tasks", { title: "First", due_date: "2026-12-19" });
const d2 = await call(me, "POST", "/api/tasks", { title: "Second", due_date: "2026-12-19" });
check("reorder", (await call(me, "POST", "/api/tasks/reorder", { ids: [d2.body.id, d1.body.id] })).status === 200);
const ordered = (await call(me, "GET", "/api/tasks?scope=home")).body.filter((x) => x.due_date === "2026-12-19").map((x) => x.title);
check("order kept", ordered.join() === "Second,First", ordered.join());
await call(me, "DELETE", `/api/tasks/${d1.body.id}`); await call(me, "DELETE", `/api/tasks/${d2.body.id}`);

// cooking ideas
const idea = await call(me, "POST", "/api/ideas", { dish: "Борщ", ingredients: "Буряк, Капуста\n\nМорква", cook_id: B });
check("add idea", idea.status === 201 && idea.body.ingredients === "Буряк\nКапуста\nМорква" && idea.body.cook_id === B);
check("ideas list", (await call(her, "GET", "/api/ideas")).body.some((i) => i.id === idea.body.id));
const v1 = await call(me, "POST", `/api/ideas/${idea.body.id}/vote`);
const v2 = await call(her, "POST", `/api/ideas/${idea.body.id}/vote`);
check("both vote for a dish", v1.body.voted && v2.body.votes.length === 2);
check("ideas list shows votes", (await call(me, "GET", "/api/ideas")).body.find((i) => i.id === idea.body.id).votes.length === 2);
check("vote again takes it back", (await call(me, "POST", `/api/ideas/${idea.body.id}/vote`)).body.voted === false);
const toList = await call(her, "POST", `/api/ideas/${idea.body.id}/shop`, {});
check("ingredients to list", toList.body.added === 3);
check("mark cooked", (await call(her, "PATCH", `/api/ideas/${idea.body.id}`, { done: true })).status === 200
  && (await call(me, "GET", "/api/ideas")).body.find((i) => i.id === idea.body.id).cooked_at > 0);
check("bad cook rejected", (await call(me, "POST", "/api/ideas", { dish: "x", cook_id: 999 })).status === 400);
check("delete idea", (await call(me, "DELETE", `/api/ideas/${idea.body.id}`)).status === 200);

// proposals
const prop = await call(me, "POST", "/api/proposals", { text: "Ти, я і кебаб?" });
check("send proposal", prop.status === 201);
check("sender can't answer own", (await call(me, "POST", `/api/proposals/${prop.body.id}/answer`, { answer: "yes" })).status === 404);
check("bad answer", (await call(her, "POST", `/api/proposals/${prop.body.id}/answer`, { answer: "maybe" })).status === 400);
check("partner answers", (await call(her, "POST", `/api/proposals/${prop.body.id}/answer`, { answer: "home" })).status === 200);
check("answer once", (await call(her, "POST", `/api/proposals/${prop.body.id}/answer`, { answer: "no" })).status === 400);
const props = (await call(me, "GET", "/api/proposals")).body;
check("proposal shows answer", props[0].answer === "home");
const hook = (body) => fetch(BASE + "/telegram/webhook", { method: "POST", headers: { "Content-Type": "application/json", "X-Telegram-Bot-Api-Secret-Token": vars.WEBHOOK_SECRET }, body: JSON.stringify(body) });
const prop2 = await call(her, "POST", "/api/proposals", { text: "Піцовий вечір?" });
check("bot button answer", (await hook({ callback_query: { id: "1", from: { id: A }, data: `p:${prop2.body.id}:yes` } })).status === 200
  && (await call(me, "GET", "/api/proposals")).body.find((p) => p.id === prop2.body.id).answer === "yes");
const prop3 = await call(her, "POST", "/api/proposals", { text: "Кава?" });
await hook({ callback_query: { id: "2", from: { id: 999 }, data: `p:${prop3.body.id}:yes` } });
check("stranger button ignored", (await call(me, "GET", "/api/proposals")).body.find((p) => p.id === prop3.body.id).answer === null);
check("todoist needs token", (await call(me, "GET", "/api/todoist/projects")).status === 400);
check("delete task", (await call(me, "DELETE", `/api/tasks/${t.body.id}`)).status === 200);
check("webhook without secret -> 403", (await call(null, "POST", "/telegram/webhook", { message: {} })).status === 403);


// ---------- organisation ----------
const area = await call(me, "POST", "/api/areas", { name: "Кухня", emoji: "🍳", color: "mint" });
check("create area", area.status === 201 && area.body.name === "Кухня");
check("bad area color rejected", (await call(me, "POST", "/api/areas", { name: "x", color: "neon" })).status === 400);
const ot = await call(her, "POST", "/api/tasks", {
  title: "Помити плиту", area_id: area.body.id, priority: 1, labels: ["#Швидко", "разом", "разом"],
  repeat_rule: "weeks:2", due_date: "2026-12-01", remind_at: Date.now() + 3600000, checklist: ["Засіб", "Губка", ""],
});
check("task with area/priority/labels/repeat", ot.status === 201 && ot.body.priority === 1 && ot.body.area_id === area.body.id
  && JSON.stringify(ot.body.labels) === JSON.stringify(["швидко", "разом"]) && ot.body.repeat_rule === "weeks:2", JSON.stringify(ot.body));
check("bad priority rejected", (await call(her, "POST", "/api/tasks", { title: "x", priority: 9 })).status === 400);
check("bad repeat rejected", (await call(her, "POST", "/api/tasks", { title: "x", repeat_rule: "hourly" })).status === 400);
check("too many labels rejected", (await call(her, "POST", "/api/tasks", { title: "x", labels: ["a","b","c","d","e","f","g","h","i"] })).status === 400);
const cl = await call(her, "GET", `/api/tasks/${ot.body.id}/checklist`);
check("checklist created from form", cl.body.length === 2 && cl.body[0].text === "Засіб");
check("add checklist item", (await call(me, "POST", `/api/tasks/${ot.body.id}/checklist`, { text: "Рукавички" })).status === 201);
await call(me, "PATCH", `/api/checklist/${cl.body[0].id}`, { done: true });
const one = await call(me, "GET", `/api/tasks/${ot.body.id}`);
check("checklist counts on task", one.body.checklist_total === 3 && one.body.checklist_done === 1, JSON.stringify(one.body));
const rep = await call(me, "PATCH", `/api/tasks/${ot.body.id}`, { status: "done", today: "2026-12-11" });
check("repeating task moves to next date", rep.body.status === "todo" && rep.body.repeated_to === "2026-12-15" && rep.body.due_date === "2026-12-15", JSON.stringify(rep.body));
const cl2 = await call(me, "GET", `/api/tasks/${ot.body.id}/checklist`);
check("checklist reset after repeat", cl2.body.every((x) => x.done === 0));
const areas = await call(me, "GET", "/api/areas");
check("area open count", areas.body[0].open_count === 1);
check("delete area keeps tasks", (await call(me, "DELETE", `/api/areas/${area.body.id}`)).status === 200
  && (await call(me, "GET", `/api/tasks/${ot.body.id}`)).body.area_id === null);
check("delete task removes checklist", (await call(me, "DELETE", `/api/tasks/${ot.body.id}`)).status === 200
  && (await call(me, "GET", `/api/tasks/${ot.body.id}/checklist`)).body.length === 0);


// ---------- calendars ----------
check("calendar needs login", (await call(null, "GET", "/api/calendar?from=0&to=1")).status === 401);
check("calendar bad range rejected", (await call(me, "GET", `/api/calendar?from=${Date.now()}&to=${Date.now() + 90 * 86400000}`)).status === 400);
const calr = await call(me, "GET", `/api/calendar?from=${Date.now()}&to=${Date.now() + 7 * 86400000}`);
check("calendar lists both people", calr.status === 200 && calr.body.people.length === 2 && calr.body.people.every((p) => p.connected === false));
check("plain http calendar link rejected", (await call(me, "PUT", "/api/calendar/link", { url: "http://example.com/x.ics" })).status === 400);
check("non-link rejected", (await call(me, "PUT", "/api/calendar/link", { url: "not a link" })).status === 400);

const page = await fetch(BASE + "/");
check("page served with CSP", page.status === 200 && (page.headers.get("content-security-policy") || "").includes("default-src 'self'"));

// suggestions remember what was bought
const hist = (await call(me, "GET", "/api/shopping/history")).body;
check("shopping history remembers items", Array.isArray(hist) && hist.length > 0 && hist.every((x) => x.name && x.uses >= 1));
await call(me, "DELETE", `/api/shopping/history?name=${encodeURIComponent(hist[0].name)}`);
check("forget a suggestion", !(await call(me, "GET", "/api/shopping/history")).body.some((x) => x.name === hist[0].name));
console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed 🐾🦉🐼");
process.exit(failed ? 1 : 0);
