/**
 * SQLite schema, transaction, WAL checkpoint, and backup helpers for EcosystemStore.
 * Extracted from ecosystemStore.js to isolate storage concerns from domain logic.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);

export const ECOSYSTEM_SCHEMA_SQL = `
  PRAGMA user_version = 1;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS catalog (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS orders (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS download_tokens (
    token TEXT PRIMARY KEY,
    order_id TEXT NOT NULL,
    data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS universes (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS cloud_saves (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    game_id TEXT NOT NULL,
    slot_id TEXT NOT NULL,
    data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS memory_cards (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    card_id TEXT NOT NULL,
    data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS challenge_runs (
    id TEXT PRIMARY KEY,
    challenge_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    data TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_cloud_saves_user_game ON cloud_saves(user_id, game_id);
  CREATE INDEX IF NOT EXISTS idx_memory_cards_user ON memory_cards(user_id);
  CREATE INDEX IF NOT EXISTS idx_challenge_runs_challenge ON challenge_runs(challenge_id);
  CREATE INDEX IF NOT EXISTS idx_download_tokens_order ON download_tokens(order_id);
`;

/**
 * Opens and initializes the SQLite DatabaseSync handle with WAL mode & schema.
 * @param {string} filePath
 * @returns {any}
 */
export function openEcosystemSqlite(filePath) {
  const { DatabaseSync } = require('node:sqlite');
  if (filePath !== ':memory:') {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
  }
  const db = new DatabaseSync(filePath);
  if (filePath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
  }
  db.exec(ECOSYSTEM_SCHEMA_SQL);
  return db;
}

/**
 * Executes `fn` inside a SQLite BEGIN/COMMIT transaction with rollback on throw.
 * @param {any} db
 * @param {Function} fn
 * @returns {any}
 */
export function runSqliteTransaction(db, fn) {
  if (!db) return fn();
  db.exec('BEGIN');
  try {
    const res = fn();
    db.exec('COMMIT');
    return res;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // ignore rollback error
    }
    throw err;
  }
}

/**
 * Hydrates a target Map from JSON-encoded SQLite rows, skipping corrupt rows safely.
 * @param {Array<{ data: string }>} rows
 * @param {Map<string, any>} targetMap
 * @param {string} keyField
 * @param {string} tableName
 * @param {Function|null} [transform=null]
 */
export function hydrateSqliteMap(rows, targetMap, keyField, tableName, transform = null) {
  for (const row of rows) {
    try {
      const parsed = JSON.parse(row.data);
      if (parsed && parsed[keyField]) {
        targetMap.set(parsed[keyField], transform ? transform(parsed) : parsed);
      }
    } catch (err) {
      console.warn(`[EcosystemStore] Skipping corrupt SQLite row in ${tableName}:`, err.message);
    }
  }
}

/**
 * Runs a passive WAL checkpoint for file-backed SQLite databases.
 * @param {any} db
 * @param {string|null} filePath
 * @returns {boolean}
 */
export function checkpointSqliteWal(db, filePath) {
  if (!db || filePath === ':memory:') return false;
  db.exec('PRAGMA wal_checkpoint(PASSIVE);');
  return true;
}

/**
 * Creates a consistent point-in-time snapshot via VACUUM INTO.
 * @param {any} db
 * @param {string|null} filePath
 * @param {string} destPath
 * @returns {string}
 */
export function backupSqliteDatabase(db, filePath, destPath) {
  if (!db || filePath === ':memory:') {
    throw new Error('SQLite backup requires a file-backed database.');
  }
  const resolved = path.resolve(String(destPath || ''));
  if (!resolved) throw new Error('A valid backup destination path is required.');
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  const escaped = resolved.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${escaped}';`);
  return resolved;
}
