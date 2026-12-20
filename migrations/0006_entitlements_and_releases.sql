-- 0006_entitlements_and_releases.sql
-- Permanent user entitlements decoupled from expiring download tokens,
-- versioned cartridge/asset releases with changelogs, and PWYW pricing.

ALTER TABLE catalog_items ADD COLUMN pricing_mode TEXT NOT NULL DEFAULT 'fixed';
ALTER TABLE catalog_items ADD COLUMN suggested_price_cents INTEGER NOT NULL DEFAULT 0;
ALTER TABLE catalog_items ADD COLUMN min_price_cents INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS user_entitlements (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  order_id TEXT,
  source TEXT NOT NULL DEFAULT 'purchase', -- 'purchase' | 'free_claim' | 'pwyw' | 'creator_grant'
  paid_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'usd',
  status TEXT NOT NULL DEFAULT 'active', -- 'active' | 'revoked'
  granted_at TEXT NOT NULL,
  revoked_at TEXT,
  UNIQUE(user_id, item_id),
  FOREIGN KEY (item_id) REFERENCES catalog_items(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_entitlements_user_status ON user_entitlements(user_id, status);
CREATE INDEX IF NOT EXISTS idx_entitlements_item_status ON user_entitlements(item_id, status);
CREATE INDEX IF NOT EXISTS idx_entitlements_order ON user_entitlements(order_id);

CREATE TABLE IF NOT EXISTS catalog_releases (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  version TEXT NOT NULL,
  changelog TEXT NOT NULL DEFAULT '',
  r2_key TEXT,
  sha256 TEXT,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE(item_id, version),
  FOREIGN KEY (item_id) REFERENCES catalog_items(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_catalog_releases_item ON catalog_releases(item_id, created_at DESC);
