/**
 * Edge Request Body & Payload Validation Helpers
 * Centralizes safe JSON parsing and bounded payload checks across all Edge route modules.
 */
import { json } from '../http.js';

const DEFAULT_MAX_JSON_BYTES = 256 * 1024; // 256 KB

/**
 * Safely parses a JSON request body with size bounds and structured error response.
 * @param {Request} request
 * @param {{ maxBytes?: number, allowEmpty?: boolean }} [options]
 * @returns {Promise<{ ok: true, body: Record<string, any> } | { ok: false, response: Response }>}
 */
export async function readJsonBody(
  request,
  { maxBytes = DEFAULT_MAX_JSON_BYTES, allowEmpty = false } = {}
) {
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return {
      ok: false,
      response: json(
        { error: `Request payload exceeds ${Math.round(maxBytes / 1024)} KB limit.` },
        413
      ),
    };
  }
  const raw = await request.text().catch(() => '');
  if (!raw.trim()) {
    if (allowEmpty) return { ok: true, body: {} };
    return { ok: false, response: json({ error: 'Invalid JSON body.' }, 400) };
  }
  if (raw.length > maxBytes) {
    return {
      ok: false,
      response: json(
        { error: `Request payload exceeds ${Math.round(maxBytes / 1024)} KB limit.` },
        413
      ),
    };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, response: json({ error: 'JSON object body required.' }, 400) };
    }
    return { ok: true, body: parsed };
  } catch {
    return { ok: false, response: json({ error: 'Invalid JSON body.' }, 400) };
  }
}
