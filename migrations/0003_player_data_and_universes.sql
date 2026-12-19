-- 0003_player_data_and_universes.sql
-- Shared Universes, conflict-safe Cloud Saves, R2-backed .pxa Memory Cards, and Challenge Runs.

CREATE TABLE IF NOT EXISTS universes (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  owner_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cloud_saves (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  game_id TEXT NOT NULL,
  slot_id TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  etag TEXT NOT NULL,
  r2_key TEXT,
  data_json TEXT,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, game_id, slot_id)
);

CREATE INDEX IF NOT EXISTS idx_cloud_saves_user_game ON cloud_saves(user_id, game_id);

CREATE TABLE IF NOT EXISTS memory_cards (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT 'Memory Card',
  revision INTEGER NOT NULL DEFAULT 1,
  etag TEXT NOT NULL,
  r2_key TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  sha256 TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(user_id, card_id)
);

CREATE INDEX IF NOT EXISTS idx_memory_cards_user ON memory_cards(user_id);

CREATE TABLE IF NOT EXISTS challenge_runs (
  id TEXT PRIMARY KEY,
  challenge_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  score INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_challenge_runs_leaderboard ON challenge_runs(challenge_id, score DESC, duration_ms ASC);
