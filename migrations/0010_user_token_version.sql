-- Add per-user token_version for global JWT session invalidation on password reset/change
ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 1;
