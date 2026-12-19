/**
 * Distributed-ready Edge Rate Limiter for PixoSpritz.
 * Uses Cloudflare's native Rate Limiting binding (`env.RATE_LIMITER`) when provisioned,
 * falling back to a bounded per-isolate token window for local dev and unit tests.
 */

const DEFAULT_WINDOW_MS = 60_000;
const isolateBuckets = new Map();

/**
 * Checks whether `key` is within its rate limit budget.
 * @param {any} env
 * @param {string} key
 * @param {number} limit
 * @param {number} [windowMs=60000]
 * @returns {Promise<{ allowed: boolean, source: 'binding'|'isolate' }>}
 */
export async function checkDistributedRateLimit(env, key, limit, windowMs = DEFAULT_WINDOW_MS) {
  if (env?.DISABLE_RATE_LIMIT === '1') {
    return { allowed: true, source: 'isolate' };
  }

  // Prefer Cloudflare's native global Rate Limiting API binding when bound in wrangler.toml
  if (env?.RATE_LIMITER && typeof env.RATE_LIMITER.limit === 'function') {
    try {
      const outcome = await env.RATE_LIMITER.limit({ key });
      return { allowed: Boolean(outcome?.success), source: 'binding' };
    } catch {
      // Fail open to isolate bucket if binding errors
    }
  }

  const now = Date.now();
  let bucket = isolateBuckets.get(key);
  if (!bucket || now - bucket.windowStart >= windowMs) {
    bucket = { windowStart: now, count: 0 };
    isolateBuckets.set(key, bucket);
  }
  bucket.count += 1;

  if (isolateBuckets.size > 5000) {
    for (const [k, v] of isolateBuckets) {
      if (now - v.windowStart >= windowMs) isolateBuckets.delete(k);
    }
  }
  return { allowed: bucket.count <= limit, source: 'isolate' };
}

/** Resets isolate rate buckets (for tests). */
export function resetIsolateRateBuckets() {
  isolateBuckets.clear();
}
