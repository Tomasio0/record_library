CREATE TABLE source_rate_limits (
  name TEXT PRIMARY KEY,
  next_allowed_at INTEGER NOT NULL
);
