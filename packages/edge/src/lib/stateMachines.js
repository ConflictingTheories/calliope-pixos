/**
 * Canonical ecosystem state machines (orders, catalog items, creator payouts).
 * Exposed via GET /api/state-machines so Studio, Console, Website, and ops tooling
 * share one authoritative lifecycle contract.
 */

export const ORDER_TRANSITIONS = Object.freeze({
  pending: ['paid', 'cancelled'],
  paid: ['fulfilled', 'refunded'],
  fulfilled: ['refunded'],
  refunded: [],
  cancelled: [],
});

export const ORDER_STATUS_LABELS = Object.freeze({
  pending: 'Awaiting Payment',
  paid: 'Paid',
  fulfilled: 'Fulfilled (Downloads Ready)',
  refunded: 'Refunded',
  cancelled: 'Cancelled',
});

export const ORDER_TERMINAL = Object.freeze(['refunded', 'cancelled']);

export const CATALOG_TRANSITIONS = Object.freeze({
  draft: ['published', 'unlisted', 'archived'],
  published: ['unlisted', 'archived'],
  unlisted: ['published', 'archived'],
  archived: ['draft'],
});

export const CATALOG_STATUS_LABELS = Object.freeze({
  draft: 'Draft',
  published: 'Published',
  unlisted: 'Unlisted',
  archived: 'Archived',
});

export const PAYOUT_TRANSITIONS = Object.freeze({
  pending: ['transferred', 'failed'],
  transferred: ['reversed'],
  failed: ['pending'],
  reversed: [],
});

/**
 * Returns true if transitioning from `from` to `to` is valid in `transitions`.
 * @param {Record<string, readonly string[]>} transitions
 * @param {string} from
 * @param {string} to
 * @returns {boolean}
 */
export function canTransition(transitions, from, to) {
  const allowed = transitions[from];
  return Array.isArray(allowed) && allowed.includes(to);
}

/**
 * Returns the full state-machine contract JSON payload.
 * @returns {Record<string, unknown>}
 */
export function getStateMachinesContract() {
  return {
    orders: {
      transitions: ORDER_TRANSITIONS,
      labels: ORDER_STATUS_LABELS,
      terminal: ORDER_TERMINAL,
    },
    catalog: {
      transitions: CATALOG_TRANSITIONS,
      labels: CATALOG_STATUS_LABELS,
      terminal: ['archived'],
    },
    payouts: {
      transitions: PAYOUT_TRANSITIONS,
      terminal: ['reversed'],
    },
  };
}
