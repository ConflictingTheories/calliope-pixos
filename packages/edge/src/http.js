/**
 * Edge HTTP utilities: security headers, CSP policies, CORS, JSON helpers,
 * HttpOnly session cookies, JWT request authentication, static SPA routing,
 * and structured response finalization.
 */
import { verifyJwt } from './lib/crypto.js';

export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

export const CSP_MARKETING =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; media-src 'self' data: https:; font-src 'self' data:; connect-src 'self' https: wss:; worker-src 'self'; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self';";

export const CSP_STUDIO =
  "default-src 'self'; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https: wss: http://localhost:* ws://localhost:* blob: data:; worker-src 'self' blob:; frame-src 'self' blob:; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self';";

export const CSP_CONSOLE =
  "default-src 'self'; script-src 'self' 'unsafe-inline' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https: wss: blob: data:; worker-src 'self' blob:; frame-src 'self' blob:; frame-ancestors *; object-src 'none'; base-uri 'self'; form-action 'self';";

export const AUTH_RATE_LIMIT = 30;
export const API_WRITE_RATE_LIMIT = 120;

export const SESSION_COOKIE_NAME = 'pixos_session';
export const SESSION_COOKIE_MAX_AGE = 7 * 24 * 60 * 60; // 7 days

const DEFAULT_ALLOWED_ORIGINS = ['https://pixospritz.com'];

function isLoopbackHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

export function buildCorsHeaders(request, env) {
  const origin = request?.headers?.get?.('origin');
  if (!origin) return {};

  const configured = String(env?.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);

  const allowedSet = new Set(configured.length > 0 ? configured : DEFAULT_ALLOWED_ORIGINS);
  if (configured.length === 0) {
    if (env?.PUBLIC_ORIGIN) {
      try {
        allowedSet.add(new URL(String(env.PUBLIC_ORIGIN)).origin);
      } catch {
        // ignore invalid PUBLIC_ORIGIN
      }
    }
    for (const host of Object.values(parseHosts(env))) {
      if (host) allowedSet.add(`https://${String(host).trim()}`);
    }
  }

  let isAllowed = allowedSet.has(origin);
  if (!isAllowed) {
    try {
      const reqHost = new URL(request.url).hostname;
      const originHost = new URL(origin).hostname;
      if (isLoopbackHost(reqHost) && isLoopbackHost(originHost)) {
        isAllowed = true;
      }
    } catch {
      // invalid origin or request url
    }
  }

  if (!isAllowed) {
    return { Vary: 'Origin' };
  }

  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Authorization, Content-Type, If-Match, X-Admin-Token, X-Pixos-Card-Label',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

export function json(data, status = 200, extraHeaders = {}) {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

export function parseHosts(env) {
  try {
    return JSON.parse(env.HOSTS || '{}');
  } catch {
    return {};
  }
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of String(cookieHeader).split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) {
      try {
        out[k] = decodeURIComponent(v);
      } catch {
        out[k] = v;
      }
    }
  }
  return out;
}

export function extractRequestToken(request) {
  const authHeader = request.headers.get('authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const t = authHeader.slice(7).trim();
    if (t) return t;
  }
  const cookies = parseCookies(request.headers.get('cookie') || '');
  return cookies[SESSION_COOKIE_NAME] || null;
}

export function extractAuthHeaderOrCookie(request) {
  const authHeader = request.headers.get('authorization') || '';
  if (authHeader.startsWith('Bearer ')) return authHeader;
  const token = extractRequestToken(request);
  return token ? `Bearer ${token}` : '';
}

export function buildSessionCookieHeaders(request, token) {
  const isHttps = String(request?.url || '').startsWith('https://');
  const secure = isHttps ? '; Secure' : '';
  if (!token) {
    return {
      'Set-Cookie': `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
    };
  }
  return {
    'Set-Cookie': `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_COOKIE_MAX_AGE}${secure}`,
  };
}

/**
 * Extracts and verifies a Bearer JWT or HttpOnly session cookie against `env.JWT_SECRET`
 * and the D1 `revoked_tokens` table.
 * @param {Request} request
 * @param {any} env
 * @returns {Promise<{ id: string, email: string, role: string, displayName: string }|null>}
 */
export async function authenticateRequest(request, env) {
  const token = extractRequestToken(request);
  if (!token) return null;
  const verified = await verifyJwt(token, env.JWT_SECRET);
  const subject = verified.payload?.sub || verified.payload?.userId;
  if (!verified.valid || !subject) return null;
  // Short-lived WebSocket room tickets cannot authenticate general API requests
  if (verified.payload.typ === 'ws_ticket') return null;

  if (env.DB && verified.payload.jti) {
    const revoked = await env.DB.prepare('SELECT jti FROM revoked_tokens WHERE jti = ? LIMIT 1')
      .bind(verified.payload.jti)
      .first();
    if (revoked) return null;
  }

  if (env.DB && verified.payload.tv !== undefined) {
    const userRow = await env.DB.prepare('SELECT token_version FROM users WHERE id = ? LIMIT 1')
      .bind(String(subject))
      .first()
      .catch(() => null);
    if (
      userRow &&
      userRow.token_version !== undefined &&
      Number(userRow.token_version) !== Number(verified.payload.tv)
    ) {
      return null;
    }
  }

  return {
    id: String(subject),
    email: String(verified.payload.email || ''),
    role: String(verified.payload.role || 'creator'),
    displayName: String(verified.payload.username || verified.payload.displayName || 'Creator'),
  };
}

/**
 * Applies route-scoped security & CSP headers and archive MIME types to static asset responses.
 * @param {Response} response
 * @param {string} pathname
 * @returns {Response}
 */
export function withStaticSecurityHeaders(response, pathname) {
  const headers = new Headers(response.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    headers.set(k, v);
  }
  if (pathname.startsWith('/editor')) {
    headers.set('X-Frame-Options', 'SAMEORIGIN');
    headers.set('Content-Security-Policy', CSP_STUDIO);
  } else if (pathname.startsWith('/console')) {
    headers.delete('X-Frame-Options');
    headers.set('Content-Security-Policy', CSP_CONSOLE);
  } else {
    headers.set('X-Frame-Options', 'SAMEORIGIN');
    headers.set('Content-Security-Policy', CSP_MARKETING);
  }
  if (/\.pxz$/i.test(pathname)) {
    headers.set('Content-Type', 'application/x-pixospritz+zip');
  } else if (/\.(?:pxpack|pxa)$/i.test(pathname)) {
    headers.set('Content-Type', 'application/octet-stream');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/**
 * Resolves clean page routes and SPA fallbacks for Studio (`/editor/*`) and Console (`/console/*`).
 * @param {string} pathname
 * @returns {string}
 */
export function resolveStaticPathname(pathname) {
  if (pathname === '/') return '/index.html';
  if (pathname === '/docs') return '/docs.html';
  if (pathname === '/store') return '/store.html';
  if (pathname === '/games') return '/games.html';
  if (pathname === '/creator') return '/creator.html';
  if (pathname === '/editor' || pathname === '/editor/') return '/editor/index.html';
  if (pathname.startsWith('/editor/') && !/\.[a-zA-Z0-9]+$/.test(pathname)) {
    return '/editor/index.html';
  }
  if (pathname === '/console' || pathname === '/console/') return '/console/index.html';
  if (pathname.startsWith('/console/') && !/\.[a-zA-Z0-9]+$/.test(pathname)) {
    return '/console/index.html';
  }
  return pathname;
}

export function finalizeEdgeResponse(
  response,
  { requestId, method, pathname, startedAt, corsHeaders }
) {
  const headers = new Headers(response.headers);
  headers.set('X-Request-Id', requestId);
  if (pathname.startsWith('/api/')) {
    for (const [k, v] of Object.entries(corsHeaders)) {
      if (!headers.has(k)) headers.set(k, v);
    }
    const durationMs = Math.max(0, Date.now() - startedAt);
    const logLine = JSON.stringify({
      level: response.status >= 500 ? 'error' : response.status >= 400 ? 'warn' : 'info',
      event: 'http_request',
      requestId,
      method,
      path: pathname,
      status: response.status,
      durationMs,
    });
    if (response.status >= 500) {
      console.error(logLine);
    } else if (response.status >= 400) {
      console.warn(logLine);
    } else {
      console.info(logLine);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
