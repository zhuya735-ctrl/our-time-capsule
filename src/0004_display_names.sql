CREATE TABLE display_names (
  user_id TEXT PRIMARY KEY,
  nickname TEXT NOT NULL,
  revision INTEGER NOT NULL,
  mutation TEXT NOT NULL
);
