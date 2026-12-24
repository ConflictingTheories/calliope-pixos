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

  // Prefer tier-specific Cloudflare Rate Limiting binding (AUTH_RATE_LIMITER for auth:* keys)
  const isAuthKey = typeof key === 'string' && key.startsWith('auth:');
  const dedicatedBinding = isAuthKey ? env?.AUTH_RATE_LIMITER : null;
  const binding = dedicatedBinding || env?.RATE_LIMITER;
  let bindingAllowed = true;
  let usedDedicatedBinding = false;

  if (binding && typeof binding.limit === 'function') {
    try {
      const outcome = await binding.limit({ key });
      bindingAllowed = Boolean(outcome?.success);
      usedDedicatedBinding = Boolean(dedicatedBinding);
      if (!bindingAllowed) {
        return { allowed: false, source: 'binding' };
      }
      // If a dedicated tier binding handled this key, trust it directly
      if (usedDedicatedBinding) {
        return { allowed: true, source: 'binding' };
      }
    } catch {
      // Fall through to isolate bucket if binding errors
    }
  }

  // Always enforce the caller's tighter `limit` locally as defense-in-depth when only
  // the coarse global RATE_LIMITER binding (120/min) is provisioned.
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
  return {
    allowed: bindingAllowed && bucket.count <= limit,
    source: binding ? 'binding' : 'isolate',
  };
}

/** Resets isolate rate buckets (for tests). */
export function resetIsolateRateBuckets() {
  isolateBuckets.clear();
}
