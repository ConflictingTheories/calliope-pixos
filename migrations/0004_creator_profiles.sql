-- 0004_creator_profiles.sql
-- Adds creator studio branding fields to users for the unified Edge Creator Portal.

ALTER TABLE users ADD COLUMN studio_name TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT '';
