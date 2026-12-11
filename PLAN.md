# Family App: plan (draft, 11 Dec 2026)

## Status
- 11 Dec 2026: MVP built in this folder (Cloudflare Worker + Mini App). Setup steps in SETUP.md. Calendars are next (phase 2).
- 11 Dec 2026, update: Freia (our cat) drawn as the home mascot; one job per mascot (Freia = tasks, Panda = shopping, Eagle-owl = calendar/settings). Ukrainian main language, English/German optional (per person). Joke status "Колись потім", rock-paper-scissors and "Хай вирішить Фрея" to decide who does a task.
- 11 Dec 2026, update 2: theme switch (Auto/Light/Dark). Organisation for Todoist-style use: areas with emoji and colour, priorities P1–P4, labels, checklists inside tasks, repeating tasks, filters (today/week/overdue/area/label) and sorting, eagle-owl reminders in Telegram (cron every 5 min). Todoist import now brings project → area, priorities, labels, sub-tasks → checklist, simple repeats.
- 11 Dec 2026, update 3: simpler design (quick task form, one filter row, phone-style settings behind ⚙️). Calendars done: each person pastes their private Google iCal link (stored encrypted, read-only); the eagle-owl's Календар tab shows a week with both of you side by side, plus how many tasks are due each day.

## The idea in one line
One shared place for Дмитро and his wife: house tasks, tasks for each other, shopping lists with photos, and both Google Calendars side by side. Open from phone or PC with one tap, inside Telegram.

## Is it doable? Yes. Feasibility check

| Piece | Verdict | Notes |
|---|---|---|
| Telegram Mini App | Works well | A normal web page that opens inside Telegram on Android, iOS, Telegram Desktop and Web. Telegram tells the app who opened it (signed "initData"), so no logins or passwords. Supports full screen, home-screen shortcut, theme colours, haptics. A bot comes with it, which can send reminders ("Your wife assigned you: buy bulbs"). |
| Todoist sync | Works | Todoist API v1. Simplest: she pastes her personal API token once. We can read tasks, create, complete and comment. Real-time updates need webhooks, which need a registered Todoist app; polling every 1–5 min is fine for two people. |
| Google Calendar | Works, one catch | Calendar API (read-only scope). Catch: a Google OAuth app left in "Testing" mode has refresh tokens that expire every 7 days. Fix: switch the app to "In production" without verification (you click past an "unverified app" warning once; fine for 2 users). Simpler alternative: each of you pastes your calendar's secret iCal address, read-only, no OAuth at all. |
| Images in shopping lists | Works | Upload from phone camera or gallery, store in object storage. |
| Stickers / emoji | Partly | Emoji reactions and emoji in comments: easy. Real Telegram stickers inside the Mini App: not available through the API. Option: post task updates into a private 2-person Telegram group via the bot, where you can reply with real stickers. |
| Hosting cost | ~0 € / month | Cloudflare Workers (app + API) + D1 (SQLite database) + R2 (photos), all on the free tier for 2 users. Alternatives: a cheap VPS (~4–5 €/mo), or a PC at home (only works when the PC is on). |

## Proposed architecture

```
Telegram (phone / PC)
   └─ Mini App (web UI: React or Svelte, mobile-first)
          │  HTTPS + Telegram initData check
          ▼
   Backend API (Cloudflare Worker, TypeScript)
     ├─ Database: D1 (tasks, lists, comments, reactions, users)
     ├─ Photo storage: R2
     ├─ Telegram bot: notifications, "/add milk" quick capture
     ├─ Todoist connector (her token; poll or webhook)
     └─ Google Calendar connector (OAuth or iCal links), cached
```

Only your two Telegram user IDs are allowed in. Everyone else gets "no access".

## How Todoist fits (the main design question)
- **A. Todoist stays her main tool.** Our app mirrors one Todoist project (e.g. "Home" / "Family") both ways. She keeps using Todoist; you never open Todoist, you use the Mini App. Assigning = a label or section in Todoist. More sync work, more edge cases.
- **B. Our app becomes the shared place; Todoist stays her personal tool.** One-time import of chosen tasks, plus a "send to Dmytro" button. Shared stuff lives only in the Mini App. Much simpler and more reliable.
- **Decided (11 Dec): B.** Two-way sync of one project can be added later if she misses it.

## Look and feel (Дмитро's wish, 11 Dec)
- Sweet, cosy, "home" feeling: warm pastel palette (cream, peach, soft mint, honey), rounded cards, soft shadows, friendly rounded font (e.g. Nunito).
- Three original mascots, drawn as simple cute SVG illustrations: **Freia** (our grey-brown tabby), an **eagle-owl** and a **panda**.
  - Freia: home tasks and chores.
  - Eagle-owl: calendar and reminders (the wise one who watches the time).
  - Panda: shopping list (holding a basket).
- Mascots appear in empty states ("nothing to do, nap time"), on "Done" with a little celebration, in bot notifications, and as optional avatars for each of you.
- Light and dark (cosy evening) themes, following Telegram's theme.

## Safety and security (the main reason for building it ourselves)

**Who can get in**
- Only your two Telegram accounts. Every request to the server carries Telegram's signed login data, and the server checks the signature with the bot's secret and checks it is fresh (e.g. under 24 h). Then it checks the user ID against a list of exactly two IDs. Anyone else, even if they find the bot or the URL, gets nothing.
- The bot's webhook uses Telegram's secret header, so nobody can fake bot messages to the server.

**Where the data lives and who can see it**
- Tasks, lists, comments: in your own Cloudflare D1 database (encrypted at rest by Cloudflare). Sent only over HTTPS.
- Photos: a *private* R2 bucket. No public links. Photos are only served through the app after the login check (or via links that expire in minutes).
- Telegram: the Mini App is just a page that loads from our server, so the task data does **not** pass through Telegram. Telegram does see that you use the bot, and it sees the text of bot notifications (bot chats are not end-to-end encrypted). So notifications stay short and neutral ("New task for you 🐱"), with details only inside the app.
- Cloudflare: runs the server, so technically it is the infrastructure holder, like any host. Honest note: this is not end-to-end encrypted. Optional upgrade later: encrypt task text and photos on your phones with a shared key so the server only stores scrambled data. Trade-off: if both of you lose the key, the data is gone, and search/notifications get harder.
- No ads, no analytics, no third-party trackers. Minimal, well-known libraries only.

**Keys and tokens**
- Bot token, encryption key and similar secrets live in Cloudflare "secrets", never in the code or in any file in the folder.
- Your wife's Todoist token and any Google tokens are stored encrypted (AES-GCM) in the database, never sent to the phone/browser, and can be revoked any time from Todoist/Google settings.
- Google Calendar uses read-only access. If we use iCal links instead, those links are also stored encrypted.

**Backups**
- D1 Time Travel lets us roll the database back to any point in the last days if something goes wrong.
- Plus a weekly export (database + photos) that you can keep on your PC.

**What you two should do** (the weakest link is usually the accounts, not the app)
- Turn on Telegram's two-step verification (cloud password) on both accounts, since your Telegram account is the key to the app.
- Turn on 2FA for the Cloudflare account (and Google, Todoist).
- Keep the code in this folder; if it goes to GitHub, use a private repository.

## MVP (first usable version)
1. Mini App opens from bot, recognises who you are (2 users only).
2. Task lists: "Mine", "Hers", "Ours / Home". Create, assign to the other person, due date.
3. Status: To do → In progress → Done. Comments and emoji reactions on tasks.
4. Shopping list: items with quantity, tick off in the store, optional photo per item.
5. Bot notifications: when something is assigned to you or commented.
6. Todoist: import tasks from one chosen project (one-way), per option B.
7. Cosy design with the cat, eagle-owl and panda mascots (see Look and feel).
8. All the security basics from "Safety and security" are in from day one (not later).

## Next (after setup)
- **Clean up old photos** (Дмитро, 11 Dec): today a photo is deleted only when its item is removed or "Прибрати куплене" is pressed. Add automatic cleanup, e.g. bought items with photos older than N days are removed by the daily cron, plus a "storage used" line and a "delete old photos" button in ⚙️.

## Phase 2
- Calendar view: both Google Calendars side by side (week/day).
- Two-way Todoist sync for one project (if option A is wanted).
- Recurring house chores (e.g. "change filter every 3 months").
- Telegram group feed with stickers; daily morning digest from the bot.

## What you'll need to do yourselves (later, ~15 min)
- Create a bot with @BotFather and set its Mini App URL.
- Create a free Cloudflare account.
- Wife: copy her Todoist API token (Settings → Integrations → Developer).
- For calendars: either share secret iCal links, or click through a one-time Google sign-in.

## Open choices
1. ~~Todoist role~~ decided: B, the Mini App is the shared place.
2. ~~Hosting~~ decided: Cloudflare free tier (Workers + D1 + R2).
3. Calendars: secret iCal links (simplest) vs Google sign-in (richer, more setup).
