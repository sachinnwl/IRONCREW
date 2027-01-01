import type { FoodCategory, FoodItem } from '../types';

export type FoodSortMode = 'best' | 'protein' | 'lowcal';

/**
 * Bidirectional synonym / transliteration / brand-typo groups.
 * Every token in a group expands cleanly during search scoring so users
 * typing Hinglish, regional names, short hands, or common typos find the exact item.
 */
const SYNONYM_GROUPS: string[][] = [
  ['biscuit', 'biscuits', 'biskit', 'biskits', 'biskut', 'cookie', 'cookies', 'cooky', 'coki', 'chai biscuit'],
  ['parleg', 'parle g', 'parle', 'glucose biscuit'],
  ['oreo', 'oroe', 'oreos', 'choco sandwich'],
  ['bourbon', 'bourban', 'borbon', 'bourboun'],
  ['dark fantasy', 'darkfantasy', 'dark fantacy', 'choco fills', 'chocofills'],
  ['good day', 'goodday', 'gooday'],
  ['hide and seek', 'hide & seek', 'hideseek', 'hide n seek'],
  ['jim jam', 'jimjam', 'jim-jam'],
  ['50 50', '50-50', '5050', 'fifty fifty', 'maska chaska'],
  ['krackjack', 'krack jack', 'crackjack', 'crack jack'],
  ['mcvities', 'mcvitie', 'digestive', 'digestives'],
  ['nutrichoice', 'nutri choice', 'nutricoice'],
  ['karachi', 'karachi bakery', 'osmania', 'fruit biscuit'],
  ['unibic', 'unibick'],
  ['milk bikis', 'milkbikis', 'bikis'],
  ['malkist', 'malkhist', 'cheese cracker'],
  ['nan khatai', 'nankhatai', 'naankhatai'],
  ['khari', 'khaari', 'puff pastry', 'tea puff'],
  ['rusk', 'toast', 'suji toast', 'milk toast', 'cake rusk', 'elachi rusk'],
  ['jeera', 'zeera', 'cumin'],
  ['ajwain', 'carom', 'ovaa'],
  ['atta', 'aata', 'whole wheat', 'wheat'],
  ['maida', 'refined flour'],
  ['edamame', 'edmame', 'edamam', 'mukimame', 'green soy'],
  ['roti', 'chapati', 'chapathi', 'chappati', 'phulka', 'fulka', 'poli'],
  ['paratha', 'parantha', 'parotta', 'parota'],
  ['bhakri', 'bhakari', 'jowar roti', 'bajra roti'],
  ['jowar', 'jwari', 'sorghum'],
  ['bajra', 'bajri', 'pearl millet'],
  ['ragi', 'nachni', 'finger millet', 'madua'],
  ['dahi', 'curd', 'yogurt', 'yoghurt', 'tair', 'thayir'],
  ['chawal', 'rice', 'bhat', 'bhaat', 'chaval'],
  ['dal', 'daal', 'dhal', 'lentil', 'lentils', 'varan'],
  ['khichdi', 'khichri', 'khichadi', 'pongal'],
  ['pulao', 'pulav', 'pilaf'],
  ['biryani', 'biriyani', 'briyani'],
  ['poha', 'pohe', 'aval', 'flattened rice'],
  ['upma', 'uppuma', 'uppittu'],
  ['sheera', 'shira', 'halwa', 'sooji halwa', 'kesari'],
  ['chilla', 'cheela', 'pudla', 'besan pancake'],
  ['dosa', 'dosai', 'dhosa'],
  ['idli', 'idly', 'iddli'],
  ['uttapam', 'uthappam', 'uttappa'],
  ['sambar', 'sambhar'],
  ['vada', 'wada', 'vade', 'vadai'],
  ['bhaji', 'sabzi', 'sabji', 'subzi', 'tarkari'],
  ['aloo', 'alu', 'potato', 'batata'],
  ['kanda', 'pyaz', 'pyaaz', 'onion'],
  ['tamatar', 'tomato'],
  ['gobi', 'gobhi', 'cauliflower'],
  ['palak', 'spinach'],
  ['paneer', 'panir', 'cottage cheese'],
  ['egg', 'eggs', 'anda', 'ande', 'muttai', 'bida'],
  ['chicken', 'murgh', 'murga', 'chiken', 'chkn'],
  ['fish', 'machli', 'machhi', 'masoli'],
  ['mutton', 'lamb', 'gosht'],
  ['soya', 'soy', 'soybean', 'nutrela', 'meal maker'],
  ['whey', 'protein', 'protien', 'proten', 'isolate', 'concentrate'],
  ['milk', 'doodh', 'dudh', 'paal'],
  ['chai', 'tea', 'chay', 'cutting'],
  ['coffee', 'kaapi', 'kapi', 'cappuccino', 'latte'],
  ['lassi', 'chaas', 'chaach', 'buttermilk', 'taak'],
  ['nimbu', 'limbu', 'lemon', 'lime', 'shikanji'],
  ['kela', 'banana', 'kele'],
  ['aam', 'mango', 'hapus', 'alphonso'],
  ['seb', 'apple', 'safarchand'],
  ['santra', 'orange', 'mosambi'],
  ['anar', 'pomegranate', 'dalimb'],
  ['tarbooz', 'watermelon', 'kalingad'],
  ['amrood', 'guava', 'peru'],
  ['ananas', 'pineapple'],
  ['papita', 'papaya', 'papai'],
  ['angoor', 'grapes', 'draksha'],
  ['chiku', 'chikoo', 'sapota'],
  ['sitaphal', 'custard apple', 'sharifa'],
  ['ghee', 'clarified butter', 'tup'],
  ['makkhan', 'butter', 'maska', 'loni'],
  ['chivda', 'chiwda', 'mixture', 'namkeen', 'farsan'],
  ['makhana', 'fox nut', 'fox nuts', 'lotus seed'],
  ['pav', 'pao', 'ladi pav', 'bun'],
  ['soda', 'soft drink', 'cold drink', 'cola', 'pop'],
  ['ice cream', 'icecream', 'gelato', 'kulfi', 'cone'],
  ['juice', 'juices', 'ras', 'squash'],
  ['peanut butter', 'pb', 'pintola', 'alpino', 'myfitness'],
  ['sugar free', 'sugarfree', 'zero sugar', 'diet', 'no sugar', 'sf'],
  ['chocolate', 'choco', 'choc', 'choclate', 'cocoa'],
  ['strawberry', 'straberry', 'strawberi'],
  ['butterscotch', 'bscotch', 'butter scotch'],
  ['coconut', 'nariyal', 'copra', 'khobre'],
  ['almond', 'almonds', 'badam'],
  ['cashew', 'cashews', 'kaju'],
  ['pistachio', 'pista'],
  ['raisin', 'raisins', 'kishmish', 'manuka'],
  ['saffron', 'kesar'],
  ['cardamom', 'elaichi', 'elachi', 'velchi'],
  ['cinnamon', 'dalchini'],
  ['oat', 'oats', 'oatmeal', 'quaker'],
  ['protein bar', 'energy bar', 'granola bar', 'max protein', 'ritebite'],
  ['mcd', 'mcdonalds', 'mcdonald', 'mc'],
  ['domino', 'dominos', 'pizza'],
  ['kfc', 'zinger'],
  ['subway', 'sub'],
  ['haldiram', 'haldirams', 'bikaji'],
  ['britannia', 'britania', 'brittania'],
  ['sunfeast', 'sunfest', 'itc'],
  ['patanjali', 'patanajali'],
];

const SYNONYM_MAP: Map<string, Set<string>> = (() => {
  const map = new Map<string, Set<string>>();
  for (const group of SYNONYM_GROUPS) {
    const normalizedGroup = group.map(normalizeCompact);
    const normalizedWords = group.map(normalizeText);
    for (let i = 0; i < group.length; i++) {
      const keys = [normalizedWords[i], normalizedGroup[i]].filter(Boolean);
      for (const k of keys) {
        let set = map.get(k);
        if (!set) {
          set = new Set<string>();
          map.set(k, set);
        }
        for (const w of normalizedWords) {
          if (w && w !== k) set.add(w);
        }
        for (const c of normalizedGroup) {
          if (c && c !== k) set.add(c);
        }
      }
    }
  }
  return map;
})();

export function normalizeText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’"`]/g, '')
    .replace(/[-_/&+.,()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeCompact(raw: string): string {
  return normalizeText(raw).replace(/\s+/g, '');
}

/**
 * Bounded Levenshtein edit distance with fast early exit.
 * Returns maxDist + 1 immediately if distance exceeds maxDist.
 */
function boundedEditDistance(a: string, b: string, maxDist: number): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  let prev = new Array<number>(lb + 1);
  let curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost,
      );
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb];
}

export interface IndexedFood {
  item: FoodItem;
  nameNorm: string;
  nameCompact: string;
  nameTokens: string[];
  aliasesNorm: string[];
  aliasTokens: string[];
  allNorm: string;
  allCompact: string;
  allTokens: string[];
  proteinPer100Cal: number;
}

export function buildFoodSearchIndex(foods: FoodItem[]): IndexedFood[] {
  return foods.map((item) => {
    const nameNorm = normalizeText(item.name);
    const nameCompact = nameNorm.replace(/\s+/g, '');
    const nameTokens = nameNorm ? nameNorm.split(' ') : [];

    const aliasesNorm = (item.aliases ?? []).map(normalizeText).filter(Boolean);
    const aliasTokensSet = new Set<string>();
    for (const a of aliasesNorm) {
      for (const t of a.split(' ')) {
        if (t) aliasTokensSet.add(t);
      }
      const c = a.replace(/\s+/g, '');
      if (c) aliasTokensSet.add(c);
    }

    const catNorm = normalizeText(item.category);
    const servNorm = normalizeText(item.servingLabel);
    const allNorm = `${nameNorm} ${catNorm} ${servNorm} ${aliasesNorm.join(' ')}`.trim();
    const allCompact = allNorm.replace(/\s+/g, '');

    const allTokensSet = new Set<string>([
      ...nameTokens,
      nameCompact,
      ...aliasTokensSet,
      ...catNorm.split(' '),
    ]);
    allTokensSet.delete('');

    const proteinPer100Cal = item.calories > 0 ? (item.protein / item.calories) * 100 : 0;

    return {
      item,
      nameNorm,
      nameCompact,
      nameTokens,
      aliasesNorm,
      aliasTokens: [...aliasTokensSet],
      allNorm,
      allCompact,
      allTokens: [...allTokensSet],
      proteinPer100Cal,
    };
  });
}

function getSynonymsFor(token: string): string[] {
  const direct = SYNONYM_MAP.get(token);
  if (!direct) return [];
  return [...direct];
}

function scoreToken(entry: IndexedFood, token: string): { score: number; fuzzy: boolean } {
  if (!token) return { score: 0, fuzzy: false };

  // 1. Exact name token or name prefix
  if (entry.nameTokens.includes(token)) return { score: 48, fuzzy: false };
  if (entry.nameCompact === token) return { score: 70, fuzzy: false };
  if (entry.nameNorm.startsWith(token) || entry.nameCompact.startsWith(token)) {
    return { score: 44, fuzzy: false };
  }
  if (entry.nameTokens.some((t) => t.startsWith(token))) return { score: 38, fuzzy: false };

  // 2. Alias exact / prefix / substring
  if (entry.aliasTokens.includes(token)) return { score: 32, fuzzy: false };
  if (entry.aliasesNorm.some((a) => a.startsWith(token) || a.replace(/\s+/g, '').startsWith(token))) {
    return { score: 28, fuzzy: false };
  }

  // 3. Direct substring anywhere in indexed text (handles compact queries like "parleg")
  if (entry.nameNorm.includes(token) || entry.nameCompact.includes(token)) {
    return { score: 26, fuzzy: false };
  }
  if (entry.allNorm.includes(token) || entry.allCompact.includes(token)) {
    return { score: 18, fuzzy: false };
  }

  // 4. Synonym expansion (exact/prefix on name or aliases)
  const syns = getSynonymsFor(token);
  if (syns.length > 0) {
    let bestSyn = 0;
    for (const syn of syns) {
      if (syn.length < 2) continue;
      if (entry.nameNorm.startsWith(syn) || entry.nameCompact.startsWith(syn)) {
        bestSyn = Math.max(bestSyn, 32);
      } else if (entry.nameTokens.includes(syn)) {
        bestSyn = Math.max(bestSyn, 28);
      } else if (entry.nameNorm.includes(syn) || entry.nameCompact.includes(syn)) {
        bestSyn = Math.max(bestSyn, 24);
      } else if (entry.allNorm.includes(syn) || entry.allCompact.includes(syn)) {
        bestSyn = Math.max(bestSyn, 16);
      }
    }
    if (bestSyn > 0) return { score: bestSyn, fuzzy: false };
  }

  // 5. Bounded fuzzy edit distance (only on tokens >= 4 chars)
  const maxDist = token.length >= 5 ? 2 : token.length === 4 ? 1 : 0;
  if (maxDist > 0) {
    let bestDist = maxDist + 1;
    let inName = false;
    for (const nt of entry.nameTokens) {
      if (Math.abs(nt.length - token.length) > maxDist) continue;
      const d = boundedEditDistance(token, nt, maxDist);
      if (d < bestDist) {
        bestDist = d;
        inName = true;
        if (d === 1) break;
      }
    }
    if (bestDist > 1) {
      for (const at of entry.aliasTokens) {
        if (Math.abs(at.length - token.length) > maxDist) continue;
        const d = boundedEditDistance(token, at, Math.min(maxDist, bestDist - 1));
        if (d < bestDist) {
          bestDist = d;
          inName = false;
          if (d === 1) break;
        }
      }
    }
    if (bestDist <= maxDist) {
      const base = inName ? 22 : 14;
      return { score: base - bestDist * 4, fuzzy: true };
    }
  }

  return { score: 0, fuzzy: false };
}

export interface SearchFoodsOptions {
  category: 'All' | 'Favorites' | 'Recent' | FoodCategory;
  favoriteIds: Set<string>;
  recentIds: Set<string>;
  recentOrderMap: Map<string, number>;
  sort: FoodSortMode;
}

export interface SearchFoodsResult {
  items: FoodItem[];
  usedFuzzy: boolean;
}

export function searchAndRankFoods(
  index: IndexedFood[],
  rawQuery: string,
  opts: SearchFoodsOptions,
): SearchFoodsResult {
  const qNorm = normalizeText(rawQuery);
  const qCompact = qNorm.replace(/\s+/g, '');
  const qTokens = qNorm ? qNorm.split(' ') : [];

  const phraseSynonyms = qNorm
    ? [...new Set([...getSynonymsFor(qNorm), ...getSynonymsFor(qCompact)])]
    : [];

  const scored: { entry: IndexedFood; score: number; fuzzy: boolean }[] = [];

  for (const entry of index) {
    const id = entry.item.id;
    if (opts.category === 'Favorites' && !opts.favoriteIds.has(id)) continue;
    if (opts.category === 'Recent' && !opts.recentIds.has(id)) continue;
    if (
      opts.category !== 'All' &&
      opts.category !== 'Favorites' &&
      opts.category !== 'Recent' &&
      entry.item.category !== opts.category
    ) {
      continue;
    }

    if (!qNorm) {
      let baseScore = 0;
      if (opts.category === 'Recent') {
        baseScore = 1000 - (opts.recentOrderMap.get(id) ?? 999);
      } else {
        if (opts.favoriteIds.has(id)) baseScore += 20;
        if (opts.recentIds.has(id)) baseScore += 10;
      }
      scored.push({ entry, score: baseScore, fuzzy: false });
      continue;
    }

    // Whole-query exact/prefix bonuses
    let wholeScore = 0;
    let allExact = true;
    let usedFuzzyForItem = false;

    if (entry.nameNorm === qNorm || entry.nameCompact === qCompact) {
      wholeScore += 140;
    } else if (entry.nameNorm.startsWith(qNorm) || entry.nameCompact.startsWith(qCompact)) {
      wholeScore += 90;
    } else if (entry.nameNorm.includes(qNorm) || entry.nameCompact.includes(qCompact)) {
      wholeScore += 55;
    } else if (phraseSynonyms.some((s) => entry.nameNorm.includes(s) || entry.nameCompact.includes(s))) {
      wholeScore += 36;
    }

    // Per-token matching (all tokens must match OR whole-phrase synonym matched)
    let tokenSum = 0;
    let matchedCount = 0;
    for (const tk of qTokens) {
      const res = scoreToken(entry, tk);
      if (res.score > 0) {
        matchedCount += 1;
        tokenSum += res.score;
        if (res.fuzzy) usedFuzzyForItem = true;
      } else {
        allExact = false;
      }
    }

    // Compact-string fallback for smashed queries like "darkfantacy" or "parleg"
    if (matchedCount < qTokens.length && qCompact.length >= 5) {
      if (entry.allCompact.includes(qCompact)) {
        tokenSum += 32;
        matchedCount = qTokens.length;
        allExact = true;
      } else {
        const d = boundedEditDistance(qCompact, entry.nameCompact.slice(0, qCompact.length + 2), 2);
        if (d <= 2) {
          tokenSum += Math.max(10, 22 - d * 5);
          matchedCount = qTokens.length;
          usedFuzzyForItem = true;
        }
      }
    }

    const wholeSynonymMatch =
      phraseSynonyms.length > 0 &&
      phraseSynonyms.some((s) => entry.allNorm.includes(s) || entry.allCompact.includes(s));

    if (!allExact && matchedCount < qTokens.length && !wholeSynonymMatch && wholeScore === 0) {
      continue;
    }

    let total = wholeScore + tokenSum;
    if (opts.favoriteIds.has(id)) total += 12;
    if (opts.recentIds.has(id)) total += 7;
    if (entry.item.isCustom) total += 8;

    scored.push({
      entry,
      score: total,
      fuzzy: usedFuzzyForItem && wholeScore === 0 && !wholeSynonymMatch,
    });
  }

  // Sort according to mode
  scored.sort((a, b) => {
    if (opts.sort === 'protein') {
      const pDiff = b.entry.proteinPer100Cal - a.entry.proteinPer100Cal;
      if (Math.abs(pDiff) > 0.1) return pDiff;
      return b.entry.item.protein - a.entry.item.protein;
    }
    if (opts.sort === 'lowcal') {
      const cDiff = a.entry.item.calories - b.entry.item.calories;
      if (cDiff !== 0) return cDiff;
      return b.score - a.score;
    }
    // 'best'
    if (b.score !== a.score) return b.score - a.score;
    return a.entry.item.name.localeCompare(b.entry.item.name);
  });

  const anyExact = scored.some((s) => !s.fuzzy);
  return {
    items: scored.map((s) => s.entry.item),
    usedFuzzy: Boolean(qNorm) && scored.length > 0 && !anyExact,
  };
}

// ── Grammar-aware Serving & Pack-size Preset Parser ──

export interface PortionPreset {
  label: string;
  multiplier: number;
  grams?: number;
  servingLabel: string;
}

export interface ParsedServingSpec {
  unit: 'g' | 'ml' | null;
  baseAmount: number | null;
  pieceCount: number | null;
  pieceWord: string | null;
  presets: PortionPreset[];
}

const BISCUIT_WORDS = /biscuit|cookie|rusk|khari|cracker|wafer|macaroon|toast|nan khatai|nankhatai/i;

function formatUnit(amount: number, unit: 'g' | 'ml'): string {
  const rounded = Number.isInteger(amount) ? String(amount) : amount.toFixed(1).replace(/\.0$/, '');
  return `${rounded}${unit}`;
}

function roundMult(val: number): number {
  return Math.round(val * 100) / 100;
}

export function parseServingSpec(item: FoodItem): ParsedServingSpec {
  const raw = item.servingLabel.trim();

  // Extract weight/volume e.g. "(26g)", "150g", "(200ml)", "250 ml"
  const parenMetric = raw.match(/\(~?\s*(\d+(?:\.\d+)?)\s*(g|ml)\b/i);
  const plainMetric = raw.match(/\b(\d+(?:\.\d+)?)\s*(g|ml)\b/i);
  const metricMatch = parenMetric ?? plainMetric;

  const baseAmount = metricMatch ? Number(metricMatch[1]) : null;
  const unit: 'g' | 'ml' | null = metricMatch
    ? (metricMatch[2].toLowerCase() === 'ml' ? 'ml' : 'g')
    : null;

  // Extract leading piece count e.g. "4 biscuits", "2 idlis", "3 pcs", "1 slice"
  const pieceMatch = raw.match(/^(\d+(?:\.\d+)?)\s+(?:[a-z]+\s+)?(biscuits?|cookies?|pcs?|pieces?|slices?|rotis?|bhakris?|chillas?|idlis?|dosas?|vadas?|eggs?|rusks?|kharis?|crackers?|wafers?|cubes?|scoops?|bars?|cones?|sticks?|packs?|pouches?|cans?|bottles?|glasses?|cups?|bowls?|katoris?|plates?|tbsp|tsp|servings?)\b/i);
  const pieceCount = pieceMatch ? Number(pieceMatch[1]) : null;
  const pieceWord = pieceMatch ? pieceMatch[2].toLowerCase() : null;

  const presets: PortionPreset[] = [];
  const isBiscuitLike = BISCUIT_WORDS.test(item.name) || BISCUIT_WORDS.test(raw);

  if (baseAmount && baseAmount > 0 && unit) {
    if (isBiscuitLike && pieceCount && pieceCount >= 1) {
      const perPieceG = baseAmount / pieceCount;
      const singular = (pieceWord ?? 'pc').replace(/s$/, '');
      const plural = `${singular}s`;
      const pieceOptions = [1, 2, 4, 6];
      for (const n of pieceOptions) {
        const g = Math.round(perPieceG * n);
        presets.push({
          label: `${n} ${n === 1 ? singular : plural}`,
          multiplier: roundMult(g / baseAmount),
          grams: g,
          servingLabel: `${n} ${n === 1 ? singular : plural} (${g}${unit})`,
        });
      }
      // Small ₹5/₹10 mini pack (~35g-45g) or full family pack (~100g)
      presets.push({
        label: 'Mini pack (45g)',
        multiplier: roundMult(45 / baseAmount),
        grams: 45,
        servingLabel: `Mini pack (45g)`,
      });
      presets.push({
        label: 'Pack (100g)',
        multiplier: roundMult(100 / baseAmount),
        grams: 100,
        servingLabel: `1 pack (100g)`,
      });
    } else if (unit === 'ml') {
      const targets = [100, 200, 250, 330, 500];
      for (const ml of targets) {
        presets.push({
          label: formatUnit(ml, 'ml'),
          multiplier: roundMult(ml / baseAmount),
          grams: ml,
          servingLabel: formatUnit(ml, 'ml'),
        });
      }
    } else {
      const targets = baseAmount <= 35 ? [15, 30, 50, 100] : [50, 100, 150, 200, 250];
      for (const g of targets) {
        presets.push({
          label: formatUnit(g, 'g'),
          multiplier: roundMult(g / baseAmount),
          grams: g,
          servingLabel: formatUnit(g, 'g'),
        });
      }
    }
  } else if (pieceCount && pieceCount >= 1 && pieceWord) {
    const singular = pieceWord.replace(/s$/, '');
    const plural = `${singular}s`;
    for (const n of [1, 2, 3, 4]) {
      presets.push({
        label: `${n} ${n === 1 ? singular : plural}`,
        multiplier: roundMult(n / pieceCount),
        servingLabel: `${n} ${n === 1 ? singular : plural}`,
      });
    }
  }

  return { unit, baseAmount, pieceCount, pieceWord, presets };
}
