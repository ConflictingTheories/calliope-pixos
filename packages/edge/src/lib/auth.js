/**
 * Cloudflare Worker D1 Authentication & Account Lifecycle Service.
 * Uses Web Crypto PBKDF2-SHA256 password hashing (100k iterations, per-user random salt),
 * HS256 JWTs with D1-backed persistent revocation (`revoked_tokens`),
 * and hashed single-use `auth_tokens` for password resets and email verification.
 */
import { sha256Hex, signJwt, timingSafeEqual, verifyJwt } from './crypto.js';
import { runAtomicBatch } from './db.js';

const PBKDF2_ITERATIONS = 100_000;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
const VERIFY_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const encoder = new TextEncoder();

function toHex(bytes) {
  return Array.from(bytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

/**
 * Hashes a password with PBKDF2-SHA256 using Web Crypto.
 * Format: `pbkdf2$<iterations>$<saltHex>$<hashHex>`
 * @param {string} password
 * @returns {Promise<string>}
 */
export async function hashPasswordWebCrypto(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(password)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(new Uint8Array(derived))}`;
}

/**
 * Verifies a plaintext password against a stored PBKDF2 hash in constant time.
 * @param {string} password
 * @param {string} stored
 * @returns {Promise<boolean>}
 */
export async function verifyPasswordWebCrypto(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 10_000) return false;
  const salt = fromHex(parts[2]);
  const expectedHex = parts[3];
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(password)),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    256
  );
  return timingSafeEqual(toHex(new Uint8Array(derived)), expectedHex);
}

function sanitizeUser(row) {
  return {
    id: row.id,
    email: row.email,
    username: row.username,
    displayName: row.display_name,
    studioName: row.studio_name || '',
    bio: row.bio || '',
    role: row.role,
    emailVerified: Boolean(row.email_verified),
    createdAt: row.created_at,
  };
}

function randomTokenHex(byteLen = 24) {
  return toHex(crypto.getRandomValues(new Uint8Array(byteLen)));
}

/**
 * Builds a minimal RFC 5322 plain-text MIME message for Cloudflare `send_email`.
 * @param {{ from: string, to: string, subject: string, text: string }} msg
 * @returns {string}
 */
function formatPlainTextMime({ from, to, subject, text }) {
  const safeSubj = String(subject || '').replace(/[\r\n]+/g, ' ');
  return [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${safeSubj}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    String(text || ''),
  ].join('\r\n');
}

/**
 * Dispatches a transactional auth email via Resend API when `RESEND_API_KEY` is configured,
 * or falls back to the Cloudflare `env.EMAIL` binding (RFC 5322 `EmailMessage` in Workers,
 * plain object in unit-test mocks). Logs delivery errors instead of swallowing them silently.
 * @param {Record<string, any>} env
 * @param {{ to: string, subject: string, text: string }} msg
 */
async function dispatchAuthEmail(env, { to, subject, text }) {
  const from = String(env?.EMAIL_FROM || 'no-reply@pixospritz.com').trim();
  const fetchImpl = env?.FETCH_IMPL || (typeof fetch === 'function' ? fetch : null);

  if (env?.RESEND_API_KEY && fetchImpl) {
    try {
      const res = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from, to: [to], subject, text }),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        console.error('[auth] Resend email delivery failed:', res.status, detail.slice(0, 200));
        return false;
      }
      return true;
    } catch (err) {
      console.error('[auth] Resend email delivery threw:', err?.message || err);
      return false;
    }
  }

  if (!env?.EMAIL || typeof env.EMAIL.send !== 'function') return false;
  try {
    let payload = { from, to, subject, text };
    try {
      const cfEmailMod = 'cloudflare:email';
      const mod = await import(/* @vite-ignore */ cfEmailMod);
      if (typeof mod?.EmailMessage === 'function') {
        payload = new mod.EmailMessage(from, to, formatPlainTextMime({ from, to, subject, text }));
      }
    } catch {
      // Non-Workers test environment: fall back to plain object mock
    }
    await env.EMAIL.send(payload);
    return true;
  } catch (err) {
    console.error('[auth] env.EMAIL.send failed:', err?.message || err);
    return false;
  }
}

/**
 * Registers a new user in D1, creates an email verification token, and returns a signed JWT.
 */
export async function registerEdgeUser(env, body) {
  const email = String(body?.email || '')
    .trim()
    .toLowerCase();
  const password = String(body?.password || '');
  const username = String(body?.username || email.split('@')[0] || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 32);
  const displayName = String(body?.displayName || username || 'Creator')
    .trim()
    .slice(0, 64);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { status: 400, body: { error: 'Valid email address is required.' } };
  }
  if (password.length < 8) {
    return { status: 400, body: { error: 'Password must be at least 8 characters.' } };
  }
  if (!username) {
    return { status: 400, body: { error: 'A valid username is required.' } };
  }

  const existing = await env.DB.prepare(
    'SELECT id FROM users WHERE email = ? OR username = ? LIMIT 1'
  )
    .bind(email, username)
    .first();
  if (existing) {
    return {
      status: 409,
      body: { error: 'An account with that email or username already exists.' },
    };
  }

  const userId = `usr_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const passwordHash = await hashPasswordWebCrypto(password);
  const now = new Date().toISOString();

  const verifyRaw = randomTokenHex(24);
  const verifyHash = await sha256Hex(verifyRaw);
  const verifyExpires = new Date(Date.now() + VERIFY_TOKEN_TTL_MS).toISOString();
  await runAtomicBatch(env.DB, [
    env.DB.prepare(
      `INSERT INTO users (id, email, username, display_name, password_hash, role, email_verified, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'creator', 0, ?, ?)`
    ).bind(userId, email, username, displayName, passwordHash, now, now),
    env.DB.prepare(
      `INSERT INTO auth_tokens (id, user_id, token_type, token_hash, expires_at, created_at)
       VALUES (?, ?, 'email_verify', ?, ?, ?)`
    ).bind(
      `tok_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      userId,
      verifyHash,
      verifyExpires,
      now
    ),
  ]);

  const baseUrl = String(env.PUBLIC_ORIGIN || 'https://pixospritz.com').replace(/\/+$/, '');
  await dispatchAuthEmail(env, {
    to: email,
    subject: 'Verify your PixoSpritz account',
    text: `Welcome to PixoSpritz, ${displayName}!\n\nVerify your email address by visiting:\n${baseUrl}/creator.html?verify=${verifyRaw}\n\nThis link expires in 24 hours.`,
  });

  const user = sanitizeUser({
    id: userId,
    email,
    username,
    display_name: displayName,
    role: 'creator',
    email_verified: 0,
    created_at: now,
  });
  const token = await signJwt(
    { sub: userId, userId, email, username, role: 'creator', tv: 1 },
    env.JWT_SECRET
  );

  return {
    status: 201,
    body: {
      user,
      token,
      ...(env.EXPOSE_TEST_TOKENS === '1' ? { verificationToken: verifyRaw } : {}),
    },
  };
}

/**
 * Authenticates a user by email or username and returns a fresh HS256 JWT.
 */
export async function loginEdgeUser(env, body) {
  const identifier = String(body?.email || body?.username || '')
    .trim()
    .toLowerCase();
  const password = String(body?.password || '');
  if (!identifier || !password) {
    return { status: 400, body: { error: 'Email/username and password are required.' } };
  }

  const row = await env.DB.prepare('SELECT * FROM users WHERE email = ? OR username = ? LIMIT 1')
    .bind(identifier, identifier)
    .first();
  if (!row || !(await verifyPasswordWebCrypto(password, row.password_hash))) {
    return { status: 401, body: { error: 'Invalid credentials.' } };
  }

  const token = await signJwt(
    {
      sub: row.id,
      userId: row.id,
      email: row.email,
      username: row.username,
      role: row.role,
      tv: Number(row.token_version) || 1,
    },
    env.JWT_SECRET
  );
  return { status: 200, body: { user: sanitizeUser(row), token } };
}

/**
 * Persistently revokes a Bearer JWT by storing its `jti` in D1 `revoked_tokens`.
 */
export async function logoutEdgeUser(env, authHeader) {
  if (!authHeader?.startsWith('Bearer ')) {
    return { status: 200, body: { ok: true } };
  }
  const token = authHeader.slice(7).trim();
  const verified = await verifyJwt(token, env.JWT_SECRET);
  if (verified.valid && verified.payload?.jti) {
    const expiresAt = new Date(
      (verified.payload.exp || Math.floor(Date.now() / 1000) + 3600) * 1000
    ).toISOString();
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO revoked_tokens (jti, user_id, expires_at, revoked_at)
       VALUES (?, ?, ?, ?) ON CONFLICT(jti) DO NOTHING`
    )
      .bind(verified.payload.jti, verified.payload.sub || null, expiresAt, now)
      .run();
  }
  return { status: 200, body: { ok: true } };
}

/**
 * Issues a single-use hashed password reset token in D1 without leaking account existence.
 */
export async function requestEdgePasswordReset(env, body) {
  const email = String(body?.email || '')
    .trim()
    .toLowerCase();
  if (!email) return { status: 400, body: { error: 'Email is required.' } };

  const row = await env.DB.prepare('SELECT id FROM users WHERE email = ? LIMIT 1')
    .bind(email)
    .first();
  let resetRaw = null;
  if (row) {
    resetRaw = randomTokenHex(24);
    const resetHash = await sha256Hex(resetRaw);
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS).toISOString();
    await env.DB.prepare(
      `INSERT INTO auth_tokens (id, user_id, token_type, token_hash, expires_at, created_at)
       VALUES (?, ?, 'password_reset', ?, ?, ?)`
    )
      .bind(
        `tok_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
        row.id,
        resetHash,
        expiresAt,
        now
      )
      .run();

    const baseUrl = String(env.PUBLIC_ORIGIN || 'https://pixospritz.com').replace(/\/+$/, '');
    await dispatchAuthEmail(env, {
      to: email,
      subject: 'Reset your PixoSpritz password',
      text: `A password reset was requested for your PixoSpritz account.\n\nReset your password here:\n${baseUrl}/creator.html?reset=${resetRaw}\n\nThis link expires in 1 hour. If you did not request this, you can safely ignore this email.`,
    });
  }

  return {
    status: 200,
    body: {
      ok: true,
      message: 'If an account matches that email, a password reset link has been issued.',
      ...(env.EXPOSE_TEST_TOKENS === '1' && resetRaw ? { resetToken: resetRaw } : {}),
    },
  };
}

/**
 * Consumes a hashed password reset token and updates the user's password hash in D1.
 */
export async function completeEdgePasswordReset(env, body) {
  const rawToken = String(body?.token || '').trim();
  const newPassword = String(body?.newPassword || '');
  if (!rawToken || newPassword.length < 8) {
    return {
      status: 400,
      body: { error: 'Valid reset token and newPassword (min 8 chars) are required.' },
    };
  }

  const tokenHash = await sha256Hex(rawToken);
  const tokenRow = await env.DB.prepare(
    "SELECT * FROM auth_tokens WHERE token_hash = ? AND token_type = 'password_reset' AND used_at IS NULL LIMIT 1"
  )
    .bind(tokenHash)
    .first();

  if (!tokenRow || Date.parse(tokenRow.expires_at) <= Date.now()) {
    return { status: 400, body: { error: 'Reset token is invalid or expired.' } };
  }

  const now = new Date().toISOString();
  const nextHash = await hashPasswordWebCrypto(newPassword);
  await runAtomicBatch(env.DB, [
    env.DB.prepare(
      'UPDATE users SET password_hash = ?, token_version = COALESCE(token_version, 1) + 1, updated_at = ? WHERE id = ?'
    ).bind(nextHash, now, tokenRow.user_id),
    env.DB.prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ?').bind(now, tokenRow.id),
  ]);

  return { status: 200, body: { ok: true, message: 'Password updated successfully.' } };
}

/**
 * Consumes a hashed email verification token and marks the user's email verified in D1.
 */
export async function verifyEdgeEmail(env, body) {
  const rawToken = String(body?.token || '').trim();
  if (!rawToken) return { status: 400, body: { error: 'Verification token is required.' } };

  const tokenHash = await sha256Hex(rawToken);
  const tokenRow = await env.DB.prepare(
    "SELECT * FROM auth_tokens WHERE token_hash = ? AND token_type = 'email_verify' AND used_at IS NULL LIMIT 1"
  )
    .bind(tokenHash)
    .first();

  if (!tokenRow || Date.parse(tokenRow.expires_at) <= Date.now()) {
    return { status: 400, body: { error: 'Verification token is invalid or expired.' } };
  }

  const now = new Date().toISOString();
  await runAtomicBatch(env.DB, [
    env.DB.prepare('UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?').bind(
      now,
      tokenRow.user_id
    ),
    env.DB.prepare('UPDATE auth_tokens SET used_at = ? WHERE id = ?').bind(now, tokenRow.id),
  ]);

  return { status: 200, body: { ok: true, emailVerified: true } };
}

/**
 * Re-issues a fresh 24-hour hashed email verification token for an unverified authenticated user.
 */
export async function resendEdgeVerificationEmail(env, userId) {
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').bind(userId).first();
  if (!row) return { status: 404, body: { error: 'User not found.' } };
  if (row.email_verified) {
    return { status: 200, body: { ok: true, alreadyVerified: true } };
  }

  const now = new Date().toISOString();
  const verifyRaw = randomTokenHex(24);
  const verifyHash = await sha256Hex(verifyRaw);
  const verifyExpires = new Date(Date.now() + VERIFY_TOKEN_TTL_MS).toISOString();
  await runAtomicBatch(env.DB, [
    env.DB.prepare(
      "UPDATE auth_tokens SET used_at = ? WHERE user_id = ? AND token_type = 'email_verify' AND used_at IS NULL"
    ).bind(now, row.id),
    env.DB.prepare(
      `INSERT INTO auth_tokens (id, user_id, token_type, token_hash, expires_at, created_at)
       VALUES (?, ?, 'email_verify', ?, ?, ?)`
    ).bind(
      `tok_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`,
      row.id,
      verifyHash,
      verifyExpires,
      now
    ),
  ]);

  const baseUrl = String(env.PUBLIC_ORIGIN || 'https://pixospritz.com').replace(/\/+$/, '');
  await dispatchAuthEmail(env, {
    to: row.email,
    subject: 'Verify your PixoSpritz account',
    text: `Hi ${row.display_name || row.username},\n\nVerify your email address by visiting:\n${baseUrl}/creator.html?verify=${verifyRaw}\n\nThis link expires in 24 hours.`,
  });

  return {
    status: 200,
    body: {
      ok: true,
      message: 'Verification email sent.',
      ...(env.EXPOSE_TEST_TOKENS === '1' ? { verificationToken: verifyRaw } : {}),
    },
  };
}

/**
 * Rotates a valid Bearer JWT by revoking the prior `jti` and issuing a fresh signed JWT.
 */
export async function refreshEdgeToken(env, authHeader) {
  if (!authHeader?.startsWith('Bearer ')) {
    return { status: 401, body: { error: 'Authentication required.' } };
  }
  const raw = authHeader.slice(7).trim();
  const verified = await verifyJwt(raw, env.JWT_SECRET);
  if (!verified.valid || !verified.payload?.sub) {
    return { status: 401, body: { error: 'Invalid or expired token.' } };
  }
  if (verified.payload.jti) {
    const revoked = await env.DB.prepare('SELECT jti FROM revoked_tokens WHERE jti = ? LIMIT 1')
      .bind(verified.payload.jti)
      .first();
    if (revoked) return { status: 401, body: { error: 'Token has been revoked.' } };
  }

  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
    .bind(String(verified.payload.sub))
    .first();
  if (!row) return { status: 404, body: { error: 'User not found.' } };

  if (
    verified.payload.tv !== undefined &&
    row.token_version !== undefined &&
    Number(row.token_version) !== Number(verified.payload.tv)
  ) {
    return { status: 401, body: { error: 'Token has been invalidated.' } };
  }

  if (verified.payload.jti) {
    const expiresAt = new Date(
      (verified.payload.exp || Math.floor(Date.now() / 1000) + 3600) * 1000
    ).toISOString();
    await env.DB.prepare(
      `INSERT INTO revoked_tokens (jti, user_id, expires_at, revoked_at)
       VALUES (?, ?, ?, ?) ON CONFLICT(jti) DO NOTHING`
    )
      .bind(verified.payload.jti, row.id, expiresAt, new Date().toISOString())
      .run();
  }

  const token = await signJwt(
    {
      sub: row.id,
      userId: row.id,
      email: row.email,
      username: row.username,
      role: row.role,
      tv: Number(row.token_version) || 1,
    },
    env.JWT_SECRET
  );
  return { status: 200, body: { user: sanitizeUser(row), token } };
}

/**
 * Changes the authenticated user's password, revokes the active JWT, and issues a fresh token.
 */
export async function changeEdgePassword(env, userId, body, authHeader) {
  const currentPassword = String(body?.currentPassword || '');
  const newPassword = String(body?.newPassword || '');
  if (!currentPassword || newPassword.length < 8) {
    return {
      status: 400,
      body: { error: 'Current password and newPassword (min 8 chars) are required.' },
    };
  }
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').bind(userId).first();
  if (!row || !(await verifyPasswordWebCrypto(currentPassword, row.password_hash))) {
    return { status: 401, body: { error: 'Current password is incorrect.' } };
  }

  const now = new Date().toISOString();
  const nextHash = await hashPasswordWebCrypto(newPassword);
  const nextTokenVersion = (Number(row.token_version) || 1) + 1;
  await env.DB.prepare(
    'UPDATE users SET password_hash = ?, token_version = ?, updated_at = ? WHERE id = ?'
  )
    .bind(nextHash, nextTokenVersion, now, userId)
    .run();

  await logoutEdgeUser(env, authHeader);
  const token = await signJwt(
    {
      sub: row.id,
      userId: row.id,
      email: row.email,
      username: row.username,
      role: row.role,
      tv: nextTokenVersion,
    },
    env.JWT_SECRET
  );
  return { status: 200, body: { ok: true, token } };
}

/**
 * Updates creator profile fields (`displayName`, `studioName`, `bio`) in D1.
 */
export async function updateEdgeProfile(env, userId, body) {
  const row = await env.DB.prepare('SELECT * FROM users WHERE id = ? LIMIT 1').bind(userId).first();
  if (!row) return { status: 404, body: { error: 'User not found.' } };

  const displayName =
    body?.displayName !== undefined
      ? String(body.displayName).trim().slice(0, 64) || row.display_name
      : row.display_name;
  const studioName =
    body?.studioName !== undefined
      ? String(body.studioName).trim().slice(0, 80)
      : row.studio_name || '';
  const bio = body?.bio !== undefined ? String(body.bio).trim().slice(0, 500) : row.bio || '';
  const now = new Date().toISOString();

  await env.DB.prepare(
    'UPDATE users SET display_name = ?, studio_name = ?, bio = ?, updated_at = ? WHERE id = ?'
  )
    .bind(displayName, studioName, bio, now, userId)
    .run();

  const updated = await env.DB.prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
    .bind(userId)
    .first();
  return { status: 200, body: { profile: sanitizeUser(updated) } };
}

/**
 * Exports all personal & creator data for an authenticated user (data portability).
 */
export async function exportEdgeUserData(env, userId) {
  const userRow = await env.DB.prepare('SELECT * FROM users WHERE id = ? LIMIT 1')
    .bind(userId)
    .first();
  if (!userRow) return { status: 404, body: { error: 'User not found.' } };

  const [listings, orders, saves, cards, runs, payouts] = await Promise.all([
    env.DB.prepare('SELECT * FROM catalog_items WHERE creator_id = ?').bind(userId).all(),
    env.DB.prepare('SELECT * FROM orders WHERE user_id = ?').bind(userId).all(),
    env.DB.prepare(
      'SELECT id, game_id, slot_id, revision, etag, size_bytes, updated_at, data_json FROM cloud_saves WHERE user_id = ?'
    )
      .bind(userId)
      .all(),
    env.DB.prepare(
      'SELECT card_id, label, revision, etag, size_bytes, sha256, updated_at FROM memory_cards WHERE user_id = ?'
    )
      .bind(userId)
      .all(),
    env.DB.prepare('SELECT * FROM challenge_runs WHERE user_id = ?').bind(userId).all(),
    env.DB.prepare('SELECT * FROM creator_payouts WHERE creator_id = ?').bind(userId).all(),
  ]);

  return {
    status: 200,
    body: {
      exportedAt: new Date().toISOString(),
      user: sanitizeUser(userRow),
      listings: listings?.results || [],
      orders: orders?.results || [],
      cloudSaves: saves?.results || [],
      memoryCards: cards?.results || [],
      challengeRuns: runs?.results || [],
      payouts: payouts?.results || [],
    },
  };
}

/**
 * Permanently deletes an authenticated user's personal data (profile, saves, memory cards,
 * auth tokens) and revokes the active JWT, while soft-archiving `catalog_items` so existing
 * buyers retain permanent entitlement integrity.
 */
export async function deleteEdgeAccount(env, userId, authHeader) {
  const cards = await env.DB.prepare('SELECT r2_key FROM memory_cards WHERE user_id = ?')
    .bind(userId)
    .all();

  if (typeof env.MEMORY_CARDS?.delete === 'function') {
    for (const c of cards?.results || []) {
      if (c.r2_key) await env.MEMORY_CARDS.delete(c.r2_key).catch(() => {});
    }
  }

  const now = new Date().toISOString();
  await runAtomicBatch(env.DB, [
    env.DB.prepare(
      "UPDATE catalog_items SET status = 'archived', featured = 0, updated_at = ? WHERE creator_id = ?"
    ).bind(now, userId),
    env.DB.prepare('DELETE FROM cloud_saves WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM memory_cards WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM challenge_runs WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM auth_tokens WHERE user_id = ?').bind(userId),
    env.DB.prepare('DELETE FROM users WHERE id = ?').bind(userId),
  ]);

  await logoutEdgeUser(env, authHeader);
  return { status: 200, body: { ok: true, deleted: true, catalogArchived: true } };
}
