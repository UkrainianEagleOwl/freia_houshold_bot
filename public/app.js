// Our Home: Telegram Mini App front end. No frameworks, no trackers.
// All user text is inserted with textContent (never innerHTML) to stay safe.
import * as offline from "./offline.js?v=17";
import { t, tList, setLang, getLang, LANGS, LOCALE } from "./i18n.js?v=17";
import { PRODUCTS } from "./products.js?v=17";

const tg = window.Telegram?.WebApp;
const state = {
  tab: "home", shopView: "lists", me: null, partner: null, emojis: [], todoistConnected: false, calendarConnected: false, areas: [], knownLabels: [], shopLists: [], shopList: null,
  weekStart: null,
  filter: { when: "all", area: null, label: null, sort: "smart" },
};
const PRIORITIES = [1, 2, 3, 4];
const AREA_COLORS = ["peach", "honey", "mint", "sky", "lilac", "rose", "sand"];
const REPEAT_SIMPLE = ["daily", "weekly", "monthly", "yearly"];

// Each mascot has one job, everywhere in the app:
//   Freia (our cat) = home and tasks, Panda = shopping, Eagle-owl = calendar, settings and reminders.
const MASCOT = { freia: "/mascots/freia.svg", panda: "/mascots/panda.svg", owl: "/mascots/owl.svg" };
const TAB_MASCOT = { home: "freia", me: "freia", partner: "freia", shop: "panda", cal: "owl", settings: "owl" };
const STATUSES = ["todo", "doing", "later", "done"];
const NEXT_STATUS = { todo: "doing", doing: "done", later: "todo", done: "todo" };
const CHECK_ICON = { todo: "", doing: "…", later: "💤", done: "✓" };
const MOVE_EMOJI = { rock: "✊", scissors: "✌️", paper: "✋" };

// ---------- tiny DOM helper ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v; // CSSOM: allowed by our strict CSP
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
const $ = (id) => document.getElementById(id);
const fill = (el, ...kids) => el.replaceChildren(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false));

// ---------- API ----------
// Goes through offline.js: lists and tasks still show without network, and ticks/edits wait and sync later.
const authHeaders = () => ({ Authorization: "tma " + (tg?.initData || "") });
async function api(method, path, body, rawType) {
  try {
    return await offline.call(method, path, body, rawType, authHeaders(), state.me?.id);
  } catch (e) {
    if (e instanceof offline.OfflineError) throw new Error(t("offline_toast"));
    throw e;
  }
}
function showNetStatus({ offline: off, pending, syncing }) {
  const el = $("netStatus");
  if (!el) return;
  const text = syncing ? t("net_syncing") : off ? (pending ? t("net_offline_pending", { n: pending }) : t("net_offline")) : pending ? t("net_pending", { n: pending }) : "";
  el.textContent = text;
  el.hidden = !text;
}

// An open sheet sits in the browser's top layer, so toasts and confetti must live inside it to be seen.
const overlayHost = () => ($("sheet").open ? $("sheet") : document.body);
function toast(text, ms = 2600) {
  const el = $("toast");
  if (el.parentNode !== overlayHost()) overlayHost().append(el);
  el.textContent = text;
  el.classList.add("show");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.remove("show"), ms);
}
function haptic(kind = "light") { try { tg?.HapticFeedback?.impactOccurred(kind); } catch {} }
function celebrate(x, y, emojis = ["🎉", "🐾", "💛"]) {
  haptic("medium");
  for (const e of emojis) {
    const s = h("span", { class: "confetti" }, e);
    s.style.left = (x || innerWidth / 2) + (Math.random() * 60 - 30) + "px";
    s.style.top = (y || innerHeight / 2) + "px";
    overlayHost().append(s);
    setTimeout(() => s.remove(), 1000);
  }
}
async function guard(fn) {
  try { return await fn(); } catch (e) { toast("🙀 " + e.message); }
}
function randomIndex(n) { return crypto.getRandomValues(new Uint32Array(1))[0] % n; }

// ---------- helpers ----------
const personName = (id) => (id === state.me?.id ? state.me.name : id === state.partner?.id ? state.partner.name : t("both"));
function dueLabel(d) {
  if (!d) return null;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const due = new Date(d + "T00:00:00");
  const diff = Math.round((due - today) / 86400000);
  const text = diff === 0 ? t("today") : diff === 1 ? t("tomorrow") : diff === -1 ? t("yesterday")
    : due.toLocaleDateString(LOCALE[getLang()], { day: "numeric", month: "short" });
  return h("span", { class: diff < 0 ? "overdue" : "" }, "📅 " + text);
}
function emptyState(mascot, text) {
  return h("div", { class: "empty" }, h("img", { src: MASCOT[mascot], alt: "" }), h("p", {}, text));
}
function groupReactions(list) {
  const map = new Map();
  for (const r of list || []) {
    const g = map.get(r.emoji) || { count: 0, mine: false };
    g.count++; if (r.user_id === state.me.id) g.mine = true;
    map.set(r.emoji, g);
  }
  return map;
}
const pad = (n) => String(n).padStart(2, "0");
const localDate = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDate = (d) => new Date(d + "T00:00:00").toLocaleDateString(LOCALE[getLang()], { day: "numeric", month: "short" });
const areaById = (id) => state.areas.find((a) => a.id === id) || null;
function repeatLabel(rule) {
  if (!rule) return null;
  if (REPEAT_SIMPLE.includes(rule)) return "🔁 " + t("r_short_" + rule);
  const [kind, n] = rule.split(":");
  return "🔁 " + t("r_short_" + kind, { n });
}
function areaChip(area) {
  return area ? h("span", { class: "area-chip c-" + area.color }, `${area.emoji} ${area.name}`) : null;
}
async function loadAreas() { state.areas = await api("GET", "/api/areas"); }

async function setStatus(task, status, e) {
  const r = await api("PATCH", `/api/tasks/${task.id}`, { status, today: localDate() });
  if (r.repeated_to) { celebrate(e?.clientX, e?.clientY, ["🔁", "🎉", "🐾"]); toast(t("repeated_to", { date: fmtDate(r.repeated_to) }), 3200); }
  else if (status === "done") { celebrate(e?.clientX, e?.clientY); toast(t("done_jokes")); }
  else if (status === "later") { celebrate(e?.clientX, e?.clientY, ["🦥", "💤"]); toast(t("later_jokes")); }
  else haptic();
}

// ---------- tasks ----------
const SCOPE = { home: () => "home", me: () => String(state.me.id), partner: () => String(state.partner.id) };

// The coming weekend (this Saturday and Sunday; on Sunday it is today and yesterday).
function weekendDates() {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const sat = new Date(d); sat.setDate(d.getDate() + (day === 0 ? -1 : 6 - day));
  const sun = new Date(sat); sun.setDate(sat.getDate() + 1);
  return [localDate(sat), localDate(sun)];
}

function applyFilters(tasks) {
  const f = state.filter, today = localDate();
  const weekEnd = localDate(new Date(Date.now() + 6 * 86400000));
  let list = tasks.filter((x) => {
    if (f.area === "none" ? x.area_id !== null : f.area !== null && x.area_id !== f.area) return false;
    if (f.label && !x.labels.includes(f.label)) return false;
    if (f.when === "today") return x.status !== "done" && x.due_date && x.due_date <= today;
    if (f.when === "week") return x.status !== "done" && x.due_date && x.due_date <= weekEnd;
    if (f.when === "weekend") { const [sat, sun] = weekendDates(); return x.due_date >= sat && x.due_date <= sun; }
    if (f.when === "overdue") return x.status !== "done" && x.due_date && x.due_date < today;
    return true;
  });
  const byDue = (a, b) => (a.due_date || "9999") < (b.due_date || "9999") ? -1 : (a.due_date || "9999") > (b.due_date || "9999") ? 1 : 0;
  if (f.sort === "due") list = [...list].sort((a, b) => byDue(a, b) || a.priority - b.priority);
  else if (f.sort === "priority") list = [...list].sort((a, b) => a.priority - b.priority || byDue(a, b));
  else if (f.sort === "new") list = [...list].sort((a, b) => b.created_at - a.created_at);
  return list; // "smart": server order (status, date, priority)
}

function activeFilterCount() {
  const f = state.filter;
  return (f.area !== null) + (f.label !== null) + (f.when === "overdue") + (f.sort !== "smart");
}

// One calm row: two quick toggles + one "Filter" button. Everything else lives in the filter sheet.
function filterBar() {
  const f = state.filter;
  const set = (patch) => { Object.assign(state.filter, patch); haptic(); render(); };
  const chip = (on, label, onclick, extra = "") => h("button", { type: "button", class: "chip " + (on ? "on " : "") + extra, onclick }, label);
  const n = activeFilterCount();
  const area = f.area !== null && f.area !== "none" ? areaById(f.area) : null;
  return h("div", { class: "chips filters" },
    chip(f.when === "today", t("f_today"), () => set({ when: f.when === "today" ? "all" : "today" })),
    chip(f.when === "week", t("f_week"), () => set({ when: f.when === "week" ? "all" : "week" })),
    chip(f.when === "weekend", t("f_weekend"), () => set({ when: f.when === "weekend" ? "all" : "weekend" })),
    chip(n > 0, t("filter") + (n ? ` · ${n}` : ""), () => openFilterSheet()),
    area ? chip(true, `${area.emoji} ${area.name} ✕`, () => set({ area: null }), "c-" + area.color) : null,
    f.label ? chip(true, `#${f.label} ✕`, () => set({ label: null }), "label-on") : null,
  );
}

function openFilterSheet() {
  const draft = { ...state.filter };
  const box = h("div");
  const group = (title, items) => [h("label", {}, title), h("div", { class: "chips" }, items)];
  const pick = (key, value, label, extra = "") => h("button", { type: "button", class: "chip " + (draft[key] === value ? "on " : "") + extra,
    onclick: () => { draft[key] = draft[key] === value && key !== "sort" && key !== "when" ? null : value; draw(); } }, label);
  const draw = () => fill(box,
    h("h2", {}, h("img", { src: MASCOT.freia, alt: "" }), t("filter_title")),
    group(t("when_label"), ["all", "today", "week", "overdue"].map((w) => pick("when", w, t("f_" + w)))),
    state.areas.length ? group(t("area"), [...state.areas.map((a) => pick("area", a.id, `${a.emoji} ${a.name}`, "c-" + a.color)), pick("area", "none", t("f_no_area"))]) : null,
    state.knownLabels.length ? group(t("labels"), state.knownLabels.map((l) => pick("label", l, "#" + l))) : null,
    group(t("sort"), ["smart", "due", "priority", "new"].map((v) => pick("sort", v, t("sort_" + v)))),
    h("div", { class: "row" },
      h("button", { type: "button", class: "btn ghost", onclick: () => { Object.assign(state.filter, { when: "all", area: null, label: null, sort: "smart" }); closeSheet(); render(); } }, t("reset")),
      h("button", { type: "button", class: "btn", onclick: () => { Object.assign(state.filter, draft); closeSheet(); haptic(); render(); } }, t("show"))),
  );
  draw();
  openSheet(box);
}

async function renderTasks() {
  const [tasks, proposals] = await Promise.all([api("GET", "/api/tasks?scope=" + SCOPE[state.tab]()), state.tab === "home" ? api("GET", "/api/proposals").catch(() => []) : [], loadAreas()]);
  const view = $("view");
  const banner = [state.tab === "home" ? notifyBanner() : null, ...(proposals || []).filter((p) => p.to_id === state.me.id && !p.answer).slice(0, 3).map(proposalCard)];
  if (!tasks.length) {
    const key = { home: "empty_home", me: "empty_me", partner: "empty_partner" }[state.tab];
    fill(view, banner, emptyState("freia", t(key, { name: state.partner.name })));
    return;
  }
  state.knownLabels = [...new Set(tasks.flatMap((x) => x.labels))].sort();
  const list = applyFilters(tasks);
  if (!list.length) {
    fill(view, banner, filterBar(), state.filter.when === "weekend"
      ? [emptyState("freia", t("weekend_empty")), h("button", { type: "button", class: "btn", onclick: () => openTaskForm(null) }, t("weekend_add"))]
      : emptyState("freia", t("nothing_filtered")));
    return;
  }
  const by = (st) => list.filter((x) => st.includes(x.status));
  const open = by(["todo", "doing"]), later = by(["later"]), done = by(["done"]);
  // Drag to reorder: only in the normal order, inside a group of the same status and date.
  const groupOf = (x) => `${x.status}|${x.due_date || "-"}`;
  const sizes = new Map();
  if (state.filter.sort === "smart") for (const x of list) if (x.status !== "done") sizes.set(groupOf(x), (sizes.get(groupOf(x)) || 0) + 1);
  const cardFor = (x) => { const c = taskCard(x); c.dataset.id = x.id; c.dataset.group = groupOf(x); if ((sizes.get(groupOf(x)) || 0) > 1) addDragHandle(c); return c; };
  fill(view, banner, filterBar(),
    open.length ? [h("div", { class: "section-title" }, t("sec_todo")), ...open.map(cardFor)] : null,
    later.length ? [h("div", { class: "section-title" }, t("sec_later")), ...later.map(cardFor)] : null,
    done.length ? [h("div", { class: "section-title" }, t("sec_done")), ...done.map(cardFor)] : null,
  );
}

// Drag a card by its ⠿ handle (mouse or finger). The card follows the pointer and is dropped
// into its new place among the tasks of the same date when released.
function addDragHandle(card) {
  const handle = h("button", { type: "button", class: "drag-handle", "aria-label": t("drag"), onclick: (e) => e.stopPropagation() }, "⠿");
  handle.addEventListener("pointerdown", (e) => {
    e.preventDefault(); e.stopPropagation();
    const group = card.dataset.group, parent = card.parentNode, startY = e.clientY;
    const groupIds = () => [...parent.children].filter((c) => c.dataset.group === group).map((c) => c.dataset.id).join();
    const before = groupIds();
    card.classList.add("dragging"); haptic();
    try { handle.setPointerCapture(e.pointerId); } catch {}
    const move = (ev) => { card.style.transform = `translateY(${ev.clientY - startY}px) scale(1.02)`; };
    const up = (ev) => {
      handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", up); handle.removeEventListener("pointercancel", up);
      card.classList.remove("dragging"); card.style.transform = "";
      if (ev.type === "pointercancel") return;
      const others = [...parent.children].filter((c) => c !== card && c.dataset.group === group);
      const next = others.find((c) => { const r = c.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; });
      if (next) next.before(card); else others[others.length - 1]?.after(card);
      const now = groupIds();
      if (now !== before) guard(async () => { await api("POST", "/api/tasks/reorder", { ids: now.split(",").map(Number) }); haptic(); });
    };
    handle.addEventListener("pointermove", move); handle.addEventListener("pointerup", up); handle.addEventListener("pointercancel", up);
  });
  card.append(handle);
}

function taskCard(task) {
  const reacts = groupReactions(task.reactions);
  const check = h("button", {
    class: "check " + task.status, "aria-label": t("status"),
    onclick: (e) => { e.stopPropagation(); guard(async () => { await setStatus(task, NEXT_STATUS[task.status], e); render(); }); },
  }, CHECK_ICON[task.status]);
  const icons = [
    repeatLabel(task.repeat_rule) ? "🔁" : null,
    task.remind_at && !task.reminded ? "🔔" : null,
    task.checklist_total ? `☑️ ${task.checklist_done}/${task.checklist_total}` : null,
    task.shop_list_id ? `🛒 ${task.shop_open}` : null,
    task.comment_count ? "💬 " + task.comment_count : null,
    task.rps_moved?.length ? "✊✌️✋" : null,
    reacts.size ? [...reacts.keys()].join("") : null,
  ].filter(Boolean).join("  ");
  return h("div", { class: `card ${task.status} prio-${task.priority}`, onclick: () => openTask(task) },
    check,
    h("div", { class: "body" },
      h("div", { class: "title" }, task.priority < 4 ? h("span", { class: "flag p" + task.priority, "aria-label": "P" + task.priority }, "⚑ ") : null, task.title),
      h("div", { class: "meta" },
        ["doing", "later"].includes(task.status) ? h("span", { class: "pill " + task.status }, t("st_" + task.status)) : null,
        areaChip(areaById(task.area_id)),
        dueLabel(task.due_date),
        state.tab === "home" ? h("span", { class: "who" }, task.assignee_id ? t("for", { name: personName(task.assignee_id) }) : t("both")) : null,
        state.tab !== "home" && task.created_by !== state.me.id ? h("span", {}, t("by", { name: personName(task.created_by) })) : null,
        icons ? h("span", { class: "icons" }, icons) : null,
      ),
    ),
  );
}

function assigneeSeg(current, onChange) {
  const opts = [[state.me.id, "🙋 " + state.me.name], [state.partner.id, "💞 " + state.partner.name], [null, t("both")]];
  const seg = h("div", { class: "seg" });
  const draw = (val) => fill(seg, opts.map(([id, label]) =>
    h("button", { type: "button", class: id === val ? "on" : "", onclick: () => { onChange(id); draw(id); } }, label)));
  draw(current);
  return seg;
}

function toLocalInput(ms) {
  if (!ms) return "";
  const d = new Date(ms);
  return `${localDate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function openTaskForm(task) {
  const defaultAssignee = state.tab === "me" ? state.me.id : state.tab === "partner" ? state.partner.id : null;
  let assignee = task ? task.assignee_id : defaultAssignee;
  let priority = task?.priority ?? 4;
  let areaId = task ? task.area_id : (typeof state.filter.area === "number" ? state.filter.area : null);
  let dueValue = task?.due_date || (state.filter.when === "weekend" ? weekendDates()[0] : "");
  const title = h("input", { type: "text", maxlength: "200", placeholder: t("what_ph"), value: task?.title || "", class: "big-input" });

  // When: quick chips + a date picker
  const today = localDate(), tomorrow = localDate(new Date(Date.now() + 86400000));
  const [sat, sun] = weekendDates();
  const quick = [["", t("no_date")], [today, t("today")], [tomorrow, t("tomorrow")]];
  if (sat > tomorrow) quick.push([sat, t("saturday")]);
  if (sun > tomorrow) quick.push([sun, t("sunday")]);
  const isQuick = (v) => quick.some(([q]) => q === v);
  const due = h("input", { type: "date", value: dueValue, class: "date-inline" });
  const whenChips = h("div", { class: "chips" });
  const drawWhen = () => fill(whenChips,
    quick.map(([v, label]) =>
      h("button", { type: "button", class: "chip " + (dueValue === v ? "on" : ""), onclick: () => { dueValue = v; due.value = v; drawWhen(); } }, label)),
    h("button", { type: "button", class: "chip " + (dueValue && !isQuick(dueValue) ? "on" : ""), onclick: () => { due.showPicker?.(); due.focus(); } },
      dueValue && !isQuick(dueValue) ? "📅 " + fmtDate(dueValue) : t("pick_date")),
    due);
  due.addEventListener("change", () => { dueValue = due.value; drawWhen(); });
  drawWhen();

  // --- advanced options (hidden by default) ---
  const areaChips = h("div", { class: "chips" });
  const drawAreas = () => fill(areaChips, state.areas.map((a) => h("button", { type: "button", class: `chip c-${a.color} ${areaId === a.id ? "on" : ""}`,
    onclick: () => { areaId = areaId === a.id ? null : a.id; drawAreas(); } }, `${a.emoji} ${a.name}`)));
  drawAreas();
  let shopListId = task ? task.shop_list_id : null;
  const shopChips = h("div", { class: "chips" });
  const drawShop = () => fill(shopChips, state.shopLists.map((l) => h("button", { type: "button", class: "chip " + (shopListId === l.id ? "on" : ""),
    onclick: () => { shopListId = shopListId === l.id ? null : l.id; drawShop(); } }, `${l.emoji} ${l.name}`)));
  loadShopLists().then(drawShop).catch(() => {});
  const prioRow = h("div", { class: "chips" });
  const drawPrio = () => fill(prioRow, PRIORITIES.map((p) => h("button", { type: "button", class: `chip prio-chip p${p} ${p === priority ? "on" : ""}`,
    onclick: () => { priority = p; drawPrio(); } }, t("p" + p))));
  drawPrio();
  const rule = task?.repeat_rule || "";
  const [rKind, rN] = rule.includes(":") ? rule.split(":") : [rule || "none", "2"];
  const repeatSel = h("select", {}, ["none", ...REPEAT_SIMPLE, "days", "weeks", "months"].map((v) =>
    h("option", { value: v, selected: v === rKind }, t("r_" + v))));
  const nInput = h("input", { type: "number", min: "1", max: "365", value: rN || "2", class: "n-input" });
  const nRow = h("div", { class: "row n-row" }, h("span", { class: "note" }, t("every_n")), nInput);
  const syncN = () => (nRow.style.display = ["days", "weeks", "months"].includes(repeatSel.value) ? "" : "none");
  repeatSel.addEventListener("change", syncN); syncN();
  const remind = h("input", { type: "datetime-local", value: toLocalInput(task?.remind_at) });
  const labels = h("input", { type: "text", maxlength: "200", placeholder: t("labels_ph"), value: (task?.labels || []).join(", ") });
  const checklist = task ? null : h("textarea", { maxlength: "4000", placeholder: "…" });
  const notes = h("textarea", { maxlength: "2000", placeholder: t("notes_ph") });
  notes.value = task?.notes || "";

  const hasAdvanced = !!task && (task.area_id || task.shop_list_id || task.priority < 4 || task.repeat_rule || task.remind_at || task.labels.length || task.notes);
  const advanced = h("div", { class: "advanced" },
    state.areas.length ? [h("label", {}, t("area")), areaChips] : null,
    h("label", {}, t("shop_list_link")), shopChips,
    h("label", {}, t("priority")), prioRow,
    h("label", {}, t("repeat")), repeatSel, nRow,
    h("label", {}, t("remind")), remind, h("p", { class: "note hint" }, t("remind_hint")),
    checklist ? [h("label", {}, t("checklist_new")), checklist] : null,
    h("label", {}, t("labels")), labels,
    h("label", {}, t("notes")), notes,
  );
  advanced.style.display = hasAdvanced ? "" : "none";
  const toggle = h("button", { type: "button", class: "link-btn", onclick: () => {
    const open = advanced.style.display === "none";
    advanced.style.display = open ? "" : "none";
    toggle.textContent = open ? t("less_options") : t("more_options");
  } }, hasAdvanced ? t("less_options") : t("more_options"));

  const save = h("button", { class: "btn", type: "submit" }, task ? t("save") : t("add_task"));
  const form = h("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      save.disabled = true;
      await guard(async () => {
        const rv = repeatSel.value;
        const body = {
          title: title.value, notes: notes.value, due_date: dueValue || null, assignee_id: assignee, area_id: areaId, priority,
          labels: labels.value.split(",").map((x) => x.trim()).filter(Boolean),
          repeat_rule: rv === "none" ? null : REPEAT_SIMPLE.includes(rv) ? rv : `${rv}:${Math.max(1, Math.min(365, Number(nInput.value) || 1))}`,
          remind_at: remind.value ? new Date(remind.value).getTime() : null,
          shop_list_id: shopListId,
        };
        if (checklist) body.checklist = checklist.value.split("\n").map((x) => x.trim()).filter(Boolean);
        if (task) await api("PATCH", `/api/tasks/${task.id}`, body);
        else await api("POST", "/api/tasks", body);
        closeSheet(); haptic(); render();
      });
      save.disabled = false;
    },
  },
    h("h2", {}, h("img", { src: MASCOT.freia, alt: "" }), task ? t("edit_task") : t("new_task")),
    title,
    h("label", {}, t("for_whom")), assigneeSeg(assignee, (v) => (assignee = v)),
    h("label", {}, t("when")), whenChips,
    toggle, advanced,
    save,
  );
  openSheet(form);
  setTimeout(() => title.focus(), 50);
}

// "Who does it?" box: rock-paper-scissors with your partner, or let Freia pick.
function whoDoesBox(task, redraw, freiaSaid, onFreia) {
  const partnerMoved = task.rps_moved.includes(state.partner.id);
  const iMoved = task.rps_moved.includes(state.me.id);
  const status = iMoved ? t("rps_you_moved", { name: state.partner.name })
    : partnerMoved ? t("rps_their_turn", { name: state.partner.name }) : t("rps_pick");
  const play = (move, e) => guard(async () => {
    haptic("medium");
    const r = await api("POST", `/api/tasks/${task.id}/rps`, { move });
    const vars = { mine: MOVE_EMOJI[r.mine || move], theirs: MOVE_EMOJI[r.theirs] || "", name: state.partner.name };
    if (r.waiting) toast(t("rps_waiting", vars));
    else if (r.result === "tie") toast(t("rps_tie", vars), 3500);
    else if (r.result === "win") { celebrate(e.clientX, e.clientY, ["🏆", "😎", "🎉"]); toast(t("rps_win", vars), 3500); }
    else { celebrate(e.clientX, e.clientY, ["😿", "🧹"]); toast(t("rps_lose", vars), 3500); }
    await redraw(); render();
  });
  const freia = (e) => guard(async () => {
    const btn = e.currentTarget;
    btn.disabled = true; btn.textContent = t("freia_thinking");
    haptic("medium");
    const pick = [state.me, state.partner][randomIndex(2)];
    try {
      await Promise.all([api("PATCH", `/api/tasks/${task.id}`, { assignee_id: pick.id }), new Promise((r) => setTimeout(r, 900))]);
    } catch (err) { btn.disabled = false; btn.textContent = t("freia_decides"); throw err; }
    onFreia(t("freia_result", { name: pick.name }));
    await redraw(); render();
    const box = $("sheet").querySelector(".freia-said");
    if (box) { const r = box.getBoundingClientRect(); celebrate(r.left + r.width / 2, r.top, ["🐾", "🐈", "✨"]); box.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
  });
  return h("div", { class: "card who-box" },
    h("div", { class: "title" }, t("who_does")),
    h("p", { class: "note" }, status),
    h("div", { class: "seg" }, ["rock", "scissors", "paper"].map((m) =>
      h("button", { type: "button", class: "rps-btn", disabled: iMoved, onclick: (e) => play(m, e) }, t(m)))),
    freiaSaid ? h("div", { class: "freia-said" }, h("img", { src: MASCOT.freia, alt: "" }), freiaSaid) : null,
    h("button", { type: "button", class: "btn ghost", onclick: freia }, t("freia_decides")),
  );
}

async function openTask(task) {
  const body = h("div");
  let freiaSaid = null;
  const draw = async () => {
    const [comments, fresh, items] = await Promise.all([
      api("GET", `/api/tasks/${task.id}/comments`),
      api("GET", `/api/tasks/${task.id}`).catch(() => null),
      api("GET", `/api/tasks/${task.id}/checklist`),
    ]);
    if (!fresh) { closeSheet(); render(); return; }
    task = fresh;
    const shopBox = task.shop_list_id ? await linkedShopBox(task, draw) : null;
    const reacts = groupReactions(task.reactions);
    const statusSeg = h("div", { class: "seg status-seg" }, STATUSES.map((s) =>
      h("button", { type: "button", class: s === task.status ? "on" : "", onclick: (e) => guard(async () => {
        await setStatus(task, s, e); await draw(); render();
      }) }, t("st_" + s))));
    const reactRow = h("div", { class: "reactions" }, state.emojis.map((e) => {
      const g = reacts.get(e);
      return h("button", { type: "button", class: g?.mine ? "mine" : "", onclick: () => guard(async () => {
        haptic(); await api("POST", `/api/tasks/${task.id}/reactions`, { emoji: e }); await draw(); render();
      }) }, e, g ? h("small", {}, g.count) : null);
    }));
    const list = h("div", { class: "comments" }, comments.map((c) =>
      h("div", { class: "bubble " + (c.author_id === state.me.id ? "mine" : "") },
        h("div", { class: "by" }, c.author_name || "?"), c.text)));
    const checklistBox = h("div", { class: "checklist" },
      items.map((it) => h("div", { class: "check-item " + (it.done ? "done" : "") },
        h("button", { type: "button", class: "check small " + (it.done ? "done" : ""), onclick: (e) => guard(async () => {
          await api("PATCH", `/api/checklist/${it.id}`, { done: !it.done });
          if (!it.done && items.filter((x) => x.done).length + 1 === items.length) celebrate(e.clientX, e.clientY, ["☑️", "🐾"]);
          else haptic();
          await draw(); render();
        }) }, it.done ? "✓" : ""),
        h("span", { class: "check-text" }, it.text),
        h("button", { type: "button", class: "x-btn", "aria-label": "✕", onclick: () => guard(async () => {
          await api("DELETE", `/api/checklist/${it.id}`); await draw(); render();
        }) }, "✕"))));
    const newItem = h("input", { type: "text", maxlength: "200", placeholder: t("checklist_ph") });
    const checklistForm = h("form", { class: "quick-add", onsubmit: async (e) => {
      e.preventDefault();
      if (!newItem.value.trim()) return;
      await guard(async () => { await api("POST", `/api/tasks/${task.id}/checklist`, { text: newItem.value }); await draw(); render(); });
      setTimeout(() => body.querySelector(".checklist + form input")?.focus(), 30);
    } }, newItem, h("button", { type: "submit", "aria-label": "+" }, "＋"));
    const input = h("input", { type: "text", maxlength: "1000", placeholder: t("comment_ph") });
    const commentForm = h("form", { class: "quick-add", style: "margin-top:10px", onsubmit: async (e) => {
      e.preventDefault();
      if (!input.value.trim()) return;
      await guard(async () => { await api("POST", `/api/tasks/${task.id}/comments`, { text: input.value }); await draw(); render(); });
    } }, input, h("button", { type: "submit", "aria-label": "➤" }, "➤"));

    const whoSlot = h("div");
    const whoOpen = task.rps_moved.length > 0 || freiaSaid;
    const who = () => whoDoesBox(task, draw, freiaSaid, (text) => { freiaSaid = text; });
    fill(whoSlot, whoOpen ? who()
      : h("button", { type: "button", class: "btn ghost", onclick: () => fill(whoSlot, who()) }, t("who_does")));
    fill(body,
      h("h2", {}, h("img", { src: MASCOT.freia, alt: "" }), task.title),
      h("div", { class: "meta" }, task.assignee_id ? t("for", { name: personName(task.assignee_id) }) : t("both"),
        task.priority < 4 ? h("span", { class: "prio-flag p" + task.priority }, "⚑ P" + task.priority) : null,
        areaChip(areaById(task.area_id)), dueLabel(task.due_date), repeatLabel(task.repeat_rule),
        task.remind_at && !task.reminded ? h("span", {}, "🔔 " + new Date(task.remind_at).toLocaleString(LOCALE[getLang()], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })) : null,
        task.todoist_id ? t("from_todoist") : null),
      task.labels.length ? h("div", { class: "labels" }, task.labels.map((l) => h("span", { class: "label-chip" }, "#" + l))) : null,
      task.notes ? h("p", { class: "note", style: "white-space:pre-wrap" }, task.notes) : null,
      statusSeg,
      shopBox,
      h("label", {}, t("checklist") + (items.length ? ` ${items.filter((x) => x.done).length}/${items.length}` : "")), checklistBox, checklistForm,
      h("label", {}, t("comments")), list, commentForm,
      reactRow,
      task.status !== "done" ? whoSlot : null,
      h("div", { class: "row" },
        h("button", { class: "btn ghost", type: "button", onclick: () => openTaskForm(task) }, t("edit")),
        h("button", { class: "btn danger", type: "button", onclick: () => confirmDelete(task) }, t("del"))),
    );
    list.scrollTop = list.scrollHeight;
  };
  openSheet(body);
  await guard(draw);
}

function confirmDelete(task) {
  const doIt = () => guard(async () => { await api("DELETE", `/api/tasks/${task.id}`); closeSheet(); render(); toast(t("deleted")); });
  if (tg?.showConfirm) tg.showConfirm(t("confirm_delete"), (ok) => ok && doIt());
  else if (confirm(t("confirm_delete"))) doIt();
}

// ---------- shopping (the panda's corner) ----------
const photoCache = new Map();
async function photoUrl(id) {
  if (!photoCache.has(id)) photoCache.set(id, api("GET", `/api/shopping/${id}/photo`).then((b) => URL.createObjectURL(b)));
  return photoCache.get(id);
}

const SHOP_LIST_KEY = "ourhome.shoplist";
async function loadShopLists() {
  state.shopLists = await api("GET", "/api/shopping/lists");
  if (!state.shopList) { try { state.shopList = Number(localStorage.getItem(SHOP_LIST_KEY)) || null; } catch {} }
  if (!state.shopLists.some((l) => l.id === state.shopList)) state.shopList = state.shopLists[0]?.id ?? null;
  return state.shopLists;
}
function pickShopList(id) { state.shopList = id; try { localStorage.setItem(SHOP_LIST_KEY, String(id)); } catch {} }

function shopSwitch() {
  return h("div", { class: "seg shop-switch" },
    [["lists", t("shop_lists")], ["ideas", t("cook_ideas")]].map(([v, label]) =>
      h("button", { type: "button", class: state.shopView === v ? "on" : "", onclick: () => { state.shopView = v; haptic(); render(); } }, label)));
}

async function renderShopping() {
  if (state.shopView === "ideas") return renderIdeas();
  await loadShopLists();
  const list = state.shopLists.find((l) => l.id === state.shopList);
  const items = list ? await api("GET", `/api/shopping?list=${list.id}`) : [];
  const view = $("view");

  // List switcher: tap a list to open it; tap the open list again (⋯) for its settings; "+" adds a list.
  const tabs = h("div", { class: "chips list-chips" },
    state.shopLists.map((l) => {
      const active = l.id === state.shopList;
      return h("button", { type: "button", class: "chip " + (active ? "on" : ""),
        onclick: () => { if (active) openShopListForm(l); else { pickShopList(l.id); haptic(); render(); } } },
        `${l.emoji} ${l.name}`, l.open_count ? h("small", { class: "count" }, " " + l.open_count) : null, active ? h("span", { class: "more-dot" }, " ⋯") : null);
    }),
    h("button", { type: "button", class: "chip add-chip", "aria-label": t("shop_list_new"), onclick: () => openShopListForm(null) }, "＋"));
  if (!list) { fill(view, shopSwitch(), tabs); return; }

  // One field to add; amount, photo and list are in the item's sheet.
  const name = h("input", { type: "text", maxlength: "120", placeholder: t("shop_ph"), autocomplete: "off" });
  const addItem = (text) => guard(async () => {
    await api("POST", "/api/shopping", { name: text, list_id: list.id }); haptic();
    state.refocusShop = true; render();
  });
  const add = h("form", { class: "quick-add", onsubmit: async (e) => {
    e.preventDefault();
    if (!name.value.trim()) return;
    await addItem(name.value);
  } }, name, h("button", { type: "submit", "aria-label": "+" }, "＋"));
  const sugBox = h("div", { class: "chips suggest" });
  const history = await api("GET", "/api/shopping/history").catch(() => []);
  const inList = items.filter((i) => !i.done).map((i) => normName(i.name));
  const drawSug = () => {
    const sugs = document.activeElement === name || name.value ? suggestItems(name.value, history, inList) : [];
    fill(sugBox, sugs.map((sg) => h("button", { type: "button", class: "chip" + (sg.own ? " own" : ""),
      onpointerdown: (e) => e.preventDefault(), // keep the keyboard open
      onclick: () => { name.value = ""; addItem(sg.name); } },
      sg.name,
      sg.own && name.value ? h("span", { class: "forget", "aria-label": "✕", onclick: (e) => {
        e.stopPropagation();
        guard(async () => {
          await api("DELETE", `/api/shopping/history?name=${encodeURIComponent(sg.name)}`);
          history.splice(history.findIndex((x) => x.name === sg.name), 1); drawSug();
        });
      } }, " ✕") : null)));
  };
  name.addEventListener("input", drawSug);
  name.addEventListener("focus", drawSug);
  name.addEventListener("blur", () => setTimeout(drawSug, 150));
  if (state.refocusShop) { state.refocusShop = false; setTimeout(() => name.focus(), 0); }

  const linked = list.tasks.length
    ? h("button", { type: "button", class: "link-btn linked-task", onclick: () => openTask({ id: list.tasks[0].id }) }, "🐾 " + list.tasks[0].title)
    : null;
  if (!items.length) { fill(view, shopSwitch(), tabs, add, sugBox, linked, emptyState("panda", t("empty_shop"))); return; }
  const open = items.filter((i) => !i.done), done = items.filter((i) => i.done);
  fill(view, shopSwitch(), tabs, add, sugBox, linked,
    open.map(shopCard),
    done.length ? [h("div", { class: "section-title" }, t("sec_basket")), ...done.map(shopCard),
      h("button", { class: "btn ghost", onclick: () => guard(async () => {
        const r = await api("POST", `/api/shopping/clear-done?list=${list.id}`); toast(t("cleared", { n: r.removed })); render();
      }) }, t("clear_bought"))] : null,
  );
}

// ---------- shopping suggestions ----------
const normName = (x) => x.toLowerCase().replace(/ґ/g, "г").replace(/[ʼ'’`]/g, "").replace(/\s+/g, " ").trim();
const LANG_COL = { uk: 0, en: 1, de: 2 };
/** What you've bought before first (most often first), then common products. Leaves out what's already on the list. */
function suggestItems(query, history, inList) {
  const q = normName(query);
  const seen = new Set(inList), out = [];
  const push = (n, own) => { const k = normName(n); if (!seen.has(k)) { seen.add(k); out.push({ name: n, own }); } };
  if (!q) { for (const x of history.slice(0, 8)) push(x.name, true); return out.slice(0, 8); }
  const hit = (n) => { const k = normName(n); return k !== q && (k.startsWith(q) || k.includes(" " + q)); };
  for (const x of history) if (hit(x.name)) push(x.name, true);
  const cyr = /[а-яіїєґ]/i.test(query), col = LANG_COL[getLang()] ?? 0;
  const starts = [], inside = [];
  for (const p of PRODUCTS) {
    const hits = p.filter(hit);
    if (!hits.length) continue;
    // Added in the language you typed: Cyrillic is Ukrainian; Latin is your app language if it matches, else the one that matched.
    const pick = cyr ? p[0] : hits.includes(p[col]) && col ? p[col] : hits.find((x) => x !== p[0]) || hits[0];
    (normName(pick).startsWith(q) ? starts : inside).push(pick);
  }
  for (const n of [...starts, ...inside]) push(n, false);
  return out.slice(0, 8);
}

// "Make a task" from a list: short form with the title filled in; the task links to the list.
function openShopTaskForm(list) {
  let assignee = null;
  const title = h("input", { type: "text", maxlength: "200", value: t("shop_task_title", { name: list.name }), class: "big-input" });
  const today = localDate(), tomorrow = localDate(new Date(Date.now() + 86400000));
  let dueValue = "";
  const whenChips = h("div", { class: "chips" });
  const drawWhen = () => fill(whenChips, [["", t("no_date")], [today, t("today")], [tomorrow, t("tomorrow")]].map(([v, label]) =>
    h("button", { type: "button", class: "chip " + (dueValue === v ? "on" : ""), onclick: () => { dueValue = v; drawWhen(); } }, label)));
  drawWhen();
  openSheet(h("form", { onsubmit: async (e) => {
    e.preventDefault();
    await guard(async () => {
      await api("POST", "/api/tasks", { title: title.value, assignee_id: assignee, due_date: dueValue || null, shop_list_id: list.id });
      closeSheet(); haptic(); toast(t("task_made")); render();
    });
  } },
    h("h2", {}, h("img", { src: MASCOT.freia, alt: "" }), t("new_task")),
    title,
    h("label", {}, t("for_whom")), assigneeSeg(assignee, (v) => (assignee = v)),
    h("label", {}, t("when")), whenChips,
    h("button", { class: "btn", type: "submit" }, t("add_task"))));
}

const LIST_EMOJIS = ["🛒", "🥕", "🍎", "🥖", "🧀", "🥩", "🐟", "🍷", "☕", "🏠", "🧹", "🧴", "🧻", "💊", "🐾", "🐱", "🎁", "🎄", "👶", "🌱", "🔧", "👕", "📚", "✈️"];

// List settings: emoji, name, linked task, delete.
function openShopListForm(list) {
  let emoji = list?.emoji || "🛒";
  const name = h("input", { type: "text", maxlength: "40", placeholder: t("shop_list_ph"), value: list?.name || "", class: "big-input" });
  const grid = h("div", { class: "emoji-grid" });
  const own = h("input", { type: "text", maxlength: "8", placeholder: t("own_emoji"), class: "emoji-own" });
  const drawGrid = () => fill(grid, LIST_EMOJIS.map((e) => h("button", { type: "button", class: e === emoji ? "on" : "",
    onclick: () => { emoji = e; own.value = ""; drawGrid(); } }, e)));
  own.addEventListener("input", () => { if (own.value.trim()) { emoji = own.value.trim(); drawGrid(); } });
  drawGrid();
  const del = () => {
    const doIt = () => guard(async () => {
      await api("DELETE", `/api/shopping/lists/${list.id}`); state.shopList = null; closeSheet(); render();
    });
    if (tg?.showConfirm) tg.showConfirm(t("shop_list_del_confirm"), (ok) => ok && doIt()); else if (confirm(t("shop_list_del_confirm"))) doIt();
  };
  openSheet(h("form", { onsubmit: async (e) => {
    e.preventDefault();
    await guard(async () => {
      const body = { name: name.value, emoji: emoji || "🛒" };
      if (list) await api("PATCH", `/api/shopping/lists/${list.id}`, body);
      else { const made = await api("POST", "/api/shopping/lists", body); pickShopList(made.id); }
      closeSheet(); haptic(); render();
    });
  } },
    h("h2", {}, h("img", { src: MASCOT.panda, alt: "" }), list ? t("shop_list_edit") : t("shop_list_new")),
    name,
    h("label", {}, t("list_icon")), grid, own,
    h("button", { class: "btn", type: "submit" }, t("save")),
    list && !list.tasks.length ? h("button", { class: "btn ghost", type: "button", onclick: () => openShopTaskForm(list) }, t("make_task")) : null,
    list && list.tasks.length ? h("button", { class: "btn ghost", type: "button", onclick: () => openTask({ id: list.tasks[0].id }) }, "🐾 " + list.tasks[0].title) : null,
    list && state.shopLists.length > 1 ? h("button", { class: "btn danger", type: "button", onclick: del }, t("shop_list_del")) : null));
  if (!list) setTimeout(() => name.focus(), 50);
}

// Inside a task: the linked list's items, tick them off right there.
async function linkedShopBox(task, redraw) {
  if (!state.shopLists.length) await loadShopLists().catch(() => {});
  const list = state.shopLists.find((l) => l.id === task.shop_list_id);
  const items = await api("GET", `/api/shopping?list=${task.shop_list_id}`);
  const open = items.filter((i) => !i.done);
  const newItem = h("input", { type: "text", maxlength: "120", placeholder: t("shop_ph") });
  return h("div", { class: "linked-shop" },
    h("label", {}, `${list ? list.emoji + " " + list.name : "🛒"} ${open.length ? `(${open.length})` : ""}`),
    h("div", { class: "checklist" }, items.map((it) => h("div", { class: "check-item " + (it.done ? "done" : "") },
      h("button", { type: "button", class: "check small " + (it.done ? "done" : ""), onclick: (e) => guard(async () => {
        await api("PATCH", `/api/shopping/${it.id}`, { done: !it.done });
        if (!it.done) celebrate(e.clientX, e.clientY, ["🐼", "🛒"]); await redraw(); render();
      }) }, it.done ? "✓" : ""),
      h("span", { class: "check-text" }, it.qty ? `${it.name} × ${it.qty}` : it.name)))),
    h("form", { class: "quick-add", onsubmit: async (e) => {
      e.preventDefault();
      if (!newItem.value.trim()) return;
      await guard(async () => { await api("POST", "/api/shopping", { name: newItem.value, list_id: task.shop_list_id }); await redraw(); render(); });
    } }, newItem, h("button", { type: "submit", "aria-label": "+" }, "＋")),
    h("button", { type: "button", class: "link-btn", onclick: () => {
      pickShopList(task.shop_list_id); state.tab = "shop"; closeSheet(); render();
    } }, t("open_list")));
}

function shopCard(item) {
  let thumb = null;
  if (item.has_photo) {
    thumb = h("img", { class: "thumb", alt: "" });
    photoUrl(item.id).then((u) => (thumb.src = u)).catch(() => {});
  }
  return h("div", { class: "card shop-item " + (item.done ? "done" : "") },
    h("button", { class: "check " + (item.done ? "done" : ""), "aria-label": "✓", onclick: (e) => guard(async () => {
      await api("PATCH", `/api/shopping/${item.id}`, { done: !item.done });
      if (!item.done) celebrate(e.clientX, e.clientY, ["🐼", "🛒"]);
      render();
    }) }, item.done ? "✓" : ""),
    h("div", { class: "body", onclick: () => openItem(item) },
      h("div", { class: "title" }, item.name, item.qty ? h("span", { class: "qty-tag" }, " × " + item.qty) : null)),
    thumb ? h("div", { onclick: () => openItem(item) }, thumb) : null,
  );
}

/** Clipboard images are usually big PNGs: turn them into a JPEG of at most 2000 px so they fit the size limit. */
async function shrinkPhoto(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const canvas = h("canvas", { width: Math.max(1, Math.round(bmp.width * k)), height: Math.max(1, Math.round(bmp.height * k)) });
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); // JPEG has no transparency
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    return (await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.88))) || blob;
  } catch { return blob; }
}

// Item sheet: change name, amount, list; add, paste or view a photo; delete.
async function openItem(item) {
  const name = h("input", { type: "text", maxlength: "120", value: item.name, class: "big-input" });
  const qty = h("input", { type: "text", maxlength: "40", value: item.qty || "", placeholder: t("qty_ph") });
  let listId = item.list_id;
  const listChips = h("div", { class: "chips" });
  const drawLists = () => fill(listChips, state.shopLists.map((l) => h("button", { type: "button", class: "chip " + (listId === l.id ? "on" : ""),
    onclick: () => { listId = l.id; drawLists(); } }, `${l.emoji} ${l.name}`)));
  drawLists();
  const img = h("img", { class: "photo-full", alt: item.name, hidden: !item.has_photo });
  // The sheet stays open after a photo is added, so a name or amount you're typing isn't lost.
  let uploading = false;
  const upload = async (f) => {
    if (uploading) return;
    if (f.size > 8 * 1024 * 1024) { toast(t("photo_big")); return; }
    uploading = true;
    await guard(async () => {
      toast(t("uploading"));
      await api("PUT", `/api/shopping/${item.id}/photo`, f, f.type || "image/jpeg");
      const url = URL.createObjectURL(f);
      photoCache.set(item.id, Promise.resolve(url));
      item.has_photo = 1; img.src = url; img.hidden = false; pasteBox.hidden = true;
      pickBtn.textContent = t("photo_change");
      haptic(); toast(t("photo_added")); render();
    });
    uploading = false;
  };
  const uploadPasted = async (blob) => upload(await shrinkPhoto(blob));
  const file = h("input", { type: "file", accept: "image/*", style: "display:none", onchange: async () => {
    const f = file.files[0];
    file.value = ""; // so the same file can be picked again
    if (f) await upload(f);
  } });
  const pickBtn = h("button", { type: "button", class: "btn ghost", onclick: () => file.click() }, item.has_photo ? t("photo_change") : "📷 " + t("add_photo"));
  // Where the app may not read the clipboard itself (some Telegram versions), this box takes a normal "Paste".
  const pasteBox = h("div", { class: "paste-box", contenteditable: "true", role: "textbox", "aria-label": t("paste_here"), "data-ph": t("paste_here"), hidden: true });
  const pasteBtn = h("button", { type: "button", class: "btn ghost", onclick: async () => {
    let clip;
    try { clip = await navigator.clipboard.read(); } catch { pasteBox.hidden = false; pasteBox.focus(); return; }
    await guard(async () => {
      for (const c of clip) {
        const type = c.types.find((x) => x.startsWith("image/"));
        if (type) { await uploadPasted(await c.getType(type)); return; }
      }
      toast(t("paste_none"));
    });
  } }, "📋 " + t("paste_photo"));
  // Ctrl+V anywhere in this sheet. Pasting text into a field still works as usual.
  const onPaste = (e) => {
    if (!img.isConnected || !$("sheet").open) return;
    const inBox = pasteBox.contains(e.target);
    const typing = e.target instanceof Element && e.target.closest("input, textarea");
    if (typing && e.clipboardData?.getData("text/plain")) return;
    const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/"));
    if (f || inBox) e.preventDefault();
    if (f) uploadPasted(f);
    else if (inBox) toast(t("paste_none"));
  };
  document.addEventListener("paste", onPaste);
  $("sheet").addEventListener("close", () => document.removeEventListener("paste", onPaste), { once: true });
  openSheet(h("form", { onsubmit: async (e) => {
    e.preventDefault();
    await guard(async () => {
      await api("PATCH", `/api/shopping/${item.id}`, { name: name.value, qty: qty.value, list_id: listId });
      closeSheet(); haptic(); render();
    });
  } },
    h("h2", {}, h("img", { src: MASCOT.panda, alt: "" }), t("item_edit")),
    name,
    h("label", {}, t("qty_label")), qty,
    state.shopLists.length > 1 ? [h("label", {}, t("in_list")), listChips] : null,
    img,
    h("div", { class: "row" }, pickBtn, pasteBtn), file, pasteBox,
    h("button", { class: "btn", type: "submit" }, t("save")),
    h("button", { class: "btn danger", type: "button", onclick: () => guard(async () => {
      await api("DELETE", `/api/shopping/${item.id}`); photoCache.delete(item.id); closeSheet(); render();
    }) }, t("remove_item"))));
  if (item.has_photo) img.src = await photoUrl(item.id).catch(() => "");
}

// ---------- cooking ideas (in the Shopping tab) ----------
const COOK_ICON = (id) => (id === state.me.id ? "🙋" : id === state.partner?.id ? "💞" : "🏡");
const ingredientCount = (i) => (i.ingredients ? i.ingredients.split("\n").filter(Boolean).length : 0);

function voteLabel(i) {
  const v = i.votes || [];
  if (!v.length) return null;
  if (v.length > 1) return t("votes_both");
  return v[0] === state.me.id ? t("votes_mine") : t("votes_one", { name: personName(v[0]) });
}

async function renderIdeas() {
  const ideas = await api("GET", "/api/ideas");
  const open = ideas.filter((i) => !i.done), cooked = ideas.filter((i) => i.done);
  const dish = h("input", { type: "text", maxlength: "120", placeholder: t("dish_ph") });
  const add = h("form", { class: "quick-add", onsubmit: async (e) => {
    e.preventDefault();
    if (!dish.value.trim()) return;
    await guard(async () => { await api("POST", "/api/ideas", { dish: dish.value }); haptic(); render(); });
  } }, dish, h("button", { type: "submit", "aria-label": "+" }, "＋"));
  const nVotes = (i) => (i.votes || []).length;
  open.sort((a, b) => nVotes(b) - nVotes(a)); // dishes you both want go first
  const pick = open.length > 1 ? h("button", { type: "button", class: "btn ghost", onclick: (e) => {
    // Freia listens to votes: each "😋" is one more ticket in her bowl.
    const bowl = open.flatMap((i) => Array(1 + nVotes(i)).fill(i));
    const idea = bowl[randomIndex(bowl.length)];
    celebrate(e.clientX, e.clientY, ["🐾", "🍳", "😋"]);
    toast(t("freia_picked_dish", { dish: idea.dish }), 4000);
    setTimeout(() => openIdeaForm(idea), 700);
  } }, t("freia_decides_dish")) : null;
  const card = (i) => h("div", { class: "card shop-item " + (i.done ? "done" : "") },
    h("button", { class: "check " + (i.done ? "done" : ""), "aria-label": "✓", onclick: (e) => guard(async () => {
      await api("PATCH", `/api/ideas/${i.id}`, { done: !i.done });
      if (!i.done) celebrate(e.clientX, e.clientY, ["😋", "🍳"]); render();
    }) }, i.done ? "✓" : ""),
    h("div", { class: "body", onclick: () => openIdeaForm(i) },
      h("div", { class: "title" }, i.dish),
      h("div", { class: "meta" }, h("span", {}, COOK_ICON(i.cook_id) + " " + (i.cook_id ? personName(i.cook_id) : t("together").replace(/^\S+\s/, ""))),
        ingredientCount(i) ? h("span", {}, "🛒 " + ingredientCount(i)) : null,
        voteLabel(i) ? h("span", { class: "vote-who" }, voteLabel(i)) : null)),
    i.done ? null : h("button", { type: "button", class: "vote-btn " + ((i.votes || []).includes(state.me.id) ? "on" : ""),
      "aria-label": t("vote_want"), onclick: (e) => guard(async () => {
        const r = await api("POST", `/api/ideas/${i.id}/vote`);
        if (r.voted) celebrate(e.clientX, e.clientY, r.votes.length > 1 ? ["😋", "💞", "🍳"] : ["😋"]); else haptic();
        if (r.voted && r.votes.length > 1) toast(t("votes_both_toast", { dish: i.dish }), 3000);
        render();
      }) }, "😋", nVotes(i) ? h("small", {}, " " + nVotes(i)) : null));
  fill($("view"), shopSwitch(), add, pick,
    open.length ? [h("div", { class: "section-title" }, `${t("sec_ideas")} (${open.length})`), ...open.map(card)] : emptyState("panda", t("ideas_empty")),
    cooked.length ? [h("div", { class: "section-title" }, t("sec_cooked")), ...cooked.slice(0, 20).map(card)] : null);
}

function openIdeaForm(item) {
  let cook = item.cook_id;
  const dish = h("input", { type: "text", maxlength: "120", value: item.dish, class: "big-input" });
  const ingredients = h("textarea", { maxlength: "2000", placeholder: t("ingredients_ph") });
  ingredients.value = item.ingredients || "";
  let listId = null;
  const listChips = h("div", { class: "chips" });
  const drawLists = () => fill(listChips, state.shopLists.map((l) => h("button", { type: "button", class: "chip " + (listId === l.id ? "on" : ""),
    onclick: () => { listId = l.id; drawLists(); } }, `${l.emoji} ${l.name}`)));
  loadShopLists().then(() => { listId = state.shopLists[0]?.id ?? null; drawLists(); }).catch(() => {});
  const cookSeg = h("div", { class: "seg" });
  const drawCook = () => fill(cookSeg, [[state.me.id, "🙋 " + state.me.name], [state.partner.id, "💞 " + partnerTabLabel()], [null, t("together")]].map(([v, label]) =>
    h("button", { type: "button", class: cook === v ? "on" : "", onclick: () => { cook = v; drawCook(); } }, label)));
  drawCook();
  const saveIdea = () => api("PATCH", `/api/ideas/${item.id}`, { dish: dish.value, cook_id: cook, ingredients: ingredients.value });
  openSheet(h("form", { onsubmit: async (e) => {
    e.preventDefault();
    await guard(async () => { await saveIdea(); closeSheet(); haptic(); render(); });
  } },
    h("h2", {}, h("img", { src: MASCOT.panda, alt: "" }), "🍳 " + item.dish),
    dish,
    h("label", {}, t("who_cooks")), cookSeg,
    h("label", {}, t("ingredients")), ingredients,
    h("button", { class: "btn", type: "submit" }, t("save")),
    h("label", {}, t("to_list")), listChips,
    h("button", { class: "btn ghost", type: "button", onclick: () => guard(async () => {
      await saveIdea();
      const r = await api("POST", `/api/ideas/${item.id}/shop`, { list_id: listId });
      toast(r.added ? t("ingredients_added", { n: r.added }) : t("ingredients_none")); closeSheet(); render();
    }) }, t("ingredients_to_list")),
    h("button", { class: "btn danger", type: "button", onclick: () => guard(async () => {
      await api("DELETE", `/api/ideas/${item.id}`); closeSheet(); render();
    }) }, t("dish_del"))));
}

// ---------- proposals: "Ти, я і кебаб?" ----------
const ANSWER_LABEL = { yes: "ans_yes", no: "ans_no", home: "ans_home" };

function proposalCard(p) {
  const mine = p.from_id === state.me.id;
  const who = mine ? t("you") : personName(p.from_id);
  return h("div", { class: "card proposal " + (p.answer ? "answered" : "") },
    h("div", { class: "body" },
      h("div", { class: "meta" }, `💌 ${who}`),
      h("div", { class: "title" }, p.text),
      p.answer ? h("div", { class: "meta" }, `${mine ? personName(p.to_id) : t("you")}: ${t(ANSWER_LABEL[p.answer])}`)
        : mine ? h("div", { class: "meta" }, t("waiting_answer"))
        : h("div", { class: "answer-row" }, ["yes", "no", "home"].map((a) => h("button", { type: "button", class: "chip", onclick: (e) => guard(async () => {
            await api("POST", `/api/proposals/${p.id}/answer`, { answer: a });
            if (a === "yes") celebrate(e.clientX, e.clientY, ["😍", "💌", "🍕"]); else haptic();
            if ($("sheet").open) await openProposals(); render();
          }) }, t(ANSWER_LABEL[a]))))));
}

async function openProposals() {
  if (!$("sheet").open) openSheet(h("div", {}, h("h2", {}, "💌 " + t("proposal_title")), h("p", { class: "note" }, "…")));
  const list = await api("GET", "/api/proposals");
  const custom = h("input", { type: "text", maxlength: "200", placeholder: t("proposal_ph") });
  const send = (text) => guard(async () => {
    if (!text.trim()) return;
    const r = await api("POST", "/api/proposals", { text });
    haptic(); toast(r.sent ? t("proposal_sent") : t("proposal_saved"));
    await openProposals(); render();
  });
  const quick = h("div", { class: "chips" }, tList("proposal_ideas").map((idea) => h("button", { type: "button", class: "chip", onclick: () => send(idea) }, idea)));
  openSheet(h("div", {},
    h("h2", {}, "💌 " + t("proposal_title")),
    h("p", { class: "note" }, t("proposal_hint", { name: partnerTabLabel() })),
    quick,
    h("form", { class: "quick-add", style: "margin-top:10px", onsubmit: (e) => { e.preventDefault(); send(custom.value); } },
      custom, h("button", { type: "submit", "aria-label": "➤" }, "➤")),
    list.length ? [h("label", {}, t("proposal_recent")), ...list.map(proposalCard)] : null));
}
$("propose").addEventListener("click", () => { haptic(); guard(openProposals); });

// ---------- theme: auto (follows Telegram), light or dark; saved on this device ----------
const THEME_KEY = "ourhome.theme";
const getThemePref = () => { try { return localStorage.getItem(THEME_KEY) || "auto"; } catch { return "auto"; } };
function applyTheme() {
  const pref = getThemePref();
  const sys = tg?.colorScheme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  const mode = pref === "auto" ? sys : pref;
  document.documentElement.dataset.theme = mode;
  try { const c = mode === "dark" ? "#2A2320" : "#FFF8F0"; tg?.setHeaderColor?.(c); tg?.setBackgroundColor?.(c); } catch {}
}
function setThemePref(v) { try { localStorage.setItem(THEME_KEY, v); } catch {} applyTheme(); }

// ---------- settings (the owl's corner) ----------
// Settings look like a phone's settings: grouped rows with an icon, a label and a value.
const rowItem = (icon, label, right, onclick, color) => h(onclick ? "button" : "div", { type: onclick ? "button" : undefined, class: "row-item", onclick },
  h("span", { class: "row-icon" + (color ? " c-" + color : "") }, icon), h("span", { class: "row-label" }, label), right ?? null, onclick ? h("span", { class: "chev" }, "›") : null);

function openAreaForm(area) {
  let color = area?.color || "peach";
  const emoji = h("input", { type: "text", maxlength: "4", value: area?.emoji || "🍳", class: "emoji-input" });
  const name = h("input", { type: "text", maxlength: "40", placeholder: t("area_name_ph"), value: area?.name || "" });
  const colors = h("div", { class: "color-pick" });
  const drawColors = () => fill(colors, AREA_COLORS.map((c) => h("button", { type: "button", class: `dot c-${c} ${c === color ? "on" : ""}`, "aria-label": c,
    onclick: () => { color = c; drawColors(); } })));
  drawColors();
  const del = () => {
    const doIt = () => guard(async () => { await api("DELETE", `/api/areas/${area.id}`); await loadAreas(); closeSheet(); render(); });
    if (tg?.showConfirm) tg.showConfirm(t("area_delete_confirm"), (ok) => ok && doIt()); else if (confirm(t("area_delete_confirm"))) doIt();
  };
  openSheet(h("form", { onsubmit: async (e) => {
    e.preventDefault();
    await guard(async () => {
      const body = { name: name.value, emoji: emoji.value || "📁", color };
      if (area) await api("PATCH", `/api/areas/${area.id}`, body); else await api("POST", "/api/areas", body);
      await loadAreas(); closeSheet(); haptic(); render();
    });
  } },
    h("h2", {}, h("img", { src: MASCOT.owl, alt: "" }), area ? `${area.emoji} ${area.name}` : t("area_new")),
    h("div", { class: "row" }, h("div", { style: "flex:0 0 72px" }, emoji), h("div", {}, name)),
    h("label", {}, t("area_color")), colors,
    h("button", { class: "btn", type: "submit" }, t("save")),
    area ? h("button", { class: "btn danger", type: "button", onclick: del }, t("del_area")) : null));
  setTimeout(() => name.focus(), 50);
}

function openTodoistSheet() {
  const box = h("div");
  const header = h("h2", {}, h("img", { src: MASCOT.owl, alt: "" }), "Todoist");
  if (!state.todoistConnected) {
    const token = h("input", { type: "password", placeholder: t("td_token"), autocomplete: "off" });
    fill(box, header, h("p", { class: "note" }, t("td_help")),
      h("form", { onsubmit: async (e) => {
        e.preventDefault();
        await guard(async () => {
          await api("PUT", "/api/todoist/token", { token: token.value }); token.value = "";
          state.todoistConnected = true; toast(t("td_connected")); render(); openTodoistSheet();
        });
      } }, token, h("button", { class: "btn", type: "submit" }, t("connect"))));
  } else {
    const projectSel = h("select", {}, h("option", { value: "" }, t("loading")));
    let assignee = state.me.id;
    api("GET", "/api/todoist/projects").then((ps) => fill(projectSel, ps.map((p) => h("option", { value: p.id }, p.name))))
      .catch((e) => toast("🙀 " + e.message));
    fill(box, header, h("p", { class: "note" }, t("imp_help")),
      h("label", {}, t("project")), projectSel,
      h("label", {}, t("put_on")), assigneeSeg(assignee, (v) => (assignee = v)),
      h("button", { class: "btn", onclick: (e) => guard(async () => {
        if (!projectSel.value) return;
        e.target.disabled = true;
        try {
          const project_name = projectSel.selectedOptions[0]?.textContent || "";
          const r = await api("POST", "/api/todoist/import", { project_id: projectSel.value, project_name, assignee_id: assignee });
          toast(t("imported", { n: r.imported, m: r.found })); closeSheet(); render();
        } finally { e.target.disabled = false; }
      }) }, t("import")),
      h("button", { class: "btn danger", onclick: () => guard(async () => {
        await api("DELETE", "/api/todoist/token"); state.todoistConnected = false; toast(t("td_disconnected")); closeSheet(); render();
      }) }, t("disconnect")));
  }
  openSheet(box);
}

// Notifications: ask Telegram to let the bot write (no need to find the bot and press Start), then send a test.
async function enableNotifications() {
  const granted = await new Promise((resolve) => {
    if (tg?.requestWriteAccess) { try { tg.requestWriteAccess((ok) => resolve(ok)); return; } catch {} }
    resolve(null);
  });
  if (granted === false) { toast(t("notify_denied")); return; }
  if (granted) await api("PATCH", "/api/me", { can_notify: true });
  const r = await api("POST", "/api/me/test-notify");
  state.me.can_notify = r.ok;
  toast(r.ok ? t("notify_ok") : t("notify_fail", { error: r.error || "?" }), 5000);
  render();
}
function notifyBanner() {
  if (state.me.can_notify) return null;
  return h("div", { class: "card proposal" }, h("div", { class: "body" },
    h("div", { class: "title" }, t("notify_off")),
    h("div", { class: "answer-row" }, h("button", { type: "button", class: "chip", onclick: () => guard(enableNotifications) }, t("notify_turn_on")))));
}

function openNameSheet() {
  const input = h("input", { type: "text", maxlength: "40", value: state.me.custom_name ? state.me.name : "", placeholder: state.me.name, class: "big-input" });
  const save = (value) => guard(async () => {
    await api("PATCH", "/api/me", { name: value });
    const info = await api("GET", "/api/me");
    state.me = info.me; applyStaticTexts(); closeSheet(); haptic(); render();
  });
  openSheet(h("form", { onsubmit: (e) => { e.preventDefault(); save(input.value); } },
    h("h2", {}, h("img", { src: MASCOT.owl, alt: "" }), t("my_name")),
    h("p", { class: "note" }, t("my_name_hint")),
    input,
    h("button", { class: "btn", type: "submit" }, t("save")),
    state.me.custom_name ? h("button", { class: "btn ghost", type: "button", onclick: () => save("") }, t("my_name_reset")) : null));
  setTimeout(() => input.focus(), 50);
}

async function renderSettings() {
  const view = $("view");
  await loadAreas();
  const mini = (options, current, onPick) => h("div", { class: "mini-seg" }, options.map(([v, label]) =>
    h("button", { type: "button", class: v === current ? "on" : "", onclick: (e) => { e.stopPropagation(); onPick(v); } }, label)));

  const look = h("div", { class: "group" },
    rowItem("🙋", t("my_name"), h("span", { class: "row-value" }, state.me.name), openNameSheet),
    rowItem("🔔", t("notifications"), h("span", { class: "row-value" }, state.me.can_notify ? t("notify_on_test") : t("notify_turn_on")), () => guard(enableNotifications)),
    rowItem("🌗", t("theme").replace(/^\S+\s/, ""), mini([["auto", "✨"], ["light", "☀️"], ["dark", "🌙"]], getThemePref(), (v) => { setThemePref(v); haptic(); render(); })),
    rowItem("🌍", t("language").replace(/^\S+\s/, ""), mini([["uk", "🇺🇦"], ["en", "🇬🇧"], ["de", "🇩🇪"]], getLang(), (v) => guard(async () => {
      await api("PATCH", "/api/me", { lang: v }); state.me.lang = v; setLang(v); applyStaticTexts(); haptic(); render();
    }))),
    // Only Ukrainian has two forms (Кохана / Коханий); other languages use one word, so no choice there.
    t("pw_m") !== t("pw_f") ? rowItem("💞", t("partner_tab"), mini([["f", t("pw_f")], ["m", t("pw_m")]], state.me.partner_word, (v) => guard(async () => {
      await api("PATCH", "/api/me", { partner_word: v }); state.me.partner_word = v; applyStaticTexts(); haptic(); render();
    }))) : null);

  const areas = h("div", { class: "group" },
    state.areas.map((a) => rowItem(a.emoji, a.name, h("span", { class: "row-value" }, String(a.open_count)), () => openAreaForm(a), a.color)),
    rowItem("＋", t("area_add"), null, () => openAreaForm(null)));

  const links = h("div", { class: "group" },
    rowItem("📅", t("cal_mine"), h("span", { class: "row-value" }, state.calendarConnected ? t("connected_short") : t("not_connected")), openCalendarSheet),
    rowItem("📥", "Todoist", h("span", { class: "row-value" }, state.todoistConnected ? t("connected_short") : t("not_connected")), openTodoistSheet));

  const team = h("div", { class: "team-footer" },
    [["freia", "team_freia"], ["panda", "team_panda"], ["owl", "team_owl"]].map(([m, key]) =>
      h("div", {}, h("img", { src: MASCOT[m], alt: "" }), h("span", {}, t(key)))));

  fill(view,
    h("div", { class: "group-title" }, t("look")), look,
    h("div", { class: "group-title" }, t("areas")), areas,
    h("div", { class: "group-title" }, t("connections")), links,
    team,
    h("p", { class: "note center" }, t("private_note")),
  );
}

// ---------- calendar (the eagle-owl's corner) ----------
function mondayOf(d) {
  const x = new Date(d); x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

function openCalendarSheet() {
  const box = h("div");
  const header = h("h2", {}, h("img", { src: MASCOT.owl, alt: "" }), t("cal_mine"));
  if (!state.calendarConnected) {
    const link = h("input", { type: "password", placeholder: t("cal_link_ph"), autocomplete: "off" });
    const btn = h("button", { class: "btn", type: "submit" }, t("connect"));
    fill(box, header, h("p", { class: "note" }, t("cal_help")),
      h("form", { onsubmit: async (e) => {
        e.preventDefault();
        btn.disabled = true;
        await guard(async () => {
          await api("PUT", "/api/calendar/link", { url: link.value }); link.value = "";
          state.calendarConnected = true; toast(t("cal_connected")); closeSheet(); render();
        });
        btn.disabled = false;
      } }, link, btn),
      h("p", { class: "note hint" }, t("cal_private")));
  } else {
    fill(box, header, h("p", { class: "note" }, t("cal_private")),
      h("button", { class: "btn danger", onclick: () => guard(async () => {
        await api("DELETE", "/api/calendar/link"); state.calendarConnected = false; toast(t("cal_disconnected")); closeSheet(); render();
      }) }, t("cal_disconnect")));
  }
  openSheet(box);
}

async function renderCalendar() {
  const view = $("view");
  if (!state.weekStart) state.weekStart = mondayOf(new Date());
  const from = new Date(state.weekStart), to = new Date(from); to.setDate(from.getDate() + 7);
  const [cal, tasks] = await Promise.all([
    api("GET", `/api/calendar?from=${from.getTime()}&to=${to.getTime()}`),
    api("GET", "/api/tasks?scope=all"),
  ]);
  const person = (id) => cal.people.find((p) => p.user_id === id) || { connected: false, events: [] };
  const mine = person(state.me.id), theirs = person(state.partner.id);
  const locale = LOCALE[getLang()];
  const shift = (days) => { const d = new Date(state.weekStart); d.setDate(d.getDate() + days); state.weekStart = d; haptic(); render(); };
  const last = new Date(to); last.setDate(last.getDate() - 1);
  const nav = h("div", { class: "cal-nav" },
    h("button", { type: "button", class: "chip", onclick: () => shift(-7), "aria-label": "‹" }, "‹"),
    h("span", { class: "cal-range" }, `${from.toLocaleDateString(locale, { day: "numeric", month: "short" })} – ${last.toLocaleDateString(locale, { day: "numeric", month: "short" })}`),
    h("button", { type: "button", class: "chip", onclick: () => shift(7), "aria-label": "›" }, "›"),
    h("button", { type: "button", class: "chip", onclick: () => { state.weekStart = mondayOf(new Date()); render(); } }, t("today_btn")));

  if (!mine.connected && !theirs.connected) {
    fill(view, emptyState("owl", t("cal_none")),
      h("button", { class: "btn", onclick: openCalendarSheet }, t("cal_connect_btn")));
    return;
  }

  const colHead = (p, label) => h("div", { class: "cal-col-head" }, label,
    !p.connected ? h("small", {}, t("cal_not_connected")) : p.error ? h("small", {}, t("cal_error")) : null);
  const head = h("div", { class: "cal-head" }, h("div", {}),
    colHead(mine, "🙋 " + state.me.name), colHead(theirs, "💞 " + state.partner.name));

  const dayEvents = (p, dayStr, dayStart, dayEnd) => p.events.filter((e) => e.all_day
    ? e.date <= dayStr && e.end_date >= dayStr
    : e.start < dayEnd && e.end > dayStart);
  const eventEl = (e) => h("div", { class: "ev " + (e.all_day ? "all-day" : "") },
    e.all_day ? null : h("span", { class: "ev-time" }, new Date(e.start).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" })),
    h("span", { class: "ev-title" }, e.title));
  const today = localDate();
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(from); d.setDate(from.getDate() + i);
    const end = new Date(d); end.setDate(d.getDate() + 1);
    const ds = localDate(d);
    const col = (p) => {
      if (!p.connected) return h("div", { class: "cal-col muted" }, "·");
      const evs = dayEvents(p, ds, d.getTime(), end.getTime()).sort((a, b) => (b.all_day - a.all_day) || ((a.start || 0) - (b.start || 0)));
      return h("div", { class: "cal-col" }, evs.length ? evs.map(eventEl) : h("span", { class: "free" }, t("free")));
    };
    const due = tasks.filter((x) => x.due_date === ds && x.status !== "done").length;
    days.push(h("div", { class: "cal-day " + (ds === today ? "today" : "") },
      h("div", { class: "cal-date" },
        h("b", {}, d.toLocaleDateString(locale, { weekday: "short" })),
        h("span", {}, d.toLocaleDateString(locale, { day: "numeric", month: "short" })),
        due ? h("button", { type: "button", class: "due-chip", onclick: () => { state.tab = "home"; state.filter.when = "all"; render(); } }, t("tasks_due", { n: due })) : null),
      col(mine), col(theirs)));
  }
  fill(view, nav, head, days,
    !mine.connected ? h("button", { class: "btn ghost", onclick: openCalendarSheet }, t("cal_connect_btn")) : null);
}

// ---------- shell ----------
function openSheet(content) { fill($("sheetBody"), content); const d = $("sheet"); if (!d.open) d.showModal(); }
function closeSheet() { const d = $("sheet"); if (d.open) d.close(); }
$("sheet").addEventListener("click", (e) => { if (e.target === $("sheet")) closeSheet(); });

// Partner tab: "Кохана" / "Коханий" (or the partner's name), chosen per person in settings.
function partnerTabLabel() {
  const w = state.me?.partner_word || "f";
  if (w === "name" && state.partner?.name && state.partner.name !== "💞") return state.partner.name;
  return t(w === "m" ? "pw_m" : "pw_f");
}

function applyStaticTexts() {
  document.querySelectorAll("[data-i18n]").forEach((el) => (el.textContent = t(el.dataset.i18n)));
  if (state.me) $("hello").textContent = t("hi", { name: state.me.name });
  $("tabPartner").textContent = partnerTabLabel();
}

const SUBTITLE = { home: "sub_home", me: "sub_me", partner: "sub_partner", shop: "sub_shop", cal: "sub_cal", settings: "sub_more" };
async function render() {
  document.querySelectorAll("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === state.tab));
  $("subtitle").textContent = t(SUBTITLE[state.tab], { name: state.partner?.name });
  $("topMascot").src = MASCOT[TAB_MASCOT[state.tab]];
  $("fab").style.display = ["home", "me", "partner"].includes(state.tab) ? "" : "none";
  await guard(async () => {
    if (state.tab === "shop") await renderShopping();
    else if (state.tab === "settings") await renderSettings();
    else if (state.tab === "cal") await renderCalendar();
    else await renderTasks();
  });
}

$("tabs").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-tab]");
  if (!b) return;
  state.tab = b.dataset.tab; haptic(); render();
});
$("fab").addEventListener("click", () => openTaskForm(null));
$("gear").addEventListener("click", () => { state.tab = "settings"; haptic(); render(); });

async function start() {
  setLang("uk");
  applyTheme();
  applyStaticTexts();
  if (tg) {
    tg.ready(); tg.expand();
    tg.onEvent?.("themeChanged", applyTheme);
  }
  const stop = (msg) => {
    fill($("view"), emptyState("owl", msg));
    $("topMascot").src = MASCOT.owl;
    $("subtitle").textContent = t("private_app");
    $("fab").style.display = "none";
  };
  if (!tg?.initData) return stop(t("open_from_bot"));
  offline.init(authHeaders, { onStatus: showNetStatus, onSynced: () => { toast(t("net_synced")); render(); } });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  try {
    const info = await api("GET", "/api/me");
    Object.assign(state, { me: info.me, partner: info.partner, emojis: info.emojis, todoistConnected: info.todoist_connected, calendarConnected: info.calendar_connected });
  } catch (e) {
    return stop(e.message);
  }
  setLang(state.me.lang);
  applyStaticTexts();
  render();
  openDeepLink();
}

// A bot notification's button opens the app at "/?task=123": go straight to that task.
function openDeepLink() {
  const m = location.search.match(/[?&]task=(\d+)/) || String(tg?.initDataUnsafe?.start_param || "").match(/^task_(\d+)$/);
  if (!m) return;
  history.replaceState(null, "", location.pathname + location.hash);
  openTask({ id: Number(m[1]) }).catch(() => {});
}
start();
