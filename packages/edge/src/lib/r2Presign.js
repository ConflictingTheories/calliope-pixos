/**
 * Zero-dependency Web Crypto AWS SigV4 Presigned PUT URL generator for Cloudflare R2.
 * Allows direct browser-to-R2 uploads for large `.pxz` / `.pxpack` archives without
 * buffering 30 MB+ binaries in Cloudflare Worker memory.
 */

const encoder = new TextEncoder();

function toHex(bytes) {
  return Array.from(new Uint8Array(bytes))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacSha256(keyBytes, message) {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return new Uint8Array(await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message)));
}

function encodeRfc3986(str) {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/**
 * Generates an AWS SigV4 presigned PUT URL for a Cloudflare R2 object key.
 * @param {{
 *   accountId: string,
 *   accessKeyId: string,
 *   secretAccessKey: string,
 *   bucket: string,
 *   key: string,
 *   expiresSec?: number,
 *   contentLength?: number,
 *   contentType?: string,
 *   now?: Date,
 * }} opts
 * @returns {Promise<{ uploadUrl: string, key: string, expiresAt: string, signedHeaders: string[] }>}
 */
export async function createR2PresignedPutUrl({
  accountId,
  accessKeyId,
  secretAccessKey,
  bucket,
  key,
  expiresSec = 900,
  contentLength,
  contentType,
  now = new Date(),
}) {
  const safeExpires = Math.max(60, Math.min(3600, Math.round(Number(expiresSec) || 900)));
  const cleanKey = String(key || '').replace(/^\/+/, '');
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !cleanKey) {
    throw new Error('Missing required R2 presign configuration.');
  }

  const host = `${accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${encodeRfc3986(bucket)}/${cleanKey.split('/').map(encodeRfc3986).join('/')}`;

  const iso = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const amzDate = `${iso.slice(0, 8)}T${iso.slice(9, 15)}Z`;
  const dateStamp = iso.slice(0, 8);
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;

  const headerPairs = [['host', host]];
  if (Number.isFinite(Number(contentLength)) && Number(contentLength) > 0) {
    headerPairs.push(['content-length', String(Math.round(Number(contentLength)))]);
  }
  if (typeof contentType === 'string' && contentType.trim()) {
    headerPairs.push(['content-type', contentType.trim()]);
  }
  headerPairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const signedHeadersList = headerPairs.map(([k]) => k);
  const signedHeadersStr = signedHeadersList.join(';');

  const queryEntries = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(safeExpires)],
    ['X-Amz-SignedHeaders', signedHeadersStr],
  ].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  const canonicalQuery = queryEntries
    .map(([k, v]) => `${encodeRfc3986(k)}=${encodeRfc3986(v)}`)
    .join('&');
  const canonicalHeaders = headerPairs.map(([k, v]) => `${k}:${v}\n`).join('');
  const canonicalRequest = [
    'PUT',
    canonicalUri,
    canonicalQuery,
    canonicalHeaders,
    signedHeadersStr,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const requestHash = toHex(
    await crypto.subtle.digest('SHA-256', encoder.encode(canonicalRequest))
  );
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, requestHash].join('\n');

  const kDate = await hmacSha256(encoder.encode(`AWS4${secretAccessKey}`), dateStamp);
  const kRegion = await hmacSha256(kDate, 'auto');
  const kService = await hmacSha256(kRegion, 's3');
  const kSigning = await hmacSha256(kService, 'aws4_request');
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  const uploadUrl = `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  const expiresAt = new Date(now.getTime() + safeExpires * 1000).toISOString();
  return { uploadUrl, key: cleanKey, expiresAt, signedHeaders: signedHeadersList };
}
