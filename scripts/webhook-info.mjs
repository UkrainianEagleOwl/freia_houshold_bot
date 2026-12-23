// Shows whether Telegram can reach the bot (no secrets are printed). Reads BOT_TOKEN from .env.
import { existsSync, readFileSync } from "node:fs";
if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/i);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}
const { BOT_TOKEN } = process.env;
if (!BOT_TOKEN) { console.error("Missing BOT_TOKEN in .env"); process.exit(1); }
const r = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getWebhookInfo`).then((x) => x.json());
if (!r.ok) { console.error("Telegram says:", r.description); process.exit(1); }
const i = r.result;
console.log("Webhook URL:     ", i.url || "(none — run npm run set-webhook)");
console.log("Waiting updates: ", i.pending_update_count);
console.log("Allowed updates: ", (i.allowed_updates || ["(default)"]).join(", "));
if (i.last_error_message) {
  console.log("Last error:      ", i.last_error_message, "at", new Date(i.last_error_date * 1000).toLocaleString());
  if (/403/.test(i.last_error_message)) console.log("→ WEBHOOK_SECRET in .env differs from the one in Cloudflare. Set the same value in both, then npm run set-webhook.");
} else console.log("Last error:       none ✅");
