-- Base schema (migration 1). Apply all migrations with: npm run db:init:remote
-- Family app database (Cloudflare D1 / SQLite)
CREATE TABLE IF NOT EXISTS users (
  tg_id INTEGER PRIMARY KEY,
  first_name TEXT NOT NULL,
  mascot TEXT NOT NULL DEFAULT 'freia',    -- reserved, not used by the UI yet
  lang TEXT NOT NULL DEFAULT 'uk',         -- uk | en | de
  can_notify INTEGER NOT NULL DEFAULT 0,   -- 1 after the user pressed /start in the bot
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  assignee_id INTEGER,                     -- NULL = "Ours / Home"
  created_by INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'todo',     -- todo | doing | later | done
  due_date TEXT,                           -- YYYY-MM-DD
  todoist_id TEXT UNIQUE,                  -- set when imported from Todoist
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee ON tasks(assignee_id, status);

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_comments_task ON comments(task_id);

CREATE TABLE IF NOT EXISTS reactions (
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL,
  emoji TEXT NOT NULL,
  PRIMARY KEY (task_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS shopping_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  qty TEXT NOT NULL DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0,
  photo_key TEXT,                          -- key in the private R2 bucket
  added_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

-- Third-party tokens, always stored encrypted (AES-GCM, key in Worker secret ENC_KEY)
CREATE TABLE IF NOT EXISTS integrations (
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL,                      -- 'todoist'
  enc_token TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind)
);

-- Rock-paper-scissors to decide who does a task. A move stays hidden until both have played.
CREATE TABLE IF NOT EXISTS rps_moves (
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL,
  move TEXT NOT NULL,                      -- rock | paper | scissors
  created_at INTEGER NOT NULL,
  PRIMARY KEY (task_id, user_id)
);
