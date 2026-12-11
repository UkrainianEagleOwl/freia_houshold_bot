-- Optional name chosen in settings (otherwise the Telegram first name is used).
ALTER TABLE users ADD COLUMN display_name TEXT;
