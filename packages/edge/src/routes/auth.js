/**
 * Edge Route Module: Authentication, OAuth 2.0 PKCE & Account Lifecycle
 */
import {
  authenticateRequest,
  buildSessionCookieHeaders,
  extractAuthHeaderOrCookie,
  json,
} from '../http.js';
import { readJsonBody } from '../lib/validation.js';
import {
  changeEdgePassword,
  completeEdgePasswordReset,
  deleteEdgeAccount,
  exportEdgeUserData,
  loginEdgeUser,
  logoutEdgeUser,
  refreshEdgeToken,
  registerEdgeUser,
  requestEdgePasswordReset,
  resendEdgeVerificationEmail,
  verifyEdgeEmail,
} from '../lib/auth.js';
import {
  buildClearOAuthStateCookie,
  completeEdgeOAuthCallback,
  createOAuthPkceContext,
  OAUTH_PROVIDER_SCOPES,
  verifyOAuthCallbackState,
} from '../lib/oauth.js';

export async function handleAuthRoutes(request, env, { url, pathname, searchParams }) {
  if (!pathname.startsWith('/api/auth/')) return null;
  if (!env.DB || !env.JWT_SECRET) return json({ error: 'Auth service unavailable.' }, 503);

  const oauthMatch = pathname.match(/^\/api\/auth\/login\/(discord|github|google|itch)$/);
  if (oauthMatch && request.method === 'GET') {
    const provider = oauthMatch[1];
    const upper = provider.toUpperCase();
    const clientId = env[`OAUTH_${upper}_CLIENT_ID`];
    const authorizeBase = env[`OAUTH_${upper}_AUTH_URL`];
    if (!clientId || !authorizeBase) {
      return json(
        { error: `OAuth provider "${provider}" is not configured on this Edge deployment.` },
        501
      );
    }
    const pkce = await createOAuthPkceContext(provider, env.JWT_SECRET, request, {
      returnTo: searchParams.get('returnTo'),
    });
    const redirectUri = `${url.origin}/api/auth/callback?provider=${provider}`;
    const target = new URL(authorizeBase);
    target.searchParams.set('client_id', clientId);
    target.searchParams.set('redirect_uri', redirectUri);
    target.searchParams.set('response_type', 'code');
    target.searchParams.set('state', pkce.state);
    target.searchParams.set('code_challenge', pkce.codeChallenge);
    target.searchParams.set('code_challenge_method', 'S256');
    const scope = env[`OAUTH_${upper}_SCOPE`] || OAUTH_PROVIDER_SCOPES[provider];
    if (scope) target.searchParams.set('scope', scope);
    return new Response(null, {
      status: 302,
      headers: {
        Location: target.toString(),
        'Set-Cookie': pkce.cookie,
        'Cache-Control': 'no-store',
      },
    });
  }

  if (pathname === '/api/auth/callback' && request.method === 'GET') {
    const provider = searchParams.get('provider') || '';
    const code = searchParams.get('code') || '';
    const state = searchParams.get('state') || '';
    if (!provider || !code) {
      return json({ error: 'Missing OAuth provider or authorization code.' }, 400);
    }
    const stateCheck = await verifyOAuthCallbackState(request, provider, state, env.JWT_SECRET);
    if (!stateCheck.valid) {
      return json({ error: stateCheck.error }, 400, {
        'Set-Cookie': buildClearOAuthStateCookie(request),
      });
    }
    const redirectUri = `${url.origin}/api/auth/callback?provider=${encodeURIComponent(provider)}`;
    const out = await completeEdgeOAuthCallback(
      provider,
      code,
      redirectUri,
      env,
      globalThis.fetch,
      {
        codeVerifier: stateCheck.codeVerifier,
      }
    );
    if (out.error) {
      return json({ error: out.error }, out.status || 501, {
        'Set-Cookie': buildClearOAuthStateCookie(request),
      });
    }
    const sessionCookie = buildSessionCookieHeaders(request, out.token)['Set-Cookie'];
    const clearOAuthCookie = buildClearOAuthStateCookie(request);

    // Redirect browser flows back to the originating app route when `returnTo` was requested
    if (stateCheck.returnTo) {
      const headers = new Headers({
        Location: new URL(stateCheck.returnTo, url.origin).toString(),
        'Cache-Control': 'no-store',
      });
      if (sessionCookie) headers.append('Set-Cookie', sessionCookie);
      headers.append('Set-Cookie', clearOAuthCookie);
      return new Response(null, { status: 302, headers });
    }

    const res = json({ ok: true, user: out.user, token: out.token }, 200);
    if (sessionCookie) res.headers.append('Set-Cookie', sessionCookie);
    res.headers.append('Set-Cookie', clearOAuthCookie);
    return res;
  }

  if (pathname === '/api/auth/me' && request.method === 'GET') {
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const row = await env.DB.prepare(
      'SELECT id, email, username, display_name, studio_name, bio, role, email_verified, created_at FROM users WHERE id = ? LIMIT 1'
    )
      .bind(user.id)
      .first();
    if (!row) return json({ error: 'User not found.' }, 404);
    return json({
      user: {
        id: row.id,
        email: row.email,
        username: row.username,
        displayName: row.display_name,
        studioName: row.studio_name || '',
        bio: row.bio || '',
        role: row.role,
        emailVerified: Boolean(row.email_verified),
        createdAt: row.created_at,
      },
    });
  }

  if (pathname === '/api/auth/me' && request.method === 'DELETE') {
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const res = await deleteEdgeAccount(env, user.id, extractAuthHeaderOrCookie(request));
    return json(res.body, res.status, buildSessionCookieHeaders(request, null));
  }

  if (pathname === '/api/auth/export' && request.method === 'GET') {
    const user = await authenticateRequest(request, env);
    if (!user) return json({ error: 'Authentication required.' }, 401);
    const res = await exportEdgeUserData(env, user.id);
    return json(res.body, res.status);
  }

  if (pathname === '/api/auth/refresh' && request.method === 'POST') {
    const res = await refreshEdgeToken(env, extractAuthHeaderOrCookie(request));
    const cookieHdr = res.body?.token ? buildSessionCookieHeaders(request, res.body.token) : {};
    return json(res.body, res.status, cookieHdr);
  }

  if (pathname === '/api/auth/logout' && request.method === 'POST') {
    const res = await logoutEdgeUser(env, extractAuthHeaderOrCookie(request));
    return json(res.body, res.status, buildSessionCookieHeaders(request, null));
  }

  if (request.method === 'POST') {
    const parsed = await readJsonBody(request);
    if (!parsed.ok) return parsed.response;
    const { body } = parsed;
    if (pathname === '/api/auth/register') {
      const res = await registerEdgeUser(env, body);
      const cookieHdr = res.body?.token ? buildSessionCookieHeaders(request, res.body.token) : {};
      return json(res.body, res.status, cookieHdr);
    }
    if (pathname === '/api/auth/login') {
      const res = await loginEdgeUser(env, body);
      const cookieHdr = res.body?.token ? buildSessionCookieHeaders(request, res.body.token) : {};
      return json(res.body, res.status, cookieHdr);
    }
    if (pathname === '/api/auth/change-password') {
      const user = await authenticateRequest(request, env);
      if (!user) return json({ error: 'Authentication required.' }, 401);
      const res = await changeEdgePassword(env, user.id, body, extractAuthHeaderOrCookie(request));
      const cookieHdr = res.body?.token ? buildSessionCookieHeaders(request, res.body.token) : {};
      return json(res.body, res.status, cookieHdr);
    }
    if (
      pathname === '/api/auth/forgot-password' ||
      pathname === '/api/auth/request-password-reset'
    ) {
      const res = await requestEdgePasswordReset(env, body);
      return json(res.body, res.status);
    }
    if (pathname === '/api/auth/reset-password') {
      const res = await completeEdgePasswordReset(env, body);
      return json(res.body, res.status);
    }
    if (pathname === '/api/auth/verify-email') {
      const res = await verifyEdgeEmail(env, body);
      return json(res.body, res.status);
    }
    if (pathname === '/api/auth/resend-verification') {
      const user = await authenticateRequest(request, env);
      if (!user) return json({ error: 'Authentication required.' }, 401);
      const res = await resendEdgeVerificationEmail(env, user.id);
      return json(res.body, res.status);
    }
  }

  return json({ error: 'Auth route not found.' }, 404);
}
