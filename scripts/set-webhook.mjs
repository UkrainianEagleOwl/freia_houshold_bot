// Points the Telegram bot at your deployed Worker.
// Usage: put BOT_TOKEN, WEBHOOK_SECRET and APP_URL in .env (copy .env.example), then: npm run set-webhook
import { existsSync, readFileSync } from "node:fs";

// Read KEY=value lines from .env (never committed). Values already set in the shell win.
if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/i);
    if (!m) continue;
    const val = m[2].replace(/^(['"])(.*)\1$/, "$2");
    if (process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}
const { BOT_TOKEN, WEBHOOK_SECRET, APP_URL } = process.env;
if (!BOT_TOKEN || !WEBHOOK_SECRET || !APP_URL) {
  console.error("Missing BOT_TOKEN, WEBHOOK_SECRET or APP_URL. Copy .env.example to .env and fill it in (see SETUP.md).");
  process.exit(1);
}
// Telegram only allows A-Z, a-z, 0-9, _ and - in the webhook secret (so not a base64 value).
if (!/^[A-Za-z0-9_-]{1,256}$/.test(WEBHOOK_SECRET)) {
  console.error("WEBHOOK_SECRET may only contain letters, digits, _ and -. Make a new one with:");
  console.error(`  node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"`);
  console.error("then: npx wrangler secret put WEBHOOK_SECRET, put the same value in .env, and run this again.");
  process.exit(1);
}
const api = (m, body) => fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${m}`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
}).then((r) => r.json());
const base = APP_URL.replace(/\/$/, "");
const set = await api("setWebhook", {
  url: `${base}/telegram/webhook`, secret_token: WEBHOOK_SECRET, allowed_updates: ["message", "callback_query"], drop_pending_updates: true,
});
console.log(set.ok ? "✅ Webhook set" : `❌ Webhook NOT set: ${set.description}`);
const menu = await api("setChatMenuButton", {
  menu_button: { type: "web_app", text: "🏡 Дім", web_app: { url: `${base}/` } },
});
console.log(menu.ok ? "✅ Menu button set" : `❌ Menu button NOT set: ${menu.description}`);
console.log("Now send /start to the bot, then run: npm run webhook-info");
