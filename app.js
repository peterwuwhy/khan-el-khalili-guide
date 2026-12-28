/**
 * 埃及哈利利市集採購全書 — 互動應用程式控制器 (v2 Street-Ready UX & Dual Bazaar Theme)
 */

import {
  DEFAULT_RATES,
  CATEGORIES,
  ITEMS,
  ZONES,
  HONEST_SHOPS,
  SCAMS,
  ARABIC_PHRASES,
  PRESET_PACKS,
} from './data.js';

import {
  formatPrice,
  formatPriceRange,
  calculateHaggleStrategy,
  decodeEasternArabic,
  encodeEasternArabic,
  filterAndSortItems,
  computeChecklistSummary,
  exportChecklistMarkdown,
  buildCounterOfferCard,
} from './logic.js';

const STORAGE_KEY = 'khan_el_khalili_guide_v2';

// ==================== Application State ====================
const state = {
  theme: 'night', // 'night' (哈利利燈籠夜景) | 'day' (開羅白晝砂岩)
  heroCollapsed: false,
  activeTab: 'catalog',
  currency: 'EGP', // 'EGP' | 'TWD' | 'USD'
  rates: { ...DEFAULT_RATES },
  quickAskEgp: 1000,
  catalog: {
    category: 'all',
    search: '',
    tierOnly: 'all',
    sortBy: 'recommended',
    viewMode: 'cards', // 'cards' | 'table'
  },
  haggle: {
    itemId: '',
    askingPriceEgp: 1200,
    quantity: 1,
    zoneType: 'middle',
  },
  selectedZoneId: 'fixed',
  decoderDigits: '١٥٠',
  decoderIsSample: true,
  budgetEgp: 5000,
  checklist: [],
  checkedQualityMap: {},
};

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || localStorage.getItem('khan_el_khalili_guide_v1') || 'null');
    if (!saved || typeof saved !== 'object') return;
    if (['night', 'day'].includes(saved.theme)) state.theme = saved.theme;
    if (typeof saved.heroCollapsed === 'boolean') state.heroCollapsed = saved.heroCollapsed;
    if (['EGP', 'TWD', 'USD'].includes(saved.currency)) state.currency = saved.currency;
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

// ==================== Dual Khan el-Khalili Theme ====================
function applyTheme(theme) {
  state.theme = theme === 'day' ? 'day' : 'night';
  document.documentElement.setAttribute('data-theme', state.theme);

  const icon = document.getElementById('theme-toggle-icon');
  const label = document.getElementById('theme-toggle-label');
  const metaTheme = document.getElementById('meta-theme-color');

  if (state.theme === 'night') {
    if (icon) icon.textContent = '🌙';
    if (label) label.textContent = '燈籠夜';
    if (metaTheme) metaTheme.setAttribute('content', '#1B140E');
  } else {
    if (icon) icon.textContent = '☀️';
    if (label) label.textContent = '砂岩晝';
    if (metaTheme) metaTheme.setAttribute('content', '#F5EFE3');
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
    text.textContent = state.heroCollapsed
      ? '展開市集導覽橫幅 ▼'
      : '收合橫幅（純實戰模式）▲';
  }
}

// ==================== ⚡ Instant Street Command Bar ====================
function initStreetCommandBar() {
  const quickInput = document.getElementById('quick-ask-input');
  if (quickInput) {
    quickInput.value = state.quickAskEgp;
    quickInput.addEventListener('input', () => {
      state.quickAskEgp = Math.max(0, Number(quickInput.value) || 0);
      renderStreetCommandBar();
    });
  }

  document.getElementById('sq-flash-offer-btn')?.addEventListener('click', () => {
    const res = calculateHaggleStrategy({
      askingPriceEgp: state.quickAskEgp,
      zoneType: 'middle',
      quantity: 1,
    });
    if (!res.valid) {
      showToast('請先輸入老闆喊價 (EGP)');
      quickInput?.focus();
      return;
    }
    const card = buildCounterOfferCard(res.openingCounter, state.rates);
    openVendorCard({
      badge: 'COUNTER-OFFER · 亮出首輪反擊價',
      arabic: card.arabic,
      bigEgp: `${card.amountEgp.toLocaleString('en-US')} EGP`,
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
  if (!openEl || !dealEl || !stopEl) return;

  const res = calculateHaggleStrategy({
    askingPriceEgp: state.quickAskEgp,
    zoneType: 'middle',
    quantity: 1,
  });

  if (!res.valid) {
    openEl.textContent = '—';
    dealEl.textContent = '—';
    stopEl.textContent = '—';
    return;
  }

  openEl.textContent = fmt(res.openingCounter);
  dealEl.textContent = fmtRange(res.targetMin, res.targetMax);
  stopEl.textContent = fmt(res.walkAway);
}

// ==================== Navigation & Currency ====================
function switchTab(tabId, { scrollToMain = false } = {}) {
  const validTabs = ['catalog', 'haggle', 'map', 'arabic', 'checklist'];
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
    const main = document.querySelector('.main-content');
    if (main) {
      const top = main.getBoundingClientRect().top + window.scrollY - 82;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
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
    badge.textContent = `1:${state.rates.EGP_PER_TWD.toFixed(2)}`;
  }
}

function renderAllDynamicViews() {
  updateRateBadge();
  renderStreetCommandBar();
  renderCatalogGrid();
  renderHaggleOutput();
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
    countEl.textContent = `顯示 ${list.length} / ${ITEMS.length} 項商品`;
  }

  if (!list.length) {
    grid.className = 'item-grid';
    grid.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1;">
        <p style="margin: 0 0 10px; font-weight: 600;">找不到符合條件的商品</p>
        <button type="button" class="btn btn-secondary btn-sm" id="reset-catalog-filters">重設所有篩選條件</button>
      </div>`;
    document.getElementById('reset-catalog-filters')?.addEventListener('click', () => {
      state.catalog = { ...state.catalog, category: 'all', search: '', tierOnly: 'all', sortBy: 'recommended' };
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
              return `
                <tr class="${isAvoid ? 'is-avoid-row' : ''}">
                  <td>
                    <button type="button" class="tbl-name-btn js-open-detail" data-id="${item.id}">
                      <span>${escapeHtml(item.name)}</span>
                      <span class="tbl-sub">${escapeHtml(item.unit)}</span>
                    </button>
                  </td>
                  <td><span class="tier-badge tier-${item.tier}">${escapeHtml(item.tierLabel)}</span></td>
                  <td class="mono price-fair" style="white-space: nowrap; font-weight: 700;">${fmtRange(item.fairMinEgp, item.fairMaxEgp)}</td>
                  <td class="mono price-ask" style="white-space: nowrap;">${fmt(item.touristAskEgp)}</td>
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
    // Rich Bazaar Card View
    grid.className = 'item-grid';
    grid.innerHTML = list
      .map((item) => {
        const inList = isInChecklist(item.id);
        const isAvoid = item.tier === 'AVOID';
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
          ? `${encodeEasternArabic(item.fairMinEgp)}–${encodeEasternArabic(item.fairMaxEgp)}`
          : '';

        return `
          <article class="item-card ${isAvoid ? 'is-avoid' : ''}" data-item-id="${item.id}">
            <div class="item-card-head">
              <div>
                <h3 class="item-title">${escapeHtml(item.name)}</h3>
                <p class="item-subtitle">
                  <span>${escapeHtml(item.enName)}</span>
                  <span class="arabic-text" style="color: var(--accent-nile); font-size: 14px;">${escapeHtml(item.arabic)}</span>
                </p>
              </div>
              <span class="tier-badge tier-${item.tier}">${escapeHtml(item.tierLabel)}</span>
            </div>

            <div class="price-ledger">
              <div class="price-ledger-row">
                <div class="price-col">
                  <span class="price-col-label">${isAvoid ? '建議花費' : '地板神價'}</span>
                  <span class="price-col-val price-floor">${isAvoid ? '0' : fmt(item.floorEgp)}</span>
                </div>
                <div class="price-col">
                  <span class="price-col-label">${isAvoid ? '僅當擺飾上限' : '理想成交價'}</span>
                  <span class="price-col-val price-fair">${fmtRange(item.fairMinEgp, item.fairMaxEgp)}</span>
                </div>
                <div class="price-col">
                  <span class="price-col-label">常見觀光開價</span>
                  <span class="price-col-val price-ask">${fmt(item.touristAskEgp)}</span>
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
                <span>計價：${escapeHtml(item.unit)}</span>
                ${
                  !isAvoid
                    ? `<span class="mono" style="color: var(--accent-olive); font-weight: 700;">
                         <span class="arabic-text" style="color: var(--ink-muted); font-weight: 400; margin-right: 4px;">${easternHint}</span>
                         ${savePct > 15 ? `省~${savePct}%` : ''}
                       </span>`
                    : ''
                }
              </p>
            </div>

            <p class="item-preview-check"><strong>鑑別重點：</strong>${escapeHtml(item.qualityChecks[0])}</p>

            <div class="item-tags">
              ${item.tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}
            </div>

            <div class="item-card-actions">
              <button type="button" class="btn btn-secondary btn-sm js-open-detail" data-id="${item.id}">
                真假檢驗 ＆ 攻略
              </button>
              ${
                isAvoid
                  ? `<button type="button" class="btn btn-danger-ghost btn-sm js-open-detail" data-id="${item.id}">查看避雷原因</button>`
                  : `<button type="button" class="btn ${inList ? 'btn-olive' : 'btn-primary'} btn-sm js-toggle-list" data-id="${item.id}">
                       ${inList ? '✓ 已在清單 (+1)' : '＋ 加入清單'}
                     </button>`
              }
            </div>
          </article>`;
      })
      .join('');
  }

  grid.querySelectorAll('.js-open-detail').forEach((btn) => {
    btn.addEventListener('click', () => openItemModal(btn.dataset.id));
  });

  grid.querySelectorAll('.js-toggle-list').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = ITEMS.find((i) => i.id === btn.dataset.id);
      addCatalogItemToChecklist(btn.dataset.id, 1);
      showToast(`已加入「${item?.name || '商品'}」到我的清單`);
    });
  });
}

// Item Quality Inspection Modal
function openItemModal(itemId) {
  const item = ITEMS.find((i) => i.id === itemId);
  if (!item) return;
  const modal = document.getElementById('item-modal');
  const content = document.getElementById('item-modal-content');
  const zone = ZONES.find((z) => z.id === item.zoneId);
  const isAvoid = item.tier === 'AVOID';

  content.innerHTML = `
    <div class="modal-header">
      <div>
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px;">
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

    <div class="price-ledger" style="margin-bottom: 16px;">
      <div class="price-ledger-row">
        <div class="price-col">
          <span class="price-col-label">地板神價</span>
          <span class="price-col-val price-floor">${isAvoid ? '不建議買' : fmt(item.floorEgp)}</span>
        </div>
        <div class="price-col">
          <span class="price-col-label">理想成交價</span>
          <span class="price-col-val price-fair">${fmtRange(item.fairMinEgp, item.fairMaxEgp)}</span>
        </div>
        <div class="price-col">
          <span class="price-col-label">常見開價</span>
          <span class="price-col-val price-ask">${fmt(item.touristAskEgp)}</span>
        </div>
      </div>
      <p class="price-unit-note">
        <span>單位：${escapeHtml(item.unit)}</span>
        <span class="mono">EGP 原價：${item.fairMinEgp}–${item.fairMaxEgp} EGP</span>
      </p>
    </div>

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
function initHagglePanel() {
  const select = document.getElementById('haggle-item-select');
  if (select) {
    select.innerHTML =
      `<option value="">— 通用計算（不限定特定商品）—</option>` +
      ITEMS.map(
        (i) =>
          `<option value="${i.id}">${escapeHtml(i.name)}（行情 ${i.fairMinEgp}–${i.fairMaxEgp} EGP）</option>`
      ).join('');

    select.addEventListener('change', () => {
      state.haggle.itemId = select.value;
      const found = ITEMS.find((i) => i.id === select.value);
      if (found && found.touristAskEgp > 0) {
        state.haggle.askingPriceEgp = found.touristAskEgp;
        document.getElementById('haggle-ask-input').value = found.touristAskEgp;
      }
      renderHaggleOutput();
    });
  }

  const askInput = document.getElementById('haggle-ask-input');
  if (askInput) {
    askInput.addEventListener('input', () => {
      state.haggle.askingPriceEgp = Number(askInput.value) || 0;
      renderHaggleOutput();
    });
  }

  document.querySelectorAll('.quick-num-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.haggle.askingPriceEgp = Number(btn.dataset.ask);
      document.getElementById('haggle-ask-input').value = state.haggle.askingPriceEgp;
      renderHaggleOutput();
    });
  });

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
  if (select) select.value = state.haggle.itemId;
  if (askInput) askInput.value = state.haggle.askingPriceEgp;
  if (qtyInput) qtyInput.value = state.haggle.quantity;
  document.querySelectorAll('#haggle-zone-grid .zone-radio-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.zone === state.haggle.zoneType);
  });
  renderHaggleOutput();
}

function renderHaggleOutput() {
  const container = document.getElementById('haggle-result-container');
  const fxHint = document.getElementById('haggle-ask-fx');
  if (!container) return;

  const ask = state.haggle.askingPriceEgp;
  if (fxHint) {
    fxHint.textContent = `≈ ${formatPrice(ask, 'TWD', state.rates)} / ${formatPrice(ask, 'USD', state.rates)}`;
  }

  const refItem = ITEMS.find((i) => i.id === state.haggle.itemId) || null;
  const result = calculateHaggleStrategy({
    askingPriceEgp: ask,
    zoneType: state.haggle.zoneType,
    quantity: state.haggle.quantity,
    referenceItem: refItem,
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

  container.innerHTML = `
    <div class="haggle-alert ${alertClass}">
      ${escapeHtml(result.alertMessage)}
      ${result.bundleDiscountPct > 0 ? `<br/><strong>多件打包加成：</strong>一次買 ${state.haggle.quantity} 件，已自動額外壓低 ${result.bundleDiscountPct}% 目標價！` : ''}
    </div>

    <div class="haggle-metrics">
      <div class="metric-tile">
        <span class="metric-tile-label">① 首輪反擊喊價</span>
        <span class="metric-tile-main">${result.openingCounter.toLocaleString()} EGP</span>
        <span class="metric-tile-sub">${formatPrice(result.openingCounter, 'TWD', state.rates)} · ${formatPrice(result.openingCounter, 'USD', state.rates)}</span>
      </div>
      <div class="metric-tile highlight">
        <span class="metric-tile-label">② 理想成交區間</span>
        <span class="metric-tile-main">${result.targetMin.toLocaleString()}–${result.targetMax.toLocaleString()}</span>
        <span class="metric-tile-sub">${formatPriceRange(result.targetMin, result.targetMax, 'TWD', state.rates)}</span>
      </div>
      <div class="metric-tile">
        <span class="metric-tile-label">③ 轉身止損紅線</span>
        <span class="metric-tile-main" style="color: var(--accent-terracotta);">${result.walkAway.toLocaleString()} EGP</span>
        <span class="metric-tile-sub">預估省下 ${result.expectedSavePct}% (${formatPrice(result.expectedSaveEgp, 'TWD', state.rates)})</span>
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
                <span class="step-cue">${escapeHtml(s.cue)}</span>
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
        成交了！以目標價 (${result.targetMax} EGP) 記帳至清單
      </button>
    </div>
  `;

  container.querySelectorAll('.js-show-step-ar').forEach((btn) => {
    btn.addEventListener('click', () => {
      const egp = Number(btn.dataset.egp) || 0;
      openVendorCard({
        badge: 'SHOW TO VENDOR · EGP ONLY',
        arabic: btn.dataset.ar,
        bigEgp: egp > 0 ? `${egp.toLocaleString('en-US')} EGP` : '',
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

// ==================== Panel 3: Map, Honest Shops & Scams ====================
function renderBazaarMap() {
  const layer = document.getElementById('map-nodes-layer');
  if (!layer) return;

  const isNight = state.theme === 'night';
  const colorMap = {
    danger: isNight ? '#E06753' : '#B84A32',
    safe: isNight ? '#4CAE73' : '#2A6A47',
    warn: isNight ? '#DFA544' : '#B37B2B',
    neutral: isNight ? '#44AAB7' : '#164E5B',
  };
  const pillFill = isNight ? '#261D15' : '#FFFDF8';
  const pillStroke = isNight ? '#5C4A38' : '#D8CDB9';
  const pillText = isNight ? '#F2E7D3' : '#1F1A15';

  layer.innerHTML = ZONES.map((z) => {
    const isSelected = z.id === state.selectedZoneId;
    const fill = colorMap[z.level] || colorMap.neutral;
    return `
      <g class="map-zone-node" data-zone-id="${z.id}" tabindex="0" role="button" aria-label="${escapeHtml(z.code)} ${escapeHtml(z.name)}">
        ${isSelected ? `<circle cx="${z.x}" cy="${z.y}" r="26" fill="${fill}" opacity="0.22"></circle>` : ''}
        <circle class="zone-core" cx="${z.x}" cy="${z.y}" r="${isSelected ? 18 : 15}" fill="${fill}" stroke="${pillFill}" stroke-width="${isSelected ? 3.5 : 2.5}"></circle>
        <text x="${z.x}" y="${z.y + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="${isNight ? '#15100C' : '#FFFDF8'}" font-family="JetBrains Mono, monospace">${escapeHtml(z.code.replace('Zone ', ''))}</text>
        <rect x="${z.x - 62}" y="${z.y + 22}" width="124" height="22" rx="4" fill="${pillFill}" stroke="${isSelected ? fill : pillStroke}" stroke-width="${isSelected ? 1.6 : 1}"></rect>
        <text x="${z.x}" y="${z.y + 36}" text-anchor="middle" font-size="10.5" font-weight="700" fill="${pillText}">${escapeHtml(z.name.split(' (')[0].slice(0, 9))}</text>
      </g>`;
  }).join('');

  layer.querySelectorAll('.map-zone-node').forEach((node) => {
    const select = () => {
      state.selectedZoneId = node.dataset.zoneId;
      renderBazaarMap();
      renderZoneDetail();
    };
    node.addEventListener('click', select);
    node.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        select();
      }
    });
  });

  renderZoneDetail();
}

function renderZoneDetail() {
  const card = document.getElementById('zone-detail-card');
  const z = ZONES.find((item) => item.id === state.selectedZoneId) || ZONES[0];
  if (!card || !z) return;

  const zoneItems = ITEMS.filter((i) => i.zoneId === z.id && i.tier !== 'AVOID');

  card.innerHTML = `
    <span class="zone-inflation-pill zone-${z.level}">${escapeHtml(z.code)} · ${escapeHtml(z.inflation)}</span>
    <div>
      <h3 style="margin: 0 0 3px; font-family: var(--font-display); font-size: 19px;">${escapeHtml(z.name)}</h3>
      <p style="margin: 0; font-size: 12px; color: var(--ink-muted);">${escapeHtml(z.enName)}</p>
    </div>
    <p style="margin: 0; font-size: 13.5px; color: var(--ink-secondary);">${escapeHtml(z.summary)}</p>
    <div style="padding: 11px 13px; border-radius: var(--radius-sm); background: var(--bg-input); border-left: 3px solid var(--accent-brass); font-size: 13px;">
      <strong>實戰策略：</strong>${escapeHtml(z.strategy)}
    </div>
    <div>
      <span style="display: block; font-size: 12px; color: var(--ink-muted); margin-bottom: 6px;">本區推薦採購／任務：</span>
      <div class="item-tags">
        ${z.bestFor.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join('')}
      </div>
    </div>
    ${
      zoneItems.length
        ? `<div style="margin-top: auto; padding-top: 10px; border-top: 1px solid var(--border-hairline);">
             <button type="button" class="btn btn-secondary btn-sm" id="zone-filter-catalog">
               查看此區對應的 ${zoneItems.length} 項商品 →
             </button>
           </div>`
        : ''
    }
  `;

  document.getElementById('zone-filter-catalog')?.addEventListener('click', () => {
    state.catalog.category = 'all';
    state.catalog.tierOnly = 'all';
    state.catalog.search =
      z.id === 'fixed' ? 'Jordi' : z.id === 'gold' ? '925' : z.id === 'copper' ? '銅' : z.id === 'spice' ? '香料' : '棉';
    document.getElementById('catalog-search').value = state.catalog.search;
    renderCategoryStrip();
    renderCatalogGrid();
    switchTab('catalog', { scrollToMain: true });
  });
}

function renderHonestShopsAndScams() {
  const shopsGrid = document.getElementById('honest-shops-grid');
  if (shopsGrid) {
    shopsGrid.innerHTML = HONEST_SHOPS.map(
      (s) => `
      <article class="shop-card">
        <span class="shop-badge">${escapeHtml(s.badge)}</span>
        <h4>${escapeHtml(s.name)}</h4>
        <p class="shop-loc">📍 ${escapeHtml(s.location)} ｜ 🕒 ${escapeHtml(s.hours)}</p>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary);">${escapeHtml(s.highlights)}</p>
        <p style="margin: 0; font-size: 12.5px;"><strong>推薦買：</strong>${escapeHtml(s.recommendedItems)}</p>
        <div class="shop-tip-box"><strong>內行用法：</strong>${escapeHtml(s.proTip)}</div>
      </article>`
    ).join('');
  }

  const scamsGrid = document.getElementById('scams-grid');
  if (scamsGrid) {
    scamsGrid.innerHTML = SCAMS.map(
      (sc) => `
      <article class="scam-card">
        <span class="scam-severity ${sc.severity === '中危' ? 'sev-mid' : ''}">⚠ ${escapeHtml(sc.severity)}陷阱</span>
        <h4>${escapeHtml(sc.title)}</h4>
        <p style="margin: 0; font-size: 13px; color: var(--ink-secondary);"><strong>套路拆解：</strong>${escapeHtml(sc.trick)}</p>
        <div class="scam-defense"><strong>✓ 反制對策：</strong>${escapeHtml(sc.defense)}</div>
      </article>`
    ).join('');
  }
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
  fxOut.textContent = `≈ ${formatPrice(decoded.value, 'TWD', state.rates)} · ${formatPrice(decoded.value, 'USD', state.rates)}`;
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

function openVendorCard({ badge = 'SHOW TO VENDOR · 亮給老闆看', arabic, bigEgp = '', chinese, phonetic, roman = '' }) {
  const modal = document.getElementById('vendor-modal');
  const content = document.getElementById('vendor-modal-content');
  content.innerHTML = `
    <span class="vendor-card-badge">${escapeHtml(badge)}</span>
    <div class="vendor-card-ar">${escapeHtml(arabic)}</div>
    ${bigEgp ? `<div class="vendor-card-big-egp">${escapeHtml(bigEgp)}</div>` : ''}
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
      showToast(`已套用匯率：1 TWD = ${twd} EGP`);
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
    showToast(next === 'night' ? '已切換：🌙 哈利利燈籠夜景主題' : '已切換：☀️ 開羅白晝砂岩（戶外高對比）');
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
    renderCatalogGrid();
  });

  document.getElementById('catalog-sort')?.addEventListener('change', (e) => {
    state.catalog.sortBy = e.target.value;
    renderCatalogGrid();
  });

  document.querySelectorAll('.quick-filters .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      state.catalog.tierOnly = chip.dataset.tier;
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
  renderBazaarMap();
  renderHonestShopsAndScams();
  updateChecklistBadge();
  renderAllDynamicViews();

  const hashTab = window.location.hash.replace('#', '');
  if (['catalog', 'haggle', 'map', 'arabic', 'checklist'].includes(hashTab)) {
    switchTab(hashTab);
  }

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

document.addEventListener('DOMContentLoaded', init);
