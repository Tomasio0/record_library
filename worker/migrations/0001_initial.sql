PRAGMA foreign_keys = ON;

CREATE TABLE entities (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('artist','album','release','song','recording','person','label')),
  mbid TEXT UNIQUE,
  wikidata_id TEXT,
  discogs_id TEXT,
  name TEXT NOT NULL,
  sort_name TEXT,
  data TEXT NOT NULL DEFAULT '{}',
  sources TEXT NOT NULL DEFAULT '{}',
  canonical_release_id TEXT,
  pinned_release INTEGER NOT NULL DEFAULT 0 CHECK (pinned_release IN (0,1)),
  hidden INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0,1)),
  updated_at TEXT NOT NULL
);
CREATE INDEX entities_type_name ON entities(type, sort_name, name);

CREATE TABLE relations (
  from_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  to_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  attributes TEXT NOT NULL DEFAULT '{}',
  source TEXT,
  PRIMARY KEY (from_id, to_id, type)
);
CREATE INDEX relations_to_id ON relations(to_id);

CREATE TABLE logs (
  id TEXT PRIMARY KEY,
  entity_id TEXT NOT NULL REFERENCES entities(id),
  listened_on TEXT NOT NULL,
  rating REAL CHECK (rating IS NULL OR (rating >= 0.5 AND rating <= 5 AND rating * 2 = CAST(rating * 2 AS INTEGER))),
  review TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  is_relisten INTEGER NOT NULL DEFAULT 0 CHECK (is_relisten IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX logs_listened_on ON logs(listened_on DESC);
CREATE INDEX logs_entity_id ON logs(entity_id);

CREATE TABLE lists (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  is_ranked INTEGER NOT NULL DEFAULT 0 CHECK (is_ranked IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE list_items (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  entity_id TEXT NOT NULL REFERENCES entities(id),
  position INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  UNIQUE (list_id, entity_id)
);
CREATE INDEX list_items_list_position ON list_items(list_id, position);

CREATE TABLE link_exceptions (
  entity_id TEXT NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  context_hash TEXT NOT NULL,
  PRIMARY KEY (entity_id, text, context_hash)
);

CREATE TABLE statuses (
  entity_id TEXT PRIMARY KEY REFERENCES entities(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('want_to_listen','listened','owned')),
  updated_at TEXT NOT NULL
);
