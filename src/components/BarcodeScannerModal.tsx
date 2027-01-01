import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Flashlight,
  FlashlightOff,
  Loader2,
  Plus,
  RotateCcw,
  ScanBarcode,
  Search,
  X,
} from 'lucide-react';
import type {
  BarcodeCacheEntry,
  FoodCategory,
  FoodItem,
  FoodLogEntry,
  MealSlot,
} from '../types';
import {
  isValidBarcodeFormat,
  lookupBarcodeProduct,
  sanitizeBarcode,
} from '../lib/barcodeLookup';
import { triggerHaptic } from '../lib/feedback';
import { getDefaultMealSlot } from '../lib/mealWindows';

interface Props {
  open: boolean;
  initialMealSlot?: MealSlot;
  barcodeCache: Record<string, BarcodeCacheEntry>;
  customFoods: FoodItem[];
  onClose: () => void;
  onCacheProduct: (product: BarcodeCacheEntry) => void;
  onLogFood: (entry: Omit<FoodLogEntry, 'id' | 'loggedAtMs'>) => void;
  onSaveCustomFood: (food: Omit<FoodItem, 'id' | 'isCustom'>) => void;
  onNotify: (text: string, tone?: 'success' | 'info' | 'warn') => void;
}

type ScannerPhase = 'scan' | 'loading' | 'found' | 'not-found' | 'custom';

const MEAL_OPTIONS: { id: MealSlot; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snacks', label: 'Snacks' },
];

export const BarcodeScannerModal: React.FC<Props> = ({
  open,
  initialMealSlot,
  barcodeCache,
  customFoods,
  onClose,
  onCacheProduct,
  onLogFood,
  onSaveCustomFood,
  onNotify,
}) => {
  const [phase, setPhase] = useState<ScannerPhase>('scan');
  const [manualCode, setManualCode] = useState('');
  const [activeBarcode, setActiveBarcode] = useState('');
  const [meal, setMeal] = useState<MealSlot>(initialMealSlot ?? getDefaultMealSlot);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [product, setProduct] = useState<BarcodeCacheEntry | null>(null);
  const [basis, setBasis] = useState<'serving' | '100g'>('serving');
  const [gramsInput, setGramsInput] = useState('100');
  const [servingsInput, setServingsInput] = useState('1');
  const [saveToLibrary, setSaveToLibrary] = useState(true);

  const [customForm, setCustomForm] = useState({
    name: '',
    brand: '',
    servingLabel: '1 pack',
    calories: '',
    protein: '',
    carbs: '',
    fat: '',
    category: 'Packaged' as FoodCategory,
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const zxingStopRef = useRef<(() => void) | null>(null);
  const scanLoopActiveRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const lastDecodedRef = useRef<string>('');

  const stopCamera = useCallback(() => {
    scanLoopActiveRef.current = false;
    if (rafRef.current !== null) {
      window.clearTimeout(rafRef.current);
      rafRef.current = null;
    }
    if (zxingStopRef.current) {
      try {
        zxingStopRef.current();
      } catch {
        // ignore
      }
      zxingStopRef.current = null;
    }
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) {
        try {
          t.stop();
        } catch {
          // ignore
        }
      }
      streamRef.current = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const performLookup = useCallback(
    async (rawCode: string) => {
      const code = sanitizeBarcode(rawCode);
      if (!isValidBarcodeFormat(code)) {
        setLookupError('Enter an 8–14 digit barcode number (EAN-8, UPC, or EAN-13).');
        return;
      }

      stopCamera();
      setActiveBarcode(code);
      setManualCode(code);
      setLookupError(null);
      setPhase('loading');

      // Check saved custom foods with matching barcode first
      const savedMatch = customFoods.find((f) => f.barcode && sanitizeBarcode(f.barcode) === code);
      if (savedMatch) {
        const synthesized: BarcodeCacheEntry = {
          barcode: code,
          name: savedMatch.name,
          servingLabel: savedMatch.servingLabel,
          servingSizeG: 100,
          per100g: {
            calories: savedMatch.calories,
            protein: savedMatch.protein,
            carbs: savedMatch.carbs,
            fat: savedMatch.fat,
          },
          perServing: {
            calories: savedMatch.calories,
            protein: savedMatch.protein,
            carbs: savedMatch.carbs,
            fat: savedMatch.fat,
          },
          source: 'manual',
          cachedAtMs: Date.now(),
        };
        setProduct(synthesized);
        setBasis('serving');
        setServingsInput('1');
        setGramsInput('100');
        setFromCache(true);
        setSaveToLibrary(false);
        setPhase('found');
        return;
      }

      const result = await lookupBarcodeProduct(code, barcodeCache);
      if (result.status === 'found') {
        const entry = result.product;
        setProduct(entry);
        setFromCache(result.fromCache);
        setBasis(entry.perServing ? 'serving' : '100g');
        setServingsInput('1');
        setGramsInput(String(entry.servingSizeG && entry.servingSizeG > 0 ? entry.servingSizeG : 100));
        setSaveToLibrary(!result.fromCache);
        if (!result.fromCache) {
          onCacheProduct(entry);
        }
        setPhase('found');
        triggerHaptic(18);
      } else if (result.status === 'not-found') {
        setLookupError(null);
        setCustomForm((prev) => ({ ...prev, name: '', brand: '' }));
        setPhase('not-found');
      } else {
        setLookupError(result.message);
        setPhase('not-found');
      }
    },
    [barcodeCache, customFoods, onCacheProduct, stopCamera],
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);
    lastDecodedRef.current = '';

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera unavailable on this device. Enter the barcode manually below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;

      const track = stream.getVideoTracks()[0];
      const caps = track?.getCapabilities?.() as MediaTrackCapabilities & { torch?: boolean } | undefined;
      setTorchSupported(Boolean(caps?.torch));

      const video = videoRef.current;
      if (!video) {
        stopCamera();
        return;
      }
      video.srcObject = stream;
      await video.play().catch(() => {});

      scanLoopActiveRef.current = true;

      // Prefer native BarcodeDetector on modern Android WebView / Chrome (zero overhead)
      const win = window as unknown as {
        BarcodeDetector?: new (opts?: { formats: string[] }) => {
          detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
        };
      };

      if (win.BarcodeDetector) {
        try {
          const detector = new win.BarcodeDetector({
            formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'],
          });
          const tick = async () => {
            if (!scanLoopActiveRef.current || !videoRef.current) return;
            try {
              const results = await detector.detect(videoRef.current);
              const raw = results?.[0]?.rawValue;
              if (raw && isValidBarcodeFormat(raw) && raw !== lastDecodedRef.current) {
                lastDecodedRef.current = raw;
                triggerHaptic(24);
                void performLookup(raw);
                return;
              }
            } catch {
              // ignore transient frame errors
            }
            rafRef.current = window.setTimeout(tick, 220);
          };
          void tick();
          return;
        } catch {
          // fall through to @zxing/browser
        }
      }

      // Universal pure-JS fallback using @zxing/browser
      try {
        const zxing = await import('@zxing/browser');
        if (!scanLoopActiveRef.current || !videoRef.current) return;
        const reader = new zxing.BrowserMultiFormatReader();
        const controls = await reader.decodeFromVideoElement(videoRef.current, (result) => {
          if (!scanLoopActiveRef.current || !result) return;
          const raw = result.getText();
          if (raw && isValidBarcodeFormat(raw) && raw !== lastDecodedRef.current) {
            lastDecodedRef.current = raw;
            triggerHaptic(24);
            void performLookup(raw);
          }
        });
        zxingStopRef.current = () => controls.stop();
      } catch {
        setCameraError('Live scanning unavailable here. Type the barcode number below.');
      }
    } catch (err) {
      const denied =
        err instanceof Error &&
        (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError');
      setCameraError(
        denied
          ? 'Camera permission denied. Allow Camera in Settings or enter the barcode below.'
          : 'Could not open rear camera. Enter the barcode manually below.',
      );
    }
  }, [performLookup, stopCamera]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    setPhase('scan');
    setMeal(initialMealSlot ?? getDefaultMealSlot());
    setManualCode('');
    setActiveBarcode('');
    setLookupError(null);
    setProduct(null);
    setCameraError(null);
    void startCamera();

    return () => {
      stopCamera();
    };
  }, [open, initialMealSlot]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()?.[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const previewMacros = useMemo(() => {
    if (!product) return null;
    if (basis === 'serving' && product.perServing) {
      const factor = Math.max(0.1, Number(servingsInput) || 1);
      return {
        calories: Math.round(product.perServing.calories * factor),
        protein: Math.round(product.perServing.protein * factor * 10) / 10,
        carbs: Math.round(product.perServing.carbs * factor * 10) / 10,
        fat: Math.round(product.perServing.fat * factor * 10) / 10,
        label: factor === 1 ? product.servingLabel : `${factor} × ${product.servingLabel}`,
        multiplier: factor,
      };
    }
    const grams = Math.max(1, Number(gramsInput) || 100);
    const ratio = grams / 100;
    return {
      calories: Math.round(product.per100g.calories * ratio),
      protein: Math.round(product.per100g.protein * ratio * 10) / 10,
      carbs: Math.round(product.per100g.carbs * ratio * 10) / 10,
      fat: Math.round(product.per100g.fat * ratio * 10) / 10,
      label: `${Math.round(grams)} g`,
      multiplier: Math.round(ratio * 100) / 100,
    };
  }, [product, basis, gramsInput, servingsInput]);

  const handleLogFound = () => {
    if (!product || !previewMacros) return;
    const displayName = product.brand && !product.name.toLowerCase().includes(product.brand.toLowerCase())
      ? `${product.brand} ${product.name}`
      : product.name;

    onLogFood({
      foodId: `barcode-${product.barcode}`,
      name: displayName,
      category: 'Packaged',
      meal,
      servingLabel: previewMacros.label,
      multiplier: 1,
      calories: previewMacros.calories,
      protein: previewMacros.protein,
      carbs: previewMacros.carbs,
      fat: previewMacros.fat,
    });

    if (saveToLibrary && !customFoods.some((f) => f.barcode === product.barcode)) {
      const base = product.perServing ?? product.per100g;
      onSaveCustomFood({
        name: displayName,
        category: 'Packaged',
        servingLabel: product.perServing ? product.servingLabel : '100 g',
        calories: base.calories,
        protein: base.protein,
        carbs: base.carbs,
        fat: base.fat,
        barcode: product.barcode,
      });
    }

    triggerHaptic(14);
    onNotify(`Logged ${displayName} to ${meal}`, 'success');
    onClose();
  };

  const handleSaveAndLogCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const name = customForm.name.trim();
    const kcal = Math.max(0, Math.round(Number(customForm.calories) || 0));
    const protein = Math.max(0, Math.round((Number(customForm.protein) || 0) * 10) / 10);
    const carbs = Math.max(0, Math.round((Number(customForm.carbs) || 0) * 10) / 10);
    const fat = Math.max(0, Math.round((Number(customForm.fat) || 0) * 10) / 10);
    if (!name || kcal <= 0) {
      setLookupError('Enter a product name and calories.');
      return;
    }
    const fullName =
      customForm.brand.trim() && !name.toLowerCase().includes(customForm.brand.trim().toLowerCase())
        ? `${customForm.brand.trim()} ${name}`
        : name;
    const cleanBarcode = sanitizeBarcode(activeBarcode);
    onSaveCustomFood({
      name: fullName,
      category: customForm.category,
      servingLabel: customForm.servingLabel.trim() || '1 serving',
      calories: kcal,
      protein,
      carbs,
      fat,
      barcode: cleanBarcode || undefined,
    });
    if (cleanBarcode) {
      onCacheProduct({
        barcode: cleanBarcode,
        name,
        brand: customForm.brand.trim() || undefined,
        servingLabel: customForm.servingLabel.trim() || '1 serving',
        per100g: { calories: kcal, protein, carbs, fat },
        perServing: { calories: kcal, protein, carbs, fat },
        source: 'manual',
        cachedAtMs: Date.now(),
      });
    }
    onLogFood({
      foodId: `barcode-${cleanBarcode || Date.now()}`,
      name: fullName,
      category: customForm.category,
      meal,
      servingLabel: customForm.servingLabel.trim() || '1 serving',
      multiplier: 1,
      calories: kcal,
      protein,
      carbs,
      fat,
    });
    triggerHaptic(14);
    onNotify(`Saved & logged ${fullName}`, 'success');
    onClose();
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/55 dark:bg-black/80 backdrop-blur-sm">
      <div className="flex w-full max-w-md max-h-[92dvh] flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface obsidian-card animate-sheet-in">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <ScanBarcode className="h-5 w-5 shrink-0 text-emerald-accent" />
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-ink">Scan Barcode</h2>
              <p className="truncate text-[11px] text-ink-muted">
                Free OpenFoodFacts lookup · Cached offline
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            aria-label="Close barcode scanner"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Live Camera Scan View */}
          {phase === 'scan' && (
            <>
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-hairline bg-[#0B0D14]">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  autoPlay
                  className="h-full w-full object-cover"
                />
                {!cameraError ? (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="relative h-28 w-60 rounded-2xl border-2 border-emerald-cta/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.42)]">
                      <div className="absolute left-3 right-3 top-1/2 h-0.5 -translate-y-1/2 bg-emerald-cta/85" />
                    </div>
                  </div>
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-5 text-center">
                    <Camera className="h-7 w-7 text-ink-muted" />
                    <p className="text-xs leading-relaxed text-zinc-200">{cameraError}</p>
                    <button
                      type="button"
                      onClick={() => void startCamera()}
                      className="mt-1 inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-emerald-cta px-3.5 text-xs font-semibold text-on-accent cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry camera
                    </button>
                  </div>
                )}

                {torchSupported && !cameraError && (
                  <button
                    type="button"
                    onClick={() => void toggleTorch()}
                    aria-label={torchOn ? 'Turn off flashlight' : 'Turn on flashlight'}
                    className="absolute right-3 top-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-black/55 text-white backdrop-blur-sm cursor-pointer"
                  >
                    {torchOn ? <FlashlightOff className="h-4 w-4" /> : <Flashlight className="h-4 w-4" />}
                  </button>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void performLookup(manualCode);
                }}
                className="space-y-2"
              >
                <label htmlFor="manual-barcode" className="block text-xs font-medium text-ink-muted">
                  Or type / paste barcode number
                </label>
                <div className="flex gap-2">
                  <input
                    id="manual-barcode"
                    type="text"
                    inputMode="numeric"
                    value={manualCode}
                    onChange={(e) => {
                      setManualCode(e.target.value);
                      if (lookupError) setLookupError(null);
                    }}
                    placeholder="e.g. 8901063015029"
                    className="min-h-[44px] flex-1 rounded-xl border border-hairline bg-canvas px-3.5 font-mono text-sm text-ink placeholder:text-ink-subtle focus:border-emerald-accent focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-cta px-4 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
                  >
                    <Search className="h-4 w-4" />
                    Lookup
                  </button>
                </div>
                {lookupError && <p className="text-xs text-rose-accent">{lookupError}</p>}
              </form>
            </>
          )}

          {/* Loading */}
          {phase === 'loading' && (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-emerald-accent" />
              <p className="text-sm font-medium text-ink">Looking up product…</p>
              <p className="font-mono text-xs text-ink-muted">{activeBarcode}</p>
            </div>
          )}

          {/* Found Product */}
          {phase === 'found' && product && previewMacros && (
            <div className="space-y-4">
              <div className="space-y-1">
                <p className="text-xs text-ink-muted">
                  {product.brand ? `${product.brand} · ` : ''}
                  {fromCache ? 'Saved offline' : 'OpenFoodFacts'} ·{' '}
                  <span className="font-mono">{product.barcode}</span>
                </p>
                <h3 className="text-lg font-bold leading-snug text-ink">{product.name}</h3>
              </div>

              {/* Basis segmented toggle */}
              {product.perServing && (
                <div className="grid grid-cols-2 rounded-xl border border-hairline bg-canvas p-1">
                  <button
                    type="button"
                    onClick={() => setBasis('serving')}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      basis === 'serving' ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    Per serving ({product.servingLabel})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBasis('100g')}
                    className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                      basis === '100g' ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    By grams (per 100 g)
                  </button>
                </div>
              )}

              {/* Quantity input */}
              <div className="grid grid-cols-2 gap-3">
                {basis === 'serving' && product.perServing ? (
                  <div>
                    <label className="block text-xs text-ink-muted mb-1">Servings</label>
                    <input
                      type="number"
                      min="0.1"
                      step="0.25"
                      value={servingsInput}
                      onChange={(e) => setServingsInput(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm text-ink focus:border-emerald-accent focus:outline-none"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs text-ink-muted mb-1">Weight (g / ml)</label>
                    <input
                      type="number"
                      min="1"
                      step="5"
                      value={gramsInput}
                      onChange={(e) => setGramsInput(e.target.value)}
                      className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm text-ink focus:border-emerald-accent focus:outline-none"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs text-ink-muted mb-1">Meal</label>
                  <select
                    value={meal}
                    onChange={(e) => setMeal(e.target.value as MealSlot)}
                    className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3 text-sm text-ink focus:border-emerald-accent focus:outline-none"
                  >
                    {MEAL_OPTIONS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Live Macro Preview */}
              <div className="grid grid-cols-4 gap-2 rounded-2xl border border-hairline bg-canvas p-3.5 text-center">
                <div>
                  <p className="text-[11px] text-ink-muted">kcal</p>
                  <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-ink">
                    {previewMacros.calories}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-ink-muted">Protein</p>
                  <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-emerald-accent">
                    {previewMacros.protein}g
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-ink-muted">Carbs</p>
                  <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-ink">
                    {previewMacros.carbs}g
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-ink-muted">Fat</p>
                  <p className="mt-0.5 font-mono text-base font-bold tabular-nums text-amber-accent">
                    {previewMacros.fat}g
                  </p>
                </div>
              </div>

              {!customFoods.some((f) => f.barcode === product.barcode) && (
                <button
                  type="button"
                  onClick={() => setSaveToLibrary((v) => !v)}
                  className="flex min-h-[40px] w-full items-center gap-2.5 text-left text-xs text-ink-muted hover:text-ink cursor-pointer"
                >
                  <span
                    className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                      saveToLibrary
                        ? 'border-emerald-cta bg-emerald-cta text-on-accent'
                        : 'border-hairline-strong bg-canvas'
                    }`}
                  >
                    {saveToLibrary && <Check className="h-3.5 w-3.5" />}
                  </span>
                  <span>Save to My Foods for offline search</span>
                </button>
              )}

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setPhase('scan');
                    void startCamera();
                  }}
                  className="min-h-[46px] rounded-xl border border-hairline px-4 text-sm font-medium text-ink-muted hover:text-ink cursor-pointer"
                >
                  Rescan
                </button>
                <button
                  type="button"
                  onClick={handleLogFound}
                  className="min-h-[46px] flex-1 rounded-xl bg-emerald-cta text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
                >
                  Log to {MEAL_OPTIONS.find((m) => m.id === meal)?.label}
                </button>
              </div>
            </div>
          )}

          {/* Not Found / Error */}
          {phase === 'not-found' && (
            <div className="space-y-4 py-3 text-center">
              <p className="font-mono text-xs text-ink-muted">Barcode {activeBarcode}</p>
              <h3 className="text-base font-bold text-ink">
                {lookupError ? 'Could not fetch product' : 'Not listed on OpenFoodFacts yet'}
              </h3>
              <p className="text-xs leading-relaxed text-ink-muted">
                {lookupError ||
                  'Some regional Indian packs are missing online. Add it once below and it will scan instantly offline forever.'}
              </p>
              <div className="flex flex-col gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPhase('custom')}
                  className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-cta text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  Create custom food for this barcode
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPhase('scan');
                    void startCamera();
                  }}
                  className="min-h-[44px] w-full rounded-xl border border-hairline text-sm font-medium text-ink-muted hover:text-ink cursor-pointer"
                >
                  Scan another barcode
                </button>
              </div>
            </div>
          )}

          {/* Pre-filled Custom Food Entry */}
          {phase === 'custom' && (
            <form onSubmit={handleSaveAndLogCustom} className="space-y-3">
              <p className="text-xs text-ink-muted">
                Saving under barcode <span className="font-mono text-ink">{activeBarcode}</span>
              </p>
              <input
                type="text"
                required
                placeholder="Product name (e.g. Protein Wafer)"
                value={customForm.name}
                onChange={(e) => setCustomForm((p) => ({ ...p, name: e.target.value }))}
                className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink focus:border-emerald-accent focus:outline-none"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  placeholder="Brand (optional)"
                  value={customForm.brand}
                  onChange={(e) => setCustomForm((p) => ({ ...p, brand: e.target.value }))}
                  className="min-h-[42px] rounded-xl border border-hairline bg-canvas px-3 text-sm text-ink focus:border-emerald-accent focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Serving (e.g. 1 pack 40g)"
                  value={customForm.servingLabel}
                  onChange={(e) => setCustomForm((p) => ({ ...p, servingLabel: e.target.value }))}
                  className="min-h-[42px] rounded-xl border border-hairline bg-canvas px-3 text-sm text-ink focus:border-emerald-accent focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <input
                  type="number"
                  required
                  min="1"
                  placeholder="kcal"
                  value={customForm.calories}
                  onChange={(e) => setCustomForm((p) => ({ ...p, calories: e.target.value }))}
                  className="min-h-[42px] rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm text-ink focus:border-emerald-accent focus:outline-none"
                />
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  placeholder="P (g)"
                  value={customForm.protein}
                  onChange={(e) => setCustomForm((p) => ({ ...p, protein: e.target.value }))}
                  className="min-h-[42px] rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm text-ink focus:border-emerald-accent focus:outline-none"
                />
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  placeholder="C (g)"
                  value={customForm.carbs}
                  onChange={(e) => setCustomForm((p) => ({ ...p, carbs: e.target.value }))}
                  className="min-h-[42px] rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm text-ink focus:border-emerald-accent focus:outline-none"
                />
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  placeholder="F (g)"
                  value={customForm.fat}
                  onChange={(e) => setCustomForm((p) => ({ ...p, fat: e.target.value }))}
                  className="min-h-[42px] rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm text-ink focus:border-emerald-accent focus:outline-none"
                />
              </div>
              {lookupError && <p className="text-xs text-rose-accent">{lookupError}</p>}
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPhase('not-found')}
                  className="min-h-[44px] rounded-xl border border-hairline px-4 text-sm font-medium text-ink-muted hover:text-ink cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] flex-1 rounded-xl bg-emerald-cta text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
                >
                  Save &amp; Log
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
