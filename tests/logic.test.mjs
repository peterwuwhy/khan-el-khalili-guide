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
} from '../data.js';

import {
  convertFromEgp,
  formatPrice,
  formatPriceRange,
  calculateHaggleStrategy,
  decodeEasternArabic,
  encodeEasternArabic,
  filterAndSortItems,
  computeChecklistSummary,
  exportChecklistMarkdown,
  buildCounterOfferCard,
} from '../logic.js';

test('Dataset integrity: 30 unique items with valid categories, zones, and price hierarchy', () => {
  assert.equal(ITEMS.length, 30, 'Expected exactly 30 curated bazaar items');

  const ids = new Set();
  const validCategories = new Set(CATEGORIES.map((c) => c.id));
  const validZones = new Set(ZONES.map((z) => z.id));

  for (const item of ITEMS) {
    assert.ok(!ids.has(item.id), `Duplicate item id: ${item.id}`);
    ids.add(item.id);

    assert.ok(validCategories.has(item.category), `Invalid category on ${item.id}`);
    assert.ok(validZones.has(item.zoneId), `Invalid zoneId on ${item.id}`);
    assert.ok(item.name && item.enName && item.arabic, `Missing names on ${item.id}`);
    assert.ok(Array.isArray(item.qualityChecks) && item.qualityChecks.length >= 2, `Need >=2 quality checks on ${item.id}`);
    assert.ok(item.haggleTip && item.packingTip && item.bestSpot, `Missing tips on ${item.id}`);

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
  assert.equal(SCAMS.length, 8);
  assert.equal(ARABIC_PHRASES.length, 12);
});

test('Currency conversion and formatting across EGP, TWD, USD', () => {
  assert.equal(convertFromEgp(160, 'EGP', DEFAULT_RATES), 160);
  assert.equal(convertFromEgp(160, 'TWD', DEFAULT_RATES), 100);
  assert.equal(convertFromEgp(500, 'USD', DEFAULT_RATES), 10);

  assert.equal(formatPrice(160, 'EGP', DEFAULT_RATES), '160 EGP');
  assert.equal(formatPrice(160, 'TWD', DEFAULT_RATES), 'NT$ 100');
  assert.equal(formatPrice(500, 'USD', DEFAULT_RATES), '$10');
  assert.equal(formatPrice(150, 'USD', DEFAULT_RATES), '$3.0');
  assert.equal(formatPriceRange(0, 0, 'EGP'), '不建議購買');
  assert.equal(formatPriceRange(35, 65, 'EGP', DEFAULT_RATES), '35–65 EGP');
  assert.equal(formatPriceRange(160, 320, 'TWD', DEFAULT_RATES), 'NT$ 100–200');
  assert.equal(formatPriceRange(150, 500, 'USD', DEFAULT_RATES), '$3.0–$10');
});

test('Haggling calculator enforces monotonic thresholds, bundle discounts, and reference calibration', () => {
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
  // Brass lantern ask=1800, paid=500 => saved 1300; custom ask=2.2*300=660, paid=240 => saved 420
  assert.equal(summary.savedVsTouristEgp, 1720);

  const md = exportChecklistMarkdown(entries, ITEMS, 'TWD', DEFAULT_RATES);
  assert.ok(md.includes('手工鑿刻黃銅燈籠'));
  assert.ok(md.includes('- [x]'));
  assert.ok(md.includes('- [ ]'));
});

test('Street quick-filter (under200) and bilingual counter-offer flashcard builder', () => {
  const gifts = filterAndSortItems(ITEMS, { tierOnly: 'under200' });
  assert.ok(gifts.length >= 6);
  assert.ok(gifts.every((i) => i.tier !== 'AVOID' && i.fairMaxEgp <= 260));

  const card = buildCounterOfferCard(320, DEFAULT_RATES);
  assert.equal(card.amountEgp, 320);
  assert.equal(card.easternDigits, '٣٢٠');
  assert.ok(card.arabic.includes('٣٢٠'));
  assert.ok(card.roman.includes('NOT USD'));
  assert.ok(card.fxSummary.includes('NT$ 200'));
});

