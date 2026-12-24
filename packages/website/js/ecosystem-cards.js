/**
 * PixoSpritz Ecosystem Card Builders & Showcase Tier Helpers
 *
 * Loaded prior to `js/ecosystem.js`. Exposes pure HTML card rendering
 * helpers on `window.PixoSpritzEcosystemCards`.
 */
(function () {
  function safeLinkHref(rawHref) {
    const href = String(rawHref || '').trim();
    if (!href || /^(?:javascript|data|vbscript):/i.test(href)) return '#';
    return href;
  }

  function resolveShowcaseTier(item, ctx) {
    const meta = ctx?.state?.cartridgeMetaById?.get(item.id);
    if (item.showcaseTier === 'flagship' || item.showcaseTier === 'prototype') {
      return item.showcaseTier;
    }
    if (meta?.showcaseTier === 'flagship' || meta?.showcaseTier === 'prototype') {
      return meta.showcaseTier;
    }
    return item.featured ? 'flagship' : 'prototype';
  }

  function buildGameCard(item, ctx) {
    const siteApi = ctx?.site || window.PixoSpritzSite;
    const state = ctx?.state || {
      universes: [],
      cartridgeMetaById: new Map(),
      apiAvailable: false,
    };
    const { esc, formatPrice, consolePlayUrl, studioRemixUrl, resolveSitePath, worldArtworkUrl } =
      siteApi;
    const uni = state.universes.find(u => u.id === item.universeId);
    const meta = state.cartridgeMetaById.get(item.id);

    return `
      <article class="catalog-card ${item.featured ? 'catalog-card--featured' : ''}">
        <div class="catalog-card__cover">
          <img src="${esc(worldArtworkUrl(item))}" alt="${esc(item.title)} 2.5HD artwork" loading="lazy">
          <div class="catalog-card__cover-badges">
            <span class="badge ${item.featured ? 'badge--ember' : 'badge--teal'}">${esc(item.previewBadge || item.category)}</span>
            <span class="badge">${esc(formatPrice(item.priceCents))}</span>
          </div>
        </div>
        <div class="catalog-card__body">
          <div class="catalog-card__head">
            <h3 class="catalog-card__title"><a href="games/${encodeURIComponent(String(item.id || '').toLowerCase())}/" class="catalog-card__title-link">${esc(item.title)}</a></h3>
            <p class="catalog-card__byline">
              ${esc(item.creatorName)}${uni ? ` · ${esc(uni.name)}` : ''}${meta ? ` · ${meta.zones} zones` : ''}
            </p>
          </div>
          <p class="catalog-card__desc">${esc(item.description)}</p>
          <div class="tag-row">
            ${(item.tags || [])
              .slice(0, 3)
              .map(t => `<span class="tag">${esc(t)}</span>`)
              .join('')}
          </div>
          <div class="catalog-card__actions">
            ${
              item.pxzUrl || item.manifestUrl
                ? `<a class="btn btn-primary btn-sm" href="${esc(consolePlayUrl(item))}">
              Play in Console
            </a>
            <a class="btn btn-secondary btn-sm" href="${esc(studioRemixUrl(item))}">
              Remix in Studio
            </a>`
                : '<span class="badge">Local Preview Only</span>'
            }
            ${
              (item.priceCents > 0 || item.pricingMode === 'pwyw') && state.apiAvailable
                ? `<button type="button" class="btn btn-primary btn-sm" data-checkout-item="${esc(item.id)}">
              ${item.pricingMode === 'pwyw' ? 'Support / Buy' : `Buy ${esc(formatPrice(item.priceCents))}`}
            </button>`
                : ''
            }
            ${
              item.downloadPath
                ? `<a class="btn btn-ghost btn-sm" href="${esc(resolveSitePath(item.downloadPath))}" download>.pxz</a>`
                : ''
            }
          </div>
        </div>
      </article>`;
  }

  function buildAssetCard(item, ctx) {
    const siteApi = ctx?.site || window.PixoSpritzSite;
    const state = ctx?.state || { universes: [], apiAvailable: false };
    const { esc, formatPrice, resolveSitePath, studioPackImportUrl, packArtworkUrl } = siteApi;
    const uni = state.universes.find(u => u.id === item.universeId);
    const priceBadge =
      item.pricingMode === 'pwyw'
        ? `PWYW${item.suggestedPriceCents ? ` · Suggested ${formatPrice(item.suggestedPriceCents)}` : ''}`
        : formatPrice(item.priceCents);
    const canCheckout =
      state.apiAvailable && (item.pricingMode === 'pwyw' || Number(item.priceCents) > 0);

    return `
      <article class="catalog-card">
        <div class="catalog-card__cover">
          <img src="${esc(packArtworkUrl(item))}" alt="${esc(item.title)} pack preview" loading="lazy">
          <div class="catalog-card__cover-badges">
            <span class="badge badge--teal">${esc(item.category)}</span>
            <span class="badge badge--gold">${esc(priceBadge)}</span>
          </div>
        </div>
        <div class="catalog-card__body">
          <div class="catalog-card__head">
            <h3 class="catalog-card__title"><a href="store/${encodeURIComponent(String(item.id || '').toLowerCase())}/" class="catalog-card__title-link">${esc(item.title)}</a></h3>
            <p class="catalog-card__byline">
              ${esc(item.creatorName)} · <code>${esc(item.format || '.pxpack')}</code>${item.version ? ` · v${esc(item.version)}` : ''}${uni ? ` · ${esc(uni.name)}` : ''}
            </p>
          </div>
          <p class="catalog-card__desc">${esc(item.description)}</p>
          <div class="tag-row">
            ${(item.tags || [])
              .slice(0, 3)
              .map(t => `<span class="tag">${esc(t)}</span>`)
              .join('')}
          </div>
          <div class="catalog-card__actions">
            ${
              canCheckout
                ? `<button type="button" class="btn btn-primary btn-sm" data-checkout-item="${esc(item.id)}">${item.pricingMode === 'pwyw' ? 'Support / Claim' : `Buy ${esc(formatPrice(item.priceCents))}`}</button>`
                : ''
            }
            ${
              item.format === '.pxpack' && item.downloadPath
                ? `<a class="btn btn-teal btn-sm" href="${esc(studioPackImportUrl(item.downloadPath))}">
                    Import in Studio
                  </a>`
                : ''
            }
            ${
              (item.priceCents > 0 || item.pricingMode === 'pwyw') && state.apiAvailable
                ? `<button type="button" class="btn btn-primary btn-sm" data-checkout-item="${esc(item.id)}">
              ${item.pricingMode === 'pwyw' ? 'Support / Buy' : `Buy ${esc(formatPrice(item.priceCents))}`}
            </button>`
                : ''
            }
            ${
              item.downloadPath
                ? `<a class="btn btn-secondary btn-sm" href="${esc(resolveSitePath(item.downloadPath))}" download>
              Download ${esc(item.format || '.pxpack')}
            </a>`
                : ''
            }
          </div>
        </div>
      </article>`;
  }

  window.PixoSpritzEcosystemCards = {
    safeLinkHref,
    resolveShowcaseTier,
    buildGameCard,
    buildAssetCard,
  };
})();
