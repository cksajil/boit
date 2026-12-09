-- Multi-Document Intelligence Workbench schema.
-- Applied automatically on startup (all statements are idempotent).

CREATE TABLE IF NOT EXISTS analyses (
  id          TEXT PRIMARY KEY,
  instruction TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  status      TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed')),
  error       TEXT
);

CREATE TABLE IF NOT EXISTS documents (
  id            TEXT PRIMARY KEY,
  analysis_id   TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  original_name TEXT NOT NULL,
  mime_type     TEXT,
  size_bytes    INTEGER NOT NULL,
  sha256        TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('accepted', 'rejected', 'processed')),
  error         TEXT,
  char_count    INTEGER
);
CREATE INDEX IF NOT EXISTS idx_documents_analysis ON documents(analysis_id);

CREATE TABLE IF NOT EXISTS chunks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  idx         INTEGER NOT NULL,
  page        INTEGER,
  text        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chunks_document ON chunks(document_id);

CREATE TABLE IF NOT EXISTS findings (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  analysis_id  TEXT NOT NULL REFERENCES analyses(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL,
  payload_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_findings_analysis ON findings(analysis_id);
