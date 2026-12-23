/**
 * Cloudflare Edge OAuth 2.0 Callback Exchange (Discord, GitHub, Google, itch.io)
 * Exchanges an authorization code for a provider access token using configured
 * `OAUTH_<PROVIDER>_TOKEN_URL` & `OAUTH_<PROVIDER>_USERINFO_URL` environment variables,
 * upserts the verified user in D1 `users`, and issues a signed HS256 JWT.
 */

import { signJwt } from './crypto.js';

const SUPPORTED_PROVIDERS = new Set(['discord', 'github', 'google', 'itch']);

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
      emailVerified: Boolean(email),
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
      emailVerified: Boolean(email),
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
 */
export async function completeEdgeOAuthCallback(
  provider,
  code,
  redirectUri,
  env,
  fetchImpl = globalThis.fetch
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

  const tokenBody = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code: String(code),
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });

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

  const fallbackEmail = `${p}_${normalized.providerId}@oauth.pixospritz.local`;
  const email = normalized.email || fallbackEmail;
  const now = new Date().toISOString();

  let userRow = await env.DB.prepare('SELECT * FROM users WHERE lower(email) = ? LIMIT 1')
    .bind(email)
    .first();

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
        `oauth:${p}:${normalized.providerId}`,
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
