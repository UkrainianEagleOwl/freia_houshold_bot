-- Things you've bought before, for suggestions while typing a shopping item.
CREATE TABLE IF NOT EXISTS shop_history (
  name_key  TEXT PRIMARY KEY,         -- lower-case name, for matching
  name      TEXT NOT NULL,            -- as last written
  uses      INTEGER NOT NULL DEFAULT 1,
  last_used INTEGER NOT NULL
);
INSERT OR IGNORE INTO shop_history (name_key, name, uses, last_used)
  SELECT lower(trim(name)), trim(name), COUNT(*), MAX(created_at) FROM shopping_items WHERE trim(name) != '' GROUP BY lower(trim(name));

-- "😋 Хочу" votes on cooking ideas: one per person per dish.
CREATE TABLE IF NOT EXISTS idea_votes (
  idea_id    INTEGER NOT NULL REFERENCES cook_ideas(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (idea_id, user_id)
);
