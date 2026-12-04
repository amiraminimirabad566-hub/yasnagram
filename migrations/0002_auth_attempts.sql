-- Login throttling records. Values are one-way hashes, never raw IP or login strings.
CREATE TABLE IF NOT EXISTS auth_attempts (
  id TEXT PRIMARY KEY,
  ip_hash TEXT NOT NULL,
  login_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_auth_attempts_ip_time ON auth_attempts(ip_hash,created_at);
CREATE INDEX IF NOT EXISTS idx_auth_attempts_login_time ON auth_attempts(login_hash,created_at);
