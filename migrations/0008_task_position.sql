-- Manual order of tasks inside the same date (drag and drop).
ALTER TABLE tasks ADD COLUMN position INTEGER NOT NULL DEFAULT 0;
