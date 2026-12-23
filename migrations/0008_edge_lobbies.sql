-- Migration 0008: Edge Multiplayer Lobby Directory
-- Enables public/private join-code lobby discovery backed by Cloudflare D1 + ZoneRoomDO.

CREATE TABLE IF NOT EXISTS edge_lobbies (
  id TEXT PRIMARY KEY,
  zone_id TEXT NOT NULL,
  game_id TEXT NOT NULL,
  title TEXT NOT NULL,
  host_id TEXT NOT NULL,
  host_name TEXT NOT NULL DEFAULT '',
  join_code TEXT,
  is_public INTEGER NOT NULL DEFAULT 1,
  player_count INTEGER NOT NULL DEFAULT 1,
  max_players INTEGER NOT NULL DEFAULT 16,
  status TEXT NOT NULL DEFAULT 'open',
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_edge_lobbies_public_status
  ON edge_lobbies (is_public, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_edge_lobbies_game_zone
  ON edge_lobbies (game_id, zone_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_edge_lobbies_join_code
  ON edge_lobbies (join_code)
  WHERE join_code IS NOT NULL;
