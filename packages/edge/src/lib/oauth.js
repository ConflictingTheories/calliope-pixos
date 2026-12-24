/**
 * Cloudflare Edge OAuth 2.0 Callback Exchange (Discord, GitHub, Google, itch.io)
 * - Issues cryptographically random `state` + RFC 7636 PKCE (`S256`) challenges bound
 *   to a signed HttpOnly cookie to prevent login CSRF and code interception.
 * - Exchanges authorization codes with `code_verifier` and enforces verified-email
 *   account-linking protection so unverified provider emails can never hijack an existing account.
 */

import { signJwt, timingSafeEqual, verifyJwt } from './crypto.js';

const SUPPORTED_PROVIDERS = new Set(['discord', 'github', 'google', 'itch']);
export const OAUTH_STATE_COOKIE = 'pixos_oauth_ctx';
const OAUTH_STATE_TTL_SEC = 600;

export const OAUTH_PROVIDER_SCOPES = Object.freeze({
  discord: 'identify email',
  github: 'read:user user:email',
  google: 'openid email profile',
  itch: 'profile:me',
});

/**
 * Validates that an OAuth `returnTo` path is a safe same-origin relative path.
 * @param {string|null|undefined} raw
 * @returns {string|null}
 */
export function sanitizeOAuthReturnTo(raw) {
  const val = String(raw || '').trim();
  if (!val || !val.startsWith('/') || val.startsWith('//') || val.includes('\\')) {
    return null;
  }
  return val.slice(0, 256);
}

function toHex(bytes) {
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function toBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Generates an OAuth 2.0 `state` + RFC 7636 PKCE (`S256`) pair and a signed HttpOnly cookie.
 * @param {string} provider
 * @param {string} jwtSecret
 * @param {Request} request
 * @param {{ returnTo?: string|null }} [options]
 */
export async function createOAuthPkceContext(provider, jwtSecret, request, options = {}) {
  const state = toHex(crypto.getRandomValues(new Uint8Array(24)));
  const codeVerifier = toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(codeVerifier));
  const codeChallenge = toBase64Url(new Uint8Array(digest));
  const returnTo = sanitizeOAuthReturnTo(options.returnTo);

  const signedCtx = await signJwt(
    { purpose: 'oauth_pkce', provider, state, codeVerifier, ...(returnTo ? { returnTo } : {}) },
    jwtSecret,
    OAUTH_STATE_TTL_SEC
  );
  const isSecure = new URL(request.url).protocol === 'https:';
  const cookie = `${OAUTH_STATE_COOKIE}=${signedCtx}; HttpOnly; SameSite=Lax; Path=/api/auth/callback; Max-Age=${OAUTH_STATE_TTL_SEC}${isSecure ? '; Secure' : ''}`;
  return { state, codeChallenge, codeVerifier, returnTo, cookie };
}

/**
 * Extracts and verifies the signed OAuth state + PKCE cookie against the callback query params.
 * @param {Request} request
 * @param {string} provider
 * @param {string} stateParam
 * @param {string} jwtSecret
 */
export async function verifyOAuthCallbackState(request, provider, stateParam, jwtSecret) {
  if (!stateParam) {
    return { valid: false, error: 'Missing OAuth state parameter.' };
  }
  const cookieHeader = request.headers.get('cookie') || '';
  const match = cookieHeader
    .split(';')
    .map(s => s.trim())
    .find(c => c.startsWith(`${OAUTH_STATE_COOKIE}=`));
  if (!match) {
    return { valid: false, error: 'Missing or expired OAuth state cookie.' };
  }
  const token = match.slice(OAUTH_STATE_COOKIE.length + 1).trim();
  const verified = await verifyJwt(token, jwtSecret).catch(() => ({ valid: false }));
  if (!verified?.valid || verified.payload?.purpose !== 'oauth_pkce') {
    return { valid: false, error: 'Invalid or expired OAuth state.' };
  }
  if (verified.payload.provider !== provider) {
    return { valid: false, error: 'OAuth provider mismatch.' };
  }
  if (!timingSafeEqual(String(verified.payload.state || ''), String(stateParam))) {
    return { valid: false, error: 'Invalid OAuth state parameter.' };
  }
  return {
    valid: true,
    codeVerifier: String(verified.payload.codeVerifier || ''),
    returnTo: sanitizeOAuthReturnTo(verified.payload.returnTo),
  };
}

/**
 * Builds a Set-Cookie header value that clears the temporary OAuth PKCE cookie.
 * @param {Request} request
 */
export function buildClearOAuthStateCookie(request) {
  const isSecure = new URL(request.url).protocol === 'https:';
  return `${OAUTH_STATE_COOKIE}=; HttpOnly; SameSite=Lax; Path=/api/auth/callback; Max-Age=0${isSecure ? '; Secure' : ''}`;
}

function sanitizeUsername(raw, fallbackId) {
  const cleaned = String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '')
    .slice(0, 24);
  if (cleaned.length >= 3) return cleaned;
  return `creator_${String(fallbackId || crypto.randomUUID())
    .replace(/[^a-z0-9]/gi, '')
    .slice(0, 8)}`;
}

function normalizeProviderProfile(provider, profile) {
  if (!profile || typeof profile !== 'object') return null;
  if (provider === 'discord') {
    const email = profile.email ? String(profile.email).trim().toLowerCase() : null;
    return {
      providerId: String(profile.id || ''),
      email,
      emailVerified: Boolean(profile.verified && email),
      username: sanitizeUsername(profile.username, profile.id),
      displayName: String(profile.global_name || profile.username || 'Discord Creator').slice(
        0,
        64
      ),
    };
  }
  if (provider === 'github') {
    const email = profile.email ? String(profile.email).trim().toLowerCase() : null;
    return {
      providerId: String(profile.id || ''),
      email,
      // GitHub `/user` email is only verified when explicitly marked verified (or absent -> unverified)
      emailVerified: Boolean(email && profile.verified !== false),
      username: sanitizeUsername(profile.login, profile.id),
      displayName: String(profile.name || profile.login || 'GitHub Creator').slice(0, 64),
    };
  }
  if (provider === 'google') {
    const email = profile.email ? String(profile.email).trim().toLowerCase() : null;
    return {
      providerId: String(profile.sub || profile.id || ''),
      email,
      emailVerified: Boolean(profile.email_verified && email),
      username: sanitizeUsername(email ? email.split('@')[0] : profile.name, profile.sub),
      displayName: String(profile.name || 'Google Creator').slice(0, 64),
    };
  }
  if (provider === 'itch') {
    const u = profile.user || profile;
    const email = u.email ? String(u.email).trim().toLowerCase() : null;
    return {
      providerId: String(u.id || ''),
      email,
      emailVerified: Boolean(email && u.email_verified !== false),
      username: sanitizeUsername(u.username, u.id),
      displayName: String(u.display_name || u.username || 'itch.io Creator').slice(0, 64),
    };
  }
  return null;
}

/**
 * Completes an OAuth 2.0 callback exchange and upserts the user in D1.
 * @param {string} provider
 * @param {string} code
 * @param {string} redirectUri
 * @param {any} env
 * @param {typeof fetch} [fetchImpl]
 * @param {{ codeVerifier?: string }} [options]
 */
export async function completeEdgeOAuthCallback(
  provider,
  code,
  redirectUri,
  env,
  fetchImpl = globalThis.fetch,
  options = {}
) {
  const p = String(provider || '').toLowerCase();
  if (!SUPPORTED_PROVIDERS.has(p)) {
    return { status: 400, error: `Unsupported OAuth provider "${provider}".` };
  }
  const upper = p.toUpperCase();
  const clientId = env[`OAUTH_${upper}_CLIENT_ID`];
  const clientSecret = env[`OAUTH_${upper}_CLIENT_SECRET`];
  const tokenUrl = env[`OAUTH_${upper}_TOKEN_URL`];
  const userInfoUrl = env[`OAUTH_${upper}_USERINFO_URL`];
  if (!clientId || !clientSecret || !tokenUrl || !userInfoUrl) {
    return {
      status: 501,
      error: `OAuth callback exchange for "${p}" requires configured provider secrets.`,
    };
  }

  const tokenParams = {
    client_id: clientId,
    client_secret: clientSecret,
    code: String(code),
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  };
  if (options?.codeVerifier) {
    tokenParams.code_verifier = String(options.codeVerifier);
  }
  const tokenBody = new URLSearchParams(tokenParams);

  const tokenRes = await fetchImpl(tokenUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: tokenBody.toString(),
  });
  const tokenData = await tokenRes.json().catch(() => ({}));
  const accessToken = tokenData.access_token;
  if (!tokenRes.ok || !accessToken) {
    return { status: 502, error: `Failed to exchange OAuth authorization code with ${p}.` };
  }

  const userRes = await fetchImpl(userInfoUrl, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      'User-Agent': 'PixoSpritz-Edge/1.1',
    },
  });
  const rawProfile = await userRes.json().catch(() => null);
  const normalized = normalizeProviderProfile(p, rawProfile);
  if (!userRes.ok || !normalized || !normalized.providerId) {
    return { status: 502, error: `Failed to retrieve verified profile from ${p}.` };
  }

  const providerTag = `oauth:${p}:${normalized.providerId}`;
  const fallbackEmail = `${p}_${normalized.providerId}@oauth.pixospritz.local`;
  const email = normalized.email || fallbackEmail;
  const now = new Date().toISOString();

  // 1. Always match existing OAuth identity first
  let userRow = await env.DB.prepare('SELECT * FROM users WHERE password_hash = ? LIMIT 1')
    .bind(providerTag)
    .first();

  // 2. Email-based account linking requires provider-verified email to prevent account takeover
  if (!userRow && normalized.email) {
    const emailMatch = await env.DB.prepare('SELECT * FROM users WHERE lower(email) = ? LIMIT 1')
      .bind(normalized.email)
      .first();
    if (emailMatch) {
      if (!normalized.emailVerified) {
        return {
          status: 409,
          error:
            'An account with this email already exists. Verify your email with the OAuth provider or sign in with your password.',
        };
      }
      userRow = emailMatch;
    }
  }

  if (!userRow) {
    const id = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    let username = normalized.username;
    const clash = await env.DB.prepare('SELECT id FROM users WHERE lower(username) = ? LIMIT 1')
      .bind(username.toLowerCase())
      .first();
    if (clash) {
      username = `${username.slice(0, 18)}_${id.slice(-4)}`;
    }
    await env.DB.prepare(
      `INSERT INTO users (id, email, username, display_name, password_hash, role, email_verified, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'creator', ?, ?, ?)`
    )
      .bind(
        id,
        email,
        username,
        normalized.displayName,
        providerTag,
        normalized.emailVerified ? 1 : 0,
        now,
        now
      )
      .run();
    userRow = await env.DB.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').bind(id).first();
  } else if (normalized.emailVerified && !userRow.email_verified) {
    await env.DB.prepare('UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?')
      .bind(now, userRow.id)
      .run();
    userRow.email_verified = 1;
  }

  const token = await signJwt(
    {
      sub: userRow.id,
      email: userRow.email,
      username: userRow.username,
      role: userRow.role || 'creator',
      tv: Number(userRow.token_version) || 1,
    },
    env.JWT_SECRET
  );

  return {
    status: 200,
    token,
    user: {
      id: userRow.id,
      email: userRow.email,
      username: userRow.username,
      displayName: userRow.display_name || userRow.username,
      studioName: userRow.studio_name || '',
      bio: userRow.bio || '',
      role: userRow.role || 'creator',
      emailVerified: Boolean(userRow.email_verified),
    },
  };
}
