# 🏡 Наш дім — Freia Household Bot

A small, private Telegram Mini App for two people to run a home together: shared tasks, shopping lists, a weekly menu, both calendars side by side, and playful proposals like "Ти, я і кебаб? 🥙".

Made for one family and hosted on the Cloudflare free tier. Only the two Telegram accounts on the allow-list can open it.

> Українською: приватний застосунок у Telegram для двох — спільні справи, покупки, меню на тиждень і календарі. Головна мова інтерфейсу — українська (є English і Deutsch).

## Features

- **Tasks** 🐱 (Freia the cat): for me, for my partner or for both, with statuses (incl. "Колись потім 😴"), due dates, areas, priorities, labels, checklists, repeats, reminders, comments and emoji reactions.
- **Who does it?** ✊✌️✋ Rock-paper-scissors, or "Хай вирішить Фрея" picks at random.
- **Shopping** 🐼 (the panda): several lists (food, home, Freia's food…), photos of items, lists linked to tasks.
- **Weekly menu**: plan dishes per day, choose who cooks, send ingredients straight to a shopping list.
- **Proposals** 💌: one tap sends "Піцовий вечір? 🍕"; the partner answers in the bot with Так / Ні / Вирішимо вдома.
- **Calendar** 🦉 (the eagle-owl): both Google Calendars side by side via private iCal links, plus bot reminders.
- **Todoist import** (one-way), light/dark theme, Ukrainian / English / German.

## Stack

- Telegram Mini App + bot (webhook)
- Cloudflare Workers (TypeScript, no framework), D1 (SQLite), private R2 bucket for photos, Cron trigger for reminders
- Front end: plain JavaScript, HTML and CSS, no build step

## Security

- Every API call is checked against Telegram's signed `initData` (HMAC with the bot token) and an allow-list of two numeric user IDs.
- Bot webhook protected by a secret header.
- Secrets (bot token, encryption key, webhook secret) live in Cloudflare secrets, never in the repo.
- Todoist tokens and iCal links are stored encrypted (AES-GCM).
- Photos are in a private bucket and are only served to logged-in users.
- Strict Content-Security-Policy; the UI never injects HTML.
- Bot notifications stay short and neutral.

## Run it yourself

Full step-by-step guide: **[SETUP.md](SETUP.md)** (Cloudflare account, bot, database, secrets, deploy, webhook).

Your own config is not in the repo: copy `wrangler.example.toml` to `wrangler.toml`, `.env.example` to `.env` and `.dev.vars.example` to `.dev.vars`, then fill them in.

```bash
npm install
npm run dev          # local Worker on http://127.0.0.1:8787 (uses .dev.vars)
npm run test:local   # smoke test against the local Worker (fresh local DB)
npm run typecheck
npm run deploy
```

Database changes live in `migrations/` and are applied with `npm run db:init:remote`.

## Project layout

```
src/         Worker: API, auth, bot, i18n, iCal parser, Todoist import
public/      Mini App front end and mascots
migrations/  D1 database schema, step by step
scripts/     set-webhook, backup, smoke test
```

## License

See [LICENSE](LICENSE).
