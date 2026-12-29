import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_RATES,
  CATEGORIES,
  ITEMS,
  ZONES,
  HONEST_SHOPS,
  SCAMS,
  ARABIC_PHRASES,
  PRESET_PACKS,
  USD_EGP_TIPS,
  BONUS_FINDS,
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
});

