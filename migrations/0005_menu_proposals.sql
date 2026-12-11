-- Weekly menu: dishes per day.
CREATE TABLE IF NOT EXISTS menu_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  day TEXT NOT NULL,                 -- YYYY-MM-DD
  dish TEXT NOT NULL,
  cook_id INTEGER,                   -- who cooks (NULL = together / not decided)
  added_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_menu_day ON menu_items(day);

-- Proposals: "Ти, я і кебаб?" with an answer yes / no / home (let's decide at home).
CREATE TABLE IF NOT EXISTS proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id INTEGER NOT NULL,
  to_id INTEGER NOT NULL,
  text TEXT NOT NULL,
  answer TEXT,                       -- NULL until answered
  created_at INTEGER NOT NULL,
  answered_at INTEGER,
  msg_id INTEGER                     -- bot message with the buttons (to remove them once answered)
);
CREATE INDEX IF NOT EXISTS idx_proposals_to ON proposals(to_id, answer);
