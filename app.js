/**
 * 埃及哈利利市集採購全書 — 互動應用程式控制器 (v3 Dual USD+EGP & Photo Guide)
 */

import * as DATA from './data.js';

import {
  convertToEgp,
  formatPrice,
  formatPriceRange,
  formatPriceParts,
  formatPriceRangeParts,
  getPayCurrencyMeta,
  calculateHaggleStrategyFromInput,
  decodeEasternArabic,
  encodeEasternArabic,
  filterAndSortItems,
  computeChecklistSummary,
  exportChecklistMarkdown,
  buildCounterOfferCard,
} from './logic.js';

const {
  DEFAULT_RATES,
  CATEGORIES,
  ITEMS,
  ZONES,
  HONEST_SHOPS,
  SCAMS,
  ARABIC_PHRASES,
  PRESET_PACKS,
} = DATA;

const USD_EGP_TIPS = Array.isArray(DATA.USD_EGP_TIPS) ? DATA.USD_EGP_TIPS : [];
const BONUS_FINDS = Array.isArray(DATA.BONUS_FINDS) ? DATA.BONUS_FINDS : [];
const MAP_LANDMARKS = Array.isArray(DATA.MAP_LANDMARKS) ? DATA.MAP_LANDMARKS : [];
const MAP_ROUTES = Array.isArray(DATA.MAP_ROUTES) ? DATA.MAP_ROUTES : [];
const FOOD_SPOTS = Array.isArray(DATA.FOOD_SPOTS) ? DATA.FOOD_SPOTS : [];
const LUXOR_GUIDE = DATA.LUXOR_GUIDE || null;

const STORAGE_KEY = 'khan_el_khalili_guide_v3';

// ==================== Application State ====================
const state = {
  theme: 'day', // 'day' (紙本晝) | 'night' (墨夜)
  heroCollapsed: false,
  activeTab: 'catalog',
  currency: 'DUAL', // 'DUAL' (EGP+USD 預設) | 'EGP' | 'USD' | 'TWD'
  rates: { ...DEFAULT_RATES },
  quickInputCurrency: 'EGP', // 'EGP' | 'USD'
  quickAskRaw: 1000,
  quickAskEgp: 1000,
  foodFilter: 'all', // 'all' | 'meal' | 'cafe' | 'dessert' | 'street'
  luxorCategory: 'all', // 'all' | 'alabaster' | 'spices' | 'textiles' | 'crafts' | 'local'
  catalog: {
    category: 'all',
    search: '',
    tierOnly: 'all',
    zoneId: 'all',
    sortBy: 'recommended',
    viewMode: 'cards', // 'cards' | 'table'
  },
  haggle: {
    itemId: '',
    inputCurrency: 'EGP', // 'EGP' | 'USD'
    rawAsk: 1200,
    askingPriceEgp: 1200,
    quantity: 1,
    zoneType: 'middle',
  },
  selectedZoneId: 'fixed',
  selectedLandmarkId: null,
  activeRouteId: 'bargain',
  mapLayers: { route: true, landmarks: true, zones: true },
  mapZoom: 1,
  decoderDigits: '١٥٠',
  decoderIsSample: true,
  budgetEgp: 5000,
  checklist: [],
  checkedQualityMap: {},
};

function loadState() {
  try {
    const rawV3 = localStorage.getItem(STORAGE_KEY);
    const saved = JSON.parse(
      rawV3 ||
      localStorage.getItem('khan_el_khalili_guide_v2') ||
      localStorage.getItem('khan_el_khalili_guide_v1') ||
      'null'
    );
    if (!saved || typeof saved !== 'object') return;
    if (['night', 'day'].includes(saved.theme)) state.theme = saved.theme;
    if (typeof saved.heroCollapsed === 'boolean') state.heroCollapsed = saved.heroCollapsed;
    // Only restore saved currency from v3+ so upgraded travelers default to DUAL (EGP+USD)
    if (rawV3 && ['DUAL', 'EGP', 'TWD', 'USD'].includes(saved.currency)) {
      state.currency = saved.currency;
    }
    if (['cards', 'table'].includes(saved.viewMode)) state.catalog.viewMode = saved.viewMode;
    if (saved.rates && saved.rates.EGP_PER_TWD > 0 && saved.rates.EGP_PER_USD > 0) {
      state.rates = { ...DEFAULT_RATES, ...saved.rates };
    }
    if (typeof saved.budgetEgp === 'number' && saved.budgetEgp >= 0) {
      state.budgetEgp = saved.budgetEgp;
    }
    if (Array.isArray(saved.checklist)) {
      state.checklist = saved.checklist;
    }
    if (saved.checkedQualityMap && typeof saved.checkedQualityMap === 'object') {
      state.checkedQualityMap = saved.checkedQualityMap;
    }
  } catch {
    // Ignore storage read errors
  }
}

function saveState() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        theme: state.theme,
        heroCollapsed: state.heroCollapsed,
        currency: state.currency,
        viewMode: state.catalog.viewMode,
        rates: state.rates,
        budgetEgp: state.budgetEgp,
        checklist: state.checklist,
        checkedQualityMap: state.checkedQualityMap,
      })
    );
  } catch {
    // Ignore quota errors
  }
}

// ==================== Helpers ====================
function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

let toastTimer = null;
function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2300);
}

function fmt(egp) {
  return formatPrice(egp, state.currency, state.rates);
}

function fmtRange(minEgp, maxEgp) {
  return formatPriceRange(minEgp, maxEgp, state.currency, state.rates);
}

function renderPartsHtml(parts) {
  return `<span class="price-stack"><span class="price-main">${escapeHtml(parts.primary)}</span>${
    parts.secondary ? `<span class="price-sub">${escapeHtml(parts.secondary)}</span>` : ''
  }</span>`;
}

function fmtStack(egp) {
  return renderPartsHtml(formatPriceParts(egp, state.currency, state.rates));
}

function fmtRangeStack(minEgp, maxEgp) {
  return renderPartsHtml(formatPriceRangeParts(minEgp, maxEgp, state.currency, state.rates));
}

function getItemImage(item) {
  return item?.image || `assets/items/${item.id}.jpg`;
}

function isInChecklist(itemId) {
  return state.checklist.some((entry) => entry.itemId === itemId);
}

function addCatalogItemToChecklist(itemId, qty = 1, actualPaidEgp = '') {
  const existing = state.checklist.find((e) => e.itemId === itemId);
  if (existing) {
    existing.qty += qty;
    if (actualPaidEgp !== '') {
      existing.purchased = true;
      existing.actualPaidEgp = Number(actualPaidEgp);
    }
  } else {
    state.checklist.push({
      uid: `it_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      itemId,
      qty,
      purchased: actualPaidEgp !== '',
      actualPaidEgp: actualPaidEgp !== '' ? Number(actualPaidEgp) : '',
    });
  }
  saveState();
  updateChecklistBadge();
  renderCatalogGrid();
  renderChecklistPanel();
}

function updateChecklistBadge() {
  const count = state.checklist.length;
  const topBadge = document.getElementById('checklist-count-badge');
  if (topBadge) topBadge.textContent = String(count);

  const dockBadge = document.getElementById('dock-checklist-badge');
  if (dockBadge) {
    dockBadge.textContent = String(count);
    dockBadge.style.display = count > 0 ? 'grid' : 'none';
  }
}

// ==================== Dual Editorial Theme (紙本晝 / 墨夜) ====================
function applyTheme(theme) {
  state.theme = theme === 'night' ? 'night' : 'day';
  document.documentElement.setAttribute('data-theme', state.theme);

  const icon = document.getElementById('theme-toggle-icon');
  const label = document.getElementById('theme-toggle-label');
  const metaTheme = document.getElementById('meta-theme-color');

  if (state.theme === 'night') {
    if (icon) {
      icon.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;
    }
    if (label) label.textContent = '墨夜';
    if (metaTheme) metaTheme.setAttribute('content', '#161412');
  } else {
    if (icon) {
      icon.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="4"/><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="4.22" y1="4.22" x2="6.34" y2="6.34"/><line x1="17.66" y1="17.66" x2="19.78" y2="19.78"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/><line x1="4.22" y1="19.78" x2="6.34" y2="17.66"/><line x1="17.66" y1="6.34" x2="19.78" y2="4.22"/></svg>`;
    }
    if (label) label.textContent = '紙本';
    if (metaTheme) metaTheme.setAttribute('content', '#F6F2EA');
  }
  renderBazaarMap();
}

function applyHeroCollapsed(collapsed) {
  state.heroCollapsed = Boolean(collapsed);
  const hero = document.getElementById('hero-section');
  const btn = document.getElementById('hero-collapse-toggle');
  const text = document.getElementById('hero-toggle-text');
  if (hero) hero.classList.toggle('is-collapsed', state.heroCollapsed);
  if (btn) btn.setAttribute('aria-expanded', String(!state.heroCollapsed));
  if (text) {
    text.textContent = state.heroCollapsed ? '展開摘要' : '收合摘要';
  }
}

// ==================== ⚡ Instant Street Command Bar ====================
function initStreetCommandBar() {
  const quickInput = document.getElementById('quick-ask-input');
  const sqCurButtons = document.querySelectorAll('[data-sq-cur]');

  if (quickInput) {
    quickInput.value = state.quickAskRaw;
    quickInput.addEventListener('input', () => {
      state.quickAskRaw = Math.max(0, Number(quickInput.value) || 0);
      state.quickAskEgp = Math.round(
        convertToEgp(state.quickAskRaw, state.quickInputCurrency, state.rates)
      );
      renderStreetCommandBar();
    });
  }

  sqCurButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextCur = btn.dataset.sqCur === 'USD' ? 'USD' : 'EGP';
      if (nextCur === state.quickInputCurrency) return;
      if (nextCur === 'USD') {
        const usdVal = state.quickAskEgp / state.rates.EGP_PER_USD;
        state.quickAskRaw = usdVal >= 1 ? Math.round(usdVal * 10) / 10 : Math.round(usdVal * 100) / 100;
      } else {
        state.quickAskRaw = Math.round(convertToEgp(state.quickAskRaw, 'USD', state.rates));
      }
      state.quickInputCurrency = nextCur;
      state.quickAskEgp = Math.round(
        convertToEgp(state.quickAskRaw, state.quickInputCurrency, state.rates)
      );
      if (quickInput) quickInput.value = state.quickAskRaw;
      sqCurButtons.forEach((b) => b.classList.toggle('active', b.dataset.sqCur === nextCur));
      renderStreetCommandBar();
    });
  });

  document.getElementById('sq-flash-offer-btn')?.addEventListener('click', () => {
    const res = calculateHaggleStrategyFromInput({
      askingPrice: state.quickAskRaw,
      inputCurrency: state.quickInputCurrency,
      zoneType: 'middle',
      quantity: 1,
      rates: state.rates,
    });
    if (!res.valid) {
      showToast('請先輸入老闆喊價 (EGP 或 USD)');
      quickInput?.focus();
      return;
    }
    const card = buildCounterOfferCard(res.openingCounter, state.rates);
    openVendorCard({
      badge: 'COUNTER-OFFER · 亮出首輪反擊價',
      arabic: card.arabic,
      bigEgp: `${card.amountEgp.toLocaleString('en-US')} EGP`,
      usdSub: `≈ ${card.usdEquivalent} USD`,
      egpWarn: 'EGP ONLY · NOT USD（付埃鎊防匯差）',
      chinese: card.chinese,
      phonetic: `${card.phonetic}（${card.fxSummary}）`,
      roman: card.roman,
    });
  });

  document.getElementById('sq-panic-egp')?.addEventListener('click', () => {
    const p = ARABIC_PHRASES.find((x) => x.id === 'egp-not-usd');
    if (p) {
      openVendorCard({
        badge: '防坑必亮 · EGP ONLY',
        arabic: p.arabic,
        bigEgp: 'EGP ONLY · NOT USD',
        chinese: p.chinese,
        phonetic: p.phonetic,
        roman: p.roman,
      });
    }
  });

  document.getElementById('sq-panic-no')?.addEventListener('click', () => {
    const p = ARABIC_PHRASES.find((x) => x.id === 'no-thanks');
    if (p) {
      openVendorCard({
        badge: '禮貌快閃 · KEEP WALKING',
        arabic: p.arabic,
        chinese: p.chinese,
        phonetic: p.phonetic,
        roman: p.roman,
      });
    }
  });

  document.getElementById('sq-toggle-digits')?.addEventListener('click', () => {
    const strip = document.getElementById('arabic-mini-strip');
    strip?.classList.toggle('open');
  });

  document.getElementById('sq-open-full-decoder')?.addEventListener('click', () => {
    switchTab('arabic', { scrollToMain: true });
  });

  renderStreetCommandBar();
}

function renderStreetCommandBar() {
  const openEl = document.getElementById('sq-open');
  const dealEl = document.getElementById('sq-deal');
  const stopEl = document.getElementById('sq-stop');
  const fxHintEl = document.getElementById('quick-ask-fx-hint');
  if (!openEl || !dealEl || !stopEl) return;

  // Re-sync EGP if rates were updated in settings modal
  state.quickAskEgp = Math.round(
    convertToEgp(state.quickAskRaw, state.quickInputCurrency, state.rates)
  );

  const res = calculateHaggleStrategyFromInput({
    askingPrice: state.quickAskRaw,
    inputCurrency: state.quickInputCurrency,
    zoneType: 'middle',
    quantity: 1,
    rates: state.rates,
  });

  if (!res.valid) {
    openEl.textContent = '—';
    dealEl.textContent = '—';
    stopEl.textContent = '—';
    if (fxHintEl) {
      fxHintEl.textContent = '';
      fxHintEl.classList.remove('is-usd-warn');
    }
    return;
  }

  openEl.innerHTML = fmtStack(res.openingCounter);
  dealEl.innerHTML = fmtRangeStack(res.targetMin, res.targetMax);
  stopEl.innerHTML = fmtStack(res.walkAway);

  if (fxHintEl) {
    if (state.quickInputCurrency === 'USD') {
      fxHintEl.classList.add('is-usd-warn');
      fxHintEl.innerHTML = `≈ ${res.convertedAskEgp.toLocaleString('en-US')} EGP`;
    } else {
      fxHintEl.classList.remove('is-usd-warn');
      fxHintEl.innerHTML = `≈ ${escapeHtml(formatPrice(res.convertedAskEgp, 'USD', state.rates))}`;
    }
  }
}

// ==================== Navigation & Currency ====================
function switchTab(tabId, { scrollToMain = false, scrollBehavior = 'smooth' } = {}) {
  const validTabs = ['catalog', 'haggle', 'map', 'luxor', 'arabic', 'checklist'];
  if (!validTabs.includes(tabId)) return;
  state.activeTab = tabId;

  document.querySelectorAll('.nav-tab').forEach((btn) => {
    const isActive = btn.dataset.tab === tabId;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  document.querySelectorAll('.dock-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabId);
  });

  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `panel-${tabId}`);
  });

  if (history.replaceState) {
    history.replaceState(null, '', `#${tabId}`);
  }

  if (scrollToMain) {
    const scrollNow = () => {
      const main = document.querySelector('.main-content');
      if (main) {
        const top = main.getBoundingClientRect().top + window.scrollY - 82;
        window.scrollTo({ top: Math.max(0, top), behavior: scrollBehavior });
      }
    };
    if (scrollBehavior === 'auto') {
      requestAnimationFrame(() => requestAnimationFrame(scrollNow));
    } else {
      scrollNow();
    }
  }
}

function setCurrency(currency) {
  state.currency = currency;
  saveState();
  document.querySelectorAll('.currency-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.currency === currency);
  });
  renderAllDynamicViews();
}

function updateRateBadge() {
  const badge = document.getElementById('rate-badge-text');
  if (badge) {
    const usdRate = Number(state.rates.EGP_PER_USD) || DEFAULT_RATES.EGP_PER_USD;
    badge.textContent = `$1:${usdRate % 1 === 0 ? usdRate.toFixed(0) : usdRate.toFixed(1)}`;
  }
}

function renderAllDynamicViews() {
  updateRateBadge();
  renderStreetCommandBar();
  renderCatalogGrid();
  renderBonusFinds();
  renderHaggleOutput();
  renderHonestShopsAndScams();
  renderLuxorPanel();
  renderDecoderOutput();
  renderChecklistPanel();
}

// ==================== Panel 1: Catalog (Cards + Ultra-Fast Table) ====================
function renderCategoryStrip() {
  const container = document.getElementById('category-strip');
  if (!container) return;

  container.innerHTML = CATEGORIES.map((cat) => {
    const count =
      cat.id === 'all' ? ITEMS.length : ITEMS.filter((i) => i.category === cat.id).length;
    const active = state.catalog.category === cat.id ? 'active' : '';
    return `<button type="button" class="cat-pill ${active}" data-cat="${cat.id}">${escapeHtml(cat.label)} (${count})</button>`;
  }).join('');

  container.querySelectorAll('.cat-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.catalog.category = btn.dataset.cat;
      state.catalog.zoneId = 'all';
      renderCategoryStrip();
      renderCatalogGrid();
    });
  });
}

function renderCatalogGrid() {
  const grid = document.getElementById('catalog-grid');
  const countEl = document.getElementById('catalog-result-count');
  if (!grid) return;

  const list = filterAndSortItems(ITEMS, state.catalog);
  if (countEl) {
    const activeZone =
      state.catalog.zoneId && state.catalog.zoneId !== 'all'
        ? ZONES.find((z) => z.id === state.catalog.zoneId)
        : null;
    countEl.textContent = activeZone
      ? `顯示 ${list.length} / ${ITEMS.length} 項商品 · ${activeZone.code} ${activeZone.name}`
      : `顯示 ${list.length} / ${ITEMS.length} 項商品`;
  }

  if (!list.length) {
    grid.className = 'item-grid';
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p style="margin: 0 0 10px; font-weight: 600;">找不到符合條件的商品</p>
        <button type="button" class="btn btn-secondary btn-sm" id="reset-catalog-filters">重設所有篩選條件</button>
      </div>`;
    document.getElementById('reset-catalog-filters')?.addEventListener('click', () => {
      state.catalog = { ...state.catalog, category: 'all', search: '', tierOnly: 'all', zoneId: 'all', sortBy: 'recommended' };
      document.getElementById('catalog-search').value = '';
      document.getElementById('catalog-sort').value = 'recommended';
      document.querySelectorAll('.quick-filters .chip').forEach((c) => {
        c.classList.toggle('active', c.dataset.tier === 'all');
      });
      renderCategoryStrip();
      renderCatalogGrid();
    });
    return;
  }

  // ⚡ Compact Ultra-Fast Price Table View
  if (state.catalog.viewMode === 'table') {
    grid.className = 'price-table-wrap';
    grid.innerHTML = `
      <table class="price-table">
        <thead>
          <tr>
            <th>品項（點擊看真假檢驗）</th>
            <th>等級</th>
            <th>理想成交價</th>
            <th>常見開價</th>
            <th style="text-align: right;">動作</th>
          </tr>
        </thead>
        <tbody>
          ${list
            .map((item) => {
              const inList = isInChecklist(item.id);
              const isAvoid = item.tier === 'AVOID';
              const payMeta = getPayCurrencyMeta(item.bestPayCurrency);
              const imgSrc = getItemImage(item);
              return `
                <tr class="${isAvoid ? 'is-avoid-row' : ''}">
                  <td>
                    <button type="button" class="tbl-item-cell js-open-detail" data-id="${item.id}">
                      <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(item.name)}" loading="lazy" class="tbl-thumb" width="48" height="36" />
                      <span class="tbl-item-text">
                        <span class="tbl-name">${escapeHtml(item.name)}</span>
                        <span class="tbl-sub">
                          ${escapeHtml(item.unit)}
                          ${!isAvoid ? ` · <span class="tbl-pay-tag ${payMeta.badgeClass}">${escapeHtml(payMeta.shortLabel)}</span>` : ''}
                        </span>
                      </span>
                    </button>
                  </td>
                  <td><span class="tier-badge tier-${item.tier}">${escapeHtml(item.tierLabel)}</span></td>
                  <td class="mono price-fair" style="white-space: nowrap;">${fmtRangeStack(item.fairMinEgp, item.fairMaxEgp)}</td>
                  <td class="mono price-ask" style="white-space: nowrap;">${fmtStack(item.touristAskEgp)}</td>
                  <td style="text-align: right; white-space: nowrap;">
                    <button type="button" class="btn btn-ghost btn-sm js-open-detail" data-id="${item.id}">驗貨</button>
                    ${
                      !isAvoid
                        ? `<button type="button" class="btn ${inList ? 'btn-olive' : 'btn-primary'} btn-sm js-toggle-list" data-id="${item.id}">${inList ? '✓' : '＋'}</button>`
                        : ''
                    }
                  </td>
                </tr>`;
            })
            .join('')}
        </tbody>
      </table>`;
  } else {
    // Rich Bazaar Card View with 4:3 Dedicated Photos + Payment Badge + Dual EGP/USD
    grid.className = 'item-grid';
    grid.innerHTML = list
      .map((item) => {
        const inList = isInChecklist(item.id);
        const isAvoid = item.tier === 'AVOID';
        const payMeta = getPayCurrencyMeta(item.bestPayCurrency);
        const imgSrc = getItemImage(item);
        const maxBar = Math.max(item.touristAskEgp, item.fairMaxEgp, 1);
        const leftPct = Math.min(92, Math.round((item.fairMinEgp / maxBar) * 100));
        const widthPct = Math.max(
          8,
          Math.min(100 - leftPct, Math.round(((item.fairMaxEgp - item.fairMinEgp) / maxBar) * 100))
        );
        const savePct =
          item.touristAskEgp > 0
            ? Math.round(((item.touristAskEgp - item.fairMaxEgp) / item.touristAskEgp) * 100)
            : 0;
        const easternHint = !isAvoid
          ? `${encodeEasternArabic(item.fairMinEgp)}\u200E–\u200E${encodeEasternArabic(item.fairMaxEgp)}`
          : '';

        return `
          <article class="item-card ${isAvoid ? 'is-avoid' : ''}" data-item-id="${item.id}">
            <div class="item-card-media js-open-detail" data-id="${item.id}" role="button" tabindex="0" aria-label="查看 ${escapeHtml(item.name)} 實拍與真假檢驗" style="cursor: pointer;">
              <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(item.name)}" loading="lazy" class="item-card-img" />
              <span class="tier-badge tier-${item.tier} item-media-tier">${escapeHtml(item.tierLabel)}</span>
              ${
                isAvoid
                  ? `<span class="pay-badge pay-avoid">勿購避雷</span>`
                  : `<span class="pay-badge ${payMeta.badgeClass}">${escapeHtml(payMeta.shortLabel)}</span>`
              }
            </div>

            <div class="item-card-body">
              <div class="item-card-head">
                <div style="min-width: 0;">
                  <h3 class="item-title">${escapeHtml(item.name)}</h3>
                  <p class="item-subtitle">
                    <span>${escapeHtml(item.enName)}</span>
                    <span class="arabic-text">${escapeHtml(item.arabic)}</span>
                  </p>
                </div>
              </div>

              <div class="price-ledger">
                <div class="price-ledger-row">
                  <div class="price-col">
                    <span class="price-col-label">${isAvoid ? '建議花費' : '地板神價'}</span>
                    <span class="price-col-val price-floor">${isAvoid ? '0' : fmtStack(item.floorEgp)}</span>
                  </div>
                  <div class="price-col">
                    <span class="price-col-label">${isAvoid ? '擺飾上限' : '理想成交'}</span>
                    <span class="price-col-val price-fair">${fmtRangeStack(item.fairMinEgp, item.fairMaxEgp)}</span>
                  </div>
                  <div class="price-col">
                    <span class="price-col-label">常見開價</span>
                    <span class="price-col-val price-ask">${fmtStack(item.touristAskEgp)}</span>
                  </div>
                </div>
                ${
                  !isAvoid
                    ? `<div class="price-bar-track" aria-hidden="true">
                         <div class="price-bar-sweet" style="left: ${leftPct}%; width: ${widthPct}%;"></div>
                       </div>`
                    : ''
                }
                <p class="price-unit-note">
                  <span>${escapeHtml(item.unit)}</span>
                  ${
                    !isAvoid
                      ? `<span class="mono" style="color: var(--accent-olive); font-weight: 700;">
                           <span dir="ltr" style="font-family: var(--font-arabic); unicode-bidi: isolate; color: var(--ink-muted); font-weight: 400; margin-right: 6px; font-size: 13px;">${easternHint}</span>
                           ${savePct > 15 ? `省 ~${savePct}%` : ''}
                         </span>`
                      : ''
                  }
                </p>
              </div>

              <p class="item-preview-check"><strong>驗真：</strong>${escapeHtml(item.qualityChecks[0])}</p>

              <div class="item-tags">
                ${item.tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}
              </div>

              <div class="item-card-actions">
                <button type="button" class="btn btn-secondary btn-sm js-open-detail" data-id="${item.id}">
                  真假檢驗與細節
                </button>
                ${
                  isAvoid
                    ? `<button type="button" class="btn btn-danger-ghost btn-sm js-open-detail" data-id="${item.id}">避雷</button>`
                    : `<button type="button" class="btn ${inList ? 'btn-olive' : 'btn-primary'} btn-sm js-toggle-list" data-id="${item.id}">
                         ${inList ? '已加入' : '＋清單'}
                       </button>`
                }
              </div>
            </div>
          </article>`;
      })
      .join('');
  }

  grid.querySelectorAll('.js-open-detail').forEach((btn) => {
    btn.addEventListener('click', () => openItemModal(btn.dataset.id));
    if (btn.getAttribute('role') === 'button') {
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openItemModal(btn.dataset.id);
        }
      });
    }
  });

  grid.querySelectorAll('.js-toggle-list').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = ITEMS.find((i) => i.id === btn.dataset.id);
      addCatalogItemToChecklist(btn.dataset.id, 1);
      showToast(`已加入「${item?.name || '商品'}」到我的清單`);
    });
  });
}

// Bonus Finds (行家加碼順路買) — rendered cleanly without extra image dependencies
function renderBonusFinds() {
  const section = document.getElementById('bonus-finds-section');
  if (!section) return;
  if (!BONUS_FINDS.length) {
    section.hidden = true;
    section.innerHTML = '';
    return;
  }

  section.hidden = false;
  section.innerHTML = `
    <div class="bonus-head">
      <h3>✦ 行家加碼順路買</h3>
      <p>不在 30 項主圖鑑內、但現場遇到非常值得順手帶回的開羅好物</p>
    </div>
    <div class="bonus-grid">
      ${BONUS_FINDS.map((b) => {
        if (typeof b === 'string') {
          return `<article class="bonus-card"><p>${escapeHtml(b)}</p></article>`;
        }
        const title = b.name || b.title || '加碼好物';
        const enName = b.enName || '';
        const payMeta = b.bestPayCurrency ? getPayCurrencyMeta(b.bestPayCurrency) : null;
        const priceEgp = b.priceRangeEgp || b.priceRange || b.price || '';
        const priceUsd = b.priceRangeUsd || '';
        const spot = b.bestSpot || b.location || '';
        const note = b.tip || b.note || b.why || b.description || '';
        return `
          <article class="bonus-card">
            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 6px;">
              <h4>${escapeHtml(title)}</h4>
              ${payMeta ? `<span class="tbl-pay-tag ${payMeta.badgeClass}">${escapeHtml(payMeta.shortLabel)}</span>` : ''}
            </div>
            ${enName ? `<p style="font-size: 11px; color: var(--ink-muted); margin-top: -2px;">${escapeHtml(enName)}</p>` : ''}
            ${priceEgp || priceUsd ? `<div class="bonus-card-price">${escapeHtml(priceEgp)}${priceUsd ? ` <span style="opacity: 0.8; font-weight: 500;">(${priceUsd.trim().startsWith('≈') ? '' : '≈ '}${escapeHtml(priceUsd)})</span>` : ''}</div>` : ''}
            ${spot ? `<p style="color: var(--ink-muted);">📍 ${escapeHtml(spot)}</p>` : ''}
            ${note ? `<p>${escapeHtml(note)}</p>` : ''}
          </article>`;
      }).join('')}
    </div>
  `;
}

// Item Quality Inspection Modal
function openItemModal(itemId) {
  const item = ITEMS.find((i) => i.id === itemId);
  if (!item) return;
  const modal = document.getElementById('item-modal');
  const content = document.getElementById('item-modal-content');
  const zone = ZONES.find((z) => z.id === item.zoneId);
  const isAvoid = item.tier === 'AVOID';
  const payMeta = getPayCurrencyMeta(item.bestPayCurrency);
  const imgSrc = getItemImage(item);
  const payTipText = item.payTip || payMeta.defaultTip;
  const calloutClass =
    payMeta.code === 'EGP_STRICT'
      ? 'is-egp-strict'
      : payMeta.code === 'EGP'
        ? 'is-egp'
        : '';

  content.innerHTML = `
    <div class="modal-header">
      <div style="min-width: 0;">
        <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin-bottom: 6px;">
          <span class="tier-badge tier-${item.tier}">${escapeHtml(item.tierLabel)}</span>
          ${zone ? `<span class="tag">${escapeHtml(zone.code)} · ${escapeHtml(zone.name)}</span>` : ''}
        </div>
        <h3 id="item-modal-title" style="margin: 0; font-family: var(--font-display); font-size: 20px;">${escapeHtml(item.name)}</h3>
        <p style="margin: 4px 0 0; font-size: 13px; color: var(--ink-muted);">
          ${escapeHtml(item.enName)} · <span class="arabic-text" style="font-size: 16px; color: var(--accent-nile);">${escapeHtml(item.arabic)}</span>
        </p>
      </div>
      <button type="button" class="modal-close" id="close-item-modal" aria-label="關閉">×</button>
    </div>

    <div class="modal-photo-wrap">
      <img src="${escapeHtml(imgSrc)}" alt="${escapeHtml(item.name)}" class="modal-photo-img" />
      ${isAvoid ? `<span class="pay-badge pay-avoid">建議勿購</span>` : ''}
    </div>

    <div class="price-ledger" style="margin-bottom: 14px;">
      <div class="price-ledger-row">
        <div class="price-col">
          <span class="price-col-label">地板神價</span>
          <span class="price-col-val price-floor">${isAvoid ? '不建議買' : fmtStack(item.floorEgp)}</span>
        </div>
        <div class="price-col">
          <span class="price-col-label">理想成交</span>
          <span class="price-col-val price-fair">${fmtRangeStack(item.fairMinEgp, item.fairMaxEgp)}</span>
        </div>
        <div class="price-col">
          <span class="price-col-label">常見開價</span>
          <span class="price-col-val price-ask">${fmtStack(item.touristAskEgp)}</span>
        </div>
      </div>
      <p class="price-unit-note">
        <span>單位：${escapeHtml(item.unit)}</span>
        <span class="mono">約 ${escapeHtml(formatPriceRange(item.fairMinEgp, item.fairMaxEgp, 'TWD', state.rates))}</span>
      </p>
    </div>

    ${
      !isAvoid
        ? `<div class="modal-pay-callout ${calloutClass}">
             <div class="modal-pay-callout-head">
               <span>美金 vs 埃鎊付款建議</span>
               <span class="pay-badge ${payMeta.badgeClass}">${escapeHtml(payMeta.label)}</span>
             </div>
             <p>${escapeHtml(payTipText)}</p>
           </div>`
        : ''
    }

    <div class="modal-section">
      <h4>現場真假 ＆ 品質檢驗勾選表（買前逐項打勾！）</h4>
      <ul class="verify-checklist">
        ${item.qualityChecks
          .map((check, idx) => {
            const key = `${item.id}-${idx}`;
            const checked = state.checkedQualityMap[key] ? 'checked' : '';
            return `
              <li>
                <label>
                  <input type="checkbox" class="js-quality-cb" data-qkey="${key}" ${checked} />
                  <span>${escapeHtml(check)}</span>
                </label>
              </li>`;
          })
          .join('')}
      </ul>
    </div>

    <div class="modal-section">
      <h4>最佳購買巷弄與推薦店家</h4>
      <p style="margin: 0; font-size: 13.5px; color: var(--ink-secondary);">${escapeHtml(item.bestSpot)}</p>
    </div>

    <div class="modal-section">
      <h4>殺價話術與策略</h4>
      <p style="margin: 0; font-size: 13.5px; color: var(--ink-secondary);">${escapeHtml(item.haggleTip)}</p>
    </div>

    <div class="modal-section">
      <h4>打包托運 ＆ 海關提醒</h4>
      <p style="margin: 0; font-size: 13.5px; color: var(--ink-secondary);">${escapeHtml(item.packingTip)}</p>
    </div>

    <div style="display: flex; flex-wrap: wrap; gap: 9px; padding-top: 13px; border-top: 1px solid var(--border-hairline);">
      ${
        !isAvoid
          ? `<button type="button" class="btn btn-brass" id="modal-send-haggle">帶去殺價計算機</button>
             <button type="button" class="btn btn-primary" id="modal-add-list">＋ 加入我的清單</button>
             <button type="button" class="btn btn-secondary btn-sm" id="modal-flash-target">亮出目標價給老闆</button>`
          : ''
      }
      <button type="button" class="btn btn-ghost btn-sm" id="modal-show-arabic">放大阿語品名</button>
    </div>
  `;

  modal.classList.add('open');

  document.getElementById('close-item-modal').addEventListener('click', closeItemModal);
  content.querySelectorAll('.js-quality-cb').forEach((cb) => {
    cb.addEventListener('change', () => {
      state.checkedQualityMap[cb.dataset.qkey] = cb.checked;
      saveState();
    });
  });

  document.getElementById('modal-send-haggle')?.addEventListener('click', () => {
    state.haggle.itemId = item.id;
    state.haggle.inputCurrency = 'EGP';
    state.haggle.rawAsk = item.touristAskEgp;
    state.haggle.askingPriceEgp = item.touristAskEgp;
    state.haggle.quantity = 1;
    state.haggle.zoneType = item.zoneId === 'gold' ? 'gold' : item.zoneId === 'alazhar' ? 'deep' : 'middle';
    syncHaggleInputsFromState();
    closeItemModal();
    switchTab('haggle', { scrollToMain: true });
    showToast(`已載入「${item.name}」行情至殺價計算機`);
  });

  document.getElementById('modal-add-list')?.addEventListener('click', () => {
    addCatalogItemToChecklist(item.id, 1);
    showToast(`已加入「${item.name}」`);
  });

  document.getElementById('modal-flash-target')?.addEventListener('click', () => {
    const card = buildCounterOfferCard(item.fairMinEgp, state.rates);
    closeItemModal();
    openVendorCard({
      badge: `TARGET OFFER · ${item.name}`,
      arabic: card.arabic,
      bigEgp: `${card.amountEgp.toLocaleString('en-US')} EGP`,
      usdSub: `≈ ${card.usdEquivalent} USD`,
      egpWarn: 'EGP ONLY · NOT USD（付埃鎊防匯差）',
      chinese: card.chinese,
      phonetic: `${card.phonetic}（${card.fxSummary}）`,
      roman: card.roman,
    });
  });

  document.getElementById('modal-show-arabic').addEventListener('click', () => {
    closeItemModal();
    openVendorCard({
      badge: 'ITEM NAME · 詢問此品項',
      arabic: item.arabic,
      chinese: item.name,
      phonetic: item.enName,
    });
  });
}

function closeItemModal() {
  document.getElementById('item-modal')?.classList.remove('open');
}

// ==================== Panel 2: Live Haggling Calculator ====================
function renderHaggleQuickAskButtons() {
  const row = document.getElementById('haggle-quick-ask-row');
  if (!row) return;
  const presets =
    state.haggle.inputCurrency === 'USD'
      ? [5, 10, 20, 35, 50, 100]
      : [200, 500, 800, 1200, 2000, 3500];

  row.innerHTML = presets
    .map(
      (n) =>
        `<button type="button" class="quick-num-btn" data-ask="${n}">${
          state.haggle.inputCurrency === 'USD' ? `$${n}` : n.toLocaleString('en-US')
        }</button>`
    )
    .join('');

  row.querySelectorAll('.quick-num-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.haggle.rawAsk = Number(btn.dataset.ask);
      state.haggle.askingPriceEgp = Math.round(
        convertToEgp(state.haggle.rawAsk, state.haggle.inputCurrency, state.rates)
      );
      const askInput = document.getElementById('haggle-ask-input');
      if (askInput) askInput.value = state.haggle.rawAsk;
      renderHaggleOutput();
    });
  });
}

function initHagglePanel() {
  const select = document.getElementById('haggle-item-select');
  if (select) {
    select.innerHTML =
      `<option value="">— 通用計算（不限定特定商品）—</option>` +
      ITEMS.map(
        (i) =>
          `<option value="${i.id}">${escapeHtml(i.name)}（行情 ${i.fairMinEgp}–${i.fairMaxEgp} EGP / ${escapeHtml(formatPriceRange(i.fairMinEgp, i.fairMaxEgp, 'USD', state.rates))}）</option>`
      ).join('');

    select.addEventListener('change', () => {
      state.haggle.itemId = select.value;
      const found = ITEMS.find((i) => i.id === select.value);
      if (found && found.touristAskEgp > 0) {
        state.haggle.askingPriceEgp = found.touristAskEgp;
        state.haggle.rawAsk =
          state.haggle.inputCurrency === 'USD'
            ? Math.round((found.touristAskEgp / state.rates.EGP_PER_USD) * 10) / 10
            : found.touristAskEgp;
        const askInput = document.getElementById('haggle-ask-input');
        if (askInput) askInput.value = state.haggle.rawAsk;
      }
      renderHaggleOutput();
    });
  }

  const askInput = document.getElementById('haggle-ask-input');
  if (askInput) {
    askInput.addEventListener('input', () => {
      state.haggle.rawAsk = Math.max(0, Number(askInput.value) || 0);
      state.haggle.askingPriceEgp = Math.round(
        convertToEgp(state.haggle.rawAsk, state.haggle.inputCurrency, state.rates)
      );
      renderHaggleOutput();
    });
  }

  const curButtons = document.querySelectorAll('[data-haggle-cur]');
  curButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextCur = btn.dataset.haggleCur === 'USD' ? 'USD' : 'EGP';
      if (nextCur === state.haggle.inputCurrency) return;
      if (nextCur === 'USD') {
        const usdVal = state.haggle.askingPriceEgp / state.rates.EGP_PER_USD;
        state.haggle.rawAsk = usdVal >= 1 ? Math.round(usdVal * 10) / 10 : Math.round(usdVal * 100) / 100;
      } else {
        state.haggle.rawAsk = Math.round(convertToEgp(state.haggle.rawAsk, 'USD', state.rates));
      }
      state.haggle.inputCurrency = nextCur;
      state.haggle.askingPriceEgp = Math.round(
        convertToEgp(state.haggle.rawAsk, state.haggle.inputCurrency, state.rates)
      );
      syncHaggleInputsFromState();
    });
  });

  renderHaggleQuickAskButtons();

  const qtyInput = document.getElementById('haggle-qty-input');
  if (qtyInput) {
    qtyInput.addEventListener('input', () => {
      state.haggle.quantity = Math.max(1, Math.floor(Number(qtyInput.value) || 1));
      renderHaggleOutput();
    });
  }

  document.querySelectorAll('#haggle-zone-grid .zone-radio-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.haggle.zoneType = btn.dataset.zone;
      document.querySelectorAll('#haggle-zone-grid .zone-radio-btn').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      renderHaggleOutput();
    });
  });
}

function syncHaggleInputsFromState() {
  const select = document.getElementById('haggle-item-select');
  const askInput = document.getElementById('haggle-ask-input');
  const qtyInput = document.getElementById('haggle-qty-input');
  const unitLabel = document.getElementById('haggle-ask-unit-label');

  if (select) select.value = state.haggle.itemId;
  if (askInput) askInput.value = state.haggle.rawAsk;
  if (qtyInput) qtyInput.value = state.haggle.quantity;
  if (unitLabel) {
    unitLabel.textContent = state.haggle.inputCurrency === 'USD' ? 'USD 美金' : 'EGP 埃及鎊';
  }
  document.querySelectorAll('[data-haggle-cur]').forEach((b) => {
    b.classList.toggle('active', b.dataset.haggleCur === state.haggle.inputCurrency);
  });
  document.querySelectorAll('#haggle-zone-grid .zone-radio-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.zone === state.haggle.zoneType);
  });
  renderHaggleQuickAskButtons();
  renderHaggleOutput();
}

function renderHaggleOutput() {
  const container = document.getElementById('haggle-result-container');
  const fxHint = document.getElementById('haggle-ask-fx');
  const unitLabel = document.getElementById('haggle-ask-unit-label');
  if (!container) return;

  if (unitLabel) {
    unitLabel.textContent = state.haggle.inputCurrency === 'USD' ? 'USD 美金' : 'EGP 埃及鎊';
  }

  state.haggle.askingPriceEgp = Math.round(
    convertToEgp(state.haggle.rawAsk, state.haggle.inputCurrency, state.rates)
  );
  const askEgp = state.haggle.askingPriceEgp;
  if (fxHint) {
    fxHint.textContent =
      state.haggle.inputCurrency === 'USD'
        ? `真實換算 ≈ ${askEgp.toLocaleString('en-US')} EGP · ${formatPrice(askEgp, 'TWD', state.rates)}`
        : `≈ ${formatPrice(askEgp, 'USD', state.rates)} USD · ${formatPrice(askEgp, 'TWD', state.rates)}`;
  }

  const refItem = ITEMS.find((i) => i.id === state.haggle.itemId) || null;
  const result = calculateHaggleStrategyFromInput({
    askingPrice: state.haggle.rawAsk,
    inputCurrency: state.haggle.inputCurrency,
    zoneType: state.haggle.zoneType,
    quantity: state.haggle.quantity,
    referenceItem: refItem,
    rates: state.rates,
  });

  if (!result.valid) {
    container.innerHTML = `<div class="empty-state">${escapeHtml(result.alertMessage)}</div>`;
    return;
  }

  const alertClass =
    result.alertLevel === 'extreme' || result.alertLevel === 'avoid'
      ? 'alert-extreme'
      : result.alertLevel === 'steal'
      ? 'alert-steal'
      : '';

  const scaleMax = Math.max(result.totalAsk, result.walkAway * 1.25, 1);
  const wOpen = Math.max(8, Math.min(60, Math.round((result.targetMin / scaleMax) * 100)));
  const wDeal = Math.max(10, Math.min(65, Math.round(((result.targetMax - result.targetMin) / scaleMax) * 100)));
  const wWarn = Math.max(6, Math.min(40, Math.round(((result.walkAway - result.targetMax) / scaleMax) * 100)));
  const wOver = Math.max(0, 100 - wOpen - wDeal - wWarn);
  const askPct = Math.max(4, Math.min(98, Math.round((result.totalAsk / scaleMax) * 100)));

  const dealLabelPct = Math.max(10, Math.min(72, wOpen));
  const stopLabelPct = Math.max(dealLabelPct + 18, Math.min(96, wOpen + wDeal + wWarn));

  container.innerHTML = `
    ${
      result.vendorFxWarning
        ? `<div class="haggle-alert alert-steal" style="margin-bottom: 10px;">
             <strong>美金開價提醒：</strong>${escapeHtml(result.vendorFxWarning)}
           </div>`
        : ''
    }
    <div class="haggle-alert ${alertClass}">
      ${escapeHtml(result.alertMessage)}
      ${result.bundleDiscountPct > 0 ? `<br/><strong>多件打包加成：</strong>一次買 ${state.haggle.quantity} 件，已自動額外壓低 ${result.bundleDiscountPct}% 目標價！` : ''}
    </div>

    <div class="haggle-meter-wrap" aria-hidden="true">
      <div class="haggle-meter-bar">
        <div class="haggle-meter-seg seg-open" style="width: ${wOpen}%;"></div>
        <div class="haggle-meter-seg seg-deal" style="width: ${wDeal}%;"></div>
        <div class="haggle-meter-seg seg-warn" style="width: ${wWarn}%;"></div>
        <div class="haggle-meter-seg seg-over" style="width: ${wOver}%;"></div>
        <div class="haggle-meter-marker" style="left: ${askPct}%;">
          <span>開價 ${result.totalAsk.toLocaleString('en-US')}</span>
        </div>
      </div>
      <div class="haggle-meter-labels">
        <span style="left: 0;">0</span>
        <span style="left: ${dealLabelPct}%;">成交 ${result.targetMin.toLocaleString('en-US')}–${result.targetMax.toLocaleString('en-US')}</span>
        <span class="lbl-stop" style="left: ${stopLabelPct}%; transform: translateX(-50%);">紅線 ${result.walkAway.toLocaleString('en-US')}</span>
      </div>
    </div>

    <div class="haggle-metrics">
      <div class="metric-tile">
        <span class="metric-tile-label">01 首輪反擊喊價</span>
        <span class="metric-tile-main">${result.openingCounter.toLocaleString('en-US')} EGP</span>
        <span class="metric-tile-sub">≈ ${escapeHtml(result.openingCounterUsd)} USD · ${escapeHtml(formatPrice(result.openingCounter, 'TWD', state.rates))}</span>
      </div>
      <div class="metric-tile highlight">
        <span class="metric-tile-label">02 理想成交區間</span>
        <span class="metric-tile-main">${result.targetMin.toLocaleString('en-US')}–${result.targetMax.toLocaleString('en-US')} EGP</span>
        <span class="metric-tile-sub">≈ ${escapeHtml(formatPriceRange(result.targetMin, result.targetMax, 'USD', state.rates))} USD · ${escapeHtml(formatPriceRange(result.targetMin, result.targetMax, 'TWD', state.rates))}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">03 轉身止損紅線</span>
        <span class="metric-tile-main" style="color: var(--accent-terracotta);">${result.walkAway.toLocaleString('en-US')} EGP</span>
        <span class="metric-tile-sub">≈ ${escapeHtml(result.walkAwayUsd)} USD · 省 ${result.expectedSavePct}% (${escapeHtml(result.expectedSaveUsd)})</span>
      </div>
    </div>

    <div class="script-list">
      ${result.steps
        .map(
          (s) => `
          <div class="script-step">
            <span class="step-circle">${s.step}</span>
            <div>
              <h4>
                <span>${escapeHtml(s.title)}</span>
                <span class="step-cue">${escapeHtml(s.cue)} (≈ ${escapeHtml(formatPrice(s.priceEgp, 'USD', state.rates))})</span>
              </h4>
              <p>${escapeHtml(s.action)}</p>
              <div class="step-arabic-bar">
                <span class="arabic-text">${escapeHtml(s.arabic)}</span>
                <button type="button" class="btn btn-secondary btn-sm js-show-step-ar" data-ar="${escapeHtml(s.arabic)}" data-zh="${escapeHtml(s.cue)}" data-egp="${s.priceEgp}">大字亮給老闆</button>
              </div>
            </div>
          </div>`
        )
        .join('')}
    </div>

    <div style="margin-top: 15px; display: flex; flex-wrap: wrap; gap: 8px; justify-content: flex-end;">
      <button type="button" class="btn btn-olive btn-sm" id="record-deal-btn">
        成交了！以目標價 (${result.targetMax.toLocaleString('en-US')} EGP / ≈ ${escapeHtml(result.targetMaxUsd)}) 記帳至清單
      </button>
    </div>
  `;

  container.querySelectorAll('.js-show-step-ar').forEach((btn) => {
    btn.addEventListener('click', () => {
      const egp = Number(btn.dataset.egp) || 0;
      const usdText = egp > 0 ? `≈ ${formatPrice(egp, 'USD', state.rates)} USD` : '';
      openVendorCard({
        badge: 'SHOW TO VENDOR · EGP ONLY',
        arabic: btn.dataset.ar,
        bigEgp: egp > 0 ? `${egp.toLocaleString('en-US')} EGP` : '',
        usdSub: usdText,
        egpWarn: 'EGP ONLY · NOT USD（付埃鎊現金防匯差）',
        chinese: btn.dataset.zh,
        phonetic: '確認幣別為埃鎊 (Gineih Masri · NOT USD)',
      });
    });
  });

  document.getElementById('record-deal-btn')?.addEventListener('click', () => {
    if (refItem) {
      addCatalogItemToChecklist(refItem.id, state.haggle.quantity, result.targetMax);
      showToast(`已記帳「${refItem.name} × ${state.haggle.quantity}」實付 ${result.targetMax} EGP`);
    } else {
      state.checklist.push({
        uid: `custom_${Date.now()}`,
        customName: `現場戰利品（原開價 ${result.totalAsk} EGP）`,
        customTargetEgp: Math.round(result.targetMax / state.haggle.quantity),
        qty: state.haggle.quantity,
        purchased: true,
        actualPaidEgp: result.targetMax,
      });
      saveState();
      updateChecklistBadge();
      renderChecklistPanel();
      showToast(`已記錄成交價 ${result.targetMax} EGP 到我的清單！`);
    }
  });
}

// ==================== Panel 3: Museum-Grade Bazaar Map, Honest Shops & Scams ====================
function initMapControls() {
  const routeTabs = document.getElementById('map-route-tabs');
  if (routeTabs && MAP_ROUTES.length) {
    routeTabs.innerHTML = MAP_ROUTES.map(
      (r) => `
      <button type="button" class="map-route-btn ${r.id === state.activeRouteId ? 'active' : ''}" data-route-id="${r.id}">
        <span>${escapeHtml(r.name)}</span>
        <span class="map-route-badge">${escapeHtml(r.badge)}</span>
      </button>`
    ).join('');

    routeTabs.querySelectorAll('.map-route-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeRouteId = btn.dataset.routeId;
        state.selectedLandmarkId = null;
        const route = MAP_ROUTES.find((r) => r.id === state.activeRouteId);
        if (route?.stops?.length && !route.stops.includes(state.selectedZoneId)) {
          state.selectedZoneId = route.stops[0];
        }
        routeTabs.querySelectorAll('.map-route-btn').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        renderBazaarMap();
      });
    });
  }

  const bindToggle = (id, key) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', () => {
      state.mapLayers[key] = !state.mapLayers[key];
      el.classList.toggle('active', state.mapLayers[key]);
      el.setAttribute('aria-pressed', String(state.mapLayers[key]));
      renderBazaarMap();
    });
  };
  bindToggle('map-toggle-route', 'route');
  bindToggle('map-toggle-landmarks', 'landmarks');
  bindToggle('map-toggle-zones', 'zones');

  const applyZoom = (next) => {
    state.mapZoom = Math.min(2.2, Math.max(1, Number(next.toFixed(2))));
    const svg = document.getElementById('bazaar-map-svg');
    const readout = document.getElementById('map-zoom-readout');
    if (svg) svg.style.width = `${Math.round(state.mapZoom * 100)}%`;
    if (readout) readout.textContent = `${Math.round(state.mapZoom * 100)}%`;
  };

  document.getElementById('map-zoom-in')?.addEventListener('click', () => applyZoom(state.mapZoom + 0.25));
  document.getElementById('map-zoom-out')?.addEventListener('click', () => applyZoom(state.mapZoom - 0.25));
  document.getElementById('map-zoom-reset')?.addEventListener('click', () => {
    applyZoom(1);
    const vp = document.getElementById('map-viewport');
    if (vp) {
      vp.scrollLeft = 0;
      vp.scrollTop = 0;
    }
  });
}

function getLandmarkVisual(kind, isNight) {
  const styles = {
    mosque: { icon: '🕌', bg: isNight ? '#2D402C' : '#E3EFE0', stroke: isNight ? '#82B376' : '#4E7A46' },
    monument: { icon: '🏛', bg: isNight ? '#3B2D22' : '#EFE5D5', stroke: isNight ? '#C99A5B' : '#966F33' },
    shop: { icon: '★', bg: isNight ? '#1D3E36' : '#E1F2EC', stroke: isNight ? '#4CAE73' : '#2A6A47' },
    cafe: { icon: '☕', bg: isNight ? '#243840' : '#E1EFF2', stroke: isNight ? '#4CB8C6' : '#164E5B' },
    atm: { icon: 'ATM', bg: isNight ? '#473619' : '#FFF1D4', stroke: isNight ? '#E6AE4C' : '#B37B2B' },
    uber: { icon: '🚕', bg: isNight ? '#232022' : '#ECEAE6', stroke: isNight ? '#D9C8AA' : '#4E4438' },
  };
  return styles[kind] || styles.monument;
}

function renderBazaarMap() {
  const zonesLayer = document.getElementById('map-zones-layer');
  const routeLayer = document.getElementById('map-route-layer');
  const nodesLayer = document.getElementById('map-nodes-layer');
  const landmarksLayer = document.getElementById('map-landmarks-layer');
  if (!nodesLayer) return;

  const isNight = state.theme === 'night';
  const colorMap = {
    danger: isNight ? '#E06753' : '#B84A32',
    safe: isNight ? '#4CAE73' : '#2A6A47',
    warn: isNight ? '#DFA544' : '#B37B2B',
    neutral: isNight ? '#44AAB7' : '#164E5B',
  };
  const pillFill = isNight ? '#261D15' : '#FFFDF8';
  const pillStroke = isNight ? '#6E5840' : '#C9B99B';
  const pillText = isNight ? '#F4E8D4' : '#1F1A15';

  const activeRoute = MAP_ROUTES.find((r) => r.id === state.activeRouteId) || MAP_ROUTES[0];
  const stopOrder = new Map((activeRoute?.stops || []).map((id, i) => [id, i + 1]));

  // 1. Organic Zone Territory Polygons
  if (zonesLayer) {
    zonesLayer.innerHTML = state.mapLayers.zones
      ? ZONES.filter((z) => z.poly)
          .map((z) => {
            const fill = colorMap[z.level] || colorMap.neutral;
            const isSelected = !state.selectedLandmarkId && z.id === state.selectedZoneId;
            const isHazard = z.id === 'entrance';
            return `
              <g>
                <polygon
                  class="map-zone-poly"
                  data-zone-id="${z.id}"
                  points="${z.poly}"
                  fill="${fill}"
                  fill-opacity="${isSelected ? (isNight ? '0.28' : '0.24') : (isNight ? '0.13' : '0.11')}"
                  stroke="${fill}"
                  stroke-width="${isSelected ? 2.6 : 1.3}"
                  stroke-opacity="${isSelected ? 0.95 : 0.55}"
                  stroke-dasharray="${isHazard ? '6 4' : 'none'}"
                />
                ${
                  isHazard
                    ? `<polygon points="${z.poly}" fill="url(#hatch-danger)" pointer-events="none" />`
                    : ''
                }
              </g>`;
          })
          .join('')
      : '';

    zonesLayer.querySelectorAll('.map-zone-poly').forEach((poly) => {
      poly.addEventListener('click', () => {
        state.selectedLandmarkId = null;
        state.selectedZoneId = poly.dataset.zoneId;
        renderBazaarMap();
      });
    });
  }

  // 2. Animated Walking Route Line
  if (routeLayer) {
    routeLayer.innerHTML =
      state.mapLayers.route && activeRoute
        ? `
          <path d="${activeRoute.path}" fill="none" stroke="${isNight ? '#000' : '#4E391B'}" stroke-opacity="0.32" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round" />
          <path d="${activeRoute.path}" fill="none" stroke="${isNight ? '#E6AE4C' : '#B37B2B'}" stroke-width="3.2" stroke-dasharray="9 6" stroke-linecap="round" stroke-linejoin="round" class="map-route-animated" marker-end="url(#route-arrow)" />
        `
        : '';
  }

  // 3. Zone Pins with Pulsing Active Ring & Step Numbers
  nodesLayer.innerHTML = ZONES.map((z) => {
    const isSelected = !state.selectedLandmarkId && z.id === state.selectedZoneId;
    const fill = colorMap[z.level] || colorMap.neutral;
    const stepNum = state.mapLayers.route ? stopOrder.get(z.id) : null;
    const shortTitle = z.name.split(' (')[0].replace('明碼標價錨點區', '明碼錨點區').replace('百年鏡子咖啡館', '百年鏡子咖啡').replace('黃金與銀飾街', '金銀珠寶街').replace('阿爾侯賽因廣場入口前 200m', '入口前200m').replace('香料與香精巷', '香料香精巷').replace('銅器燈具工坊區', '銅器燈具巷').replace('阿爾愛資哈爾織品深巷', '愛資哈爾織品');
    const codeLetter = z.code.replace('Zone ', '');
    const badgeLabel = stepNum ? `${stepNum}` : codeLetter;

    return `
      <g class="map-zone-node" data-zone-id="${z.id}" tabindex="0" role="button" aria-label="${escapeHtml(z.code)} ${escapeHtml(z.name)}">
        ${
          isSelected
            ? `<circle class="zone-pulse-ring" cx="${z.x}" cy="${z.y}" r="22" fill="none" stroke="${fill}" stroke-width="2.5"></circle>
               <circle cx="${z.x}" cy="${z.y}" r="26" fill="${fill}" opacity="0.22"></circle>`
            : ''
        }
        <g filter="url(#pin-shadow)">
          <circle class="zone-core" cx="${z.x}" cy="${z.y}" r="${isSelected ? 19 : 16}" fill="${fill}" stroke="${pillFill}" stroke-width="${isSelected ? 3.5 : 2.5}"></circle>
          <text x="${z.x}" y="${z.y + 4.5}" text-anchor="middle" font-size="${stepNum ? 13 : 11.5}" font-weight="700" fill="${isNight ? '#140F0B' : '#FFFDF8'}" font-family="JetBrains Mono, monospace">${escapeHtml(badgeLabel)}</text>
        </g>
        ${
          stepNum
            ? `<rect x="${z.x + 11}" y="${z.y - 22}" width="22" height="14" rx="7" fill="${pillFill}" stroke="${fill}" stroke-width="1.2"></rect>
               <text x="${z.x + 22}" y="${z.y - 12}" text-anchor="middle" font-size="8.5" font-weight="700" fill="${fill}" font-family="JetBrains Mono, monospace">${escapeHtml(codeLetter)}</text>`
            : ''
        }
        <rect x="${z.x - 56}" y="${z.y + 23}" width="112" height="22" rx="6" fill="${pillFill}" stroke="${isSelected ? fill : pillStroke}" stroke-width="${isSelected ? 1.8 : 1.1}" opacity="0.96"></rect>
        <text x="${z.x}" y="${z.y + 37.5}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${pillText}">${escapeHtml(shortTitle)}</text>
      </g>`;
  }).join('');

  nodesLayer.querySelectorAll('.map-zone-node').forEach((node) => {
    const select = () => {
      state.selectedLandmarkId = null;
      state.selectedZoneId = node.dataset.zoneId;
      renderBazaarMap();
    };
    node.addEventListener('click', select);
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        select();
      }
    });
  });

  // 4. Illustrated Landmark Pins (Mosques, ATMs, Uber, Cafes, Turning Cues)
  if (landmarksLayer) {
    landmarksLayer.innerHTML = state.mapLayers.landmarks
      ? MAP_LANDMARKS.map((lm) => {
          const vis = getLandmarkVisual(lm.kind, isNight);
          const isSelected = state.selectedLandmarkId === lm.id;
          const isText = lm.kind === 'atm';
          return `
            <g class="map-landmark-pin" data-lm-id="${lm.id}" tabindex="0" role="button" aria-label="${escapeHtml(lm.name)}">
              ${isSelected ? `<circle cx="${lm.x}" cy="${lm.y}" r="20" fill="${vis.stroke}" opacity="0.28"></circle>` : ''}
              <circle cx="${lm.x}" cy="${lm.y}" r="${isText ? 14 : 13}" fill="${vis.bg}" stroke="${vis.stroke}" stroke-width="${isSelected ? 2.6 : 1.5}" filter="url(#pin-shadow)"></circle>
              <text x="${lm.x}" y="${lm.y + (isText ? 3.2 : 4.2)}" text-anchor="middle" font-size="${isText ? 7.8 : 11.5}" font-weight="700" fill="${vis.stroke}" font-family="${isText ? 'JetBrains Mono, monospace' : 'inherit'}">${vis.icon}</text>
              <rect x="${lm.x - 46}" y="${lm.y + 15}" width="92" height="16" rx="4" fill="${pillFill}" fill-opacity="0.92" stroke="${isSelected ? vis.stroke : 'none'}" stroke-width="1"></rect>
              <text x="${lm.x}" y="${lm.y + 26}" text-anchor="middle" font-size="8.6" font-weight="700" fill="${pillText}">${escapeHtml(lm.name.split(' ')[0] === 'Al-Hussein' ? 'Al-Hussein 寺' : lm.name.split(' ')[0] === 'Al-Azhar' ? 'Al-Azhar 寺' : lm.name.split(' ')[0] === 'Banque' ? '官方 ATM' : lm.name.split(' ')[0] === 'Uber' ? 'Uber 上下車' : lm.name.split(' ')[0] === 'Camel' ? 'Camel Bazar' : lm.name.split(' ')[0] === 'Naguib' ? '馬哈福茲餐廳' : lm.name.split(' ')[0] === 'Qalawun' ? 'Qalawun 古蹟' : 'Wikala 驛站')}</text>
            </g>`;
        }).join('')
      : '';

    landmarksLayer.querySelectorAll('.map-landmark-pin').forEach((pin) => {
      const selectLm = () => {
        state.selectedLandmarkId = pin.dataset.lmId;
        renderBazaarMap();
      };
      pin.addEventListener('click', selectLm);
      pin.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectLm();
        }
      });
    });
  }

  // 5. Render Walking Timeline Strip
  const routeTitleEl = document.getElementById('map-route-title');
  const routeDescEl = document.getElementById('map-route-desc');
  const stepsEl = document.getElementById('map-timeline-steps');
  if (activeRoute && stepsEl) {
    if (routeTitleEl) routeTitleEl.textContent = `推薦動線：${activeRoute.name}（${activeRoute.badge}）`;
    if (routeDescEl) routeDescEl.textContent = activeRoute.desc;

    stepsEl.innerHTML = activeRoute.stops
      .map((zid, idx) => {
        const z = ZONES.find((item) => item.id === zid);
        if (!z) return '';
        const isSel = !state.selectedLandmarkId && z.id === state.selectedZoneId;
        const label = z.name.split(' (')[0].replace('阿爾侯賽因廣場入口前 200m', '入口前 200m').replace('阿爾愛資哈爾織品深巷', '愛資哈爾織品');
        return `
          ${idx > 0 ? '<span class="timeline-arrow" aria-hidden="true">→</span>' : ''}
          <button type="button" class="timeline-step-pill ${isSel ? 'active' : ''}" data-step-zone="${z.id}">
            <span class="timeline-step-num">${idx + 1}</span>
            <span>${escapeHtml(label)}</span>
          </button>`;
      })
      .join('');

    stepsEl.querySelectorAll('.timeline-step-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedLandmarkId = null;
        state.selectedZoneId = btn.dataset.stepZone;
        renderBazaarMap();
      });
    });
  }

  renderZoneDetail();
}

function renderZoneDetail() {
  const card = document.getElementById('zone-detail-card');
  if (!card) return;

  // Landmark inspection mode
  if (state.selectedLandmarkId) {
    const lm = MAP_LANDMARKS.find((x) => x.id === state.selectedLandmarkId);
    if (lm) {
      const kindLabels = {
        mosque: '宗教地標',
        monument: '世界遺產古蹟',
        shop: '明碼店關鍵轉角',
        cafe: '百年餐廳休憩',
        atm: '官方銀行提款點',
        uber: '推薦叫車上下點',
      };
      card.innerHTML = `
        <span class="zone-inflation-pill zone-neutral">地標 · ${escapeHtml(kindLabels[lm.kind] || '開羅地標')}</span>
        <div>
          <h3 style="margin: 0 0 3px; font-family: var(--font-display); font-size: 19px;">${escapeHtml(lm.name)}</h3>
          <p class="arabic-text" style="margin: 0; font-size: 16px; color: var(--accent-brass);">${escapeHtml(lm.sub)}</p>
        </div>
        <p style="margin: 0; font-size: 13.5px; color: var(--ink-secondary); line-height: 1.6;">${escapeHtml(lm.note)}</p>
        <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; padding-top: 12px; border-top: 1px solid var(--border);">
          <a href="${escapeHtml(lm.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" style="flex: 1; text-decoration: none;">
            Google Maps 導航 ↗
          </a>
          <button type="button" class="btn btn-ghost btn-sm" id="lm-back-zone">回分區</button>
        </div>
      `;
      document.getElementById('lm-back-zone')?.addEventListener('click', () => {
        state.selectedLandmarkId = null;
        renderBazaarMap();
      });
      return;
    }
  }

  // Zone inspection mode
  const z = ZONES.find((item) => item.id === state.selectedZoneId) || ZONES[0];
  if (!z) return;

  const zoneItems = ITEMS.filter((i) => i.zoneId === z.id && i.tier !== 'AVOID');
  const previewItems = zoneItems.slice(0, 3);

  card.innerHTML = `
    <span class="zone-inflation-pill zone-${z.level}">${escapeHtml(z.code)} · ${escapeHtml(z.inflation)}</span>
    <div>
      <h3 style="margin: 0 0 3px; font-family: var(--font-display); font-size: 19px;">${escapeHtml(z.name)}</h3>
      <p style="margin: 0; font-size: 12px; color: var(--ink-muted);">${escapeHtml(z.enName)}</p>
      ${z.arabicName ? `<p class="arabic-text" style="margin: 4px 0 0; font-size: 16px; color: var(--accent-brass);">${escapeHtml(z.arabicName)}</p>` : ''}
    </div>
    <div class="zone-meta-strip">
      ${z.walkMins ? `<span class="zone-meta-chip">${escapeHtml(z.walkMins)}</span>` : ''}
      ${z.bestHours ? `<span class="zone-meta-chip">${escapeHtml(z.bestHours)}</span>` : ''}
    </div>
    <p style="margin: 0; font-size: 13.5px; color: var(--ink-secondary); line-height: 1.58;">${escapeHtml(z.summary)}</p>
    <div style="padding: 10px 12px; background: var(--bg-surface-alt); border-left: 3px solid var(--accent-brass); font-size: 12.5px; line-height: 1.55;">
      <strong>實戰策略：</strong>${escapeHtml(z.strategy)}
    </div>
    ${
      previewItems.length
        ? `<div>
             <span style="display: block; font-size: 11.5px; color: var(--ink-muted); margin-bottom: 6px;">本區代表必買（點圖看真假檢驗）：</span>
             <div class="zone-thumb-list">
               ${previewItems
                 .map((it) => {
                   const parts = formatPriceRangeParts(it.fairMinEgp, it.fairMaxEgp, state.currency, state.rates);
                   return `
                     <button type="button" class="zone-thumb-item js-zone-item" data-id="${it.id}">
                       <img src="${escapeHtml(it.image)}" alt="${escapeHtml(it.name)}" loading="lazy" />
                       <span>
                         <span class="zone-thumb-name">${escapeHtml(it.name)}</span>
                         <span class="zone-thumb-price">${escapeHtml(parts.primary)}${parts.secondary ? ` · ${escapeHtml(parts.secondary)}` : ''}</span>
                       </span>
                     </button>`;
                 })
                 .join('')}
             </div>
           </div>`
        : `<div>
             <span style="display: block; font-size: 12px; color: var(--ink-muted); margin-bottom: 6px;">本區推薦重點：</span>
             <div class="item-tags">
               ${z.bestFor.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}
             </div>
           </div>`
    }
    <div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; padding-top: 10px; border-top: 1px solid var(--border-hairline);">
      ${
        z.mapsUrl
          ? `<a href="${escapeHtml(z.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" style="flex: 1; text-decoration: none;">
               Google Maps 導航 ↗
             </a>`
          : ''
      }
      ${
        zoneItems.length
          ? `<button type="button" class="btn btn-secondary btn-sm" id="zone-filter-catalog">
               看全部 ${zoneItems.length} 項 →
             </button>`
          : ''
      }
    </div>
  `;

  card.querySelectorAll('.js-zone-item').forEach((btn) => {
    btn.addEventListener('click', () => openItemModal(btn.dataset.id));
  });

  document.getElementById('zone-filter-catalog')?.addEventListener('click', () => {
    state.catalog.category = 'all';
    state.catalog.tierOnly = 'all';
    state.catalog.search = '';
    state.catalog.zoneId = z.id;
    const searchEl = document.getElementById('catalog-search');
    if (searchEl) searchEl.value = '';
    document.querySelectorAll('.quick-filters .chip').forEach((c) => {
      c.classList.toggle('active', c.dataset.tier === 'all');
    });
    renderCategoryStrip();
    renderCatalogGrid();
    switchTab('catalog', { scrollToMain: true });
  });
}

function renderHonestShopsAndScams() {
  const shopsGrid = document.getElementById('honest-shops-grid');
  if (shopsGrid) {
    shopsGrid.innerHTML = HONEST_SHOPS.map((s, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      const priceRows = Array.isArray(s.priceList)
        ? s.priceList
            .map((p) => {
              const priceHtml =
                p.minEgp === p.maxEgp ? fmtStack(p.minEgp) : fmtRangeStack(p.minEgp, p.maxEgp);
              return `
                <div class="shop-price-row">
                  <span class="shop-price-item">
                    ${escapeHtml(p.name)}
                    ${p.unit ? `<span class="shop-price-unit">/ ${escapeHtml(p.unit)}</span>` : ''}
                  </span>
                  <span class="shop-price-val mono">${priceHtml}</span>
                </div>`;
            })
            .join('')
        : '';

      const sourcePills = Array.isArray(s.priceSourceUrls)
        ? s.priceSourceUrls
            .filter((src) => src && typeof src.url === 'string' && src.url.startsWith('https://'))
            .map((src) => {
              const langBadge =
                src.lang === 'EN' && typeof src.label === 'string' && src.label.includes('官網')
                  ? '官網'
                  : src.lang || 'EN';
              return `<a href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer" class="shop-source-pill" title="${escapeHtml(src.date ? `${src.label} (${src.date})` : src.label)}"><span class="shop-source-lang">${escapeHtml(langBadge)}</span><span>${escapeHtml(src.label)} ↗</span></a>`;
            })
            .join('')
        : '';

      return `
      <article class="shop-card" id="shop-${escapeHtml(s.id || num)}">
        ${
          s.storefrontImage
            ? `<figure class="shop-photo-wrap">
                 <img src="${escapeHtml(s.storefrontImage)}" alt="${escapeHtml(s.name)} 門市實景外觀" width="720" height="540" decoding="async" />
                 <figcaption class="shop-photo-cue">
                   <span class="shop-photo-tag">門市實景</span>
                   <span>${escapeHtml(s.entranceCue || s.location)}</span>
                 </figcaption>
               </figure>`
            : ''
        }
        <div class="shop-card-body">
          <div class="shop-head-row">
            <span class="shop-badge">${num} · ${escapeHtml(s.badge)}</span>
            ${s.priceUpdated ? `<span class="shop-updated mono">${escapeHtml(s.priceUpdated)}</span>` : ''}
          </div>
          <h4>${escapeHtml(s.name)}</h4>
          <p class="shop-loc"><span dir="auto">${escapeHtml(s.location)}</span> · <span dir="ltr">${escapeHtml(s.hours)}</span></p>
          <p class="shop-desc">${escapeHtml(s.highlights)}</p>
          ${
            priceRows
              ? `<div class="shop-price-ledger" aria-label="${escapeHtml(s.name)} 最新實際標價">
                   <div class="shop-price-head">
                     <span>店內實查品項</span>
                     <span>最新實際標價</span>
                   </div>
                   ${priceRows}
                   ${
                     s.priceSource || sourcePills
                       ? `<footer class="shop-price-source">
                            ${s.priceSource ? `<span>${escapeHtml(s.priceSource)}</span>` : ''}
                            ${sourcePills ? `<div class="shop-source-links">${sourcePills}</div>` : ''}
                          </footer>`
                       : ''
                   }
                 </div>`
              : `<p style="margin: 0; font-size: 12.5px;"><strong>推薦買：</strong>${escapeHtml(s.recommendedItems)}</p>`
          }
          <div class="shop-tip-box">
            <p class="shop-tip-text"><strong>內行用法：</strong>${escapeHtml(s.proTip)}</p>
            ${
              s.mapsUrl
                ? `<a href="${escapeHtml(s.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="link-action shop-maps-link">Google Maps 實景與導航 ↗</a>`
                : ''
            }
          </div>
        </div>
      </article>`;
    }).join('');
  }

  renderFoodSpots();

  const fxTipsWrapper = document.getElementById('usd-egp-tips-wrapper');
  const fxTipsGrid = document.getElementById('usd-egp-tips-grid');
  if (fxTipsGrid) {
    if (!USD_EGP_TIPS.length) {
      if (fxTipsWrapper) fxTipsWrapper.hidden = true;
    } else {
      if (fxTipsWrapper) fxTipsWrapper.hidden = false;
      fxTipsGrid.innerHTML = USD_EGP_TIPS.map((t, idx) => {
        const num = String(idx + 1).padStart(2, '0');
        if (typeof t === 'string') {
          return `
            <article class="fx-tip-card">
              <div class="fx-tip-head">
                <span class="fx-tip-num">${num}</span>
                <h4>換匯與付款重點</h4>
              </div>
              <p>${escapeHtml(t)}</p>
            </article>`;
        }
        return `
          <article class="fx-tip-card">
            <div class="fx-tip-head">
              <span class="fx-tip-num">${num}</span>
              <h4>${escapeHtml(t.title || `重點 ${num}`)}</h4>
            </div>
            <p>${escapeHtml(t.detail || t.tip || t.description || '')}</p>
            ${t.badge ? `<span class="fx-tip-badge">${escapeHtml(t.badge)}</span>` : ''}
          </article>`;
      }).join('');
    }
  }

  const scamsGrid = document.getElementById('scams-grid');
  if (scamsGrid) {
    scamsGrid.innerHTML = SCAMS.map(
      (sc, idx) => `
      <article class="scam-card">
        <span class="scam-severity ${sc.severity === '中危' ? 'sev-mid' : ''}">${String(idx + 1).padStart(2, '0')} · ${escapeHtml(sc.severity)}陷阱</span>
        <h4>${escapeHtml(sc.title)}</h4>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary);"><strong>套路：</strong>${escapeHtml(sc.trick)}</p>
        <div class="scam-defense"><strong>反制：</strong>${escapeHtml(sc.defense)}</div>
      </article>`
    ).join('');
  }
}

function renderFoodSpots() {
  const filterBar = document.getElementById('food-filter-bar');
  const foodGrid = document.getElementById('food-spots-grid');
  if (!foodGrid) return;

  const filters = [
    { id: 'all', label: `全部美食 (${FOOD_SPOTS.length})` },
    { id: 'meal', label: '正餐・烤鴿・碳烤' },
    { id: 'cafe', label: '百年茶館' },
    { id: 'dessert', label: '百年甜點' },
    { id: 'street', label: '銅板小吃' },
  ];

  if (filterBar) {
    filterBar.innerHTML = filters
      .map(
        (f) =>
          `<button type="button" class="chip js-food-filter ${state.foodFilter === f.id ? 'active' : ''}" data-food-cat="${f.id}" aria-pressed="${state.foodFilter === f.id ? 'true' : 'false'}">${escapeHtml(f.label)}</button>`
      )
      .join('');
    filterBar.querySelectorAll('.js-food-filter').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.foodFilter = btn.dataset.foodCat || 'all';
        renderFoodSpots();
      });
    });
  }

  const visibleSpots =
    state.foodFilter === 'all' ? FOOD_SPOTS : FOOD_SPOTS.filter((f) => f.category === state.foodFilter);

  foodGrid.innerHTML = visibleSpots
    .map((f, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      const priceRows = Array.isArray(f.priceList)
        ? f.priceList
            .map((p) => {
              const priceHtml =
                p.minEgp === p.maxEgp ? fmtStack(p.minEgp) : fmtRangeStack(p.minEgp, p.maxEgp);
              return `
                <div class="shop-price-row">
                  <span class="shop-price-item">
                    ${escapeHtml(p.name)}
                    ${p.unit ? `<span class="shop-price-unit">/ ${escapeHtml(p.unit)}</span>` : ''}
                  </span>
                  <span class="shop-price-val mono">${priceHtml}</span>
                </div>`;
            })
            .join('')
        : '';

      const sourcePills = Array.isArray(f.priceSourceUrls)
        ? f.priceSourceUrls
            .filter((src) => src && typeof src.url === 'string' && src.url.startsWith('https://'))
            .map((src) => {
              const langBadge =
                src.lang === 'EN' && typeof src.label === 'string' && src.label.includes('官網')
                  ? '官網'
                  : src.lang || 'EN';
              return `<a href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer" class="shop-source-pill" title="${escapeHtml(src.date ? `${src.label} (${src.date})` : src.label)}"><span class="shop-source-lang">${escapeHtml(langBadge)}</span><span>${escapeHtml(src.label)} ↗</span></a>`;
            })
            .join('')
        : '';

      const isDishPhoto = f.photoTag === '餐點實拍';

      return `
      <article class="shop-card food-card" id="food-${escapeHtml(f.id || num)}">
        ${
          f.photo
            ? `<figure class="shop-photo-wrap">
                 <img src="${escapeHtml(f.photo)}" alt="${escapeHtml(f.name)} 實拍照片" width="720" height="540" decoding="async" />
                 <figcaption class="shop-photo-cue">
                   <span class="shop-photo-tag ${isDishPhoto ? 'food-dish-tag' : ''}">${escapeHtml(f.photoTag || '現場實景')}</span>
                   <span>${escapeHtml(f.photoCue || f.location)}</span>
                 </figcaption>
               </figure>`
            : ''
        }
        <div class="shop-card-body">
          <div class="shop-head-row">
            <span class="shop-badge">${num} · ${escapeHtml(f.badge)}</span>
            ${f.priceUpdated ? `<span class="shop-updated mono">${escapeHtml(f.priceUpdated)}</span>` : ''}
          </div>
          <h4>${escapeHtml(f.name)}</h4>
          ${f.arabicName ? `<p class="food-ar-sub">${escapeHtml(f.arabicName)}</p>` : ''}
          <p class="shop-loc">
            ${f.walkTime ? `<span class="food-walk-pill">${escapeHtml(f.walkTime)}</span>` : ''}
            <span dir="auto">${escapeHtml(f.location)}</span> · <span dir="ltr">${escapeHtml(f.hours)}</span>
          </p>
          <p class="shop-desc">${escapeHtml(f.highlights)}</p>
          ${f.mustOrder ? `<div class="food-must-order"><strong>必點招牌：</strong>${escapeHtml(f.mustOrder)}</div>` : ''}
          ${
            priceRows
              ? `<div class="shop-price-ledger" aria-label="${escapeHtml(f.name)} 2026 實查菜單價">
                   <div class="shop-price-head">
                     <span>招牌餐點與飲品</span>
                     <span>2026 實查菜單價</span>
                   </div>
                   ${priceRows}
                   ${
                     f.priceSource || sourcePills
                       ? `<footer class="shop-price-source">
                            ${f.priceSource ? `<span>${escapeHtml(f.priceSource)}</span>` : ''}
                            ${sourcePills ? `<div class="shop-source-links">${sourcePills}</div>` : ''}
                          </footer>`
                       : ''
                   }
                 </div>`
              : ''
          }
          <div class="shop-tip-box">
            <p class="shop-tip-text"><strong>點餐與防坑提醒：</strong>${escapeHtml(f.diningTip)}</p>
            ${
              f.mapsUrl
                ? `<a href="${escapeHtml(f.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="link-action shop-maps-link">Google Maps 位置與導航 ↗</a>`
                : ''
            }
          </div>
        </div>
      </article>`;
    })
    .join('');
}

// ==================== Panel 4: Luxor Souk & West Bank Guide ====================
function renderSourcePillsHtml(sources) {
  if (!Array.isArray(sources)) return '';
  return sources
    .filter((src) => src && typeof src.url === 'string' && src.url.startsWith('https://'))
    .map((src) => {
      const langBadge =
        src.lang === 'EN' && typeof src.label === 'string' && src.label.includes('官網')
          ? '官網'
          : src.lang || 'EN';
      return `<a href="${escapeHtml(src.url)}" target="_blank" rel="noopener noreferrer" class="shop-source-pill" title="${escapeHtml(src.date ? `${src.label} (${src.date})` : src.label)}"><span class="shop-source-lang">${escapeHtml(langBadge)}</span><span>${escapeHtml(src.label)} ↗</span></a>`;
    })
    .join('');
}

function renderLuxorPanel() {
  if (!LUXOR_GUIDE) return;

  const overviewMount = document.getElementById('luxor-overview-mount');
  if (overviewMount) {
    const { meta, alerts, zones, cairoComparison } = LUXOR_GUIDE;

    const alertsHtml = (alerts || [])
      .map(
        (a) => `
        <article class="luxor-alert-card ${a.severity === 'high' ? 'is-high' : ''}">
          <span class="luxor-alert-badge">${escapeHtml(a.badge)}</span>
          <h4>${escapeHtml(a.title)}</h4>
          <p>${escapeHtml(a.detail)}</p>
        </article>`
      )
      .join('');

    const zonesHtml = (zones || [])
      .map(
        (z, idx) => `
        <article class="shop-card luxor-zone-card" id="luxor-zone-${escapeHtml(z.id)}">
          <figure class="shop-photo-wrap">
            <img src="${escapeHtml(z.photo)}" alt="${escapeHtml(z.name)} 實景照片" width="720" height="540" decoding="async" />
            <figcaption class="shop-photo-cue">
              <span class="shop-photo-tag">分區 ${String(idx + 1).padStart(2, '0')}</span>
              <span>${escapeHtml(z.photoCue)}</span>
            </figcaption>
          </figure>
          <div class="shop-card-body">
            <div class="shop-head-row">
              <span class="shop-badge">${escapeHtml(z.markupLevel)}</span>
            </div>
            <h4>${escapeHtml(z.name)}</h4>
            <p class="food-ar-sub">${escapeHtml(z.arabicName)}</p>
            <p class="shop-loc"><span dir="auto">${escapeHtml(z.location)}</span> · <span dir="ltr">${escapeHtml(z.hours)}</span></p>
            <p class="shop-desc">${escapeHtml(z.highlights)}</p>
            <div class="shop-tip-box">
              <p class="shop-tip-text"><strong>在地採購策略：</strong>${escapeHtml(z.proTip)}</p>
              ${
                z.mapsUrl
                  ? `<a href="${escapeHtml(z.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="link-action shop-maps-link">Google Maps 導航 ↗</a>`
                  : ''
              }
            </div>
          </div>
        </article>`
      )
      .join('');

    const compareRowsHtml = (cairoComparison || [])
      .map((row) => {
        const winClass =
          row.winner === 'luxor'
            ? 'win-luxor'
            : row.winner === 'cairo'
            ? 'win-cairo'
            : 'win-either';
        return `
          <tr>
            <td data-label="採購品類"><strong>${escapeHtml(row.category)}</strong></td>
            <td data-label="路克索實查">${escapeHtml(row.luxorNote)}</td>
            <td data-label="開羅哈利利">${escapeHtml(row.cairoNote)}</td>
            <td data-label="建議採購地"><span class="luxor-verdict-pill ${winClass}">${escapeHtml(row.verdict)}</span></td>
          </tr>`;
      })
      .join('');

    overviewMount.innerHTML = `
      <div class="luxor-lead-spread">
        <figure class="luxor-lead-photo">
          <img src="${escapeHtml(meta.photoHero)}" alt="路克索市集 EL-SOUK 木牌坊入口實景" width="720" height="540" decoding="async" />
          <figcaption>${escapeHtml(meta.photoHeroCaption)}</figcaption>
        </figure>
        <div class="luxor-lead-copy">
          <span class="luxor-kicker">UPPER EGYPT FIELD REPORT · AR / JA / FR VERIFIED 2026</span>
          <h3>從東岸神廟牌坊到西岸雪花石膏工坊：路克索怎麼逛才不被宰？</h3>
          <p>${escapeHtml(meta.subtitle)}</p>
          <div class="luxor-meta-strip">
            <div><strong>黃金逛街時段：</strong><span dir="ltr">${escapeHtml(meta.bestHours)}</span></div>
            <div><strong>核心原則：</strong>先去神廟正對面明碼店 <strong>Ata Bazar</strong> 摸底價，西岸石膏避開大巴工廠，大宗磁鐵毛巾留開羅 Jordi／Galal！</div>
          </div>
          <div class="luxor-alabaster-callout">
            <img src="${escapeHtml(meta.photoAlabaster)}" alt="真品埃及方解石雪花石膏透光實測" width="720" height="540" decoding="async" />
            <div>
              <strong>路克索最強必買：天然方解石雪花石膏 4 步驗真</strong>
              <p>① 手機手電筒緊貼底部透溫潤琥珀紋；② 冰涼沉重；③ 輕敲清脆如石；④ 內壁見手工鑿痕。<strong>切記：真品會吸水，不可直接裝水插花！</strong></p>
            </div>
          </div>
        </div>
      </div>

      <div class="luxor-alert-grid" aria-label="2026-2027 路克索重要現場提醒">
        ${alertsHtml}
      </div>

      <div class="section-rule" id="luxor-zones-anchor"><span>路克索 4 大購物街區實景詳解</span></div>
      <div class="shops-grid luxor-zones-grid">${zonesHtml}</div>

      <div class="section-rule" id="luxor-compare-anchor"><span>路克索市集 vs 開羅哈利利：哪裡買最划算？</span></div>
      <div class="luxor-compare-wrap">
        <table class="luxor-compare-table">
          <thead>
            <tr>
              <th>採購品類</th>
              <th>路克索實查行情與優勢</th>
              <th>開羅哈利利對照</th>
              <th>建議採購地</th>
            </tr>
          </thead>
          <tbody>${compareRowsHtml}</tbody>
        </table>
      </div>
    `;
  }

  renderLuxorItems();

  // 6 Verified Honest Shops / Ateliers / Supermarkets
  const shopsMount = document.getElementById('luxor-shops-mount');
  if (shopsMount && Array.isArray(LUXOR_GUIDE.shops)) {
    shopsMount.innerHTML = LUXOR_GUIDE.shops.map((s, idx) => {
      const num = String(idx + 1).padStart(2, '0');
      const priceRows = (s.priceList || [])
        .map((p) => {
          const priceHtml =
            p.minEgp === p.maxEgp ? fmtStack(p.minEgp) : fmtRangeStack(p.minEgp, p.maxEgp);
          return `
            <div class="shop-price-row">
              <span class="shop-price-item">
                ${escapeHtml(p.name)}
                ${p.unit ? `<span class="shop-price-unit">/ ${escapeHtml(p.unit)}</span>` : ''}
              </span>
              <span class="shop-price-val mono">${priceHtml}</span>
            </div>`;
        })
        .join('');
      const sourcePills = renderSourcePillsHtml(s.priceSourceUrls);
      return `
        <article class="shop-card" id="luxor-shop-${escapeHtml(s.id)}">
          <figure class="shop-photo-wrap">
            <img src="${escapeHtml(s.photo)}" alt="${escapeHtml(s.name)} 實景" width="720" height="540" decoding="async" />
            <figcaption class="shop-photo-cue">
              <span class="shop-photo-tag">路克索實景</span>
              <span>${escapeHtml(s.photoCue)}</span>
            </figcaption>
          </figure>
          <div class="shop-card-body">
            <div class="shop-head-row">
              <span class="shop-badge">${num} · ${escapeHtml(s.badge)}</span>
              ${s.priceUpdated ? `<span class="shop-updated mono">${escapeHtml(s.priceUpdated)}</span>` : ''}
            </div>
            <h4>${escapeHtml(s.name)}</h4>
            <p class="shop-loc"><span dir="auto">${escapeHtml(s.location)}</span> · <span dir="ltr">${escapeHtml(s.hours)}</span></p>
            <p class="shop-desc">${escapeHtml(s.highlights)}</p>
            ${
              priceRows
                ? `<div class="shop-price-ledger">
                     <div class="shop-price-head">
                       <span>店內實查品項</span>
                       <span>2026 實查價位</span>
                     </div>
                     ${priceRows}
                     ${
                       s.priceSource || sourcePills
                         ? `<footer class="shop-price-source">
                              ${s.priceSource ? `<span>${escapeHtml(s.priceSource)}</span>` : ''}
                              ${sourcePills ? `<div class="shop-source-links">${sourcePills}</div>` : ''}
                            </footer>`
                         : ''
                     }
                   </div>`
                : ''
            }
            <div class="shop-tip-box">
              <p class="shop-tip-text"><strong>內行提醒：</strong>${escapeHtml(s.proTip)}</p>
              ${
                s.mapsUrl
                  ? `<a href="${escapeHtml(s.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="link-action shop-maps-link">Google Maps 位置與導航 ↗</a>`
                  : ''
              }
            </div>
          </div>
        </article>`;
    }).join('');
  }

  // 5 Luxor-specific Scams + 4 Sa'idi Arabic Rescue Cards
  const scamsMount = document.getElementById('luxor-scams-mount');
  if (scamsMount) {
    const scamsHtml = (LUXOR_GUIDE.scams || [])
      .map(
        (sc, idx) => `
        <article class="scam-card">
          <span class="scam-severity ${sc.severity === '中危' ? 'sev-mid' : ''}">${String(idx + 1).padStart(2, '0')} · ${escapeHtml(sc.severity)}陷阱</span>
          <h4>${escapeHtml(sc.title)}</h4>
          <p style="margin: 0; font-size: 13px; color: var(--ink-secondary);"><strong>套路：</strong>${escapeHtml(sc.trick)}</p>
          <div class="scam-defense"><strong>反制：</strong>${escapeHtml(sc.defense)}</div>
        </article>`
      )
      .join('');

    const saidiHtml = (LUXOR_GUIDE.saidiPhrases || [])
      .map(
        (p) => `
        <article class="phrase-card luxor-saidi-card">
          <span class="phrase-cat">${escapeHtml(p.label)}</span>
          <h3 class="phrase-zh">${escapeHtml(p.chinese)}</h3>
          <div class="phrase-ar arabic-text">${escapeHtml(p.arabic)}</div>
          <div class="phrase-phonetic">${escapeHtml(p.phonetic)}</div>
          <div class="phrase-roman">${escapeHtml(p.roman)}</div>
          <p class="phrase-usage">${escapeHtml(p.usage)}</p>
          <div class="phrase-actions">
            <button type="button" class="btn btn-primary btn-sm js-luxor-phrase-card" data-pid="${escapeHtml(p.id)}" style="flex: 1;">
              大字亮給司機／老闆看
            </button>
            <button type="button" class="btn btn-secondary btn-sm js-luxor-speak" data-ar="${escapeHtml(p.arabic)}" title="語音朗讀">
              🔊 聽發音
            </button>
          </div>
        </article>`
      )
      .join('');

    scamsMount.innerHTML = `
      <div class="scams-grid">${scamsHtml}</div>
      <div class="luxor-saidi-subhead">上埃及薩伊迪阿語救命字卡（點擊即可全螢幕亮字）</div>
      <div class="phrases-grid">${saidiHtml}</div>
    `;

    scamsMount.querySelectorAll('.js-luxor-phrase-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const phrase = (LUXOR_GUIDE.saidiPhrases || []).find((p) => p.id === btn.dataset.pid);
        if (phrase) {
          openVendorCard({
            badge: `LUXOR · ${phrase.label}`,
            arabic: phrase.arabic,
            chinese: phrase.chinese,
            phonetic: phrase.phonetic,
            roman: phrase.roman,
          });
        }
      });
    });

    scamsMount.querySelectorAll('.js-luxor-speak').forEach((btn) => {
      btn.addEventListener('click', () => speakArabic(btn.dataset.ar));
    });
  }

  // 4 Verified Luxor Dining & Tea Stops
  const foodMount = document.getElementById('luxor-food-mount');
  if (foodMount && Array.isArray(LUXOR_GUIDE.foodSpots)) {
    foodMount.innerHTML = LUXOR_GUIDE.foodSpots
      .map((f, idx) => {
        const num = String(idx + 1).padStart(2, '0');
        const priceRows = (f.priceList || [])
          .map((p) => {
            const priceHtml =
              p.minEgp === p.maxEgp ? fmtStack(p.minEgp) : fmtRangeStack(p.minEgp, p.maxEgp);
            return `
              <div class="shop-price-row">
                <span class="shop-price-item">
                  ${escapeHtml(p.name)}
                  ${p.unit ? `<span class="shop-price-unit">/ ${escapeHtml(p.unit)}</span>` : ''}
                </span>
                <span class="shop-price-val mono">${priceHtml}</span>
              </div>`;
          })
          .join('');
        const sourcePills = renderSourcePillsHtml(f.priceSourceUrls);
        return `
          <article class="shop-card food-card" id="luxor-food-${escapeHtml(f.id)}">
            <figure class="shop-photo-wrap">
              <img src="${escapeHtml(f.photo)}" alt="${escapeHtml(f.name)} 周邊實景" width="720" height="540" decoding="async" />
              <figcaption class="shop-photo-cue">
                <span class="shop-photo-tag">路克索餐飲</span>
                <span>${escapeHtml(f.photoCue)}</span>
              </figcaption>
            </figure>
            <div class="shop-card-body">
              <div class="shop-head-row">
                <span class="shop-badge">${num} · ${escapeHtml(f.badge)}</span>
                ${f.priceUpdated ? `<span class="shop-updated mono">${escapeHtml(f.priceUpdated)}</span>` : ''}
              </div>
              <h4>${escapeHtml(f.name)}</h4>
              ${f.arabicName ? `<p class="food-ar-sub">${escapeHtml(f.arabicName)}</p>` : ''}
              <p class="shop-loc">
                ${f.walkTime ? `<span class="food-walk-pill">${escapeHtml(f.walkTime)}</span>` : ''}
                <span dir="auto">${escapeHtml(f.location)}</span> · <span dir="ltr">${escapeHtml(f.hours)}</span>
              </p>
              <p class="shop-desc">${escapeHtml(f.highlights)}</p>
              ${f.mustOrder ? `<div class="food-must-order"><strong>必點招牌：</strong>${escapeHtml(f.mustOrder)}</div>` : ''}
              ${
                priceRows
                  ? `<div class="shop-price-ledger">
                       <div class="shop-price-head">
                         <span>招牌餐點與飲品</span>
                         <span>2026 實查價位</span>
                       </div>
                       ${priceRows}
                       ${
                         f.priceSource || sourcePills
                           ? `<footer class="shop-price-source">
                                ${f.priceSource ? `<span>${escapeHtml(f.priceSource)}</span>` : ''}
                                ${sourcePills ? `<div class="shop-source-links">${sourcePills}</div>` : ''}
                              </footer>`
                           : ''
                       }
                     </div>`
                  : ''
              }
              <div class="shop-tip-box">
                <p class="shop-tip-text"><strong>點餐與現金提醒：</strong>${escapeHtml(f.diningTip)}</p>
                ${
                  f.mapsUrl
                    ? `<a href="${escapeHtml(f.mapsUrl)}" target="_blank" rel="noopener noreferrer" class="link-action shop-maps-link">Google Maps 位置與導航 ↗</a>`
                    : ''
                }
              </div>
            </div>
          </article>`;
      })
      .join('');
  }

  // Trilingual Sources Bibliography
  const sourcesMount = document.getElementById('luxor-sources-mount');
  if (sourcesMount && Array.isArray(LUXOR_GUIDE.sources)) {
    const arCount = LUXOR_GUIDE.sources.filter((s) => s.lang === 'AR').length;
    const jaCount = LUXOR_GUIDE.sources.filter((s) => s.lang === 'JA').length;
    const frCount = LUXOR_GUIDE.sources.filter((s) => s.lang === 'FR').length;
    sourcesMount.innerHTML = `
      <div class="luxor-sources-box">
        <p class="luxor-sources-lead">
          本頁路克索價格與現地情報由 <strong>3 位獨立多語查證代理</strong>交叉比對完成：
          阿拉伯語在地新聞與型錄（${arCount} 篇）＋ 日語 2025–2026 實買收據與票根（${jaCount} 篇）＋ 法語深度在地指南（${frCount} 篇）與官方菜單。所有來源均可點擊查驗（離線時以本機資料瀏覽）：
        </p>
        <div class="shop-source-links">${renderSourcePillsHtml(LUXOR_GUIDE.sources)}</div>
      </div>`;
  }
}

function renderLuxorItems() {
  if (!LUXOR_GUIDE) return;
  const filterBar = document.getElementById('luxor-items-filter-bar');
  const itemsMount = document.getElementById('luxor-items-mount');
  if (!itemsMount) return;

  const categories = LUXOR_GUIDE.itemCategories || [];
  const allItems = LUXOR_GUIDE.items || [];

  if (filterBar) {
    filterBar.innerHTML = categories
      .map((c) => {
        const count =
          c.id === 'all' ? allItems.length : allItems.filter((item) => item.category === c.id).length;
        const active = state.luxorCategory === c.id;
        return `<button type="button" class="chip js-luxor-cat ${active ? 'active' : ''}" data-lcat="${escapeHtml(c.id)}" aria-pressed="${active ? 'true' : 'false'}">${escapeHtml(c.label)} (${count})</button>`;
      })
      .join('');

    filterBar.querySelectorAll('.js-luxor-cat').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.luxorCategory = btn.dataset.lcat || 'all';
        renderLuxorItems();
      });
    });
  }

  const visibleItems =
    state.luxorCategory === 'all'
      ? allItems
      : allItems.filter((item) => item.category === state.luxorCategory);

  itemsMount.innerHTML = visibleItems
    .map((item) => {
      const payMeta = getPayCurrencyMeta(item.bestPayCurrency);
      const sourcePills = renderSourcePillsHtml(item.sources);
      return `
        <article class="luxor-item-card" id="luxor-item-${escapeHtml(item.id)}">
          <div class="luxor-item-head">
            <span class="luxor-item-cat">${escapeHtml(item.categoryLabel)}</span>
            <span class="luxor-item-verdict">${escapeHtml(item.verdictBadge)}</span>
            <span class="pay-badge ${payMeta.badgeClass}">${escapeHtml(payMeta.shortLabel)}</span>
          </div>
          <h4>${escapeHtml(item.name)}</h4>
          <p class="luxor-item-sub">
            <span>${escapeHtml(item.enName)}</span>
            <span class="arabic-text" lang="ar" dir="rtl">${escapeHtml(item.arabic)}</span>
          </p>

          <div class="luxor-price-band">
            <div class="luxor-price-col is-fair">
              <span class="luxor-price-k">實查合理價 / ${escapeHtml(item.unit)}</span>
              <strong class="luxor-price-v mono">${fmtRangeStack(item.fairMinEgp, item.fairMaxEgp)}</strong>
            </div>
            <div class="luxor-price-col is-ask">
              <span class="luxor-price-k">觀光區常見開價</span>
              <strong class="luxor-price-v mono">${fmtStack(item.touristAskEgp)}</strong>
            </div>
          </div>

          <p class="luxor-item-note"><strong>哪裡買：</strong>${escapeHtml(item.whereToBuy)}</p>
          <p class="luxor-item-note"><strong>真偽與避坑：</strong>${escapeHtml(item.authenticityCheck)}</p>
          <p class="luxor-item-note luxor-item-srcnote">${escapeHtml(item.priceNote)}</p>

          ${sourcePills ? `<div class="shop-source-links" style="margin-top: 6px;">${sourcePills}</div>` : ''}

          <div class="luxor-item-actions">
            <button type="button" class="btn btn-primary btn-sm js-luxor-haggle" data-ask="${item.touristAskEgp}" data-name="${escapeHtml(item.name)}">帶入殺價試算</button>
            <button type="button" class="btn btn-secondary btn-sm js-luxor-flash" data-egp="${item.fairMinEgp}" data-ar="${escapeHtml(item.arabic)}" data-name="${escapeHtml(item.name)}">亮目標底價</button>
          </div>
        </article>`;
    })
    .join('');

  itemsMount.querySelectorAll('.js-luxor-haggle').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ask = Number(btn.dataset.ask) || 500;
      state.haggle.itemId = '';
      state.haggle.inputCurrency = 'EGP';
      state.haggle.rawAsk = ask;
      state.haggle.askingPriceEgp = ask;
      state.haggle.zoneType = 'entrance';
      syncHaggleInputsFromState();
      switchTab('haggle', { scrollToMain: true });
      showToast(`已將「${btn.dataset.name}」常見開價 ${ask} EGP 帶入殺價試算`);
    });
  });

  itemsMount.querySelectorAll('.js-luxor-flash').forEach((btn) => {
    btn.addEventListener('click', () => {
      const egp = Number(btn.dataset.egp) || 100;
      const card = buildCounterOfferCard(egp, state.rates);
      openVendorCard({
        badge: `LUXOR TARGET · ${btn.dataset.name}`,
        arabic: card.arabic,
        bigEgp: `${card.amountEgp.toLocaleString('en-US')} EGP`,
        usdSub: `≈ ${card.usdEquivalent} USD`,
        egpWarn: 'EGP ONLY · NOT USD（付埃鎊現金）',
        chinese: `${btn.dataset.name}：目標底價 ${egp} EGP`,
        phonetic: `${card.phonetic}（${card.fxSummary}）`,
        roman: `${card.roman} · ${btn.dataset.ar}`,
      });
    });
  });
}

// ==================== Panel 4: Arabic Cards & Eastern Numerals Decoder ====================
function initArabicPanel() {
  const keypad = document.getElementById('arabic-keypad');
  const digits = [
    ['٠', '0'],
    ['١', '1'],
    ['٢', '2'],
    ['٣', '3'],
    ['٤', '4'],
    ['٥', '5'],
    ['٦', '6'],
    ['٧', '7'],
    ['٨', '8'],
    ['٩', '9'],
    ['٠٠', '00'],
    ['٥٠', '50'],
  ];

  if (keypad) {
    keypad.innerHTML = digits
      .map(
        ([ar, west]) => `
        <button type="button" class="key-btn js-ar-key" data-ar="${ar}">
          <span class="key-ar">${ar}</span>
          <span class="key-west">${west}</span>
        </button>`
      )
      .join('');

    keypad.querySelectorAll('.js-ar-key').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.decoderIsSample) {
          state.decoderDigits = btn.dataset.ar;
          state.decoderIsSample = false;
        } else if (state.decoderDigits.length < 8) {
          state.decoderDigits =
            state.decoderDigits === '٠' ? btn.dataset.ar : state.decoderDigits + btn.dataset.ar;
        }
        renderDecoderOutput();
      });
    });
  }

  document.getElementById('decoder-backspace')?.addEventListener('click', () => {
    state.decoderIsSample = false;
    state.decoderDigits = state.decoderDigits.slice(0, -1);
    renderDecoderOutput();
  });

  document.getElementById('decoder-clear')?.addEventListener('click', () => {
    state.decoderIsSample = false;
    state.decoderDigits = '';
    renderDecoderOutput();
  });

  document.getElementById('decoder-send-haggle')?.addEventListener('click', () => {
    const decoded = decodeEasternArabic(state.decoderDigits);
    if (decoded.value > 0) {
      state.haggle.inputCurrency = 'EGP';
      state.haggle.rawAsk = decoded.value;
      state.haggle.askingPriceEgp = decoded.value;
      state.haggle.zoneType = 'deep';
      syncHaggleInputsFromState();
      switchTab('haggle', { scrollToMain: true });
      showToast(`已將標價 ${decoded.value} EGP 帶入殺價計算機`);
    }
  });

  const phrasesGrid = document.getElementById('phrases-grid');
  if (phrasesGrid) {
    phrasesGrid.innerHTML = ARABIC_PHRASES.map(
      (p) => `
      <article class="phrase-card">
        <span class="phrase-cat">${escapeHtml(p.category)}</span>
        <h3 class="phrase-zh">${escapeHtml(p.chinese)}</h3>
        <div class="phrase-ar arabic-text">${escapeHtml(p.arabic)}</div>
        <div class="phrase-phonetic">中文諧音：${escapeHtml(p.phonetic)}</div>
        <div class="phrase-roman">${escapeHtml(p.roman)}</div>
        <p class="phrase-usage">${escapeHtml(p.usage)}</p>
        <div class="phrase-actions">
          <button type="button" class="btn btn-primary btn-sm js-vendor-card" data-pid="${p.id}" style="flex: 1;">
            大字亮給老闆看
          </button>
          <button type="button" class="btn btn-secondary btn-sm js-speak-ar" data-ar="${escapeHtml(p.arabic)}" title="語音朗讀">
            🔊 聽發音
          </button>
        </div>
      </article>`
    ).join('');

    phrasesGrid.querySelectorAll('.js-vendor-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        const phrase = ARABIC_PHRASES.find((p) => p.id === btn.dataset.pid);
        if (phrase) openVendorCard(phrase);
      });
    });

    phrasesGrid.querySelectorAll('.js-speak-ar').forEach((btn) => {
      btn.addEventListener('click', () => speakArabic(btn.dataset.ar));
    });
  }

  renderDecoderOutput();
}

function renderDecoderOutput() {
  const arOut = document.getElementById('decoder-ar-out');
  const egpOut = document.getElementById('decoder-egp-out');
  const fxOut = document.getElementById('decoder-fx-out');
  if (!arOut) return;

  const decoded = decodeEasternArabic(state.decoderDigits);
  arOut.textContent = state.decoderDigits || '٠';
  egpOut.textContent = `${decoded.value.toLocaleString('en-US')} EGP`;
  fxOut.textContent = `≈ ${formatPrice(decoded.value, 'USD', state.rates)} USD · ${formatPrice(decoded.value, 'TWD', state.rates)}`;
}

function speakArabic(text) {
  if (!('speechSynthesis' in window)) {
    showToast('此瀏覽器不支援語音朗讀，可直接用大字卡給老闆看');
    return;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = 'ar-EG';
  utter.rate = 0.85;
  window.speechSynthesis.speak(utter);
  showToast('正在朗讀開羅阿語發音...');
}

function openVendorCard({
  badge = 'SHOW TO VENDOR · 亮給老闆看',
  arabic,
  bigEgp = '',
  usdSub = '',
  egpWarn = '',
  chinese,
  phonetic,
  roman = '',
}) {
  const modal = document.getElementById('vendor-modal');
  const content = document.getElementById('vendor-modal-content');
  content.innerHTML = `
    <span class="vendor-card-badge">${escapeHtml(badge)}</span>
    <div class="vendor-card-ar">${escapeHtml(arabic)}</div>
    ${bigEgp ? `<div class="vendor-card-big-egp">${escapeHtml(bigEgp)}</div>` : ''}
    ${
      usdSub || egpWarn
        ? `<div style="display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-bottom: 10px;">
             ${usdSub ? `<span class="vendor-card-usd-sub">${escapeHtml(usdSub)}</span>` : ''}
             ${egpWarn ? `<span class="vendor-card-egp-warn">⚠ ${escapeHtml(egpWarn)}</span>` : ''}
           </div>`
        : ''
    }
    <p class="vendor-card-zh">${escapeHtml(chinese)}</p>
    <p class="vendor-card-phonetic">${escapeHtml(phonetic)}${roman ? `<br/>${escapeHtml(roman)}` : ''}</p>
    <div style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
      <button type="button" class="btn btn-brass" id="vendor-speak-btn">🔊 朗讀給老闆聽</button>
      <button type="button" class="btn" style="background: rgba(255,255,255,0.14); color: #fff;" id="vendor-close-btn">關閉</button>
    </div>
  `;
  modal.classList.add('open');
  document.getElementById('vendor-speak-btn').addEventListener('click', () => speakArabic(arabic));
  document.getElementById('vendor-close-btn').addEventListener('click', () => modal.classList.remove('open'));
}

// ==================== Panel 5: Checklist & Budget Tracker ====================
function initChecklistControls() {
  const budgetInput = document.getElementById('budget-egp-input');
  if (budgetInput) {
    budgetInput.value = state.budgetEgp;
    budgetInput.addEventListener('input', () => {
      state.budgetEgp = Math.max(0, Number(budgetInput.value) || 0);
      saveState();
      renderChecklistPanel();
    });
  }

  const packsRow = document.getElementById('preset-packs-row');
  if (packsRow) {
    packsRow.innerHTML = PRESET_PACKS.map(
      (pack) => `
      <div class="pack-card">
        <h4>${escapeHtml(pack.name)}</h4>
        <p>${escapeHtml(pack.desc)}</p>
        <button type="button" class="btn btn-secondary btn-sm js-load-pack" data-pack="${pack.id}" style="margin-top: auto;">
          ＋ 一鍵載入此套餐
        </button>
      </div>`
    ).join('');

    packsRow.querySelectorAll('.js-load-pack').forEach((btn) => {
      btn.addEventListener('click', () => loadPresetPack(btn.dataset.pack));
    });
  }

  document.getElementById('custom-item-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const nameInput = document.getElementById('custom-item-name');
    const targetInput = document.getElementById('custom-item-target');
    const qtyInput = document.getElementById('custom-item-qty');
    const name = nameInput.value.trim();
    if (!name) return;

    state.checklist.push({
      uid: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      customName: name,
      customTargetEgp: Math.max(0, Number(targetInput.value) || 0),
      qty: Math.max(1, Number(qtyInput.value) || 1),
      purchased: false,
      actualPaidEgp: '',
    });
    nameInput.value = '';
    targetInput.value = '';
    qtyInput.value = '1';
    saveState();
    updateChecklistBadge();
    renderChecklistPanel();
    showToast(`已新增自訂品項「${name}」`);
  });

  document.getElementById('export-md-btn')?.addEventListener('click', async () => {
    const md = exportChecklistMarkdown(state.checklist, ITEMS, state.currency, state.rates);
    try {
      await navigator.clipboard.writeText(md);
      showToast('已複製 Markdown 採購清單到剪貼簿！');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast('已複製 Markdown 採購清單！');
    }
  });

  document.getElementById('print-guide-btn')?.addEventListener('click', () => window.print());

  document.getElementById('clear-checklist-btn')?.addEventListener('click', () => {
    if (!state.checklist.length) return;
    state.checklist = [];
    saveState();
    updateChecklistBadge();
    renderCatalogGrid();
    renderChecklistPanel();
    showToast('已清空採購清單');
  });
}

function loadPresetPack(packId) {
  const pack = PRESET_PACKS.find((p) => p.id === packId);
  if (!pack) return;
  let added = 0;
  for (const id of pack.itemIds) {
    if (!isInChecklist(id)) {
      state.checklist.push({
        uid: `it_${Date.now()}_${id}`,
        itemId: id,
        qty: 1,
        purchased: false,
        actualPaidEgp: '',
      });
      added += 1;
    }
  }
  saveState();
  updateChecklistBadge();
  renderCatalogGrid();
  renderChecklistPanel();
  showToast(added > 0 ? `已載入「${pack.name}」（新增 ${added} 項）` : `此套餐品項皆已在你的清單中！`);
}

function renderChecklistPanel() {
  const banner = document.getElementById('budget-banner');
  const container = document.getElementById('checklist-container');
  const fxHint = document.getElementById('budget-fx-hint');
  const statusText = document.getElementById('budget-status-text');
  const fillBar = document.getElementById('budget-fill-bar');

  const summary = computeChecklistSummary(state.checklist, ITEMS, state.budgetEgp);

  if (fxHint) {
    fxHint.textContent = `≈ ${formatPrice(state.budgetEgp, 'TWD', state.rates)} / ${formatPrice(state.budgetEgp, 'USD', state.rates)}`;
  }

  if (statusText) {
    statusText.textContent = summary.overBudget
      ? `超出預算 ${fmt(Math.abs(summary.remainingBudgetEgp))}！`
      : `剩餘預算 ${fmt(summary.remainingBudgetEgp)}（已用 ${summary.budgetUsedPct}%）`;
    statusText.style.color = summary.overBudget ? 'var(--accent-terracotta)' : 'var(--accent-olive)';
  }

  if (fillBar) {
    fillBar.style.width = `${summary.budgetUsedPct}%`;
    fillBar.classList.toggle('over', summary.overBudget);
  }

  if (banner) {
    banner.innerHTML = `
      <div class="budget-stat">
        <span class="budget-stat-label">清單進度（已買 / 總項）</span>
        <span class="budget-stat-val">${summary.purchasedCount} / ${summary.itemCount} 項</span>
      </div>
      <div class="budget-stat">
        <span class="budget-stat-label">預估合理總花費</span>
        <span class="budget-stat-val" style="color: var(--accent-brass);">${fmtRange(summary.estimatedMinEgp, summary.estimatedMaxEgp)}</span>
      </div>
      <div class="budget-stat">
        <span class="budget-stat-label">實際已花費</span>
        <span class="budget-stat-val">${fmt(summary.actualSpentEgp)}</span>
      </div>
      <div class="budget-stat savings-tile">
        <span class="budget-stat-label">殺價戰績（比開價省下）</span>
        <span class="budget-stat-val">${fmt(summary.savedVsTouristEgp)}</span>
      </div>
    `;
  }

  if (!container) return;

  if (!state.checklist.length) {
    container.innerHTML = `
      <div class="empty-state">
        <p style="margin: 0 0 10px; font-size: 15px; font-weight: 600;">你的哈利利採購清單還是空的</p>
        <p style="margin: 0 0 15px; font-size: 13px;">點上方任一「一鍵載入套餐」，或回到「採購大全」挑貨！</p>
        <button type="button" class="btn btn-primary btn-sm" id="empty-go-catalog">前往採購大全挑貨 →</button>
      </div>`;
    document.getElementById('empty-go-catalog')?.addEventListener('click', () => switchTab('catalog', { scrollToMain: true }));
    return;
  }

  container.innerHTML = state.checklist
    .map((entry) => {
      const item = entry.itemId ? ITEMS.find((i) => i.id === entry.itemId) : null;
      const title = item ? item.name : entry.customName || '自訂品項';
      const targetRangeText = item
        ? fmtRange(item.fairMinEgp * entry.qty, item.fairMaxEgp * entry.qty)
        : fmt((entry.customTargetEgp || 0) * entry.qty);

      return `
        <div class="check-row ${entry.purchased ? 'purchased' : ''}" data-uid="${entry.uid}">
          <button type="button" class="check-toggle js-check-toggle" data-uid="${entry.uid}" aria-label="標記已購入">
            ${entry.purchased ? '✓' : ''}
          </button>

          <div>
            <p class="check-title">${escapeHtml(title)}</p>
            <div class="check-meta">
              <span>目標總價：<strong class="mono" style="color: var(--accent-brass);">${targetRangeText}</strong></span>
              ${item ? `<span>區域：${escapeHtml(item.bestSpot.slice(0, 26))}${item.bestSpot.length > 26 ? '…' : ''}</span>` : ''}
            </div>
          </div>

          <div class="check-controls">
            <div class="qty-box" aria-label="調整數量">
              <button type="button" class="js-qty-dec" data-uid="${entry.uid}" aria-label="減少數量">−</button>
              <span>${entry.qty}</span>
              <button type="button" class="js-qty-inc" data-uid="${entry.uid}" aria-label="增加數量">＋</button>
            </div>

            <label class="paid-input-wrap">
              實付(EGP)
              <input type="number" class="js-paid-input" data-uid="${entry.uid}" min="0" step="10" placeholder="選填" value="${entry.actualPaidEgp === '' ? '' : entry.actualPaidEgp}" />
            </label>

            ${item ? `<button type="button" class="btn btn-ghost btn-sm js-check-detail" data-id="${item.id}">驗貨</button>` : ''}
            <button type="button" class="btn btn-danger-ghost btn-sm js-check-remove" data-uid="${entry.uid}" aria-label="移除">✕</button>
          </div>
        </div>`;
    })
    .join('');

  container.querySelectorAll('.js-check-toggle').forEach((btn) => {
    btn.addEventListener('click', () => {
      const entry = state.checklist.find((e) => e.uid === btn.dataset.uid);
      if (!entry) return;
      entry.purchased = !entry.purchased;
      saveState();
      renderChecklistPanel();
    });
  });

  container.querySelectorAll('.js-qty-dec').forEach((btn) => {
    btn.addEventListener('click', () => {
      const entry = state.checklist.find((e) => e.uid === btn.dataset.uid);
      if (!entry) return;
      entry.qty = Math.max(1, entry.qty - 1);
      saveState();
      renderChecklistPanel();
    });
  });

  container.querySelectorAll('.js-qty-inc').forEach((btn) => {
    btn.addEventListener('click', () => {
      const entry = state.checklist.find((e) => e.uid === btn.dataset.uid);
      if (!entry) return;
      entry.qty += 1;
      saveState();
      renderChecklistPanel();
    });
  });

  container.querySelectorAll('.js-paid-input').forEach((input) => {
    input.addEventListener('change', () => {
      const entry = state.checklist.find((e) => e.uid === input.dataset.uid);
      if (!entry) return;
      if (input.value === '') {
        entry.actualPaidEgp = '';
      } else {
        entry.actualPaidEgp = Math.max(0, Number(input.value) || 0);
        entry.purchased = true;
      }
      saveState();
      renderChecklistPanel();
    });
  });

  container.querySelectorAll('.js-check-detail').forEach((btn) => {
    btn.addEventListener('click', () => openItemModal(btn.dataset.id));
  });

  container.querySelectorAll('.js-check-remove').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.checklist = state.checklist.filter((e) => e.uid !== btn.dataset.uid);
      saveState();
      updateChecklistBadge();
      renderCatalogGrid();
      renderChecklistPanel();
    });
  });
}

// ==================== Rate Settings Modal ====================
function initRateModal() {
  const modal = document.getElementById('rate-modal');
  const twdInput = document.getElementById('rate-twd-input');
  const usdInput = document.getElementById('rate-usd-input');

  document.getElementById('open-rates-btn')?.addEventListener('click', () => {
    twdInput.value = state.rates.EGP_PER_TWD;
    usdInput.value = state.rates.EGP_PER_USD;
    modal.classList.add('open');
  });

  document.getElementById('close-rate-modal')?.addEventListener('click', () => modal.classList.remove('open'));

  document.getElementById('reset-rates-btn')?.addEventListener('click', () => {
    state.rates = { ...DEFAULT_RATES };
    twdInput.value = state.rates.EGP_PER_TWD;
    usdInput.value = state.rates.EGP_PER_USD;
    saveState();
    renderAllDynamicViews();
    showToast('已恢復 2026 基準匯率');
  });

  document.getElementById('save-rates-btn')?.addEventListener('click', () => {
    const twd = Number(twdInput.value);
    const usd = Number(usdInput.value);
    if (twd > 0 && usd > 0) {
      state.rates = { EGP_PER_TWD: twd, EGP_PER_USD: usd };
      saveState();
      renderAllDynamicViews();
      modal.classList.remove('open');
      showToast(`已套用匯率：1 USD = ${usd} EGP · 1 TWD = ${twd} EGP`);
    }
  });
}

// ==================== Bootstrap ====================
function init() {
  loadState();
  applyTheme(state.theme);
  applyHeroCollapsed(state.heroCollapsed);

  // Dual Theme Toggle
  document.getElementById('theme-toggle-btn')?.addEventListener('click', () => {
    const next = state.theme === 'night' ? 'day' : 'night';
    applyTheme(next);
    saveState();
    showToast(next === 'night' ? '已切換至墨夜閱讀模式' : '已切換至紙本高對比模式');
  });

  // Hero Collapse Toggle
  document.getElementById('hero-collapse-toggle')?.addEventListener('click', () => {
    applyHeroCollapsed(!state.heroCollapsed);
    saveState();
  });

  // Bind desktop tabs + mobile thumb dock buttons
  document.querySelectorAll('.nav-tab, .dock-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab, { scrollToMain: btn.classList.contains('dock-btn') });
    });
  });

  document.getElementById('brand-home-btn')?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  // Bind Hero CTAs
  document.getElementById('hero-start-haggle')?.addEventListener('click', () => {
    switchTab('haggle', { scrollToMain: true });
  });

  document.getElementById('hero-load-pack')?.addEventListener('click', () => {
    loadPresetPack('essential');
    switchTab('checklist', { scrollToMain: true });
  });

  document.getElementById('hero-go-shops')?.addEventListener('click', () => {
    switchTab('map', { scrollToMain: true });
    setTimeout(() => {
      document.getElementById('honest-shops-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  });

  document.getElementById('hero-go-food')?.addEventListener('click', () => {
    switchTab('map', { scrollToMain: true });
    setTimeout(() => {
      document.getElementById('food-spots-anchor')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  });

  document.getElementById('hero-go-luxor')?.addEventListener('click', () => {
    switchTab('luxor', { scrollToMain: true });
  });

  document.querySelectorAll('.js-map-jump, .js-luxor-jump').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.target;
      if (targetId) {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });

  // Currency switcher
  document.querySelectorAll('.currency-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.currency === state.currency);
    btn.addEventListener('click', () => setCurrency(btn.dataset.currency));
  });

  // Catalog view mode switcher (Cards vs Ultra-Fast Price Table)
  document.querySelectorAll('.view-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.catalog.viewMode);
    btn.addEventListener('click', () => {
      state.catalog.viewMode = btn.dataset.view;
      document.querySelectorAll('.view-btn').forEach((b) => b.classList.toggle('active', b === btn));
      saveState();
      renderCatalogGrid();
    });
  });

  // Catalog search, sort, quick filters
  document.getElementById('catalog-search')?.addEventListener('input', (e) => {
    state.catalog.search = e.target.value;
    state.catalog.zoneId = 'all';
    renderCatalogGrid();
  });

  document.getElementById('catalog-sort')?.addEventListener('change', (e) => {
    state.catalog.sortBy = e.target.value;
    renderCatalogGrid();
  });

  document.querySelectorAll('.quick-filters .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      state.catalog.tierOnly = chip.dataset.tier;
      state.catalog.zoneId = 'all';
      document.querySelectorAll('.quick-filters .chip').forEach((c) => c.classList.toggle('active', c === chip));
      renderCatalogGrid();
    });
  });

  // Close modals on backdrop click or Escape
  ['item-modal', 'rate-modal', 'vendor-modal'].forEach((id) => {
    const el = document.getElementById(id);
    el?.addEventListener('click', (e) => {
      if (e.target === el) el.classList.remove('open');
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
    }
  });

  // Initialize all sections
  initStreetCommandBar();
  renderCategoryStrip();
  initHagglePanel();
  initArabicPanel();
  initChecklistControls();
  initRateModal();
  initMapControls();
  renderBazaarMap();
  renderHonestShopsAndScams();
  updateChecklistBadge();
  renderAllDynamicViews();

  const validHashTabs = ['catalog', 'haggle', 'map', 'luxor', 'arabic', 'checklist'];
  const applyHashRoute = (hashRaw, behavior = 'auto') => {
    const hashTab = String(hashRaw || '').replace('#', '');
    if (hashTab === 'food') {
      switchTab('map', { scrollToMain: false, scrollBehavior: behavior });
      setTimeout(() => {
        document.getElementById('food-spots-anchor')?.scrollIntoView({ behavior, block: 'start' });
      }, 100);
      return;
    }
    if (validHashTabs.includes(hashTab)) {
      switchTab(hashTab, { scrollToMain: hashTab !== 'catalog', scrollBehavior: behavior });
    }
  };

  applyHashRoute(window.location.hash, 'auto');
  window.addEventListener('hashchange', () => {
    applyHashRoute(window.location.hash, 'smooth');
  });

  initOfflineSupport();
}

// ==================== Full Offline PWA Support ====================
function initOfflineSupport() {
  const banner = document.getElementById('offline-banner');
  const btn = document.getElementById('offline-cache-btn');
  const dot = document.getElementById('offline-dot');
  const text = document.getElementById('offline-status-text');

  const syncNetworkBanner = () => {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (banner) banner.hidden = !offline;
    if (offline && text && !btn?.classList.contains('is-ready')) {
      text.textContent = '離線瀏覽中';
    }
  };

  syncNetworkBanner();
  window.addEventListener('online', () => {
    syncNetworkBanner();
    showToast('網路已恢復連線');
  });
  window.addEventListener('offline', () => {
    syncNetworkBanner();
    showToast('已切換為離線模式，所有行情、殺價計算與已快取照片皆可正常瀏覽');
  });

  const setOfflinePill = (mode, label) => {
    if (!btn || !text) return;
    btn.classList.remove('is-ready', 'is-busy');
    if (mode === 'ready') btn.classList.add('is-ready');
    if (mode === 'busy') btn.classList.add('is-busy');
    if (dot) dot.dataset.state = mode;
    text.textContent = label;
  };

  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) {
    setOfflinePill('idle', '請由網址開啟啟用離線');
    return;
  }

  let swReg = null;
  let userTriggered = false;

  const handleStatusMessage = (payload) => {
    if (!payload || payload.type !== 'OFFLINE_PROGRESS') return;
    const { cached, total, ready } = payload;
    if (ready) {
      setOfflinePill('ready', `✓ 離線就緒（全站 ${total} 檔）`);
      if (userTriggered) {
        userTriggered = false;
        showToast(`離線版已完整快取（開羅＋路克索共 ${total} 檔），開飛航模式也能暢看！`);
      }
    } else if (cached > 0) {
      setOfflinePill('busy', `離線快取中 ${cached}/${total}`);
    } else {
      setOfflinePill('idle', '點此下載完整離線版');
    }
  };

  navigator.serviceWorker.addEventListener('message', (event) => {
    handleStatusMessage(event.data);
  });

  const requestSwStatus = async () => {
    try {
      const reg = swReg || (await navigator.serviceWorker.ready);
      const worker = reg.active || navigator.serviceWorker.controller;
      if (worker) {
        worker.postMessage({ type: 'GET_OFFLINE_STATUS' });
      }
    } catch {
      // Ignore SW status query failures
    }
  };

  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => {
      swReg = reg;
      if (reg.active) {
        requestSwStatus();
      } else {
        navigator.serviceWorker.ready.then(() => requestSwStatus());
      }
    })
    .catch(() => {
      setOfflinePill('idle', '離線快取待啟用');
    });

  btn?.addEventListener('click', async () => {
    if (navigator.onLine === false) {
      showToast('目前處於離線狀態，已快取內容可直接使用！');
      return;
    }
    userTriggered = true;
    setOfflinePill('busy', '正在打包離線圖庫…');
    try {
      const reg = swReg || (await navigator.serviceWorker.ready);
      const worker = reg.active || navigator.serviceWorker.controller;
      if (worker) {
        worker.postMessage({ type: 'CACHE_ALL_OFFLINE' });
      } else {
        userTriggered = false;
        setOfflinePill('idle', '請重新整理啟用離線');
      }
    } catch {
      userTriggered = false;
      setOfflinePill('idle', '離線快取失敗，請重試');
    }
  });
}

document.addEventListener('DOMContentLoaded', init);

