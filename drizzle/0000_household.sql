CREATE TABLE IF NOT EXISTS household_state (
  household_id TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL,
  snapshot TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
