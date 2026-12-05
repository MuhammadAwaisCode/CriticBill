PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS demo_requests (
 id INTEGER PRIMARY KEY, reference TEXT NOT NULL UNIQUE,
 name TEXT NOT NULL, phone TEXT NOT NULL, business TEXT NOT NULL,
 plan TEXT NOT NULL CHECK(plan IN ('saas','basic','standard','audit','unsure')),
 status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','contacted','booked','closed')),
 consent_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS demo_phone_created ON demo_requests(phone,created_at);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_log (
 id INTEGER PRIMARY KEY, lead_id INTEGER NOT NULL REFERENCES demo_requests(id),
 old_status TEXT NOT NULL, new_status TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
PRAGMA user_version=1;
