-- Cooking ideas: dishes we might cook, no fixed day. Replaces the per-day weekly menu.
CREATE TABLE IF NOT EXISTS cook_ideas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dish TEXT NOT NULL,
  ingredients TEXT NOT NULL DEFAULT '',   -- one per line
  cook_id INTEGER,                        -- who cooks (NULL = together / not decided)
  done INTEGER NOT NULL DEFAULT 0,        -- 1 = cooked already
  added_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  cooked_at INTEGER
);
-- Keep dishes already planned in the weekly menu.
INSERT INTO cook_ideas (dish, cook_id, added_by, created_at)
  SELECT dish, cook_id, added_by, created_at FROM menu_items;
DROP TABLE IF EXISTS menu_items;
