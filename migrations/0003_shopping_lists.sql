-- Several shopping lists (food, home, Freia's food...) that tasks can link to.
CREATE TABLE IF NOT EXISTS shopping_lists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL DEFAULT '🛒',
  position INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
INSERT INTO shopping_lists (id, name, emoji, position, created_at) VALUES
  (1, 'Їжа', '🥕', 0, 0),
  (2, 'Для дому', '🏠', 1, 0),
  (3, 'Для Фреї', '🐾', 2, 0);

-- Existing items go to the food list.
ALTER TABLE shopping_items ADD COLUMN list_id INTEGER NOT NULL DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_shopping_items_list ON shopping_items(list_id, done);

-- A task like "Сходити в магазин" can point at one list.
ALTER TABLE tasks ADD COLUMN shop_list_id INTEGER;
