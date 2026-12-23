-- XploR XR Secret Santa — Neon Postgres Schema (v2 Final)
-- Run Better Auth CLI/migration or apply this file directly on a fresh DB.
-- Note: Better Auth tables match Better Auth 1.3+ Postgres schema, including
-- `user.role` (TEXT NOT NULL DEFAULT 'member') and `rateLimit` (lastRequest BIGINT).

CREATE TABLE IF NOT EXISTS "user" (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL,
  email           TEXT NOT NULL UNIQUE,
  "emailVerified" BOOLEAN NOT NULL DEFAULT FALSE,
  image           TEXT,
  role            TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  "createdAt"     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS session (
  id          TEXT PRIMARY KEY,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  token       TEXT NOT NULL UNIQUE,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "userId"    TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS account (
  id                      TEXT PRIMARY KEY,
  "accountId"             TEXT NOT NULL,
  "providerId"            TEXT NOT NULL,
  "userId"                TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  "accessToken"           TEXT,
  "refreshToken"          TEXT,
  "idToken"               TEXT,
  "accessTokenExpiresAt"  TIMESTAMPTZ,
  "refreshTokenExpiresAt" TIMESTAMPTZ,
  scope                   TEXT,
  password                TEXT,
  "createdAt"             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt"             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS verification (
  id          TEXT PRIMARY KEY,
  identifier  TEXT NOT NULL,
  value       TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "createdAt" TIMESTAMPTZ DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS "rateLimit" (
  id            TEXT PRIMARY KEY,
  key           TEXT NOT NULL,
  count         INTEGER NOT NULL,
  "lastRequest" BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_session_user_id ON session("userId");
CREATE INDEX IF NOT EXISTS idx_account_user_id ON account("userId");
CREATE INDEX IF NOT EXISTS idx_ratelimit_key ON "rateLimit"(key);

-- Domain tables (Spec §3.1)

CREATE TABLE IF NOT EXISTS event_state (
  id                INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  status            TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'drawn', 'archived')),
  strategy          TEXT NOT NULL DEFAULT 'auto' CHECK (strategy IN ('auto', 'single_cycle', 'no_two_cycles')),
  mode_used         TEXT CHECK (mode_used IS NULL OR mode_used IN ('single_cycle', 'no_two_cycles')),
  join_code_hash    TEXT NOT NULL,
  join_open         BOOLEAN NOT NULL DEFAULT TRUE,
  wishlists_frozen  BOOLEAN NOT NULL DEFAULT FALSE,
  reveal_at         TIMESTAMPTZ,
  budget_note       TEXT,
  draw_version      INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS participants (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT UNIQUE NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  name               TEXT NOT NULL,
  branch_year        TEXT,
  wishlist           TEXT,
  photo_data_url     TEXT,
  active             BOOLEAN NOT NULL DEFAULT TRUE,
  gift_bought        BOOLEAN NOT NULL DEFAULT FALSE,
  checked_in         BOOLEAN NOT NULL DEFAULT FALSE,
  assignment_version INT NOT NULL DEFAULT 0,
  seen_version       INT NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS exclusions (
  from_id TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  to_id   TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  mutual  BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (from_id, to_id),
  CHECK (from_id <> to_id)
);

CREATE TABLE IF NOT EXISTS assignments (
  giver_id    TEXT PRIMARY KEY REFERENCES participants(id) ON DELETE CASCADE,
  receiver_id TEXT UNIQUE NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  CHECK (giver_id <> receiver_id)
);

CREATE TABLE IF NOT EXISTS assignment_history (
  draw_version INT PRIMARY KEY,
  reason       TEXT NOT NULL CHECK (reason IN ('initial_draw', 'late_joiner', 'dropout', 'exclusion_repair', 'rollback')),
  mode_used    TEXT NOT NULL CHECK (mode_used IN ('single_cycle', 'no_two_cycles')),
  snapshot     JSONB NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
