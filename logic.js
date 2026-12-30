/**
 * 哈利利市集採購全書 — 純邏輯計算引擎 (可直接於瀏覽器與 Node.js 單元測試匯入)
 */

import { DEFAULT_RATES } from './data.js';

const EASTERN_TO_WESTERN = {
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
  '٫': '.',
  '٬': '',
};

const WESTERN_TO_EASTERN = {
  '0': '٠',
  '1': '١',
  '2': '٢',
  '3': '٣',
  '4': '٤',
  '5': '٥',
  '6': '٦',
  '7': '٧',
  '8': '٨',
  '9': '٩',
};

/**
 * 匯率換算：將埃及鎊 (EGP) 換算為指定貨幣數值
 */
export function convertFromEgp(amountEgp, currency = 'EGP', rates = DEFAULT_RATES) {
  const safeEgp = Number(amountEgp) || 0;
  const egpPerTwd = Number(rates?.EGP_PER_TWD) > 0 ? Number(rates.EGP_PER_TWD) : DEFAULT_RATES.EGP_PER_TWD;
  const egpPerUsd = Number(rates?.EGP_PER_USD) > 0 ? Number(rates.EGP_PER_USD) : DEFAULT_RATES.EGP_PER_USD;

  if (currency === 'TWD') {
    return safeEgp / egpPerTwd;
  }
  if (currency === 'USD') {
    return safeEgp / egpPerUsd;
  }
  return safeEgp;
}

/**
 * 匯率換算：將指定幣別金額換算回埃及鎊 (EGP)
 */
export function convertToEgp(amount, inputCurrency = 'EGP', rates = DEFAULT_RATES) {
  const safeAmount = Math.max(0, Number(amount) || 0);
  const egpPerTwd = Number(rates?.EGP_PER_TWD) > 0 ? Number(rates.EGP_PER_TWD) : DEFAULT_RATES.EGP_PER_TWD;
  const egpPerUsd = Number(rates?.EGP_PER_USD) > 0 ? Number(rates.EGP_PER_USD) : DEFAULT_RATES.EGP_PER_USD;

  if (inputCurrency === 'USD') {
    return safeAmount * egpPerUsd;
  }
  if (inputCurrency === 'TWD') {
    return safeAmount * egpPerTwd;
  }
  return safeAmount;
}

/**
 * 格式化價格顯示
 */
export function formatPrice(amountEgp, currency = 'EGP', rates = DEFAULT_RATES) {
  if (currency === 'DUAL') {
    const egp = formatPrice(amountEgp, 'EGP', rates);
    const usd = formatPrice(amountEgp, 'USD', rates);
    return `${egp} (≈ ${usd})`;
  }
  const value = convertFromEgp(amountEgp, currency, rates);
  if (currency === 'TWD') {
    return `NT$ ${Math.round(value).toLocaleString('en-US')}`;
  }
  if (currency === 'USD') {
    const decimals = value < 10 ? 1 : 0;
    return `$${value.toFixed(decimals)}`;
  }
  return `${Math.round(value).toLocaleString('en-US')} EGP`;
}

/**
 * 格式化價格區間
 */
export function formatPriceRange(minEgp, maxEgp, currency = 'EGP', rates = DEFAULT_RATES) {
  if (minEgp === 0 && maxEgp === 0) return '不建議購買';
  if (minEgp === maxEgp) return formatPrice(minEgp, currency, rates);
  if (currency === 'DUAL') {
    const egp = formatPriceRange(minEgp, maxEgp, 'EGP', rates);
    const usd = formatPriceRange(minEgp, maxEgp, 'USD', rates);
    return `${egp} (≈ ${usd})`;
  }
  const vMin = convertFromEgp(minEgp, currency, rates);
  const vMax = convertFromEgp(maxEgp, currency, rates);
  if (currency === 'TWD') {
    const rMin = Math.round(vMin).toLocaleString('en-US');
    const rMax = Math.round(vMax).toLocaleString('en-US');
    return rMin === rMax ? `NT$ ${rMin}` : `NT$ ${rMin}–${rMax}`;
  }
  if (currency === 'USD') {
    const dMin = vMin < 10 ? 1 : 0;
    const dMax = vMax < 10 ? 1 : 0;
    const sMin = `$${vMin.toFixed(dMin)}`;
    const sMax = `$${vMax.toFixed(dMax)}`;
    return sMin === sMax ? sMin : `${sMin}–${sMax}`;
  }
  const eMin = Math.round(vMin).toLocaleString('en-US');
  const eMax = Math.round(vMax).toLocaleString('en-US');
  return eMin === eMax ? `${eMin} EGP` : `${eMin}–${eMax} EGP`;
}

/**
 * 產出主／副雙行價格結構，供 DUAL（EGP + USD 並排）與單幣別 UI 渲染使用
 */
export function formatPriceParts(amountEgp, currency = 'DUAL', rates = DEFAULT_RATES) {
  if (currency === 'DUAL') {
    return {
      primary: formatPrice(amountEgp, 'EGP', rates),
      secondary: `≈ ${formatPrice(amountEgp, 'USD', rates)}`,
    };
  }
  if (currency === 'USD') {
    return {
      primary: formatPrice(amountEgp, 'USD', rates),
      secondary: `≈ ${formatPrice(amountEgp, 'EGP', rates)}`,
    };
  }
  if (currency === 'TWD') {
    return {
      primary: formatPrice(amountEgp, 'TWD', rates),
      secondary: `≈ ${formatPrice(amountEgp, 'EGP', rates)}`,
    };
  }
  return {
    primary: formatPrice(amountEgp, 'EGP', rates),
    secondary: '',
  };
}

/**
 * 產出主／副雙行價格區間結構，供 DUAL（EGP + USD 並排）與單幣別 UI 渲染使用
 */
export function formatPriceRangeParts(minEgp, maxEgp, currency = 'DUAL', rates = DEFAULT_RATES) {
  if (minEgp === 0 && maxEgp === 0) {
    return { primary: '不建議購買', secondary: '' };
  }
  if (minEgp === maxEgp) {
    return formatPriceParts(minEgp, currency, rates);
  }
  if (currency === 'DUAL') {
    return {
      primary: formatPriceRange(minEgp, maxEgp, 'EGP', rates),
      secondary: `≈ ${formatPriceRange(minEgp, maxEgp, 'USD', rates)}`,
    };
  }
  if (currency === 'USD') {
    return {
      primary: formatPriceRange(minEgp, maxEgp, 'USD', rates),
      secondary: `≈ ${formatPriceRange(minEgp, maxEgp, 'EGP', rates)}`,
    };
  }
  if (currency === 'TWD') {
    return {
      primary: formatPriceRange(minEgp, maxEgp, 'TWD', rates),
      secondary: `≈ ${formatPriceRange(minEgp, maxEgp, 'EGP', rates)}`,
    };
  }
  return {
    primary: formatPriceRange(minEgp, maxEgp, 'EGP', rates),
    secondary: '',
  };
}

/**
 * 取得商品建議付款幣別徽章設定
 */
export function getPayCurrencyMeta(bestPayCurrency) {
  if (bestPayCurrency === 'EGP_STRICT') {
    return {
      code: 'EGP_STRICT',
      label: '必付埃鎊 EGP',
      shortLabel: '建議付 EGP',
      badgeClass: 'pay-egp-strict',
      icon: '💵',
      defaultTip: '此品項單價較低或屬在地小攤，強烈建議準備小鈔埃鎊 (EGP) 付款，避免美金找零吃虧。',
    };
  }
  if (bestPayCurrency === 'USD_OK') {
    return {
      code: 'USD_OK',
      label: '可付 USD / EGP',
      shortLabel: '可付 USD/EGP',
      badgeClass: 'pay-usd-ok',
      icon: '💱',
      defaultTip: '高單價專賣店通常接受新鈔美金，但仍建議先確認換算匯率；付埃鎊現金往往再省 5–10%。',
    };
  }
  return {
    code: 'EGP',
    label: '建議付埃鎊 EGP',
    shortLabel: '建議付 EGP',
    badgeClass: 'pay-egp',
    icon: '💵',
    defaultTip: '建議以埃鎊 (EGP) 現金結帳，可避開攤商自訂低匯率與整數進位加價。',
  };
}

/**
 * 將價格四捨五入至哈利利市集好喊價的整數單位 (5 / 10 / 50 EGP)
 */
export function roundToBazaarStep(egp) {
  if (egp <= 0) return 0;
  if (egp < 50) return Math.max(5, Math.round(egp / 5) * 5);
  if (egp < 300) return Math.round(egp / 10) * 10;
  if (egp < 2000) return Math.round(egp / 25) * 25;
  return Math.round(egp / 50) * 50;
}

/**
 * 殺價策略係數表（依市集所在區域浮報倍數校準）
 */
export const ZONE_MULTIPLIERS = {
  entrance: {
    label: '入口觀光區（開價極高 3.5–5 倍）',
    openRatio: 0.24,
    targetMinRatio: 0.30,
    targetMaxRatio: 0.40,
    walkAwayRatio: 0.45,
  },
  middle: {
    label: '市集中段一般店舖（浮報 2–3 倍）',
    openRatio: 0.32,
    targetMinRatio: 0.40,
    targetMaxRatio: 0.52,
    walkAwayRatio: 0.58,
  },
  deep: {
    label: '在地深巷／工坊直營（浮報 1.3–1.8 倍）',
    openRatio: 0.55,
    targetMinRatio: 0.65,
    targetMaxRatio: 0.78,
    walkAwayRatio: 0.85,
  },
  gold: {
    label: '金銀珠寶街（按克重計價，僅殺工錢）',
    openRatio: 0.78,
    targetMinRatio: 0.84,
    targetMaxRatio: 0.90,
    walkAwayRatio: 0.94,
  },
};

/**
 * 殺價實戰引擎：輸入老闆開價、所在區域、購買件數與可選參考品項，產出完整策略與四步劇本
 */
export function calculateHaggleStrategy({
  askingPriceEgp,
  zoneType = 'middle',
  quantity = 1,
  referenceItem = null,
}) {
  const ask = Math.max(0, Number(askingPriceEgp) || 0);
  const qty = Math.max(1, Math.floor(Number(quantity) || 1));
  const totalAsk = ask * qty;

  if (ask <= 0) {
    return {
      valid: false,
      totalAsk: 0,
      openingCounter: 0,
      secondCounter: 0,
      targetMin: 0,
      targetMax: 0,
      walkAway: 0,
      bundleDiscountPct: 0,
      expectedSaveEgp: 0,
      expectedSavePct: 0,
      alertLevel: 'neutral',
      alertMessage: '請輸入老闆開價 (EGP) 開始計算',
      steps: [],
    };
  }

  const profile = ZONE_MULTIPLIERS[zoneType] || ZONE_MULTIPLIERS.middle;

  // 多件打包額外折扣係數（買 2 件再折 6%、3–4 件再折 12%、5 件以上再折 18%）
  let bundleFactor = 1.0;
  let bundleDiscountPct = 0;
  if (qty >= 5) {
    bundleFactor = 0.82;
    bundleDiscountPct = 18;
  } else if (qty >= 3) {
    bundleFactor = 0.88;
    bundleDiscountPct = 12;
  } else if (qty === 2) {
    bundleFactor = 0.94;
    bundleDiscountPct = 6;
  }

  let openingCounter = roundToBazaarStep(totalAsk * profile.openRatio * bundleFactor);
  let targetMin = roundToBazaarStep(totalAsk * profile.targetMinRatio * bundleFactor);
  let targetMax = roundToBazaarStep(totalAsk * profile.targetMaxRatio * bundleFactor);
  let walkAway = roundToBazaarStep(totalAsk * profile.walkAwayRatio * bundleFactor);

  // 若選擇了資料庫內的商品，交叉比對市場真實行情！
  let alertLevel = 'normal';
  let alertMessage = '標準觀光開價，依照四步劇本從容砍價即可拿到好價格。';

  if (referenceItem && referenceItem.fairMaxEgp > 0 && referenceItem.tier !== 'AVOID') {
    const refFairMin = referenceItem.fairMinEgp * qty * bundleFactor;
    const refFairMax = referenceItem.fairMaxEgp * qty * bundleFactor;
    const refFloor = referenceItem.floorEgp * qty * bundleFactor;

    if (totalAsk <= refFairMin) {
      alertLevel = 'steal';
      alertMessage = `老闆開價竟然比行情還低（行情 ${Math.round(refFairMin)}–${Math.round(refFairMax)} EGP）！先別急著開心，請務必仔細做「真假檢驗」，提防是香蕉葉假紙莎草、塑膠樹脂或單位其實是 USD！`;
      openingCounter = roundToBazaarStep(totalAsk * 0.85);
      targetMin = roundToBazaarStep(totalAsk * 0.9);
      targetMax = roundToBazaarStep(totalAsk);
      walkAway = roundToBazaarStep(totalAsk);
    } else if (totalAsk >= refFairMax * 2.5) {
      alertLevel = 'extreme';
      alertMessage = `嚴重浮報警報！開價高達合理行情的 ${(totalAsk / refFairMax).toFixed(1)} 倍（行情約 ${Math.round(refFairMin)}–${Math.round(refFairMax)} EGP）。建議直接鎖定行情底線反擊，或轉身換下一家！`;
      openingCounter = roundToBazaarStep(Math.max(refFloor, refFairMin * 0.78));
      targetMin = roundToBazaarStep(refFairMin);
      targetMax = roundToBazaarStep(refFairMax);
      walkAway = roundToBazaarStep(refFairMax * 1.1);
    } else {
      alertLevel = 'calibrated';
      alertMessage = `已依「${referenceItem.name}」2026 真實市場行情校準！合理成交區間為 ${roundToBazaarStep(refFairMin)}–${roundToBazaarStep(refFairMax)} EGP。`;
      openingCounter = roundToBazaarStep(Math.max(refFloor, Math.min(openingCounter, refFairMin * 0.82)));
      targetMin = roundToBazaarStep(Math.max(refFloor, Math.min(targetMin, refFairMin)));
      targetMax = roundToBazaarStep(Math.min(targetMax, refFairMax));
      walkAway = roundToBazaarStep(Math.min(walkAway, refFairMax * 1.12));
    }
  } else if (referenceItem && referenceItem.tier === 'AVOID') {
    alertLevel = 'avoid';
    alertMessage = '此為「絕對避雷品項」！無論老闆降價到多少都強烈建議不要購買，避免受騙或觸法。';
  }

  // 保證數值單調遞增且合理
  openingCounter = Math.max(5, Math.min(openingCounter, totalAsk));
  targetMin = Math.max(openingCounter, Math.min(targetMin, totalAsk));
  targetMax = Math.max(targetMin, Math.min(targetMax, totalAsk));
  walkAway = Math.max(targetMax, Math.min(walkAway, totalAsk));
  const secondCounter = roundToBazaarStep((openingCounter + targetMin) / 2);

  const expectedSaveEgp = Math.max(0, totalAsk - targetMax);
  const expectedSavePct = totalAsk > 0 ? Math.round((expectedSaveEgp / totalAsk) * 100) : 0;

  const steps = [
    {
      step: 1,
      title: '微笑驚訝 ＋ 確認埃鎊單位',
      action: `聽到 ${totalAsk.toLocaleString()} 時保持微笑，先確認「Gineih Masri（埃鎊）」，接著誇張地笑著搖頭說 "Ghaali awwi!（太貴了！）"`,
      priceEgp: openingCounter,
      arabic: `غالي أوي! أنا هدفع ${encodeEasternArabic(openingCounter)} جنيه`,
      cue: `首輪反擊喊出 ${openingCounter.toLocaleString()} EGP`,
    },
    {
      step: 2,
      title: '小步加碼 ＋ 展現誠意',
      action: `老闆通常會大叫「Impossible! My friend!」並降價 20–30%。不要一次退到目標價，慢慢加上去至 ${secondCounter.toLocaleString()} EGP${qty > 1 ? `（強調你一次買 ${qty} 件現金結帳！）` : '（強調付埃鎊現金！）'}。`,
      priceEgp: secondCounter,
      arabic: `آخر كلام؟ ${encodeEasternArabic(secondCounter)} جنيه كاش`,
      cue: `第二輪加碼至 ${secondCounter.toLocaleString()} EGP`,
    },
    {
      step: 3,
      title: '鎖定理想成交區間',
      action: `當價格拉近至 ${targetMin.toLocaleString()}–${targetMax.toLocaleString()} EGP 時，拿出剛好的現金鈔票握在手裡說 "Khalas, ${targetMax.toLocaleString()} EGP, deal?" — 看見實鈔 8 成老闆會點頭！`,
      priceEgp: targetMax,
      arabic: `خلاص، ${encodeEasternArabic(targetMax)} جنيه؟ ماشي تمام`,
      cue: `理想落點 ${targetMin.toLocaleString()}–${targetMax.toLocaleString()} EGP`,
    },
    {
      step: 4,
      title: '終極大招：微笑慢步轉身 (Walk Away)',
      action: `若老闆咬死高於 ${walkAway.toLocaleString()} EGP，微笑說 "La' shukran（不用了謝謝）" 慢慢往門口走。絕大多數「Final Price」會在你踏出門 3 步內喊你回來！若沒喊代表真的碰到底線，換下一家即可。`,
      priceEgp: walkAway,
      arabic: `لأ شكراً، سلام عليكم`,
      cue: `止損紅線 ${walkAway.toLocaleString()} EGP`,
    },
  ];

  return {
    valid: true,
    totalAsk,
    openingCounter,
    secondCounter,
    targetMin,
    targetMax,
    walkAway,
    bundleDiscountPct,
    expectedSaveEgp,
    expectedSavePct,
    alertLevel,
    alertMessage,
    steps,
  };
}

/**
 * 將東阿拉伯數字 (٠١٢٣٤٥٦٧٨٩) 解碼為西式數字字串與數值
 */
export function decodeEasternArabic(input) {
  const raw = String(input ?? '').trim();
  let western = '';
  for (const ch of raw) {
    if (EASTERN_TO_WESTERN[ch] !== undefined) {
      western += EASTERN_TO_WESTERN[ch];
    } else if (/[0-9.]/.test(ch)) {
      western += ch;
    }
  }
  const numeric = western ? Number(western) : 0;
  return {
    raw,
    western: western || '0',
    value: Number.isFinite(numeric) ? numeric : 0,
  };
}

/**
 * 將西式數字轉為東阿拉伯數字 (方便對照標籤或給老闆看)
 */
export function encodeEasternArabic(num) {
  return String(Math.round(Number(num) || 0))
    .split('')
    .map((ch) => WESTERN_TO_EASTERN[ch] ?? ch)
    .join('');
}

/**
 * 篩選與排序商品目錄
 */
export function filterAndSortItems(items, { category = 'all', search = '', tierOnly = 'all', zoneId = 'all', sortBy = 'recommended' } = {}) {
  const q = String(search || '').trim().toLowerCase();

  let filtered = items.filter((item) => {
    if (category !== 'all' && item.category !== category) return false;
    if (zoneId !== 'all' && item.zoneId !== zoneId) return false;
    if (tierOnly === 'S' && item.tier !== 'S') return false;
    if (tierOnly === 'fixed' && item.zoneId !== 'fixed' && !item.tags.some((t) => t.includes('明碼'))) return false;
    if (tierOnly === 'under200' && (item.tier === 'AVOID' || item.fairMaxEgp > 260)) return false;
    if (tierOnly === 'avoid' && item.tier !== 'AVOID') return false;
    if (q) {
      const haystack = [
        item.name,
        item.enName,
        item.arabic,
        item.bestSpot,
        item.unit,
        ...(item.tags || []),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  const tierRank = { S: 0, A: 1, B: 2, AVOID: 3 };

  filtered = [...filtered].sort((a, b) => {
    if (sortBy === 'price-asc') {
      return a.fairMinEgp - b.fairMinEgp;
    }
    if (sortBy === 'price-desc') {
      return b.fairMaxEgp - a.fairMaxEgp;
    }
    if (sortBy === 'haggle-margin') {
      const marginA = a.touristAskEgp > 0 ? (a.touristAskEgp - a.fairMinEgp) / a.touristAskEgp : 0;
      const marginB = b.touristAskEgp > 0 ? (b.touristAskEgp - b.fairMinEgp) / b.touristAskEgp : 0;
      return marginB - marginA;
    }
    // recommended default
    if (tierRank[a.tier] !== tierRank[b.tier]) {
      return tierRank[a.tier] - tierRank[b.tier];
    }
    return a.fairMinEgp - b.fairMinEgp;
  });

  return filtered;
}

/**
 * 計算個人購物清單的預算、已花費與殺價省錢戰績
 */
export function computeChecklistSummary(checklistEntries, catalogItems, budgetEgp = 5000) {
  const itemMap = new Map(catalogItems.map((i) => [i.id, i]));

  let estimatedMinEgp = 0;
  let estimatedMaxEgp = 0;
  let totalAskBaselineEgp = 0;
  let actualSpentEgp = 0;
  let savedVsTouristEgp = 0;
  let purchasedCount = 0;
  let totalUnits = 0;

  for (const entry of checklistEntries) {
    const qty = Math.max(1, Number(entry.qty) || 1);
    totalUnits += qty;

    const catalogItem = entry.itemId ? itemMap.get(entry.itemId) : null;
    const minUnit = catalogItem ? catalogItem.fairMinEgp : Number(entry.customTargetEgp) || 0;
    const maxUnit = catalogItem ? catalogItem.fairMaxEgp : Number(entry.customTargetEgp) || 0;
    const askUnit = catalogItem ? catalogItem.touristAskEgp : Math.round(maxUnit * 2.2);

    estimatedMinEgp += minUnit * qty;
    estimatedMaxEgp += maxUnit * qty;
    totalAskBaselineEgp += askUnit * qty;

    if (entry.purchased) {
      purchasedCount += 1;
      const paid = Number(entry.actualPaidEgp);
      const effectivePaid = Number.isFinite(paid) && paid >= 0 && entry.actualPaidEgp !== '' && entry.actualPaidEgp !== null
        ? paid
        : Math.round(((minUnit + maxUnit) / 2) * qty);
      actualSpentEgp += effectivePaid;
      savedVsTouristEgp += Math.max(0, askUnit * qty - effectivePaid);
    }
  }

  const safeBudget = Math.max(0, Number(budgetEgp) || 0);
  const remainingBudgetEgp = safeBudget - actualSpentEgp;
  const budgetUsedPct = safeBudget > 0 ? Math.min(100, Math.round((actualSpentEgp / safeBudget) * 100)) : 0;

  return {
    itemCount: checklistEntries.length,
    totalUnits,
    purchasedCount,
    estimatedMinEgp,
    estimatedMaxEgp,
    totalAskBaselineEgp,
    actualSpentEgp,
    savedVsTouristEgp,
    budgetEgp: safeBudget,
    remainingBudgetEgp,
    budgetUsedPct,
    overBudget: safeBudget > 0 && actualSpentEgp > safeBudget,
  };
}

/**
 * 匯出個人採購清單為 Markdown 文字（方便貼到 LINE / Notion / 記事本離線備查）
 */
export function exportChecklistMarkdown(checklistEntries, catalogItems, currency = 'EGP', rates = DEFAULT_RATES) {
  const itemMap = new Map(catalogItems.map((i) => [i.id, i]));
  const lines = [
    '# 埃及哈利利市集 (Khan el-Khalili) 個人採購戰術清單',
    `> 參考匯率：1 TWD = ${rates.EGP_PER_TWD} EGP｜1 USD = ${rates.EGP_PER_USD} EGP`,
    '',
  ];

  if (!checklistEntries.length) {
    lines.push('（目前清單是空的）');
    return lines.join('\n');
  }

  for (const entry of checklistEntries) {
    const item = entry.itemId ? itemMap.get(entry.itemId) : null;
    const title = item ? item.name : entry.customName || '自訂商品';
    const qty = Math.max(1, Number(entry.qty) || 1);
    const check = entry.purchased ? 'x' : ' ';
    const targetText = item
      ? formatPriceRange(item.fairMinEgp * qty, item.fairMaxEgp * qty, currency, rates)
      : formatPrice((Number(entry.customTargetEgp) || 0) * qty, currency, rates);

    let line = `- [${check}] **${title}** × ${qty}｜目標成交價：${targetText}`;
    if (entry.purchased && entry.actualPaidEgp !== '' && entry.actualPaidEgp != null) {
      line += `｜實付：${formatPrice(entry.actualPaidEgp, currency, rates)}`;
    }
    if (item?.bestSpot) {
      line += `\n  - 推薦採購區：${item.bestSpot}`;
    }
    lines.push(line);
  }

  return lines.join('\n');
}

/**
 * 支援以 EGP 或 USD 輸入老闆開價的殺價實戰計算器
 */
export function calculateHaggleStrategyFromInput({
  askingPrice,
  inputCurrency = 'EGP',
  zoneType = 'middle',
  quantity = 1,
  referenceItem = null,
  rates = DEFAULT_RATES,
}) {
  const safeCurrency = inputCurrency === 'USD' ? 'USD' : 'EGP';
  const rawAsk = Math.max(0, Number(askingPrice) || 0);
  const convertedAskEgp =
    safeCurrency === 'USD'
      ? Math.round(convertToEgp(rawAsk, 'USD', rates))
      : rawAsk;

  const base = calculateHaggleStrategy({
    askingPriceEgp: convertedAskEgp,
    zoneType,
    quantity,
    referenceItem,
  });

  const vendorFxWarning =
    safeCurrency === 'USD' && rawAsk > 0
      ? `老闆喊價 $${rawAsk} USD（依參考匯率約 ${convertedAskEgp.toLocaleString('en-US')} EGP）。攤商收美金常壓低匯率或無條件進位多收 7–15%，建議改口以「埃鎊 (EGP)」議價並付埃鎊現金！`
      : '';

  return {
    ...base,
    inputCurrency: safeCurrency,
    inputAskingPrice: rawAsk,
    convertedAskEgp,
    openingCounterUsd: formatPrice(base.openingCounter, 'USD', rates),
    targetMinUsd: formatPrice(base.targetMin, 'USD', rates),
    targetMaxUsd: formatPrice(base.targetMax, 'USD', rates),
    walkAwayUsd: formatPrice(base.walkAway, 'USD', rates),
    expectedSaveUsd: formatPrice(base.expectedSaveEgp, 'USD', rates),
    vendorFxWarning,
  };
}

/**
 * 產生「亮給老闆看」的反擊出價全螢幕大字卡資料（同時顯示東阿拉伯數字與西式 EGP 明確幣別）
 */
export function buildCounterOfferCard(amountEgp, rates = DEFAULT_RATES) {
  const safe = Math.max(5, Math.round(Number(amountEgp) || 0));
  const eastern = encodeEasternArabic(safe);
  const usdEquivalent = formatPrice(safe, 'USD', rates);
  return {
    amountEgp: safe,
    easternDigits: eastern,
    arabic: `أنا هدفع ${eastern} جنيه مصري`,
    chinese: `我願意付 ${safe.toLocaleString('en-US')} 埃及鎊（非美金）`,
    phonetic: `阿納・哈德法 ${safe.toLocaleString('en-US')} 給內・馬斯里`,
    roman: `Ana hadfa' ${safe} Gineih Masri (EGP ONLY — NOT USD)`,
    usdEquivalent,
    egpVsUsdNote: 'EGP ONLY · 付埃鎊現金避免攤商差匯率多收 7–15%',
    fxSummary: `${usdEquivalent} · ${formatPrice(safe, 'TWD', rates)}`,
  };
}

