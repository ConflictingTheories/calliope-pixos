/**
 * Transactional email transport for PixoSpritz Ecosystem receipts.
 * Supports Resend HTTP API when RESEND_API_KEY is configured, or a clean
 * dev/test memory-and-console transport without faking live delivery.
 * @param {{ apiKey?: string, from?: any, fetchImpl?: any, log?: boolean }} [options] - Options object.
 * @returns {{ outbox: Array<any> }}
 */

export function createEmailTransport({
  apiKey = process.env.RESEND_API_KEY || '',
  from = process.env.PIXOS_EMAIL_FROM || 'PixoSpritz <receipts@pixospritz.com>',
  fetchImpl = globalThis.fetch,
  log = false,
} = {}) {
  const outbox = [];

  return {
    outbox,
    async send({ to, subject, text }) {
      const timestamp = new Date().toISOString();
      if (apiKey && typeof fetchImpl === 'function') {
        try {
          const resp = await fetchImpl('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${apiKey}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ from, to, subject, text }),
          });
          if (resp.ok) {
            const data = await resp.json().catch(() => ({}));
            const entry = {
              to,
              subject,
              deliveryStatus: 'sent',
              provider: 'resend',
              messageId: data.id || null,
              sentAt: timestamp,
            };
            outbox.push(entry);
            return entry;
          }
        } catch (err) {
          if (log) console.warn('[EmailTransport] Resend delivery failed:', err.message);
        }
      }

      const entry = {
        to,
        subject,
        deliveryStatus: 'dev-logged',
        provider: 'console',
        messageId: null,
        sentAt: null,
        loggedAt: timestamp,
      };
      outbox.push(entry);
      if (log) {
        console.info(`[EmailTransport][dev-logged] To: ${to} | Subject: ${subject}`);
      }
      return entry;
    },
  };
}

export default createEmailTransport;
