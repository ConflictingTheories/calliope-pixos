/**
 * PixoSpritz Creator Portal & Accessible Dialog Module
 *
 * Loaded prior to `js/ecosystem.js`; renders the Creator Hub dashboard,
 * accessible modal dialogs, and creator listing/release/cloud-card/account actions.
 */
(function () {
  /**
   * Renders an accessible in-page modal dialog (replaces native prompt/confirm/alert).
   * @param {{ title: string, message?: string, mode?: 'alert'|'confirm'|'prompt', initialValue?: string, confirmLabel?: string }} opts
   * @returns {Promise<string|boolean|null>}
   */
  function showPortalDialog({
    title,
    message = '',
    mode = 'alert',
    initialValue = '',
    confirmLabel = 'Confirm',
  }) {
    return new Promise(resolve => {
      const { esc } = window.PixoSpritzSite;
      const overlay = document.createElement('div');
      overlay.className = 'portal-dialog-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.innerHTML = `
        <div class="portal-dialog-card">
          <h3 class="portal-dialog-title">${esc(title)}</h3>
          ${message ? `<p class="portal-dialog-message">${esc(message)}</p>` : ''}
          ${mode === 'prompt' ? `<input type="text" data-dialog-input value="${esc(initialValue)}" class="input portal-dialog-input" />` : ''}
          <div class="portal-dialog-actions">
            ${mode !== 'alert' ? '<button type="button" class="btn btn-ghost btn-sm" data-dialog-cancel>Cancel</button>' : ''}
            <button type="button" class="btn btn-primary btn-sm" data-dialog-ok>${esc(mode === 'alert' ? 'OK' : confirmLabel)}</button>
          </div>
        </div>`;
      const close = val => {
        document.removeEventListener('keydown', onKey);
        overlay.remove();
        resolve(val);
      };
      const onKey = ev => {
        if (ev.key === 'Escape') close(mode === 'prompt' ? null : false);
      };
      document.addEventListener('keydown', onKey);
      overlay.addEventListener('click', ev => {
        if (ev.target === overlay) close(mode === 'prompt' ? null : false);
      });
      overlay
        .querySelector('[data-dialog-cancel]')
        ?.addEventListener('click', () => close(mode === 'prompt' ? null : false));
      overlay.querySelector('[data-dialog-ok]')?.addEventListener('click', () => {
        if (mode === 'prompt') {
          close(overlay.querySelector('[data-dialog-input]')?.value ?? '');
        } else {
          close(true);
        }
      });
      document.body.appendChild(overlay);
      const input = overlay.querySelector('[data-dialog-input]');
      if (input) {
        input.focus();
        input.select();
      } else {
        overlay.querySelector('[data-dialog-ok]')?.focus();
      }
    });
  }

  /**
   * Renders the Creator Hub dashboard, stats bar, listings, library, and cloud Memory Cards.
   * @param {object} ctx
   */
  function renderCreatorDashboard(ctx) {
    const { state, site, isLiveSession, getOwnedIds } = ctx;
    const navAccountBtn = document.getElementById('navAccountLink');
    if (navAccountBtn) {
      navAccountBtn.textContent = state.session?.user
        ? `@${state.session.user.username || state.session.user.displayName}`
        : 'Creator Portal';
    }

    const authBox = document.getElementById('creatorAuthView');
    const dashBox = document.getElementById('creatorDashboardView');
    if (!authBox || !dashBox) return;

    if (!state.session?.user) {
      authBox.classList.remove('is-hidden');
      dashBox.classList.add('is-hidden');
      return;
    }

    const { esc, formatPrice, consolePlayUrl, resolveSitePath } = site();
    const user = state.session.user;
    authBox.classList.add('is-hidden');
    dashBox.classList.remove('is-hidden');

    const greeting = document.getElementById('creatorGreeting');
    if (greeting) {
      greeting.innerHTML = `Signed in as <strong>${esc(user.displayName)}</strong> (${esc(user.email)})${
        user.studioName ? ` · <strong>${esc(user.studioName)}</strong>` : ''
      } <span class="badge badge--teal">${state.apiAvailable ? 'Live Server' : 'Local Preview'}</span>`;
    }

    const profileDisplay = document.getElementById('profileDisplayName');
    const profileStudio = document.getElementById('profileStudioName');
    const profileBio = document.getElementById('profileBio');
    if (profileDisplay) profileDisplay.value = user.displayName || '';
    if (profileStudio) profileStudio.value = user.studioName || '';
    if (profileBio) profileBio.value = user.bio || '';

    const verifyBanner = document.getElementById('creatorVerifyBanner');
    if (verifyBanner) {
      const showVerify =
        state.apiAvailable && !state.session?.isPreview && user.emailVerified === false;
      verifyBanner.classList.toggle('is-hidden', !showVerify);
    }

    const statsEl = document.getElementById('creatorStatsBar');
    if (statsEl) {
      const s = state.analytics?.totals || state.dashboardStats;
      if (s) {
        const netDollars = ((s.netCreatorRevenueCents || 0) / 100).toFixed(2);
        const grossDollars = ((s.totalRevenueCents || 0) / 100).toFixed(2);
        const pwywDollars = ((s.pwywRevenueCents || 0) / 100).toFixed(2);
        const splitLabel = s.platformFeeBps
          ? `${Math.round((10000 - s.platformFeeBps) / 100)}/${Math.round(s.platformFeeBps / 100)} split`
          : '100% free gallery';
        statsEl.innerHTML =
          `<span class="badge">${Number(s.listingCount) || 0} listings</span>` +
          `<span class="badge">${Number(s.totalDownloads) || 0} downloads</span>` +
          `<span class="badge">${Number(s.totalEntitlements) || 0} owners</span>` +
          `<span class="badge">${Number(s.totalRemixes) || 0} remixes</span>` +
          `<span class="badge badge--teal">${esc(netDollars)} net (${esc(grossDollars)} gross · ${esc(splitLabel)})</span>` +
          (Number(s.pwywRevenueCents) > 0
            ? `<span class="badge badge--gold">${esc(pwywDollars)} PWYW tips</span>`
            : '');
      } else {
        statsEl.innerHTML = '';
      }
    }

    const analyticsById = new Map((state.analytics?.items || []).map(i => [i.id, i]));
    const myListings = state.catalog.filter(
      i => i.creatorId === user.id || i.creatorName === (user.studioName || user.displayName)
    );
    const listingsEl = document.getElementById('creatorListingsList');
    if (listingsEl) {
      listingsEl.innerHTML =
        myListings.length === 0
          ? '<p class="section-lead" style="font-size:0.88rem;">No published worlds yet. Use the form to stage your first .pxz release.</p>'
          : myListings
              .map(l => {
                const stat = analyticsById.get(l.id);
                const priceLabel =
                  l.pricingMode === 'pwyw'
                    ? `PWYW (min ${formatPrice(l.minPriceCents || 0)})`
                    : formatPrice(l.priceCents);
                return `
            <div class="list-row" data-listing-id="${esc(l.id)}">
              <div>
                <strong>${esc(l.title)}</strong>
                <span style="color:var(--text-muted);"> · v${esc(l.version || '1.0.0')} · ${esc(l.format || '.pxz')} · ${esc(priceLabel)}</span>
              </div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
                <span class="badge">${stat?.downloads ?? l.downloadCount ?? l.downloads ?? 0} downloads</span>
                ${stat ? `<span class="badge">${stat.entitlements || 0} owners</span>` : ''}
                ${
                  isLiveSession()
                    ? `<button type="button" class="btn btn-ghost btn-xs" data-new-release="${esc(l.id)}">New Release</button>`
                    : ''
                }
                <button type="button" class="btn btn-ghost btn-xs" data-edit-listing="${esc(l.id)}">Edit</button>
                <button type="button" class="btn btn-ghost btn-xs" data-delete-listing="${esc(l.id)}">Delete</button>
              </div>
            </div>`;
              })
              .join('');
    }

    const ownedIds = getOwnedIds();
    const entitlementItems = (state.entitlements || []).map(e => ({
      id: e.itemId,
      title: e.title,
      format: e.format,
      version: e.version,
      creatorName: e.creatorName,
      type: e.type,
      source: e.source,
      downloadPath: state.catalog.find(c => c.id === e.itemId)?.downloadPath || null,
    }));
    const entIdSet = new Set(entitlementItems.map(i => i.id));
    const ownedItems = [
      ...entitlementItems,
      ...state.catalog.filter(i => ownedIds.has(i.id) && !entIdSet.has(i.id)),
    ];
    const purchasesEl = document.getElementById('creatorPurchasesList');
    if (purchasesEl) {
      purchasesEl.innerHTML =
        ownedItems.length === 0
          ? '<p class="section-lead" style="font-size:0.88rem;">All starter packs and worlds are freely downloadable from the Asset Library and Game Gallery.</p>'
          : ownedItems
              .map(
                item => `
            <div class="list-row">
              <div>
                <strong>${esc(item.title)}</strong>
                <span style="color:var(--text-muted);"> · ${esc(item.format || '.pxz')}${item.version ? ` · v${esc(item.version)}` : ''} · ${esc(item.creatorName || '')}</span>
              </div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                ${
                  item.type === 'game' && (item.pxzUrl || item.manifestUrl)
                    ? `<a class="btn btn-primary btn-xs" href="${esc(consolePlayUrl(item))}">Play</a>`
                    : ''
                }
                ${
                  item.downloadPath
                    ? `<a class="btn btn-secondary btn-xs" href="${esc(resolveSitePath(item.downloadPath))}" download>Download</a>`
                    : ''
                }
                ${
                  isLiveSession()
                    ? `<button type="button" class="btn btn-ghost btn-xs" data-refresh-token="${esc(item.id)}">Refresh Link</button>`
                    : ''
                }
              </div>
            </div>`
              )
              .join('');
    }

    const cardsEl = document.getElementById('creatorCloudCardsList');
    if (cardsEl) {
      if (!isLiveSession()) {
        cardsEl.innerHTML =
          '<p class="section-lead" style="font-size:0.86rem;">Connect to a live PixoSpritz server to manage cloud-synced .pxa Memory Cards.</p>';
      } else if (!state.cloudCards.length) {
        cardsEl.innerHTML =
          '<p class="section-lead" style="font-size:0.86rem;">No cloud Memory Cards synced yet. Push your .pxa card from PixoSpritz Console.</p>';
      } else {
        cardsEl.innerHTML = state.cloudCards
          .map(
            c => `
            <div class="list-row" data-cloud-card-id="${esc(c.cardId)}">
              <div>
                <strong>${esc(c.name || c.cardId)}</strong>
                <span style="color:var(--text-muted);"> · ${Number(c.avatarCount) || 0} avatars · ${Number(c.saveCount) || 0} saves · ${Math.max(1, Math.round((Number(c.bytes) || 0) / 1024))} KB</span>
              </div>
              <button type="button" class="btn btn-ghost btn-xs" data-delete-cloud-card="${esc(c.cardId)}">Delete</button>
            </div>`
          )
          .join('');
      }
    }
  }

  /**
   * Wires Creator Hub actions: checkout, listing CRUD/releases, download link refresh,
   * cloud Memory Card deletion, password change, GDPR export, and account deletion.
   * @param {object} ctx
   */
  function wireCreatorPortalActions(ctx) {
    const {
      state,
      isLiveSession,
      apiFetch,
      saveSession,
      loadLocalOverlay,
      saveLocalOverlay,
      safeLinkHref,
      refreshDashboardFromApi,
      renderAll,
      renderCreatorDashboard: renderDash,
    } = ctx;

    const handleCheckoutClick = async e => {
      const checkoutBtn = e.target.closest('[data-checkout-item]');
      if (!checkoutBtn || !state.apiAvailable) return;
      const id = checkoutBtn.getAttribute('data-checkout-item');
      const item = state.catalog.find(i => i.id === id);
      if (!item) return;
      const customAmounts = {};
      if (item.pricingMode === 'pwyw') {
        const minDollars = ((item.minPriceCents || 0) / 100).toFixed(2);
        const suggestedDollars = (
          (item.suggestedPriceCents || item.minPriceCents || 0) / 100
        ).toFixed(2);
        const entered = await showPortalDialog({
          title: `Support “${item.title}”`,
          message: `Pay What You Want (minimum $${minDollars}, suggested $${suggestedDollars}):`,
          mode: 'prompt',
          initialValue: suggestedDollars,
          confirmLabel: 'Continue',
        });
        if (entered === null) return;
        const cents = Math.round(Number(entered) * 100);
        if (!Number.isFinite(cents) || cents < (item.minPriceCents || 0)) {
          await showPortalDialog({
            title: 'Invalid Amount',
            message: `Please enter at least $${minDollars}.`,
          });
          return;
        }
        customAmounts[item.id] = cents;
      }
      try {
        const res = await apiFetch('/orders', {
          method: 'POST',
          body: JSON.stringify({ itemIds: [item.id], customAmounts }),
        });
        if (res.checkoutUrl && /^(?:https:\/\/|\/)/i.test(String(res.checkoutUrl).trim())) {
          window.location.href = String(res.checkoutUrl).trim();
          return;
        }
        await refreshDashboardFromApi();
        await showPortalDialog({
          title: 'Added to Your Library',
          message: `“${item.title}” is now permanently unlocked in your library.`,
        });
      } catch (err) {
        await showPortalDialog({
          title: 'Checkout Error',
          message: err.message || 'Unable to process checkout.',
        });
      }
    };
    document.getElementById('assetStoreGrid')?.addEventListener('click', handleCheckoutClick);
    document.getElementById('gameStoreGrid')?.addEventListener('click', handleCheckoutClick);

    document.getElementById('creatorConnectStripeBtn')?.addEventListener('click', async () => {
      if (!state.apiAvailable || !isLiveSession()) {
        await showPortalDialog({
          title: 'Sign In Required',
          message: 'Sign in to a live PixoSpritz Creator account to connect Stripe payouts.',
        });
        return;
      }
      try {
        const res = await apiFetch('/creator/stripe-connect', { method: 'POST', body: '{}' });
        if (res.onboardingUrl && /^https:\/\//i.test(String(res.onboardingUrl).trim())) {
          window.location.href = String(res.onboardingUrl).trim();
          return;
        }
        await showPortalDialog({
          title: 'Stripe Payouts',
          message: res.message || 'Stripe Connect onboarding status updated.',
        });
      } catch (err) {
        await showPortalDialog({
          title: 'Stripe Payouts Error',
          message: err.message || 'Unable to start Stripe Connect onboarding.',
        });
      }
    });

    document.getElementById('creatorListingsList')?.addEventListener('click', async e => {
      const relBtn = e.target.closest('[data-new-release]');
      const editBtn = e.target.closest('[data-edit-listing]');
      const delBtn = e.target.closest('[data-delete-listing]');
      if (relBtn) {
        const id = relBtn.getAttribute('data-new-release');
        const current = state.catalog.find(i => i.id === id);
        if (!current) return;
        const nextVersion = await showPortalDialog({
          title: `New Release for “${current.title}”`,
          message: `Current version is v${current.version || '1.0.0'}. Enter new semantic version:`,
          mode: 'prompt',
          initialValue: current.version || '1.0.1',
          confirmLabel: 'Next',
        });
        if (!nextVersion || !String(nextVersion).trim()) return;
        const changelog = await showPortalDialog({
          title: `Changelog for v${String(nextVersion).trim()}`,
          message: 'Describe what changed in this release:',
          mode: 'prompt',
          initialValue: '',
          confirmLabel: 'Publish Release',
        });
        if (changelog === null) return;
        try {
          const res = await apiFetch(`/creator/listings/${encodeURIComponent(id)}/releases`, {
            method: 'POST',
            body: JSON.stringify({
              version: String(nextVersion).trim(),
              changelog: String(changelog).trim(),
            }),
          });
          if (res.listing) Object.assign(current, res.listing);
          await refreshDashboardFromApi();
          renderAll();
        } catch (err) {
          await showPortalDialog({
            title: 'Release Failed',
            message: err.message || 'Unable to publish release.',
          });
        }
      } else if (editBtn) {
        const id = editBtn.getAttribute('data-edit-listing');
        const current = state.catalog.find(i => i.id === id);
        if (!current) return;
        const nextTitle = await showPortalDialog({
          title: 'Rename Listing',
          message: 'Enter a new title for this Game Gallery listing:',
          mode: 'prompt',
          initialValue: current.title,
          confirmLabel: 'Save Title',
        });
        if (!nextTitle || !String(nextTitle).trim()) return;
        const cleanTitle = String(nextTitle).trim();
        if (isLiveSession()) {
          try {
            const res = await apiFetch(`/creator/listings/${encodeURIComponent(id)}`, {
              method: 'PUT',
              body: JSON.stringify({ title: cleanTitle }),
            });
            if (res.listing) Object.assign(current, res.listing);
          } catch (err) {
            await showPortalDialog({
              title: 'Update Failed',
              message: err.message || 'Unable to update listing.',
            });
            return;
          }
        } else {
          current.title = cleanTitle;
          const local = loadLocalOverlay();
          local.customListings = (local.customListings || []).map(item =>
            item.id === id ? { ...item, title: current.title } : item
          );
          saveLocalOverlay(local);
        }
        renderAll();
      } else if (delBtn) {
        const id = delBtn.getAttribute('data-delete-listing');
        const confirmed = await showPortalDialog({
          title: 'Delete Listing',
          message: 'Remove this listing from the Game Gallery? This cannot be undone.',
          mode: 'confirm',
          confirmLabel: 'Delete',
        });
        if (!confirmed) return;
        if (isLiveSession()) {
          try {
            await apiFetch(`/creator/listings/${encodeURIComponent(id)}`, { method: 'DELETE' });
          } catch (err) {
            await showPortalDialog({
              title: 'Delete Failed',
              message: err.message || 'Unable to delete listing.',
            });
            return;
          }
        } else {
          const local = loadLocalOverlay();
          local.customListings = (local.customListings || []).filter(item => item.id !== id);
          saveLocalOverlay(local);
        }
        state.catalog = state.catalog.filter(item => item.id !== id);
        await refreshDashboardFromApi();
        renderAll();
      }
    });

    document.getElementById('creatorPurchasesList')?.addEventListener('click', async e => {
      const btn = e.target.closest('[data-refresh-token]');
      if (!btn || !isLiveSession()) return;
      const itemId = btn.getAttribute('data-refresh-token');
      btn.disabled = true;
      try {
        const res = await apiFetch('/downloads/refresh', {
          method: 'POST',
          body: JSON.stringify({ itemId }),
        });
        if (res?.download?.fileUrl) {
          const safeHref = safeLinkHref(res.download.fileUrl);
          if (safeHref === '#') return;
          const a = document.createElement('a');
          a.href = safeHref;
          a.download = '';
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
      } catch (err) {
        await showPortalDialog({
          title: 'Download Link Error',
          message: err.message || 'Failed to refresh download link.',
        });
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById('creatorCloudCardsList')?.addEventListener('click', async e => {
      const delBtn = e.target.closest('[data-delete-cloud-card]');
      if (!delBtn || !isLiveSession()) return;
      const cardId = delBtn.getAttribute('data-delete-cloud-card');
      const confirmed = await showPortalDialog({
        title: 'Delete Cloud Memory Card',
        message: `Permanently delete "${cardId}" from your cloud locker?`,
        mode: 'confirm',
        confirmLabel: 'Delete Card',
      });
      if (!confirmed) return;
      try {
        await apiFetch(`/cards/${encodeURIComponent(cardId)}`, { method: 'DELETE' });
        state.cloudCards = state.cloudCards.filter(c => c.cardId !== cardId);
        renderDash();
      } catch (err) {
        await showPortalDialog({
          title: 'Delete Failed',
          message: err.message || 'Unable to delete cloud Memory Card.',
        });
      }
    });

    document.getElementById('creatorChangePasswordForm')?.addEventListener('submit', async e => {
      e.preventDefault();
      const statusEl = document.getElementById('passwordChangeStatus');
      if (statusEl) statusEl.textContent = '';
      if (!isLiveSession()) {
        if (statusEl) statusEl.textContent = 'Live server connection required.';
        return;
      }
      const currentPassword = document.getElementById('currentPasswordInput')?.value || '';
      const newPassword = document.getElementById('newPasswordInput')?.value || '';
      try {
        const res = await apiFetch('/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        if (res?.token) {
          saveSession({ ...state.session, token: res.token });
        }
        e.target.reset();
        if (statusEl) {
          statusEl.className = 'form-status form-status--ok';
          statusEl.textContent = 'Password updated and prior sessions revoked.';
        }
      } catch (err) {
        if (statusEl) {
          statusEl.className = 'form-status';
          statusEl.textContent = err.message || 'Password update failed.';
        }
      }
    });

    document.getElementById('creatorExportDataBtn')?.addEventListener('click', async () => {
      if (!isLiveSession()) {
        await showPortalDialog({
          title: 'Live Server Required',
          message: 'Account data export requires a connected PixoSpritz server.',
        });
        return;
      }
      try {
        const data = await apiFetch('/auth/export');
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `pixospritz-account-${state.session.user?.username || 'export'}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      } catch (err) {
        await showPortalDialog({
          title: 'Export Failed',
          message: err.message || 'Unable to export account data.',
        });
      }
    });

    document.getElementById('creatorDeleteAccountBtn')?.addEventListener('click', async () => {
      if (!isLiveSession()) {
        await showPortalDialog({
          title: 'Live Server Required',
          message: 'Account deletion requires a connected PixoSpritz server.',
        });
        return;
      }
      const confirmed = await showPortalDialog({
        title: 'Delete Account Permanently',
        message:
          'This permanently deletes your profile, cloud saves, Memory Cards, and published listings. This cannot be undone.',
        mode: 'confirm',
        confirmLabel: 'Delete Forever',
      });
      if (!confirmed) return;
      try {
        await apiFetch('/auth/me', { method: 'DELETE' });
        saveSession(null);
        state.cloudCards = [];
        renderAll();
      } catch (err) {
        await showPortalDialog({
          title: 'Deletion Failed',
          message: err.message || 'Unable to delete account.',
        });
      }
    });
  }

  window.PixoSpritzPortal = {
    showPortalDialog,
    renderCreatorDashboard,
    wireCreatorPortalActions,
  };
})();
