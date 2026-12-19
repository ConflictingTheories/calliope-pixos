/**
 * Creator dashboard, listing management, and .pxz cartridge upload route handlers.
 */
import fs from 'node:fs';
import path from 'node:path';
import { validateUploadedCartridge } from './pxzUploadValidator.js';
import {
  extractAuthUser,
  readJsonBody,
  readRawBody,
  sanitizeUploadSlug,
  sendJson,
  setSecurityAndCorsHeaders,
} from './routerHttp.js';

/**
 * Handles `/api/creator/*` and `/api/uploads/*` routes. Returns `true` when matched.
 * @param {{
 *   req: import('http').IncomingMessage,
 *   res: import('http').ServerResponse,
 *   url: URL,
 *   pathname: string,
 *   store: any,
 *   authenticator: any,
 *   creatorLimiter: Function,
 *   clientIp: string,
 *   resolvedUploadsDir: string,
 *   maxUploadBytes: number,
 * }} ctx
 * @returns {Promise<boolean>}
 */
export async function handleCreatorRoute({
  req,
  res,
  url,
  pathname,
  store,
  authenticator,
  creatorLimiter,
  clientIp,
  resolvedUploadsDir,
  maxUploadBytes,
}) {
  if (req.method === 'GET' && pathname === '/api/creator/dashboard') {
    const user = extractAuthUser(req, authenticator, store);
    if (!user) {
      sendJson(req, res, 401, { error: 'Sign in to access your Creator Dashboard.' });
      return true;
    }
    sendJson(req, res, 200, store.getCreatorDashboard(user.id));
    return true;
  }

  if (req.method === 'PUT' && pathname === '/api/creator/profile') {
    const user = extractAuthUser(req, authenticator, store);
    if (!user) {
      sendJson(req, res, 401, { error: 'Authentication required.' });
      return true;
    }
    const body = await readJsonBody(req);
    const profile = store.updateCreatorProfile(user.id, body);
    sendJson(req, res, 200, { profile });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/creator/listings') {
    if (!creatorLimiter(`creator:${clientIp}`)) {
      sendJson(req, res, 429, { error: 'Too many creator write requests. Try shortly.' });
      return true;
    }
    const user = extractAuthUser(req, authenticator, store);
    if (!user) {
      sendJson(req, res, 401, { error: 'Sign in to publish to the Game Gallery.' });
      return true;
    }
    const body = await readJsonBody(req);
    const listing = store.createListing(user.id, body);
    sendJson(req, res, 201, { listing });
    return true;
  }

  if (
    (req.method === 'PUT' || req.method === 'DELETE') &&
    pathname.startsWith('/api/creator/listings/')
  ) {
    if (!creatorLimiter(`creator:${clientIp}`)) {
      sendJson(req, res, 429, { error: 'Too many creator write requests. Try shortly.' });
      return true;
    }
    const user = extractAuthUser(req, authenticator, store);
    if (!user) {
      sendJson(req, res, 401, { error: 'Authentication required.' });
      return true;
    }
    const listingId = decodeURIComponent(pathname.slice('/api/creator/listings/'.length));
    if (req.method === 'PUT') {
      const body = await readJsonBody(req);
      const updated = store.updateListing(user.id, listingId, body);
      sendJson(req, res, 200, { listing: updated });
      return true;
    }
    sendJson(req, res, 200, store.deleteListing(user.id, listingId));
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/creator/upload') {
    if (!creatorLimiter(`creator:${clientIp}`)) {
      sendJson(req, res, 429, { error: 'Too many creator write requests. Try shortly.' });
      return true;
    }
    const user = extractAuthUser(req, authenticator, store);
    if (!user) {
      sendJson(req, res, 401, { error: 'Sign in to upload a .pxz cartridge.' });
      return true;
    }
    const maxJsonEnvelopeBytes = Math.ceil(maxUploadBytes * 1.4) + 64 * 1024;
    const ctype = String(req.headers?.['content-type'] || '').toLowerCase();
    let zipBuf;
    let metaOverrides = {};
    if (ctype.includes('application/json') || !ctype) {
      const body = await readJsonBody(req, maxJsonEnvelopeBytes);
      const b64 = String(body.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');
      zipBuf = Buffer.from(b64, 'base64');
      metaOverrides = body;
    } else {
      zipBuf = await readRawBody(req, maxUploadBytes);
    }

    const validation = validateUploadedCartridge(zipBuf, { maxBytes: maxUploadBytes });
    if (!validation.valid) {
      sendJson(req, res, validation.statusCode || 400, {
        error: validation.error,
        ...(validation.issues ? { issues: validation.issues } : {}),
      });
      return true;
    }

    const slug = sanitizeUploadSlug(
      metaOverrides.slug || url.searchParams.get('slug') || metaOverrides.filename,
      validation.manifest.title
    );
    if (!slug) {
      sendJson(req, res, 400, { error: 'Valid cartridge slug is required.' });
      return true;
    }

    const cartridgeUrl = `/api/uploads/${slug}.pxz`;
    const existingOwnerListing = [...store.catalog.values()].find(
      item => item.manifestUrl === cartridgeUrl || item.downloadPath === cartridgeUrl
    );
    if (
      existingOwnerListing &&
      existingOwnerListing.creatorId &&
      existingOwnerListing.creatorId !== user.id &&
      user.role !== 'admin'
    ) {
      sendJson(req, res, 409, {
        error: `Slug "${slug}" is already owned by another creator. Choose a different slug.`,
      });
      return true;
    }

    fs.mkdirSync(resolvedUploadsDir, { recursive: true });
    const targetPath = path.resolve(resolvedUploadsDir, `${slug}.pxz`);
    if (!targetPath.startsWith(`${resolvedUploadsDir}${path.sep}`)) {
      sendJson(req, res, 400, { error: 'Invalid upload destination path.' });
      return true;
    }
    fs.writeFileSync(targetPath, zipBuf);

    const playUrl = `/console/?manifest=${encodeURIComponent(cartridgeUrl)}`;
    const embedHtml = `<iframe src="${playUrl}&embed=1" width="960" height="640" style="border:0" allowfullscreen></iframe>`;
    const listing = store.createListing(user.id, {
      type: 'game',
      title: metaOverrides.title || validation.manifest.title,
      description: metaOverrides.description || validation.manifest.description || '',
      category: metaOverrides.category || metaOverrides.genre || validation.manifest.genre || 'RPG',
      universeId: metaOverrides.universeId || null,
      tags: metaOverrides.tags || [],
      pxzUrl: cartridgeUrl,
      manifestUrl: cartridgeUrl,
      downloadPath: cartridgeUrl,
      remixedFromId: metaOverrides.remixedFromId || null,
      priceCents: 0,
    });
    sendJson(req, res, 201, {
      ok: true,
      slug,
      bytes: validation.bytes,
      cartridgeUrl,
      playUrl,
      embedHtml,
      listing,
    });
    return true;
  }

  if (req.method === 'GET' && pathname.startsWith('/api/uploads/')) {
    const rawSlug = decodeURIComponent(pathname.slice('/api/uploads/'.length));
    const slug = sanitizeUploadSlug(rawSlug, '');
    if (!slug) {
      sendJson(req, res, 400, { error: 'Invalid cartridge upload slug.' });
      return true;
    }
    const filePath = path.resolve(resolvedUploadsDir, `${slug}.pxz`);
    if (
      !filePath.startsWith(`${resolvedUploadsDir}${path.sep}`) ||
      !fs.existsSync(filePath) ||
      !fs.statSync(filePath).isFile()
    ) {
      sendJson(req, res, 404, { error: 'Uploaded cartridge not found.' });
      return true;
    }
    const stat = fs.statSync(filePath);
    setSecurityAndCorsHeaders(req, res);
    res.writeHead(200, {
      'Content-Type': 'application/zip',
      'Content-Length': stat.size,
      'Content-Disposition': `inline; filename="${slug}.pxz"`,
      'Cache-Control': 'public, max-age=300',
    });
    if (typeof res.on === 'function' && typeof res.write === 'function') {
      fs.createReadStream(filePath).pipe(res);
    } else {
      res.end(fs.readFileSync(filePath));
    }
    return true;
  }

  return false;
}
