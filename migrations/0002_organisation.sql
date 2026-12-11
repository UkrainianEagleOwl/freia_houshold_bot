-- Organisation features: areas, priorities, labels, checklists, repeating tasks, reminders.
CREATE TABLE IF NOT EXISTS areas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '📁',
  color TEXT NOT NULL DEFAULT 'peach',     -- one of the app's palette names
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

ALTER TABLE tasks ADD COLUMN area_id INTEGER REFERENCES areas(id) ON DELETE SET NULL;
ALTER TABLE tasks ADD COLUMN priority INTEGER NOT NULL DEFAULT 4;   -- 1 = most urgent … 4 = normal
ALTER TABLE tasks ADD COLUMN labels TEXT NOT NULL DEFAULT '[]';     -- JSON array of short strings
ALTER TABLE tasks ADD COLUMN repeat_rule TEXT;                      -- e.g. daily, weekly, monthly, yearly, days:3, weeks:2, months:3
ALTER TABLE tasks ADD COLUMN remind_at INTEGER;                     -- unix ms (UTC)
ALTER TABLE tasks ADD COLUMN reminded INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_tasks_remind ON tasks(reminded, remind_at);

CREATE TABLE IF NOT EXISTS checklist_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_checklist_task ON checklist_items(task_id);
