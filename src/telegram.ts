// Bot side: /start handler and notifications in each person's language.
// Notifications name the task (Дмитро asked for it, 2026-12-14); Telegram can read bot chats, so the app keeps the rest.
import type { Env, User } from "./env";
import { allowedIds, withShownName } from "./auth";
import { json } from "./http";
import { asLang, bot, type BotKey, type Lang } from "./i18n";

async function botCall(env: Env, method: string, body: unknown): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    console.log(`Telegram ${method} failed: network error`);
    return null;
  }
  const data = await res.json().catch(() => null) as { ok?: boolean; description?: string } | null;
  if (!res.ok) console.log(`Telegram ${method} failed: ${res.status} ${data?.description ?? ""}`);
  return data;
}

function openAppButton(appUrl: string, lang: Lang) {
  return { inline_keyboard: [[{ text: bot(lang, "open"), web_app: { url: appUrl } }]] };
}

/** The task a notification is about: its title goes in the text and the button opens it. */
export type About = { id: number; title: string; due_date?: string | null; comment?: string };

function dueText(lang: Lang, d: string): string {
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const date = d === today ? bot(lang, "today") : d === tomorrow ? bot(lang, "tomorrow") : `${d.slice(8, 10)}.${d.slice(5, 7)}`;
  return bot(lang, "due", { date });
}

/** Sends a notification. With `about`, it names the task and its button opens that task
 *  (a query string, because Telegram puts its own launch data in the URL's #hash). */
export async function notify(env: Env, appUrl: string, to: User | null, key: BotKey, vars: Record<string, string> = {}, about?: About): Promise<void> {
  if (!to || !env.BOT_TOKEN) return;
  // Telegram only lets a bot write to people who started a chat with it.
  if (!to.can_notify) { console.log(`notify ${key} skipped: partner has not pressed Start in the bot yet`); return; }
  const lang = asLang(to.lang);
  const lines = [bot(lang, key, vars)];
  if (about) {
    lines.push("", `📌 ${about.title}`);
    if (about.due_date) lines.push(dueText(lang, about.due_date));
    if (about.comment) lines.push(`💬 «${about.comment.length > 300 ? about.comment.slice(0, 300) + "…" : about.comment}»`);
  }
  const msg: Record<string, unknown> = { chat_id: to.tg_id, text: lines.join("\n") };
  if (appUrl.startsWith("https://")) {
    msg.reply_markup = about
      ? { inline_keyboard: [[{ text: bot(lang, "openTask"), web_app: { url: `${appUrl.replace(/\/?$/, "/")}?task=${about.id}` } }]] }
      : openAppButton(appUrl, lang);
  }
  await botCall(env, "sendMessage", msg);
}

// ---------- proposals ("Ти, я і кебаб?") ----------
export const ANSWERS = ["yes", "no", "home"] as const;
export type Answer = (typeof ANSWERS)[number];
const ANSWER_KEY: Record<Answer, BotKey> = { yes: "ans_yes", no: "ans_no", home: "ans_home" };

/** Sends the proposal to the partner with three answer buttons. Returns the bot message id. */
export async function sendProposal(env: Env, appUrl: string, to: User | null, fromName: string, id: number, text: string): Promise<number | null> {
  if (!to || !env.BOT_TOKEN) return null;
  if (!to.can_notify) { console.log("proposal skipped: partner has not pressed Start in the bot yet"); return null; }
  const lang = asLang(to.lang);
  const rows: any[] = [
    ANSWERS.slice(0, 2).map((a) => ({ text: bot(lang, ANSWER_KEY[a]), callback_data: `p:${id}:${a}` })),
    [{ text: bot(lang, "ans_home"), callback_data: `p:${id}:home` }],
  ];
  if (appUrl.startsWith("https://")) rows.push([{ text: bot(lang, "open"), web_app: { url: appUrl } }]);
  const res = await botCall(env, "sendMessage", { chat_id: to.tg_id, text: bot(lang, "proposal", { name: fromName, text }), reply_markup: { inline_keyboard: rows } });
  return res?.result?.message_id ?? null;
}

/**
 * Saves an answer (from the app or a bot button) and tells the sender.
 * Returns false if the proposal is not for this person or already answered.
 */
export async function answerProposal(env: Env, appUrl: string, me: User, id: number, answer: Answer): Promise<boolean> {
  const p = await env.DB.prepare("SELECT * FROM proposals WHERE id = ?").bind(id).first<any>();
  if (!p || p.to_id !== me.tg_id || p.answer) return false;
  const upd = await env.DB.prepare("UPDATE proposals SET answer = ?, answered_at = ? WHERE id = ? AND answer IS NULL")
    .bind(answer, Date.now(), id).run();
  if (!upd.meta.changes) return false;
  // Remove the buttons from the partner's bot message and show what they chose.
  if (p.msg_id && env.BOT_TOKEN) {
    const lang = asLang(me.lang);
    await botCall(env, "editMessageReplyMarkup", { chat_id: me.tg_id, message_id: p.msg_id,
      reply_markup: appUrl.startsWith("https://") ? openAppButton(appUrl, lang) : { inline_keyboard: [] } });
    await botCall(env, "sendMessage", { chat_id: me.tg_id, reply_to_message_id: p.msg_id, text: bot(lang, "yourAnswer", { answer: bot(lang, ANSWER_KEY[answer]) }) });
  }
  const sender = withShownName(await env.DB.prepare("SELECT * FROM users WHERE tg_id = ?").bind(p.from_id).first<User>());
  if (sender?.can_notify && env.BOT_TOKEN) {
    const lang = asLang(sender.lang);
    const msg: Record<string, unknown> = { chat_id: sender.tg_id,
      text: bot(lang, "proposalAnswered", { text: p.text, name: me.first_name, answer: bot(lang, ANSWER_KEY[answer]) }) };
    if (appUrl.startsWith("https://")) msg.reply_markup = openAppButton(appUrl, lang);
    await botCall(env, "sendMessage", msg);
  }
  return true;
}

async function handleCallback(env: Env, appUrl: string, cq: any): Promise<void> {
  const fromId = Number(cq?.from?.id);
  const m = typeof cq?.data === "string" ? cq.data.match(/^p:(\d+):(yes|no|home)$/) : null;
  const me = allowedIds(env).includes(fromId)
    ? withShownName(await env.DB.prepare("SELECT * FROM users WHERE tg_id = ?").bind(fromId).first<User>()) : null;
  let ok = false;
  if (m && me) ok = await answerProposal(env, appUrl, me, Number(m[1]), m[2] as Answer);
  const lang = asLang(me?.lang);
  await botCall(env, "answerCallbackQuery", { callback_query_id: cq.id, text: ok ? "💌" : bot(lang, "alreadyAnswered") });
}

/** Sends a test message to this person; returns Telegram's error text if it fails. */
export async function testNotify(env: Env, appUrl: string, me: User): Promise<string | null> {
  const lang = asLang(me.lang);
  const msg: Record<string, unknown> = { chat_id: me.tg_id, text: bot(lang, "test") };
  if (appUrl.startsWith("https://")) msg.reply_markup = openAppButton(appUrl, lang);
  const res = await botCall(env, "sendMessage", msg);
  if (res?.ok) return null;
  return res?.description ?? "network error";
}

export async function handleWebhook(req: Request, env: Env, appUrl: string): Promise<Response> {
  // Only Telegram knows this secret (set via setWebhook secret_token).
  if (!env.WEBHOOK_SECRET || req.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
    console.log("webhook 403: secret header does not match WEBHOOK_SECRET (re-run npm run set-webhook with the same value)");
    return new Response("Forbidden", { status: 403 });
  }
  let update: any;
  try {
    update = await req.json();
  } catch {
    return json({ ok: true });
  }
  if (update?.callback_query) {
    await handleCallback(env, appUrl, update.callback_query);
    return json({ ok: true });
  }
  const msg = update?.message;
  const from = msg?.from;
  if (!msg || !from || msg.chat?.type !== "private") { console.log("webhook: update without a private message, ignored"); return json({ ok: true }); }
  console.log(`webhook: message from ${allowedIds(env).includes(Number(from.id)) ? "one of us" : "a stranger"}`);

  const existing = await env.DB.prepare("SELECT lang FROM users WHERE tg_id = ?").bind(Number(from.id)).first<{ lang: string }>();
  const lang = asLang(existing?.lang);

  if (!allowedIds(env).includes(Number(from.id))) {
    await botCall(env, "sendMessage", { chat_id: msg.chat.id, text: bot(lang, "private") });
    return json({ ok: true });
  }

  // Any message from one of us (not only /start) means the bot may write back.
  const name = typeof from.first_name === "string" ? from.first_name.slice(0, 64) : "🐾";
  await env.DB.prepare(
    `INSERT INTO users (tg_id, first_name, can_notify, created_at) VALUES (?, ?, 1, ?)
     ON CONFLICT(tg_id) DO UPDATE SET can_notify = 1`
  ).bind(Number(from.id), name, Date.now()).run();
  if (typeof msg.text === "string" && msg.text.startsWith("/start")) {
    await botCall(env, "sendMessage", { chat_id: msg.chat.id, text: bot(lang, "start"), reply_markup: openAppButton(appUrl, lang) });
  }
  return json({ ok: true });
}
