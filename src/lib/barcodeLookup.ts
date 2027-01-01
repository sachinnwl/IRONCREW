import type { BarcodeCacheEntry } from '../types';

export type BarcodeLookupResult =
  | { status: 'found'; product: BarcodeCacheEntry; fromCache: boolean }
  | { status: 'not-found'; barcode: string }
  | { status: 'error'; barcode: string; message: string };

export function sanitizeBarcode(raw: string): string {
  return String(raw || '').replace(/[^\d]/g, '').trim();
}

export function isValidBarcodeFormat(barcode: string): boolean {
  const clean = sanitizeBarcode(barcode);
  return clean.length >= 8 && clean.length <= 14;
}

function parsePositiveNum(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) return val;
  if (typeof val === 'string') {
    const m = val.replace(',', '.').match(/\d+(\.\d+)?/);
    if (m) {
      const n = Number(m[0]);
      if (Number.isFinite(n) && n >= 0) return n;
    }
  }
  return undefined;
}

function roundMacro(val: number | undefined): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return 0;
  return Math.round(val * 10) / 10;
}

function roundKcal(val: number | undefined): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) return 0;
  return Math.round(val);
}

/**
 * Normalizes an OpenFoodFacts v2 product JSON payload into a clean local cache entry.
 */
export function parseOpenFoodFactsProduct(
  barcode: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  product: any,
  nowMs: number = Date.now(),
): BarcodeCacheEntry | null {
  if (!product || typeof product !== 'object') return null;

  const rawName = String(
    product.product_name_en || product.product_name || product.generic_name || '',
  ).trim();
  const brand = String(product.brands || '').split(',')[0]?.trim() || undefined;
  if (!rawName && !brand) return null;

  const n = product.nutriments || {};
  const kcal100 =
    parsePositiveNum(n['energy-kcal_100g']) ??
    (parsePositiveNum(n['energy-kj_100g']) !== undefined
      ? (parsePositiveNum(n['energy-kj_100g']) as number) / 4.184
      : undefined) ??
    0;
  const prot100 = parsePositiveNum(n.proteins_100g) ?? 0;
  const carbs100 = parsePositiveNum(n.carbohydrates_100g) ?? 0;
  const fat100 = parsePositiveNum(n.fat_100g) ?? 0;

  const servingQty = parsePositiveNum(product.serving_quantity) ?? parsePositiveNum(product.serving_size);
  const rawServingLabel = String(product.serving_size || '').trim();
  const servingLabel = rawServingLabel
    ? rawServingLabel
    : servingQty
      ? `${Math.round(servingQty)} g`
      : '100 g';

  const kcalServ =
    parsePositiveNum(n['energy-kcal_serving']) ??
    (servingQty && kcal100 > 0 ? (kcal100 * servingQty) / 100 : undefined);
  const protServ =
    parsePositiveNum(n.proteins_serving) ??
    (servingQty && prot100 > 0 ? (prot100 * servingQty) / 100 : undefined);
  const carbsServ =
    parsePositiveNum(n.carbohydrates_serving) ??
    (servingQty && carbs100 > 0 ? (carbs100 * servingQty) / 100 : undefined);
  const fatServ =
    parsePositiveNum(n.fat_serving) ??
    (servingQty && fat100 > 0 ? (fat100 * servingQty) / 100 : undefined);

  const hasPerServing =
    kcalServ !== undefined &&
    (kcalServ > 0 || (protServ ?? 0) > 0 || (carbsServ ?? 0) > 0 || (fatServ ?? 0) > 0);

  return {
    barcode,
    name: rawName || `${brand} Item`,
    brand,
    servingLabel,
    servingSizeG: servingQty && servingQty > 0 ? Math.round(servingQty * 10) / 10 : 100,
    per100g: {
      calories: roundKcal(kcal100),
      protein: roundMacro(prot100),
      carbs: roundMacro(carbs100),
      fat: roundMacro(fat100),
    },
    perServing: hasPerServing
      ? {
          calories: roundKcal(kcalServ),
          protein: roundMacro(protServ),
          carbs: roundMacro(carbsServ),
          fat: roundMacro(fatServ),
        }
      : undefined,
    source: 'openfoodfacts',
    cachedAtMs: nowMs,
  };
}

/**
 * Looks up a barcode from local cache first, falling back to the free public
 * OpenFoodFacts v2 REST API (zero API keys, zero billing, 8s timeout).
 */
export async function lookupBarcodeProduct(
  rawBarcode: string,
  cache: Record<string, BarcodeCacheEntry>,
): Promise<BarcodeLookupResult> {
  const barcode = sanitizeBarcode(rawBarcode);
  if (!isValidBarcodeFormat(barcode)) {
    return {
      status: 'error',
      barcode,
      message: 'Enter a valid 8–14 digit barcode number (EAN-8, UPC, or EAN-13).',
    };
  }

  const cached = cache[barcode];
  if (cached) {
    return { status: 'found', product: cached, fromCache: true };
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 8000);
  try {
    const fields =
      'product_name,product_name_en,generic_name,brands,serving_size,serving_quantity,nutriments';
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=${fields}`;
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (res.status === 404) {
      return { status: 'not-found', barcode };
    }
    if (!res.ok) {
      return {
        status: 'error',
        barcode,
        message: 'OpenFoodFacts is temporarily unavailable. Check your connection or add it manually.',
      };
    }
    const json = await res.json();
    if (!json || json.status !== 1 || !json.product) {
      return { status: 'not-found', barcode };
    }
    const parsed = parseOpenFoodFactsProduct(barcode, json.product);
    if (!parsed) {
      return { status: 'not-found', barcode };
    }
    return { status: 'found', product: parsed, fromCache: false };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      status: 'error',
      barcode,
      message: isAbort
        ? 'Lookup timed out. Try again or add this product as a custom food.'
        : 'Could not reach OpenFoodFacts. You can still save this barcode as a custom food.',
    };
  } finally {
    window.clearTimeout(timeout);
  }
}
