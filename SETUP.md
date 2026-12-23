# Our Home: setup guide (about 20 minutes, once)

Everything below runs on your PC (Windows PowerShell is fine), inside this folder:
`E:\Projects\OtherProjects\family-app`

## 0. What you need
- **Node.js LTS** from https://nodejs.org (install with default options).
- A **Telegram** account for each of you.
- A free **Cloudflare** account: https://dash.cloudflare.com/sign-up. Turn on two-factor login right away (My Profile → Authentication).

Open PowerShell in this folder and run:
```powershell
npm install
```
Newer npm versions block install scripts by default. If you see `install-scripts ... blocked` for **esbuild** and **workerd**, allow just those two (Cloudflare's own tools need them), then finish their setup:
```powershell
npm install-scripts approve esbuild workerd --no-allow-scripts-pin
npm rebuild esbuild workerd
npx wrangler --version
```
The last command should print a version number. The `node-domexception ... deprecated` warning is harmless and can be ignored.

## 1. Create the bot
1. In Telegram, open **@BotFather** → `/newbot` → pick a name (e.g. "Our Home") and a username.
2. BotFather gives you a **bot token** like `123456:ABC...`. Treat it like a password. Don't paste it in chats or files.
3. Find both your Telegram **user IDs**: a number like `123456789`, **not** your @username. Easiest: each of you sends any message to **@userinfobot** and it replies with your ID.
4. Copy the template to your own config (it stays on your PC, git ignores it): `copy wrangler.example.toml wrangler.toml`. Open `wrangler.toml` and put both IDs here:
   ```toml
   ALLOWED_USER_IDS = "111111111,222222222"
   ```

## 2. Connect your PC to Cloudflare
```powershell
npx wrangler login
```
A browser window opens; approve it.

## 3. Create the database and the photo storage
```powershell
npx wrangler d1 create family-app-db
```
Copy the `database_id` it prints into `wrangler.toml` (replace `REPLACE_WITH_D1_DATABASE_ID`). Then:
```powershell
npm run db:init:remote
npx wrangler r2 bucket create family-app-photos
```
When `db:init:remote` asks *"Your database may not be available … continue?"*, type **y** and press Enter (the database is new and empty, so nothing is interrupted). If it answered "no" by itself, just run the command again. You can ignore the yellow notice recommending the `cf` CLI.
If R2 says it isn't enabled, open the Cloudflare dashboard → R2 → enable it (the free tier includes 10 GB; Cloudflare may ask for a card but won't charge within the free limits).

## 4. Add the secrets (never stored in files)
Generate two random values:
```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```
The first is the **encryption key**, the second the **webhook secret**. Then:
```powershell
npx wrangler secret put BOT_TOKEN        # paste the BotFather token
npx wrangler secret put ENC_KEY          # paste the first value
npx wrangler secret put WEBHOOK_SECRET   # paste the second value
```
Keep the encryption key in a password manager. If it's lost, only the saved Todoist token stops working (just paste it again); tasks and photos are not affected.
@freia_household_bot
## 5. Put it online
```powershell
npm run deploy
```
The first time, wrangler asks to register a **workers.dev subdomain**: answer `Y` and pick a short name with letters, digits and hyphens only (no `_`). It becomes part of your app address. It then prints your app address, like `https://family-app.<your-name>.workers.dev`.
Put that address into `wrangler.toml` as `APP_URL` (the eagle-owl's reminder messages use it for their "Open" button). If your `wrangler.toml` doesn't have these two lines under `compatibility_date` yet, add them, so only the main address is public and no extra preview addresses are created:
```toml
workers_dev = true
preview_urls = false
```
Then run `npm run deploy` once more.

Prefer to keep the IDs or address out of `wrangler.toml` entirely? Delete the line from `[vars]` and store it as a secret instead, e.g. `npx wrangler secret put ALLOWED_USER_IDS` (type `id1,id2`). The app reads both ways.

Reminders run by themselves: Cloudflare wakes the app every 5 minutes to check (this is free).

## 6. Connect the bot to the app
Copy `.env.example` to `.env` (in the family-app folder) and fill in the three values in Notepad:
```powershell
copy .env.example .env
notepad .env
npm run set-webhook
```
It should print **✅ Webhook set**. Then each of you sends `/start` to the bot: it answers with a greeting. If it stays silent, run `npm run webhook-info`: it shows Telegram's last error (a 403 means the WEBHOOK_SECRET in `.env` and in Cloudflare differ).

`.env` stays on your PC only: it is in `.gitignore` and is never uploaded by `npm run deploy`. Use the same WEBHOOK_SECRET you gave `wrangler secret put`. The script also adds the "🏡 Дім" menu button, so nothing needs setting in BotFather.

## 7. Start using it
1. Each of you opens the bot in Telegram and presses **Start**. (This also allows the bot to send you little notifications.)
2. Tap **🏡 Дім** (the menu button) to open the app. It opens in Ukrainian; each of you can switch to English or German under **⚙️ → Мова**. On PC it works in Telegram Desktop too.
3. Tip: in the app's ⋮ menu you can choose "Add to Home Screen" on the phone.
4. Calendars: each of you taps **⚙️ → Мій календар** and pastes your Google Calendar's "Secret address in iCal format" (the steps are shown right there). Then the **Календар** tab shows both of you side by side.
5. Your wife: in **⚙️ → Todoist**, paste the Todoist API token and import a project.

## 8. Please do this for safety 🔒
- **Telegram → Settings → Privacy and Security → Two-Step Verification**, both of you. Your Telegram account is the key to the app.
- Cloudflare 2FA (step 0).
- Never share the bot token. If it ever leaks: BotFather → `/revoke`, then repeat `wrangler secret put BOT_TOKEN` and step 6.

## Backups
- **Automatic:** Cloudflare D1 keeps a history of the database (Time Travel). To roll back:
  `npx wrangler d1 time-travel restore family-app-db --timestamp=2026-12-24T10:00:00Z`
- **Weekly copy to your PC:** `npm run backup` saves the database and all photos into `backups\<date>\`.

## Updating the app later
After getting new code, run:
```powershell
npm install
npm run db:init:remote   # applies only the new database changes (in migrations/); safe to re-run
npm run deploy
```
If you set up the database before 11 Dec with the old `schema.sql`, that's fine: `npm run db:init:remote` adds the new parts. `schema.sql` is no longer used.

## Testing on your PC (optional)
```powershell
copy .dev.vars.example .dev.vars   # then put a random ENC_KEY inside (see step 4)
npm run db:init:local
npm run dev                         # in one window
npm run test:local                  # in another: 59 security and feature checks (on a fresh local database)
```
