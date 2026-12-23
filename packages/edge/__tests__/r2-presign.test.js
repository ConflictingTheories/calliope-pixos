// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { createR2PresignedPutUrl } from '../src/lib/r2Presign.js';

describe('Cloudflare R2 SigV4 Presigned PUT URL Generator', () => {
  it('generates a valid SigV4 presigned PUT URL for direct large .pxz uploads', async () => {
    const fixedDate = new Date('2026-12-23T06:00:00.000Z');
    const res = await createR2PresignedPutUrl({
      accountId: 'acc123456',
      accessKeyId: 'AKIA_TEST_KEY',
      secretAccessKey: 'SECRET_TEST_KEY_987654321',
      bucket: 'pixospritz-cartridges',
      key: 'uploads/usr_1/lantern-spire.pxz',
      expiresSec: 600,
      now: fixedDate,
    });

    expect(res.key).toBe('uploads/usr_1/lantern-spire.pxz');
    expect(res.expiresAt).toBe('2026-12-23T06:10:00.000Z');
    const parsed = new URL(res.uploadUrl);
    expect(parsed.hostname.startsWith('acc123456.')).toBe(true);
    expect(parsed.pathname).toBe('/pixospritz-cartridges/uploads/usr_1/lantern-spire.pxz');
    expect(parsed.searchParams.get('X-Amz-Algorithm')).toBe('AWS4-HMAC-SHA256');
    expect(parsed.searchParams.get('X-Amz-Expires')).toBe('600');
    expect(parsed.searchParams.get('X-Amz-Signature')).toMatch(/^[a-f0-9]{64}$/);
  });

  it('signs content-length and content-type headers when supplied', async () => {
    const fixedDate = new Date('2026-12-23T06:00:00.000Z');
    const res = await createR2PresignedPutUrl({
      accountId: 'acc123456',
      accessKeyId: 'AKIA_TEST_KEY',
      secretAccessKey: 'SECRET_TEST_KEY_987654321',
      bucket: 'pixospritz-cartridges',
      key: 'staging-uploads/usr_1/lantern-spire.pxz',
      contentLength: 1024,
      contentType: 'application/x-pixospritz+zip',
      now: fixedDate,
    });
    expect(res.signedHeaders).toEqual(['content-length', 'content-type', 'host']);
    const parsed = new URL(res.uploadUrl);
    expect(parsed.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
  });
});
