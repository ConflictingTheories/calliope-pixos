/**
 * Authentication and account lifecycle route handlers for the Ecosystem API.
 */
import { extractAuthUser, readJsonBody, sendJson } from './routerHttp.js';

/**
 * Handles `/api/auth/*` routes. Returns `true` when the request matched a route.
 * @param {{
 *   req: import('http').IncomingMessage,
 *   res: import('http').ServerResponse,
 *   pathname: string,
 *   store: any,
 *   authenticator: any,
 *   authLimiter: Function,
 *   clientIp: string,
 * }} ctx
 * @returns {Promise<boolean>}
 */
export async function handleAuthRoute({
  req,
  res,
  pathname,
  store,
  authenticator,
  authLimiter,
  clientIp,
}) {
  if (!pathname.startsWith('/api/auth/')) return false;

  if (req.method === 'POST' && pathname === '/api/auth/register') {
    if (!authLimiter(`auth:${clientIp}`)) {
      sendJson(req, res, 429, { error: 'Too many authentication attempts. Try shortly.' });
      return true;
    }
    const body = await readJsonBody(req);
    const user = await (store.registerUserAsync
      ? store.registerUserAsync(body)
      : store.registerUser(body));
    const token = authenticator.generateToken(user.id, {
      email: user.email,
      role: user.role,
      username: user.username,
    });
    sendJson(req, res, 201, { user, token });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/login') {
    if (!authLimiter(`auth:${clientIp}`)) {
      sendJson(req, res, 429, { error: 'Too many authentication attempts. Try shortly.' });
      return true;
    }
    const body = await readJsonBody(req);
    const user = await (store.authenticateUserAsync
      ? store.authenticateUserAsync(body)
      : store.authenticateUser(body));
    if (!user) {
      sendJson(req, res, 401, { error: 'Invalid email/username or password.' });
      return true;
    }
    const token = authenticator.generateToken(user.id, {
      email: user.email,
      role: user.role,
      username: user.username,
    });
    sendJson(req, res, 200, { user, token });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/auth/me') {
    const user = extractAuthUser(req, authenticator, store);
    if (!user) {
      sendJson(req, res, 401, { error: 'Authentication required.' });
      return true;
    }
    sendJson(req, res, 200, { user });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/logout') {
    const header = req.headers?.authorization || '';
    if (header.startsWith('Bearer ')) {
      authenticator.revokeToken(header.slice(7));
    }
    sendJson(req, res, 200, { ok: true });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/refresh') {
    const header = req.headers?.authorization || '';
    if (!header.startsWith('Bearer ')) {
      sendJson(req, res, 401, { error: 'Authentication required.' });
      return true;
    }
    const currentToken = header.slice(7);
    const user = extractAuthUser(req, authenticator, store);
    if (!user) {
      sendJson(req, res, 401, { error: 'Invalid or expired token.' });
      return true;
    }
    const refreshed = authenticator.jwtManager.refresh(currentToken);
    if (!refreshed.success) {
      sendJson(req, res, 401, { error: refreshed.error || 'Token refresh failed.' });
      return true;
    }
    authenticator.revokeToken(currentToken);
    sendJson(req, res, 200, { user, token: refreshed.token });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/auth/change-password') {
    if (!authLimiter(`auth:${clientIp}`)) {
      sendJson(req, res, 429, { error: 'Too many authentication attempts. Try shortly.' });
      return true;
    }
    const user = extractAuthUser(req, authenticator, store);
    if (!user) {
      sendJson(req, res, 401, { error: 'Authentication required.' });
      return true;
    }
    const body = await readJsonBody(req);
    const result = await (store.changePasswordAsync
      ? store.changePasswordAsync(user.id, body)
      : store.changePassword(user.id, body));
    const header = req.headers?.authorization || '';
    if (header.startsWith('Bearer ')) {
      authenticator.revokeToken(header.slice(7));
    }
    authenticator.revokeUserTokens?.(user.id);
    const token = authenticator.generateToken(user.id, {
      email: user.email,
      role: user.role,
      username: user.username,
    });
    sendJson(req, res, 200, { ...result, token });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/auth/export') {
    const user = extractAuthUser(req, authenticator, store);
    if (!user) {
      sendJson(req, res, 401, { error: 'Authentication required.' });
      return true;
    }
    sendJson(req, res, 200, store.exportUserData(user.id));
    return true;
  }

  if (req.method === 'DELETE' && pathname === '/api/auth/me') {
    const user = extractAuthUser(req, authenticator, store);
    if (!user) {
      sendJson(req, res, 401, { error: 'Authentication required.' });
      return true;
    }
    const header = req.headers?.authorization || '';
    if (header.startsWith('Bearer ')) {
      authenticator.revokeToken(header.slice(7));
    }
    sendJson(req, res, 200, store.deleteAccount(user.id));
    return true;
  }

  return false;
}
