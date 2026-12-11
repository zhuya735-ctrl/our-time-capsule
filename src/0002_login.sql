CREATE TABLE login_challenges (
  email TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  revision INTEGER NOT NULL,
  issued INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE login_sessions (
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  revision INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
