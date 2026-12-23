// Telegram Mini App login check.
// Docs: https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
import type { Env, User } from "./env";
import { HttpError } from "./http";

const MAX_AGE_SECONDS = 24 * 60 * 60;
const enc = new TextEncoder();

async function hmac(key: ArrayBuffer | Uint8Array, data: string): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return crypto.subtle.sign("HMAC", k, enc.encode(data));
}

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function allowedIds(env: Env): number[] {
  return env.ALLOWED_USER_IDS.split(",")
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isSafeInteger(n) && n > 0);
}

/** Returns the Telegram user if initData is genuine, fresh and the user is on the allow-list. */
export async function verifyInitData(env: Env, initData: string): Promise<{ id: number; first_name: string; canWrite: boolean }> {
  if (!env.BOT_TOKEN) throw new HttpError(500, "Server not configured");
  // ALLOWED_USER_IDS must be numeric Telegram IDs (from @userinfobot), not @usernames.
  if (allowedIds(env).length === 0) throw new HttpError(500, "ALLOWED_USER_IDS must be numeric Telegram IDs");
  const params = new URLSearchParams(initData);
  const hash = params.get("hash");
  if (!hash) throw new HttpError(401, "Not signed by Telegram");
  params.delete("hash");

  const dataCheckString = [...params.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");

  // trim(): a token pasted with a stray space or newline would otherwise never match.
  const secretKey = await hmac(enc.encode("WebAppData"), env.BOT_TOKEN.trim());
  const expected = toHex(await hmac(secretKey, dataCheckString));
  if (!timingSafeEqual(expected, hash)) throw new HttpError(401, "Bad signature");

  const authDate = Number(params.get("auth_date"));
  const now = Math.floor(Date.now() / 1000);
  if (!authDate || now - authDate > MAX_AGE_SECONDS) throw new HttpError(401, "Login expired, reopen the app");

  let user: { id?: unknown; first_name?: unknown; allows_write_to_pm?: unknown };
  try {
    user = JSON.parse(params.get("user") ?? "{}");
  } catch {
    throw new HttpError(401, "Bad user data");
  }
  const id = Number(user.id);
  if (!allowedIds(env).includes(id)) throw new HttpError(403, "This app is private");
  const first_name = typeof user.first_name === "string" && user.first_name ? user.first_name.slice(0, 64) : "Friend";
  // Telegram says whether this person allowed the bot to write to them (Start pressed or allowed in the app).
  return { id, first_name, canWrite: user.allows_write_to_pm === true };
}

/** Uses the name chosen in settings, if any, everywhere the app or bot shows a person. */
export function withShownName<T extends User | null>(u: T): T {
  return u && u.display_name ? { ...u, first_name: u.display_name } : u;
}

/** Checks the Authorization header and makes sure the user row exists. */
export async function authenticate(req: Request, env: Env): Promise<User> {
  const header = req.headers.get("Authorization") ?? "";
  if (!header.startsWith("tma ")) throw new HttpError(401, "Open the app from Telegram");
  const tg = await verifyInitData(env, header.slice(4));
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO users (tg_id, first_name, created_at) VALUES (?, ?, ?)
     ON CONFLICT(tg_id) DO UPDATE SET first_name = excluded.first_name`
  ).bind(tg.id, tg.first_name, now).run();
  if (tg.canWrite) await env.DB.prepare("UPDATE users SET can_notify = 1 WHERE tg_id = ? AND can_notify = 0").bind(tg.id).run();
  const user = await env.DB.prepare("SELECT * FROM users WHERE tg_id = ?").bind(tg.id).first<User>();
  if (!user) throw new HttpError(500, "User not found");
  return withShownName(user);
}
