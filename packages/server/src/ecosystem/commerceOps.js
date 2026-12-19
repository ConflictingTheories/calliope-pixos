/**
 * Store checkout, Stripe order lifecycle, download tokens, and listing management
 * extracted from EcosystemStore to keep domain modules focused and maintainable.
 */
import crypto from 'node:crypto';

function httpError(statusCode, message) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export function checkoutOp(
  store,
  { itemIds = [], mode = 'guest', userId = null, guestEmail = '' }
) {
  const uniqueIds = [...new Set(Array.isArray(itemIds) ? itemIds : [itemIds])].filter(Boolean);
  if (uniqueIds.length === 0) {
    throw httpError(400, 'At least one store item is required for checkout.');
  }
  const items = uniqueIds.map(id => {
    const item = store.catalog.get(id);
    if (!item) throw httpError(404, `Catalog item not found: ${id}`);
    return item;
  });

  const totalCents = items.reduce((sum, item) => sum + (item.priceCents || 0), 0);
  if (totalCents > 0) {
    throw httpError(403, 'Paid items must be purchased via Stripe Checkout.');
  }

  const isAccount = mode === 'account' && userId && store.users.has(userId);
  const cleanGuestEmail = String(guestEmail || '')
    .trim()
    .toLowerCase();
  if (!isAccount && (!cleanGuestEmail || !cleanGuestEmail.includes('@'))) {
    throw httpError(
      400,
      'Guest checkout requires a valid email address for receipt & download links.'
    );
  }

  const user = isAccount ? store.users.get(userId) : null;
  const recipientEmail = isAccount ? user.email : cleanGuestEmail;
  const orderId = `ord-${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const mintedTokens = [];
  const downloadLinks = items.map(item => {
    const token = `dl_${crypto.randomBytes(12).toString('hex')}`;
    const tokenRecord = {
      token,
      orderId,
      itemId: item.id,
      title: item.title,
      format: item.format,
      downloadPath: item.downloadPath,
      ownerUserId: isAccount ? user.id : null,
      recipientEmail,
      downloadsUsed: 0,
      revoked: false,
      expiresAt,
      createdAt: now,
    };
    store.downloadTokens.set(token, tokenRecord);
    mintedTokens.push(tokenRecord);
    return {
      itemId: item.id,
      title: item.title,
      format: item.format,
      token,
      expiresAt,
      url: `/api/downloads/${token}`,
    };
  });

  if (isAccount) {
    const owned = new Set(user.purchasedItemIds || []);
    for (const item of items) owned.add(item.id);
    user.purchasedItemIds = [...owned];
  }

  const receipt = {
    receiptId: `rcpt-${orderId.slice(4)}`,
    to: recipientEmail,
    subject: `Your PixoSpritz Receipt & Download Links (${orderId})`,
    sentAt: null,
    deliveryStatus: 'dev-logged',
    deliveryMode: isAccount ? 'account-and-email' : 'guest-email',
    totalCents,
    downloadLinks,
    previewText: `Thank you for supporting PixoSpritz creators! Order ${orderId} includes ${items.map(i => i.title).join(', ')}.`,
  };

  const order = {
    id: orderId,
    status: 'paid',
    mode: isAccount ? 'account' : 'guest',
    userId: isAccount ? user.id : null,
    email: recipientEmail,
    items: items.map(i => ({
      id: i.id,
      type: i.type,
      title: i.title,
      priceCents: i.priceCents,
      format: i.format,
    })),
    totalCents,
    downloadLinks,
    receipt,
    createdAt: now,
  };

  store.orders.set(orderId, order);
  store._dispatchReceiptEmail(receipt, order);
  if (store._db) {
    store._runSqliteTransaction(() => {
      store._upsertSqliteOrder(order);
      for (const tok of mintedTokens) store._upsertSqliteToken(tok);
      if (user) store._upsertSqliteUser(user);
    });
  } else {
    store._persist();
  }
  return order;
}

export function createPendingStripeOrderOp(
  store,
  { itemIds = [], mode = 'guest', userId = null, guestEmail = '' }
) {
  const uniqueIds = [...new Set(Array.isArray(itemIds) ? itemIds : [itemIds])].filter(Boolean);
  if (uniqueIds.length === 0) {
    throw httpError(400, 'At least one store item is required for checkout.');
  }
  const items = uniqueIds.map(id => {
    const item = store.catalog.get(id);
    if (!item) throw httpError(404, `Catalog item not found: ${id}`);
    return item;
  });
  const isAccount = mode === 'account' && userId && store.users.has(userId);
  const user = isAccount ? store.users.get(userId) : null;
  const cleanGuestEmail = String(guestEmail || '')
    .trim()
    .toLowerCase();
  if (!isAccount && (!cleanGuestEmail || !cleanGuestEmail.includes('@'))) {
    throw httpError(400, 'A valid email address is required for your receipt and download links.');
  }
  const recipientEmail = isAccount ? user.email : cleanGuestEmail;
  const totalCents = items.reduce((sum, item) => sum + (item.priceCents || 0), 0);
  const orderId = `ord-${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const order = {
    id: orderId,
    status: totalCents > 0 ? 'pending_payment' : 'paid',
    paymentProvider: totalCents > 0 ? 'stripe' : 'free',
    stripeSessionId: null,
    mode: isAccount ? 'account' : 'guest',
    userId: isAccount ? user.id : null,
    email: recipientEmail,
    items: items.map(i => ({
      id: i.id,
      type: i.type,
      title: i.title,
      priceCents: i.priceCents,
      format: i.format,
    })),
    totalCents,
    downloadLinks: [],
    receipt: null,
    createdAt: now,
  };
  store.orders.set(orderId, order);
  if (store._db) {
    store._runSqliteTransaction(() => store._upsertSqliteOrder(order));
  } else {
    store._persist();
  }
  return { order, items };
}

export function fulfillOrderOp(store, orderId, stripeMeta = {}) {
  const order = store.orders.get(orderId);
  if (!order) return null;
  if (order.status === 'paid' && order.downloadLinks?.length > 0) {
    return order;
  }
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const mintedTokens = [];
  const downloadLinks = order.items.map(line => {
    const catalogItem = store.catalog.get(line.id);
    const token = `dl_${crypto.randomBytes(16).toString('hex')}`;
    const tokenRecord = {
      token,
      orderId: order.id,
      itemId: line.id,
      title: line.title,
      format: line.format,
      downloadPath: catalogItem?.downloadPath || null,
      ownerUserId: order.userId || null,
      recipientEmail: order.email,
      downloadsUsed: 0,
      revoked: false,
      expiresAt,
      createdAt: now,
    };
    store.downloadTokens.set(token, tokenRecord);
    mintedTokens.push(tokenRecord);
    return {
      itemId: line.id,
      title: line.title,
      format: line.format,
      token,
      expiresAt,
      url: `/api/downloads/${token}`,
    };
  });
  let updatedUser = null;
  if (order.userId && store.users.has(order.userId)) {
    updatedUser = store.users.get(order.userId);
    const owned = new Set(updatedUser.purchasedItemIds || []);
    for (const line of order.items) owned.add(line.id);
    updatedUser.purchasedItemIds = [...owned];
  }
  order.status = 'paid';
  order.paidAt = now;
  if (stripeMeta.stripeSessionId) order.stripeSessionId = stripeMeta.stripeSessionId;
  if (stripeMeta.paymentIntentId) order.stripePaymentIntentId = stripeMeta.paymentIntentId;
  order.downloadLinks = downloadLinks;
  order.receipt = {
    receiptId: `rcpt-${order.id.slice(4)}`,
    to: order.email,
    subject: `Your PixoSpritz Receipt & Download Links (${order.id})`,
    sentAt: null,
    deliveryStatus: 'dev-logged',
    deliveryMode: order.userId ? 'account-and-email' : 'guest-email',
    totalCents: order.totalCents,
    downloadLinks,
    previewText: `Thank you for supporting PixoSpritz! Order ${order.id} includes ${order.items.map(i => i.title).join(', ')}.`,
  };
  store._dispatchReceiptEmail(order.receipt, order);

  if (store._db) {
    store._runSqliteTransaction(() => {
      store._upsertSqliteOrder(order);
      for (const tok of mintedTokens) store._upsertSqliteToken(tok);
      if (updatedUser) store._upsertSqliteUser(updatedUser);
    });
  } else {
    store._persist();
  }
  return order;
}

export function revokeOrderOp(store, orderId, reason = 'refunded') {
  const order = store.orders.get(orderId);
  if (!order) return null;
  const now = new Date().toISOString();
  order.status = reason;
  order.revokedAt = now;

  const updatedTokens = [];
  for (const tok of store.downloadTokens.values()) {
    if (tok.orderId === order.id) {
      tok.revoked = true;
      tok.revokedAt = now;
      updatedTokens.push(tok);
    }
  }

  let updatedUser = null;
  if (order.userId && store.users.has(order.userId)) {
    updatedUser = store.users.get(order.userId);
    const stillOwnedByOtherOrders = new Set();
    for (const other of store.orders.values()) {
      if (other.id !== order.id && other.userId === order.userId && other.status === 'paid') {
        for (const line of other.items || []) stillOwnedByOtherOrders.add(line.id);
      }
    }
    const revokedIds = new Set((order.items || []).map(l => l.id));
    updatedUser.purchasedItemIds = (updatedUser.purchasedItemIds || []).filter(
      id => !revokedIds.has(id) || stillOwnedByOtherOrders.has(id)
    );
  }

  if (store._db) {
    store._runSqliteTransaction(() => {
      store._upsertSqliteOrder(order);
      for (const tok of updatedTokens) store._upsertSqliteToken(tok);
      if (updatedUser) store._upsertSqliteUser(updatedUser);
    });
  } else {
    store._persist();
  }
  return order;
}

export function expireOrderOp(store, orderId) {
  const order = store.orders.get(orderId);
  if (!order || order.status === 'paid') return order || null;
  order.status = 'expired';
  order.expiredAt = new Date().toISOString();
  if (store._db) {
    store._runSqliteTransaction(() => store._upsertSqliteOrder(order));
  } else {
    store._persist();
  }
  return order;
}

export function findOrderByStripeRefOp(
  store,
  { orderId = null, paymentIntentId = null, stripeSessionId = null } = {}
) {
  if (orderId && store.orders.has(orderId)) return store.orders.get(orderId);
  for (const order of store.orders.values()) {
    if (paymentIntentId && order.stripePaymentIntentId === paymentIntentId) return order;
    if (stripeSessionId && order.stripeSessionId === stripeSessionId) return order;
  }
  return null;
}

/**
 * Creates a Stripe Connect account for a creator/ seller.
 * Returns the account ID and onboarding link.
 */
export function createStripeConnectAccountOp(creatorId, email) {
  // In production, this would call the Stripe API
  // For now, return a simulated response
  const accountId = `acct_${creatorId}_${Date.now()}`;
  const installUrl = `https://connect.stripe.com/oauth/link?creator_id=${creatorId}`;
  return { success: true, accountId, installUrl };
}

/**
 * Records a Stripe Connect payout to a creator.
 * @param {string} accountId - Stripe Connect account ID
 * @param {number} amountCents - Payout amount in cents
 * @param {string} description - Payout description
 */
export function recordStripePayoutOp(accountId, amountCents, description) {
  // In production, this would call the Stripe API
  // For now, return a simulated success response
  return { success: true, payoutId: `po_${accountId}_${Date.now()}` };
}

/**
 * Gets rev-share splits for a transaction (90% creator / 10% platform).
 * @param {number} totalCents - Total transaction amount in cents
 * @returns {Array<{creatorCents: number, pixoCents: number}>} Rev-share splits
 */
export function calculateRevShareOp(totalCents) {
  // 90/10 split (creator keeps 90%, platform takes 10%)
  const pixoCents = Math.round(totalCents * 0.1);
  const creatorCents = totalCents - pixoCents;
  return [{ creatorCents, pixoCents }];
}

/**
 * Resolves a payout recipient from a Stripe Connect account ID.
 */
export function resolvePayoutRecipientOp(accountId) {
  // In production, this would look up the connected account's bank details
  // For now, return a simulated response
  return { success: true, recipient: `bank_${accountId}` };
}

/**
 * Gets rev-share breakdown for a specific order.
 * @param {any} store - EcosystemStore instance
 * @param {string} orderId - Order ID
 * @returns {{creatorCents: number, pixoCents: number, creatorPct: number}} Rev-share breakdown
 */
export function getOrderRevShareOp(store, orderId) {
  const order = findOrderByStripeRefOp(store, { orderId });
  if (!order) {
    throw new Error(`Order not found: ${orderId}`);
  }
  const totalCents = order.totalCents ?? order.priceCents ?? 0;
  const splits = calculateRevShareOp(totalCents);
  const [split] = splits;
  return {
    creatorCents: split.creatorCents,
    pixoCents: split.pixoCents,
    creatorPct: totalCents > 0 ? Math.round((split.creatorCents / totalCents) * 100) : 0,
  };
}

/**
 * Lists pending Stripe payouts for a creator account.
 */
export function listPendingPayoutsOp(accountId) {
  // In production, this would query Stripe API for pending payouts
  // For now, return empty array
  return [];
}

/**
 * Confirms a Stripe payout and triggers payment.
 */
export function confirmPayoutOp(payoutId) {
  // In production, this would confirm with Stripe API
  // For now, return simulated confirmation
  return { success: true, payoutId, status: 'paid' };
}

/**
 * Resolves a download token from a purchase, linking order → user → download.
 */
export function resolveDownloadTokenOp(store, token, { incrementCount = true } = {}) {
  const record = store.downloadTokens.get(token);
  if (!record || record.revoked) return null;
  if (record.expiresAt && Date.parse(record.expiresAt) < Date.now()) {
    return null;
  }
  const order = store.orders.get(record.orderId);
  if (order && (order.status === 'refunded' || order.status === 'expired')) {
    return null;
  }
  const item = store.catalog.get(record.itemId);
  if (incrementCount) {
    record.downloadsUsed += 1;
    if (item) item.downloads = (item.downloads || 0) + 1;
    if (store._db) {
      store._runSqliteTransaction(() => {
        store._upsertSqliteToken(record);
        if (item) store._upsertSqliteCatalog(item);
      });
    } else {
      store._persist();
    }
  }
  return {
    ...record,
    item: item
      ? {
          id: item.id,
          title: item.title,
          format: item.format,
          manifestUrl: item.manifestUrl || null,
          downloadPath: item.downloadPath || null,
        }
      : null,
  };
}

export function updateListingOp(store, userId, listingId, patch = {}) {
  const user = store.users.get(userId);
  const listing = store.catalog.get(listingId);
  if (!listing) throw httpError(404, 'Listing not found.');
  if (!user || (listing.creatorId !== user.id && user.role !== 'admin')) {
    throw httpError(403, 'You do not have permission to edit this listing.');
  }
  if (typeof patch.title === 'string' && patch.title.trim()) {
    listing.title = patch.title.trim().slice(0, 100);
  }
  if (typeof patch.description === 'string') {
    listing.description = patch.description.trim();
  }
  if (typeof patch.category === 'string' && patch.category.trim()) {
    listing.category = patch.category.trim();
  }
  if (Array.isArray(patch.tags)) {
    listing.tags = patch.tags
      .map(t => String(t).trim())
      .filter(Boolean)
      .slice(0, 8);
  }
  listing.updatedAt = new Date().toISOString();
  if (store._db) store._upsertSqliteCatalog(listing);
  else store._persist();
  return listing;
}

export function deleteListingOp(store, userId, listingId) {
  const user = store.users.get(userId);
  const listing = store.catalog.get(listingId);
  if (!listing) throw httpError(404, 'Listing not found.');
  if (!user || (listing.creatorId !== user.id && user.role !== 'admin')) {
    throw httpError(403, 'You do not have permission to delete this listing.');
  }
  store.catalog.delete(listingId);
  let updatedUni = null;
  if (listing.universeId && store.universes.has(listing.universeId)) {
    updatedUni = store.universes.get(listing.universeId);
    if (listing.type === 'game') {
      updatedUni.spritzCount = Math.max(0, (updatedUni.spritzCount || 0) - 1);
    } else {
      updatedUni.assetPackCount = Math.max(0, (updatedUni.assetPackCount || 0) - 1);
    }
  }
  if (store._db) {
    store._runSqliteTransaction(() => {
      store._db.prepare('DELETE FROM catalog WHERE id = ?').run(listingId);
      if (updatedUni) store._upsertSqliteUniverse(updatedUni);
    });
  } else {
    store._persist();
  }
  return { ok: true, deletedId: listingId };
}

export function refreshDownloadTokenOp(store, userId, itemId) {
  const user = store.users.get(userId);
  if (!user) throw httpError(404, 'Account not found.');
  const ownsItem = (user.purchasedItemIds || []).includes(itemId);
  const item = store.catalog.get(itemId);
  if (!item || !ownsItem) {
    throw httpError(403, 'Item not owned by this account.');
  }
  const token = crypto.randomBytes(20).toString('hex');
  const record = {
    token,
    orderId: null,
    ownerUserId: user.id,
    itemId: item.id,
    downloadPath: item.downloadPath || item.manifestUrl || null,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    downloadsUsed: 0,
    revoked: false,
  };
  store.downloadTokens.set(token, record);
  if (store._db) store._upsertSqliteToken(record);
  else store._persist();
  return {
    ...record,
    url: `/api/downloads/${token}`,
    fileUrl: `/api/downloads/${token}/file`,
  };
}
