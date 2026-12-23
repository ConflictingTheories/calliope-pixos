-- 0007_marketplace_scale.sql
-- Scalable Pixoverse Marketplace & Community Gallery (1,000s+ cartridges):
-- - Explicit origin ('official_demo' | 'community'), medium ('game' | 'visual-novel' | 'cinema' | 'podcast'),
--   pocket_ready (ARM/RG353V), content_rating, play_count, and favorite_count columns
-- - Normalized catalog_tags join table for exact tag filtering & facet counts
-- - SQLite FTS5 virtual table + sync triggers for sub-10ms BM25 full-text search
-- - User favorites table for player deck pinning

ALTER TABLE catalog_items ADD COLUMN origin TEXT NOT NULL DEFAULT 'community';
ALTER TABLE catalog_items ADD COLUMN medium TEXT NOT NULL DEFAULT 'game';
ALTER TABLE catalog_items ADD COLUMN pocket_ready INTEGER NOT NULL DEFAULT 0;
ALTER TABLE catalog_items ADD COLUMN content_rating TEXT NOT NULL DEFAULT 'everyone';
ALTER TABLE catalog_items ADD COLUMN engine_version TEXT NOT NULL DEFAULT '1.2.0';
ALTER TABLE catalog_items ADD COLUMN play_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE catalog_items ADD COLUMN favorite_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_catalog_origin_type_status
  ON catalog_items(origin, item_type, status, featured DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_catalog_medium_status
  ON catalog_items(medium, status, play_count DESC);
CREATE INDEX IF NOT EXISTS idx_catalog_plays
  ON catalog_items(status, play_count DESC, download_count DESC);
CREATE INDEX IF NOT EXISTS idx_catalog_downloads
  ON catalog_items(status, download_count DESC, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_catalog_pocket
  ON catalog_items(pocket_ready, status);

CREATE TABLE IF NOT EXISTS catalog_tags (
  item_id TEXT NOT NULL,
  tag TEXT NOT NULL,
  PRIMARY KEY (item_id, tag),
  FOREIGN KEY (item_id) REFERENCES catalog_items(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_catalog_tags_tag ON catalog_tags(tag, item_id);

CREATE TABLE IF NOT EXISTS user_favorites (
  user_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, item_id),
  FOREIGN KEY (item_id) REFERENCES catalog_items(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_user_favorites_user ON user_favorites(user_id, created_at DESC);

CREATE VIRTUAL TABLE IF NOT EXISTS catalog_fts USING fts5(
  title,
  description,
  creator_name,
  category,
  tags_json,
  content='catalog_items',
  content_rowid='rowid'
);

CREATE TRIGGER IF NOT EXISTS catalog_fts_ai AFTER INSERT ON catalog_items BEGIN
  INSERT INTO catalog_fts(rowid, title, description, creator_name, category, tags_json)
  VALUES (new.rowid, new.title, new.description, new.creator_name, new.category, new.tags_json);
END;

CREATE TRIGGER IF NOT EXISTS catalog_fts_ad AFTER DELETE ON catalog_items BEGIN
  INSERT INTO catalog_fts(catalog_fts, rowid, title, description, creator_name, category, tags_json)
  VALUES ('delete', old.rowid, old.title, old.description, old.creator_name, old.category, old.tags_json);
END;

CREATE TRIGGER IF NOT EXISTS catalog_fts_au AFTER UPDATE ON catalog_items BEGIN
  INSERT INTO catalog_fts(catalog_fts, rowid, title, description, creator_name, category, tags_json)
  VALUES ('delete', old.rowid, old.title, old.description, old.creator_name, old.category, old.tags_json);
  INSERT INTO catalog_fts(rowid, title, description, creator_name, category, tags_json)
  VALUES (new.rowid, new.title, new.description, new.creator_name, new.category, new.tags_json);
END;
