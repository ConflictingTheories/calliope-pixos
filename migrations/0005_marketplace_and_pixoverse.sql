-- 0005_marketplace_and_pixoverse.sql
-- Adds real download telemetry, semantic versioning, remix lineage, marketplace ratings/reviews,
-- trust & safety moderation reports, and Pixoverse inter-cartridge portal directory.

ALTER TABLE catalog_items ADD COLUMN download_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE catalog_items ADD COLUMN version TEXT NOT NULL DEFAULT '1.0.0';
ALTER TABLE catalog_items ADD COLUMN remix_of_id TEXT;
ALTER TABLE catalog_items ADD COLUMN rating_sum INTEGER NOT NULL DEFAULT 0;
ALTER TABLE catalog_items ADD COLUMN rating_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_catalog_remix_of ON catalog_items(remix_of_id);

CREATE TABLE IF NOT EXISTS catalog_reviews (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL DEFAULT 'player',
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(item_id, user_id),
  FOREIGN KEY (item_id) REFERENCES catalog_items(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_catalog_reviews_item ON catalog_reviews(item_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS moderation_reports (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL, -- 'catalog_item' | 'review' | 'universe' | 'user'
  target_id TEXT NOT NULL,
  reporter_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open', -- 'open' | 'resolved' | 'dismissed'
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_moderation_reports_status ON moderation_reports(status, created_at DESC);

CREATE TABLE IF NOT EXISTS universe_portals (
  id TEXT PRIMARY KEY,
  universe_id TEXT NOT NULL,
  source_item_id TEXT NOT NULL,
  source_portal_id TEXT NOT NULL,
  target_item_id TEXT NOT NULL,
  target_zone_id TEXT NOT NULL DEFAULT 'main',
  transfer_keys_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (universe_id) REFERENCES universes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_universe_portals_universe ON universe_portals(universe_id);
CREATE INDEX IF NOT EXISTS idx_universe_portals_source ON universe_portals(source_item_id);
