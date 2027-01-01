import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

import {
  DEFAULT_RATES,
  VERIFIED_SOURCES,
  CATEGORIES,
  ITEMS,
  ZONES,
  HONEST_SHOPS,
  FOOD_SPOTS,
  SCAMS,
  ARABIC_PHRASES,
  PRESET_PACKS,
  USD_EGP_TIPS,
  BONUS_FINDS,
  LUXOR_GUIDE,
} from '../data.js';

import {
  convertFromEgp,
  convertToEgp,
  formatPrice,
  formatPriceRange,
  formatPriceParts,
  formatPriceRangeParts,
  getPayCurrencyMeta,
  calculateHaggleStrategy,
  calculateHaggleStrategyFromInput,
  decodeEasternArabic,
  encodeEasternArabic,
  filterAndSortItems,
  computeChecklistSummary,
  exportChecklistMarkdown,
  buildCounterOfferCard,
} from '../logic.js';

const LEGACY_TEST_RATES = { EGP_PER_TWD: 1.60, EGP_PER_USD: 50.0 };

test('Dataset integrity: 30 unique items with valid categories, zones, images, pay guidance, and price hierarchy', () => {
  assert.equal(ITEMS.length, 30, 'Expected exactly 30 curated bazaar items');

  const ids = new Set();
  const images = new Set();
  const validCategories = new Set(CATEGORIES.map((c) => c.id));
  const validZones = new Set(ZONES.map((z) => z.id));
  const validPayCurrencies = new Set(['EGP', 'EGP_STRICT', 'USD_OK']);

  for (const item of ITEMS) {
    assert.ok(!ids.has(item.id), `Duplicate item id: ${item.id}`);
    ids.add(item.id);

    assert.ok(validCategories.has(item.category), `Invalid category on ${item.id}`);
    assert.ok(validZones.has(item.zoneId), `Invalid zoneId on ${item.id}`);
    assert.ok(item.name && item.enName && item.arabic, `Missing names on ${item.id}`);
    assert.ok(Array.isArray(item.qualityChecks) && item.qualityChecks.length >= 2, `Need >=2 quality checks on ${item.id}`);
    assert.ok(item.haggleTip && item.packingTip && item.bestSpot, `Missing tips on ${item.id}`);

    // Dedicated image path check
    assert.equal(typeof item.image, 'string', `Missing image string on ${item.id}`);
    assert.match(item.image, /^assets\/items\/[a-z0-9-]+\.jpg$/, `Invalid image path format on ${item.id}: ${item.image}`);
    assert.ok(!images.has(item.image), `Duplicate image path: ${item.image}`);
    images.add(item.image);

    // Payment currency guidance check
    assert.ok(validPayCurrencies.has(item.bestPayCurrency), `Invalid bestPayCurrency on ${item.id}: ${item.bestPayCurrency}`);
    assert.ok(typeof item.payTip === 'string' && item.payTip.trim().length >= 8, `Missing payTip on ${item.id}`);

    assert.ok(item.floorEgp >= 0);
    assert.ok(item.floorEgp <= item.fairMinEgp, `floorEgp <= fairMinEgp violated on ${item.id}`);
    assert.ok(item.fairMinEgp <= item.fairMaxEgp, `fairMinEgp <= fairMaxEgp violated on ${item.id}`);
    assert.ok(item.fairMaxEgp < item.touristAskEgp, `fairMaxEgp < touristAskEgp violated on ${item.id}`);
  }

  for (const pack of PRESET_PACKS) {
    for (const itemId of pack.itemIds) {
      assert.ok(ids.has(itemId), `Preset pack ${pack.id} references missing item ${itemId}`);
    }
  }

  assert.equal(ZONES.length, 7);
  assert.equal(HONEST_SHOPS.length, 6);
  for (const shop of HONEST_SHOPS) {
    assert.match(shop.storefrontImage, /^assets\/shops\/[a-z0-9-]+\.jpg$/, `Invalid storefrontImage on ${shop.name}`);
    assert.ok(shop.mapsUrl && shop.mapsUrl.startsWith('https://'), `Missing mapsUrl on ${shop.name}`);
    assert.ok(shop.priceSource && shop.priceSource.length >= 6, `Missing priceSource on ${shop.name}`);
    assert.ok(Array.isArray(shop.priceList) && shop.priceList.length >= 5, `Expected >=5 priceList rows on ${shop.name}`);
    for (const row of shop.priceList) {
      assert.ok(row.name && row.minEgp > 0 && row.minEgp <= row.maxEgp, `Invalid priceList row on ${shop.name}: ${row.name}`);
    }
  }
  assert.equal(SCAMS.length, 8);
  assert.equal(ARABIC_PHRASES.length, 12);

  // Late-2026 USD/EGP tips & rates
  assert.ok(DEFAULT_RATES.EGP_PER_USD > 50, 'Expected verified late-2026 USD/EGP rate > 50');
  assert.ok(DEFAULT_RATES.EGP_PER_TWD > 1.5, 'Expected verified late-2026 TWD/EGP rate > 1.5');
  assert.ok(Array.isArray(USD_EGP_TIPS) && USD_EGP_TIPS.length >= 5, 'Expected >=5 USD_EGP_TIPS');
  for (const tip of USD_EGP_TIPS) {
    assert.ok(tip.id && tip.title && tip.detail, 'Each USD_EGP_TIPS entry needs id, title, detail');
  }
  assert.ok(Array.isArray(BONUS_FINDS) && BONUS_FINDS.length >= 1, 'Expected BONUS_FINDS entries');
});

test('Currency conversion and formatting across EGP, TWD, USD, and DUAL', () => {
  assert.equal(convertFromEgp(160, 'EGP', LEGACY_TEST_RATES), 160);
  assert.equal(convertFromEgp(160, 'TWD', LEGACY_TEST_RATES), 100);
  assert.equal(convertFromEgp(500, 'USD', LEGACY_TEST_RATES), 10);

  assert.equal(convertToEgp(20, 'USD', LEGACY_TEST_RATES), 1000);
  assert.equal(convertToEgp(100, 'TWD', LEGACY_TEST_RATES), 160);
  assert.equal(convertToEgp(450, 'EGP', LEGACY_TEST_RATES), 450);

  assert.equal(formatPrice(160, 'EGP', LEGACY_TEST_RATES), '160 EGP');
  assert.equal(formatPrice(160, 'TWD', LEGACY_TEST_RATES), 'NT$ 100');
  assert.equal(formatPrice(500, 'USD', LEGACY_TEST_RATES), '$10');
  assert.equal(formatPrice(150, 'USD', LEGACY_TEST_RATES), '$3.0');
  assert.equal(formatPrice(500, 'DUAL', LEGACY_TEST_RATES), '500 EGP (≈ $10)');
  assert.equal(formatPriceRange(0, 0, 'EGP'), '不建議購買');
  assert.equal(formatPriceRange(35, 65, 'EGP', LEGACY_TEST_RATES), '35–65 EGP');
  assert.equal(formatPriceRange(160, 320, 'TWD', LEGACY_TEST_RATES), 'NT$ 100–200');
  assert.equal(formatPriceRange(150, 500, 'USD', LEGACY_TEST_RATES), '$3.0–$10');
  assert.equal(formatPriceRange(4800, 4809, 'USD', LEGACY_TEST_RATES), '$96');
  assert.equal(formatPriceRange(420, 750, 'DUAL', LEGACY_TEST_RATES), '420–750 EGP (≈ $8.4–$15)');

  // Two-line price parts for dual EGP+USD display slots
  assert.deepEqual(formatPriceParts(500, 'DUAL', LEGACY_TEST_RATES), {
    primary: '500 EGP',
    secondary: '≈ $10',
  });
  assert.deepEqual(formatPriceRangeParts(420, 750, 'DUAL', LEGACY_TEST_RATES), {
    primary: '420–750 EGP',
    secondary: '≈ $8.4–$15',
  });
  assert.deepEqual(formatPriceRangeParts(0, 0, 'DUAL', LEGACY_TEST_RATES), {
    primary: '不建議購買',
    secondary: '',
  });
  assert.deepEqual(formatPriceParts(500, 'USD', LEGACY_TEST_RATES), {
    primary: '$10',
    secondary: '≈ 500 EGP',
  });

  // Payment badge metadata
  assert.equal(getPayCurrencyMeta('EGP_STRICT').badgeClass, 'pay-egp-strict');
  assert.equal(getPayCurrencyMeta('USD_OK').shortLabel, '可付 USD/EGP');
  assert.equal(getPayCurrencyMeta('EGP').shortLabel, '建議付 EGP');
});

test('Haggling calculator enforces monotonic thresholds, bundle discounts, reference calibration, and USD-quoted input', () => {
  const generic = calculateHaggleStrategy({
    askingPriceEgp: 1000,
    zoneType: 'entrance',
    quantity: 1,
  });
  assert.equal(generic.valid, true);
  assert.ok(generic.openingCounter < generic.targetMin);
  assert.ok(generic.targetMin <= generic.targetMax);
  assert.ok(generic.targetMax <= generic.walkAway);
  assert.ok(generic.walkAway < generic.totalAsk);
  assert.equal(generic.steps.length, 4);

  // USD-quoted haggling ($20 USD at 50 EGP/USD = 1,000 EGP)
  const usdQuoted = calculateHaggleStrategyFromInput({
    askingPrice: 20,
    inputCurrency: 'USD',
    zoneType: 'middle',
    quantity: 1,
    rates: LEGACY_TEST_RATES,
  });
  assert.equal(usdQuoted.valid, true);
  assert.equal(usdQuoted.inputCurrency, 'USD');
  assert.equal(usdQuoted.convertedAskEgp, 1000);
  assert.equal(usdQuoted.openingCounter, 325);
  assert.equal(usdQuoted.openingCounterUsd, '$6.5');
  assert.ok(usdQuoted.targetMinUsd.startsWith('$'));
  assert.ok(usdQuoted.targetMaxUsd.startsWith('$'));
  assert.ok(usdQuoted.walkAwayUsd.startsWith('$'));
  assert.ok(usdQuoted.vendorFxWarning.includes('1,000 EGP'));

  // USD-quoted haggling against verified late-2026 DEFAULT_RATES
  const usdQuoted2026 = calculateHaggleStrategyFromInput({
    askingPrice: 20,
    inputCurrency: 'USD',
    zoneType: 'middle',
    quantity: 1,
    rates: DEFAULT_RATES,
  });
  assert.equal(usdQuoted2026.convertedAskEgp, Math.round(20 * DEFAULT_RATES.EGP_PER_USD));
  assert.ok(usdQuoted2026.openingCounter < usdQuoted2026.targetMin);

  // Bundle of 5 should yield lower per-unit target than single item
  const bundle5 = calculateHaggleStrategy({
    askingPriceEgp: 200,
    zoneType: 'middle',
    quantity: 5,
  });
  assert.equal(bundle5.bundleDiscountPct, 18);
  assert.ok(bundle5.targetMax / 5 < 200 * 0.52);

  // Extreme inflation alert against known item (blown glass perfume bottle fairMax=180)
  const perfumeBottle = ITEMS.find((i) => i.id === 'blown-glass-perfume-bottle');
  const inflated = calculateHaggleStrategy({
    askingPriceEgp: 900,
    zoneType: 'entrance',
    quantity: 1,
    referenceItem: perfumeBottle,
  });
  assert.equal(inflated.alertLevel, 'extreme');
  assert.ok(inflated.targetMax <= perfumeBottle.fairMaxEgp);

  // Suspiciously cheap quote triggers steal/authenticity warning
  const suspicious = calculateHaggleStrategy({
    askingPriceEgp: 50,
    zoneType: 'middle',
    quantity: 1,
    referenceItem: perfumeBottle,
  });
  assert.equal(suspicious.alertLevel, 'steal');

  // Avoid item triggers avoid warning
  const avoidItem = ITEMS.find((i) => i.tier === 'AVOID');
  const avoidRes = calculateHaggleStrategy({
    askingPriceEgp: 2000,
    zoneType: 'entrance',
    referenceItem: avoidItem,
  });
  assert.equal(avoidRes.alertLevel, 'avoid');
});

test('Eastern Arabic numeral decoding and encoding round-trip', () => {
  assert.equal(decodeEasternArabic('١٥٠').value, 150);
  assert.equal(decodeEasternArabic('٢٤٧٥').value, 2475);
  assert.equal(decodeEasternArabic('٠').value, 0);
  assert.equal(encodeEasternArabic(1280), '١٢٨٠');
  assert.equal(decodeEasternArabic(encodeEasternArabic(935)).value, 935);
});

test('Catalog filtering & sorting works for search, category, tier, and haggle margin', () => {
  const onlyS = filterAndSortItems(ITEMS, { tierOnly: 'S' });
  assert.ok(onlyS.length >= 8);
  assert.ok(onlyS.every((i) => i.tier === 'S'));

  const papyrusSearch = filterAndSortItems(ITEMS, { search: '紙莎草' });
  assert.ok(papyrusSearch.some((i) => i.id === 'authentic-papyrus'));

  const byPriceAsc = filterAndSortItems(ITEMS, { category: 'spices', sortBy: 'price-asc' });
  for (let i = 1; i < byPriceAsc.length; i++) {
    assert.ok(byPriceAsc[i - 1].fairMinEgp <= byPriceAsc[i].fairMinEgp);
  }
});

test('Checklist budget, savings calculation, and Markdown export', () => {
  const lantern = ITEMS.find((i) => i.id === 'brass-fanoos-lantern');
  const entries = [
    { uid: '1', itemId: 'brass-fanoos-lantern', qty: 1, purchased: true, actualPaidEgp: 500 },
    { uid: '2', itemId: 'karkadeh-hibiscus', qty: 2, purchased: false, actualPaidEgp: '' },
    { uid: '3', customName: '手工陶杯', customTargetEgp: 150, qty: 2, purchased: true, actualPaidEgp: 240 },
  ];

  const summary = computeChecklistSummary(entries, ITEMS, 1000);
  assert.equal(summary.itemCount, 3);
  assert.equal(summary.totalUnits, 5);
  assert.equal(summary.purchasedCount, 2);
  assert.equal(summary.actualSpentEgp, 740);
  assert.equal(summary.remainingBudgetEgp, 260);
  assert.equal(summary.overBudget, false);
  // Brass lantern ask - 500 + custom ask (2.2*300=660) - 240
  const expectedSaved = (lantern.touristAskEgp - 500) + (Math.round(150 * 2.2) * 2 - 240);
  assert.equal(summary.savedVsTouristEgp, expectedSaved);

  const md = exportChecklistMarkdown(entries, ITEMS, 'DUAL', LEGACY_TEST_RATES);
  assert.ok(md.includes('手工鑿刻黃銅燈籠'));
  assert.ok(md.includes('EGP'));
  assert.ok(md.includes('$'));
  assert.ok(md.includes('- [x]'));
  assert.ok(md.includes('- [ ]'));
});

test('Street quick-filter (under200) and bilingual counter-offer flashcard builder', () => {
  const gifts = filterAndSortItems(ITEMS, { tierOnly: 'under200' });
  assert.ok(gifts.length >= 6);
  assert.ok(gifts.every((i) => i.tier !== 'AVOID' && i.fairMaxEgp <= 260));

  const card = buildCounterOfferCard(320, LEGACY_TEST_RATES);
  assert.equal(card.amountEgp, 320);
  assert.equal(card.easternDigits, '٣٢٠');
  assert.ok(card.arabic.includes('٣٢٠'));
  assert.ok(card.roman.includes('NOT USD'));
  assert.equal(card.usdEquivalent, '$6.4');
  assert.ok(card.fxSummary.includes('$6.4'));
  assert.ok(card.fxSummary.includes('NT$ 200'));
  assert.ok(card.phonetic.includes('給內'));
  assert.ok(card.egpVsUsdNote.includes('7–15%'));
});

test('Gold & silver cross-table consistency between ITEMS and El-Sagha live board', () => {
  const goldCartouche = ITEMS.find((i) => i.id === 'gold-cartouche');
  const silverCartouche = ITEMS.find((i) => i.id === 'silver-cartouche');
  const elSagha = HONEST_SHOPS.find((s) => s.id === 'el-sagha-gold');
  assert.ok(goldCartouche && silverCartouche && elSagha);

  const row18k = elSagha.priceList.find((r) => r.name.includes('18K'));
  const row21k = elSagha.priceList.find((r) => r.name.includes('21K'));
  const row925 = elSagha.priceList.find((r) => r.name.includes('925 純銀原料'));
  assert.ok(row18k && row21k && row925);

  assert.ok(
    goldCartouche.floorEgp > 2 * row18k.minEgp,
    `gold-cartouche floorEgp (${goldCartouche.floorEgp}) must exceed 2g of 18K gold (${2 * row18k.minEgp})`
  );
  assert.ok(
    goldCartouche.fairMaxEgp > 4 * row21k.minEgp,
    `gold-cartouche fairMaxEgp (${goldCartouche.fairMaxEgp}) must exceed 4g of 21K gold (${4 * row21k.minEgp})`
  );
  assert.ok(goldCartouche.touristAskEgp > goldCartouche.fairMaxEgp);
  assert.ok(row925.minEgp >= 68 && row925.maxEgp >= 72);
  assert.ok(silverCartouche.qualityChecks.some((c) => c.includes('68–72')));
});

test('Clickable verified source URLs on HONEST_SHOPS and trilingual VERIFIED_SOURCES export', () => {
  const validLangs = new Set(['AR', 'JA', 'FR', 'EN']);

  for (const shop of HONEST_SHOPS) {
    assert.ok(
      Array.isArray(shop.priceSourceUrls) && shop.priceSourceUrls.length >= 1,
      `Expected non-empty priceSourceUrls on ${shop.id}`
    );
    for (const src of shop.priceSourceUrls) {
      assert.ok(typeof src.label === 'string' && src.label.trim().length > 0, `Missing label on ${shop.id}`);
      assert.ok(validLangs.has(src.lang), `Invalid lang "${src.lang}" on ${shop.id}`);
      assert.ok(typeof src.date === 'string' && /^\d{4}-\d{2}(-\d{2})?$/.test(src.date), `Invalid date "${src.date}" on ${shop.id}`);
      assert.ok(typeof src.url === 'string' && src.url.startsWith('https://'), `Invalid url "${src.url}" on ${shop.id}`);
    }
  }

  assert.ok(VERIFIED_SOURCES && typeof VERIFIED_SOURCES === 'object', 'Expected VERIFIED_SOURCES export');
  const allVerified = [
    ...(VERIFIED_SOURCES.fx || []),
    ...(VERIFIED_SOURCES.bullion || []),
    ...(VERIFIED_SOURCES.consularAndCustoms || []),
    ...(VERIFIED_SOURCES.craftsAndCulture || []),
  ];
  assert.ok(allVerified.length >= 10, 'Expected comprehensive VERIFIED_SOURCES list');

  const langsPresent = new Set();
  for (const src of allVerified) {
    assert.ok(typeof src.label === 'string' && src.label.trim().length > 0);
    assert.ok(validLangs.has(src.lang), `Invalid lang in VERIFIED_SOURCES: ${src.lang}`);
    assert.ok(typeof src.date === 'string' && /^\d{4}-\d{2}(-\d{2})?$/.test(src.date));
    assert.ok(typeof src.url === 'string' && src.url.startsWith('https://'));
    langsPresent.add(src.lang);
  }
  assert.ok(langsPresent.has('AR'), 'VERIFIED_SOURCES must include Arabic (AR) sources');
  assert.ok(langsPresent.has('JA'), 'VERIFIED_SOURCES must include Japanese (JA) sources');
  assert.ok(langsPresent.has('FR'), 'VERIFIED_SOURCES must include French (FR) sources');
});

test('Zero regression of fixed factual, address, historical, and Arabic linguistic errors in data.js', () => {
  const dataSource = readFileSync(new URL('../data.js', import.meta.url), 'utf8');
  const bannedStrings = [
    '汗哈利利',
    'السيرجاني',
    '50 Brazil St',
    '奧斯曼商隊驛站',
    '諾貝爾獎作家紀念館',
    '週五常公休',
    'بكم ده؟',
    'ده أصلي يدوي؟',
    '當日國際牌價',
  ];
  for (const banned of bannedStrings) {
    assert.ok(!dataSource.includes(banned), `Regression detected: "${banned}" must not appear in data.js`);
  }
});

test('Haggling calculator respects referenceItem floorEgp for bullion-linked items like gold-cartouche', () => {
  const goldCartouche = ITEMS.find((i) => i.id === 'gold-cartouche');
  assert.ok(goldCartouche && goldCartouche.floorEgp >= 10000);

  for (const zoneType of ['entrance', 'middle', 'deep', 'fixed']) {
    const strat = calculateHaggleStrategy({
      askingPriceEgp: goldCartouche.touristAskEgp,
      zoneType,
      quantity: 1,
      referenceItem: goldCartouche,
    });
    assert.equal(strat.valid, true);
    assert.ok(
      strat.openingCounter >= goldCartouche.floorEgp,
      `Expected openingCounter (${strat.openingCounter}) >= floorEgp (${goldCartouche.floorEgp}) in zone ${zoneType}`
    );
    assert.ok(strat.openingCounter <= strat.targetMin);
    assert.ok(strat.targetMin <= strat.targetMax);
  }
});

test('Catalog filterAndSortItems accurately filters by zoneId across all 7 zones while staying backward-compatible', () => {
  const allUnfiltered = filterAndSortItems(ITEMS);
  assert.equal(allUnfiltered.length, ITEMS.length);

  for (const zone of ZONES) {
    const expectedIds = ITEMS.filter((i) => i.zoneId === zone.id).map((i) => i.id).sort();
    const filtered = filterAndSortItems(ITEMS, { zoneId: zone.id });
    const actualIds = filtered.map((i) => i.id).sort();
    assert.deepEqual(actualIds, expectedIds, `zoneId="${zone.id}" filtering mismatch`);
  }

  // Combining zoneId with search/tier narrows properly
  const goldCartouches = filterAndSortItems(ITEMS, { zoneId: 'gold', search: '王名框' });
  assert.ok(goldCartouches.some((i) => i.id === 'gold-cartouche'));
  assert.ok(goldCartouches.some((i) => i.id === 'silver-cartouche'));
  assert.ok(goldCartouches.every((i) => i.zoneId === 'gold'));
});

test('FOOD_SPOTS dataset integrity: 6 verified restaurants & street food spots with real photos, menus, and sources', () => {
  assert.equal(FOOD_SPOTS.length, 6, 'Expected 6 curated Khan el-Khalili restaurants & street food spots');
  const validCats = new Set(['meal', 'cafe', 'dessert', 'street']);
  const validLangs = new Set(['AR', 'JA', 'FR', 'EN']);
  const ids = new Set();

  for (const spot of FOOD_SPOTS) {
    assert.ok(spot.id && !ids.has(spot.id), `Duplicate or missing food spot id: ${spot.id}`);
    ids.add(spot.id);
    assert.ok(validCats.has(spot.category), `Invalid food category on ${spot.id}: ${spot.category}`);
    assert.ok(spot.name && spot.arabicName && spot.mustOrder && spot.diningTip, `Missing core copy on ${spot.id}`);
    assert.match(spot.photo, /^assets\/food\/[a-z0-9-]+\.jpg$/, `Invalid photo path on ${spot.id}: ${spot.photo}`);
    assert.ok(existsSync(new URL(`../${spot.photo}`, import.meta.url)), `Missing food photo file on disk: ${spot.photo}`);
    assert.ok(spot.mapsUrl && spot.mapsUrl.startsWith('https://'), `Invalid mapsUrl on ${spot.id}`);
    assert.ok(Array.isArray(spot.priceList) && spot.priceList.length >= 5, `Expected >=5 menu rows on ${spot.id}`);
    for (const row of spot.priceList) {
      assert.ok(row.name && row.minEgp > 0 && row.minEgp <= row.maxEgp, `Invalid menu row on ${spot.id}: ${row.name}`);
    }
    assert.ok(Array.isArray(spot.priceSourceUrls) && spot.priceSourceUrls.length >= 2, `Expected >=2 verified source URLs on ${spot.id}`);
    for (const src of spot.priceSourceUrls) {
      assert.ok(validLangs.has(src.lang), `Invalid source lang on ${spot.id}: ${src.lang}`);
      assert.ok(typeof src.url === 'string' && src.url.startsWith('https://'), `Invalid source URL on ${spot.id}`);
    }
  }
});

test('LUXOR_GUIDE dataset integrity: trilingual AR/JA/FR sources, 12 verified items, 6 shops, 4 zones, 5 scams, 4 food spots, and real disk photos', () => {
  assert.ok(LUXOR_GUIDE && typeof LUXOR_GUIDE === 'object', 'Expected LUXOR_GUIDE export');
  const validLangs = new Set(['AR', 'JA', 'FR', 'EN']);
  const validPayCurrencies = new Set(['EGP', 'EGP_STRICT', 'USD_OK']);

  // Meta photos exist on disk
  for (const key of ['photoHero', 'photoNight', 'photoAlabaster']) {
    const p = LUXOR_GUIDE.meta[key];
    assert.match(p, /^assets\/luxor\/[a-z0-9-]+\.jpg$/);
    assert.ok(existsSync(new URL(`../${p}`, import.meta.url)), `Missing Luxor meta photo: ${p}`);
  }

  assert.equal(LUXOR_GUIDE.alerts.length, 4);
  assert.equal(LUXOR_GUIDE.zones.length, 4);
  assert.equal(LUXOR_GUIDE.cairoComparison.length, 6);
  assert.equal(LUXOR_GUIDE.items.length, 12);
  assert.equal(LUXOR_GUIDE.shops.length, 6);
  assert.equal(LUXOR_GUIDE.scams.length, 5);
  assert.equal(LUXOR_GUIDE.saidiPhrases.length, 4);
  assert.equal(LUXOR_GUIDE.foodSpots.length, 4);

  // Zones photos exist
  for (const z of LUXOR_GUIDE.zones) {
    assert.match(z.photo, /^assets\/luxor\/[a-z0-9-]+\.jpg$/);
    assert.ok(existsSync(new URL(`../${z.photo}`, import.meta.url)), `Missing Luxor zone photo: ${z.photo}`);
    assert.ok(z.mapsUrl.startsWith('https://'));
  }

  // 12 verified items
  const validCats = new Set(LUXOR_GUIDE.itemCategories.map((c) => c.id));
  const itemIds = new Set();
  for (const item of LUXOR_GUIDE.items) {
    assert.ok(item.id && !itemIds.has(item.id), `Duplicate Luxor item id: ${item.id}`);
    itemIds.add(item.id);
    assert.ok(validCats.has(item.category), `Invalid Luxor category: ${item.category}`);
    assert.ok(validPayCurrencies.has(item.bestPayCurrency), `Invalid pay currency on ${item.id}`);
    assert.ok(item.fairMinEgp > 0 && item.fairMinEgp <= item.fairMaxEgp, `Invalid fair range on ${item.id}`);
    assert.ok(item.fairMaxEgp < item.touristAskEgp, `Expected fairMaxEgp < touristAskEgp on ${item.id}`);
    assert.ok(Array.isArray(item.sources) && item.sources.length >= 2, `Need >=2 verified sources on ${item.id}`);
    for (const src of item.sources) {
      assert.ok(validLangs.has(src.lang), `Invalid lang on ${item.id}: ${src.lang}`);
      assert.ok(src.url.startsWith('https://'), `Invalid URL on ${item.id}`);
    }
  }

  // 6 verified shops + 4 food spots
  for (const entry of [...LUXOR_GUIDE.shops, ...LUXOR_GUIDE.foodSpots]) {
    assert.match(entry.photo, /^assets\/luxor\/[a-z0-9-]+\.jpg$/);
    assert.ok(existsSync(new URL(`../${entry.photo}`, import.meta.url)), `Missing Luxor photo: ${entry.photo}`);
    assert.ok(entry.mapsUrl.startsWith('https://'));
    assert.ok(Array.isArray(entry.priceList) && entry.priceList.length >= 3);
    for (const row of entry.priceList) {
      assert.ok(row.name && row.minEgp > 0 && row.minEgp <= row.maxEgp);
    }
  }

  // Trilingual bibliography coverage (AR + JA + FR)
  const langs = new Set(LUXOR_GUIDE.sources.map((s) => s.lang));
  assert.ok(langs.has('AR'), 'LUXOR_GUIDE.sources must include Arabic (AR) sources');
  assert.ok(langs.has('JA'), 'LUXOR_GUIDE.sources must include Japanese (JA) sources');
  assert.ok(langs.has('FR'), 'LUXOR_GUIDE.sources must include French (FR) sources');
  for (const src of LUXOR_GUIDE.sources) {
    assert.ok(src.url.startsWith('https://'), `Invalid Luxor bibliography URL: ${src.url}`);
  }
});

test('Offline PWA Service Worker (sw.js) precaches every app file and every Cairo & Luxor photo on disk', () => {
  const swSource = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(swSource, /khan-el-khalili-guide-v11/, 'Expected bumped sw.js cache version v11');

  const quotedAssets = [...swSource.matchAll(/'(\.\/[^']*)'/g)].map((m) => m[1]);
  const uniqueCached = new Set(quotedAssets);
  assert.ok(uniqueCached.size >= 59, `Expected >=59 precached offline files in sw.js, got ${uniqueCached.size}`);

  // Every precached path (except './') must exist on disk
  for (const rel of uniqueCached) {
    if (rel === './') continue;
    const diskPath = rel.replace(/^\.\//, '');
    assert.ok(existsSync(new URL(`../${diskPath}`, import.meta.url)), `sw.js lists missing offline asset: ${rel}`);
  }

  // Every photo referenced across Cairo ITEMS, HONEST_SHOPS, FOOD_SPOTS, and LUXOR_GUIDE must be in sw.js
  const referencedPhotos = new Set([
    ...ITEMS.map((i) => `./${i.image}`),
    ...HONEST_SHOPS.map((s) => `./${s.storefrontImage}`),
    ...FOOD_SPOTS.map((f) => `./${f.photo}`),
    `./${LUXOR_GUIDE.meta.photoHero}`,
    `./${LUXOR_GUIDE.meta.photoNight}`,
    `./${LUXOR_GUIDE.meta.photoAlabaster}`,
    ...LUXOR_GUIDE.zones.map((z) => `./${z.photo}`),
    ...LUXOR_GUIDE.shops.map((s) => `./${s.photo}`),
    ...LUXOR_GUIDE.foodSpots.map((f) => `./${f.photo}`),
  ]);

  for (const photo of referencedPhotos) {
    assert.ok(uniqueCached.has(photo), `Referenced photo missing from sw.js offline precache: ${photo}`);
  }
});



