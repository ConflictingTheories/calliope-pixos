/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Server – JWT Authentication
 * JWT (JSON Web Token) authentication manager for secure WebSocket connections.
 * Provides token generation, verification, and refresh capabilities.
 */

import crypto from 'crypto';

/**
 * JWT Manager - Handles token generation and verification
 * Uses HMAC-SHA256 for signing (no external dependencies)
 */
export class JwtManager {
  /**
   * @param {string} secret - Secret key for signing tokens
   * @param {number} expiresIn - Token expiration in seconds (default: 1 hour)
   */
  constructor(secret = null, expiresIn = 3600) {
    const resolvedSecret = secret || process.env.JWT_SECRET;
    if (!resolvedSecret) {
      if (process.env.NODE_ENV === 'production') {
        throw new Error(
          '[JwtManager] FATAL: JWT_SECRET environment variable is required in production.'
        );
      }
      console.warn(
        '[JwtManager] WARNING: Using auto-generated secret. Set JWT_SECRET environment variable in production.'
      );
    }
    this.secret = resolvedSecret || this._generateDefaultSecret();
    this.expiresIn = expiresIn;
    this.algorithm = 'HS256';
  }

  /**
   * Generate a random secret for development
   * @private
   * @returns {string}
   */
  _generateDefaultSecret() {
    return crypto.randomBytes(32).toString('hex');
  }

  /**
   * Base64url encode
   * @private
   * @param {string} data - Data.
   * @returns {string}
   */
  _base64UrlEncode(data) {
    const json = typeof data === 'string' ? data : JSON.stringify(data);
    return Buffer.from(json)
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }

  /**
   * Base64url decode
   * @private
   * @param {string} str - Str.
   * @returns {string}
   */
  _base64UrlDecode(str) {
    str = str.replace(/-/g, '+').replace(/_/g, '/');
    while (str.length % 4) str += '=';
    return Buffer.from(str, 'base64').toString('utf8');
  }

  /**
   * Create HMAC-SHA256 signature
   * @private
   * @param {Object} data - Data.
   * @returns {string}
   */
  _sign(data) {
    return crypto
      .createHmac('sha256', this.secret)
      .update(data)
      .digest('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }

  /**
   * Generate a JWT token for a user/session
   * @param {object} payload - Token payload (userId, sessionId, etc.)
   * @returns {string} JWT token
   */
  generate(payload) {
    const now = Math.floor(Date.now() / 1000);

    const header = {
      alg: this.algorithm,
      typ: 'JWT',
    };

    const tokenPayload = {
      ...payload,
      jti: crypto.randomUUID(),
      iat: now,
      exp: now + this.expiresIn,
    };

    const headerEncoded = this._base64UrlEncode(header);
    const payloadEncoded = this._base64UrlEncode(tokenPayload);
    const signature = this._sign(`${headerEncoded}.${payloadEncoded}`);

    return `${headerEncoded}.${payloadEncoded}.${signature}`;
  }

  /**
   * Verify and decode a JWT token
   * @param {string} token - JWT token to verify
   * @returns {{valid: boolean, payload?: object, error?: string}}
   */
  verify(token) {
    if (!token || typeof token !== 'string') {
      return { valid: false, error: 'Token is required' };
    }

    const parts = token.split('.');
    if (parts.length !== 3) {
      return { valid: false, error: 'Invalid token format' };
    }

    const [headerEncoded, payloadEncoded, signature] = parts;

    // Enforce expected algorithm (rejects alg:none / downgrade attacks)
    try {
      const header = JSON.parse(this._base64UrlDecode(headerEncoded));
      if (!header || header.alg !== this.algorithm) {
        return { valid: false, error: 'Unsupported algorithm' };
      }
    } catch {
      return { valid: false, error: 'Invalid token header' };
    }

    // Verify signature using constant-time comparison
    const expectedSignature = this._sign(`${headerEncoded}.${payloadEncoded}`);
    const sigBuf = Buffer.from(signature);
    const expectedBuf = Buffer.from(expectedSignature);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return { valid: false, error: 'Invalid signature' };
    }

    try {
      const payload = JSON.parse(this._base64UrlDecode(payloadEncoded));

      // Require a numeric expiration and reject expired tokens
      const now = Math.floor(Date.now() / 1000);
      if (typeof payload.exp !== 'number' || payload.exp < now) {
        return { valid: false, error: 'Token expired' };
      }

      return { valid: true, payload };
    } catch (error) {
      return { valid: false, error: 'Invalid token payload' };
    }
  }

  /**
   * Refresh a token (generate new token with extended expiration)
   * @param {string} token - Existing valid token
   * @returns {{success: boolean, token?: string, error?: string}}
   */
  refresh(token) {
    const result = this.verify(token);

    if (!result.valid) {
      return { success: false, error: result.error };
    }

    // Remove per-token claims before regenerating
    const payload = { ...result.payload };
    delete payload.jti;
    delete payload.iat;
    delete payload.exp;
    const newToken = this.generate(payload);

    return { success: true, token: newToken };
  }

  /**
   * Extract token from various sources (query param, header)
   * @param {object} request - HTTP request object
   * @returns {string|null} Token or null
   */
  extractToken(request) {
    // Prefer Authorization header (never leak tokens in HTTP URLs)
    const authHeader = request.headers?.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.substring(7).trim();
    }

    // Allow query param only on WebSocket upgrade requests (browsers cannot set WS Authorization headers)
    const isWsUpgrade =
      String(request.headers?.upgrade || '').toLowerCase() === 'websocket' ||
      !request.headers ||
      Object.keys(request.headers).length === 0;
    if (isWsUpgrade && request.url) {
      const url = new URL(request.url, 'http://localhost');
      const queryToken = url.searchParams.get('token');
      if (queryToken) return queryToken;
    }

    return null;
  }
}

/**
 * Token store for tracking revoked tokens with expiration-aware cleanup.
 */
export class TokenStore {
  constructor() {
    /** @type {Map<string, number>} token -> expiresAtMs */
    this.revokedTokens = new Map();
    /** @type {Map<string, number>} userId -> minValidIatSec */
    this.userRevokedBeforeSec = new Map();

    // Cleanup expired revoked tokens periodically
    this.cleanupInterval = setInterval(() => this.cleanup(), 3600000); // Every hour
    this.cleanupInterval.unref?.();
  }

  /**
   * Decodes the `exp` claim (in ms) from a JWT without verifying signature,
   * falling back to `now + 24h` when unavailable.
   * @private
   * @param {string} token
   * @returns {number}
   */
  _extractExpiryMs(token) {
    try {
      const parts = String(token || '').split('.');
      if (parts.length === 3) {
        let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4) b64 += '=';
        const payload = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
        if (typeof payload?.exp === 'number' && Number.isFinite(payload.exp)) {
          return payload.exp * 1000;
        }
      }
    } catch {
      // Fall back to default retention window
    }
    return Date.now() + 24 * 60 * 60 * 1000;
  }

  /**
   * Revoke a token until its expiration time.
   * @param {string} token
   * @param {number} [expiresAtMs]
   */
  revoke(token, expiresAtMs = null) {
    if (!token) return;
    const exp =
      typeof expiresAtMs === 'number' && Number.isFinite(expiresAtMs)
        ? expiresAtMs
        : this._extractExpiryMs(token);
    this.revokedTokens.set(token, exp);
  }

  /**
   * Check if a token is revoked
   * @param {string} token
   * @returns {boolean}
   */
  isRevoked(token) {
    const exp = this.revokedTokens.get(token);
    if (exp === undefined) return false;
    if (Date.now() > exp) {
      this.revokedTokens.delete(token);
      return false;
    }
    return true;
  }

  /**
   * Revokes all tokens issued for a user before `atSec` (defaults to now).
   * @param {string} userId
   * @param {number} [atSec]
   */
  revokeAllForUser(userId, atSec = Math.floor(Date.now() / 1000)) {
    if (!userId) return;
    this.userRevokedBeforeSec.set(String(userId), atSec);
  }

  /**
   * Checks whether a user's token issued at `iatSec` was invalidated by a user-wide revocation.
   * @param {string} userId
   * @param {number} iatSec
   * @returns {boolean}
   */
  isUserTokenRevoked(userId, iatSec) {
    if (!userId) return false;
    const cutoff = this.userRevokedBeforeSec.get(String(userId));
    if (cutoff === undefined) return false;
    return typeof iatSec !== 'number' || iatSec < cutoff;
  }

  /**
   * Cleanup expired revoked tokens (never evicts still-active revocations).
   */
  cleanup() {
    const now = Date.now();
    for (const [token, exp] of this.revokedTokens) {
      if (now > exp) {
        this.revokedTokens.delete(token);
      }
    }
  }

  /**
   * Destroy the token store
   */
  destroy() {
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
    }
  }
}

export default JwtManager;
