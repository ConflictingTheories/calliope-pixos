// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { validatePxzBinary } from '../src/lib/archiveValidator.js';
import { checkDistributedRateLimit, resetIsolateRateBuckets } from '../src/lib/rateLimit.js';
import { registerEdgeUser, requestEdgePasswordReset, deleteEdgeAccount } from '../src/lib/auth.js';

describe('Domino 4 — Edge Security & Production Hardening', () => {
  it('rejects truncated or EOCD-less ZIP archives in validatePxzBinary', () => {
    const truncated = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);
    const res = validatePxzBinary(truncated);
    expect(res.valid).toBe(false);
    expect(res.error).toMatch(/End of Central Directory|EOCD/i);

    const validEmptyZip = new Uint8Array([
      0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(validatePxzBinary(validEmptyZip).valid).toBe(true);
  });

  it('dispatches verification and password-reset emails via env.EMAIL binding', async () => {
    const sent = [];
    const statements = [];
    const env = {
      JWT_SECRET: 'test-secret-0123456789abcdef',
      PUBLIC_ORIGIN: 'https://pixospritz.com',
      EMAIL: {
        send: vi.fn(async msg => {
          sent.push(msg);
        }),
      },
      DB: {
        prepare: vi.fn(sql => ({
          bind: vi.fn((...args) => {
            statements.push({ sql, args });
            return {
              first: vi.fn(async () => {
                if (sql.includes('SELECT id FROM users WHERE email = ? LIMIT 1')) {
                  return { id: 'usr_existing' };
                }
                return null;
              }),
              run: vi.fn(async () => ({ success: true })),
            };
          }),
        })),
      },
    };

    const reg = await registerEdgeUser(env, {
      email: 'creator@example.com',
      password: 'strong-password-123',
      username: 'creator1',
      displayName: 'Creator One',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.verificationToken).toBeUndefined(); // not leaked without EXPOSE_TEST_TOKENS
    expect(sent.length).toBe(1);
    expect(sent[0].to).toBe('creator@example.com');
    expect(sent[0].subject).toMatch(/Verify/i);

    const reset = await requestEdgePasswordReset(env, { email: 'creator@example.com' });
    expect(reset.status).toBe(200);
    expect(reset.body.resetToken).toBeUndefined();
    expect(sent.length).toBe(2);
    expect(sent[1].subject).toMatch(/Reset/i);
  });

  it('soft-archives catalog_items on account deletion instead of deleting buyer entitlements', async () => {
    const executedSql = [];
    const deleteCardR2 = vi.fn(async () => {});
    const deleteCartridgeR2 = vi.fn(async () => {});
    const env = {
      JWT_SECRET: 'test-secret-0123456789abcdef',
      MEMORY_CARDS: { delete: deleteCardR2 },
      CARTRIDGES: { delete: deleteCartridgeR2 },
      DB: {
        prepare: vi.fn(sql => ({
          bind: vi.fn(() => ({
            all: vi.fn(async () => ({ results: [{ r2_key: 'cards/usr_1/main.pxa' }] })),
            run: vi.fn(async () => {
              executedSql.push(sql);
              return { success: true };
            }),
          })),
        })),
      },
    };

    const res = await deleteEdgeAccount(env, 'usr_1', null);
    expect(res.status).toBe(200);
    expect(res.body.catalogArchived).toBe(true);
    expect(deleteCardR2).toHaveBeenCalledWith('cards/usr_1/main.pxa');
    expect(deleteCartridgeR2).not.toHaveBeenCalled();
    expect(executedSql.some(s => /UPDATE catalog_items SET status = 'archived'/i.test(s))).toBe(
      true
    );
    expect(executedSql.some(s => /DELETE FROM catalog_items/i.test(s))).toBe(false);
  });

  it('dispatches auth emails via RESEND_API_KEY HTTP API when configured', async () => {
    const calls = [];
    const env = {
      JWT_SECRET: 'test-secret-0123456789abcdef',
      PUBLIC_ORIGIN: 'https://pixospritz.com',
      RESEND_API_KEY: 're_test_key',
      EMAIL_FROM: 'noreply@pixospritz.com',
      FETCH_IMPL: vi.fn(async (url, init) => {
        calls.push({ url, init });
        return { ok: true, status: 200, text: async () => '{}' };
      }),
      DB: {
        prepare: vi.fn(sql => ({
          bind: vi.fn(() => ({
            first: vi.fn(async () =>
              sql.includes('SELECT id FROM users WHERE email = ? LIMIT 1')
                ? { id: 'usr_resend' }
                : null
            ),
            run: vi.fn(async () => ({ success: true })),
          })),
        })),
      },
    };

    const res = await requestEdgePasswordReset(env, { email: 'resend@example.com' });
    expect(res.status).toBe(200);
    expect(calls.length).toBe(1);
    expect(calls[0].url).toBe('https://api.resend.com/emails');
    const body = JSON.parse(calls[0].init.body);
    expect(body.to).toEqual(['resend@example.com']);
    expect(body.from).toBe('noreply@pixospritz.com');
  });

  it('enforces caller auth rate limit even when coarse RATE_LIMITER binding allows 120/min', async () => {
    resetIsolateRateBuckets();
    const env = {
      RATE_LIMITER: { limit: vi.fn(async () => ({ success: true })) },
    };
    const r1 = await checkDistributedRateLimit(env, 'auth:1.2.3.4', 2);
    const r2 = await checkDistributedRateLimit(env, 'auth:1.2.3.4', 2);
    const r3 = await checkDistributedRateLimit(env, 'auth:1.2.3.4', 2);
    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
  });

  it('routes auth:* keys to dedicated AUTH_RATE_LIMITER binding when provisioned', async () => {
    resetIsolateRateBuckets();
    const authLimiter = { limit: vi.fn(async () => ({ success: false })) };
    const env = {
      RATE_LIMITER: { limit: vi.fn(async () => ({ success: true })) },
      AUTH_RATE_LIMITER: authLimiter,
    };
    const res = await checkDistributedRateLimit(env, 'auth:5.6.7.8', 15);
    expect(authLimiter.limit).toHaveBeenCalledWith({ key: 'auth:5.6.7.8' });
    expect(res.allowed).toBe(false);
    expect(res.source).toBe('binding');
  });
});
