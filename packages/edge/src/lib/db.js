/**
 * Cloudflare D1 Atomic Batch Helper
 * Uses D1's native `db.batch(statements)` transaction boundary in production,
 * with a sequential fallback only for lightweight unit-test mocks without `.batch`.
 */

/**
 * Executes an array of prepared D1 statements atomically.
 * @param {any} db - Cloudflare D1 database binding
 * @param {Array<any>} statements - Prepared D1 statements (`db.prepare(...).bind(...)`)
 * @returns {Promise<Array<any>>}
 */
export async function runAtomicBatch(db, statements) {
  if (!Array.isArray(statements) || statements.length === 0) return [];
  if (typeof db?.batch === 'function') {
    return db.batch(statements);
  }
  const results = [];
  for (const stmt of statements) {
    results.push(await stmt.run());
  }
  return results;
}
