-- Rebuild FTS5 external-content index for pre-existing catalog_items rows
INSERT INTO catalog_fts(catalog_fts) VALUES('rebuild');

-- Missing indexes identified in P0 database audit
CREATE INDEX IF NOT EXISTS idx_orders_payment_intent ON orders(stripe_payment_intent);
CREATE INDEX IF NOT EXISTS idx_revoked_tokens_user_id ON revoked_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_moderation_target ON moderation_reports(target_type, target_id);
