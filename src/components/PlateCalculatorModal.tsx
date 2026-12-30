import React, { useEffect, useMemo, useState } from 'react';
import { Check, Minus, Plus, X } from 'lucide-react';
import { calculateBarbellLoad, getPlateVisual } from '../lib/plateCalc';

interface Props {
  open: boolean;
  onClose: () => void;
  initialWeight: number;
  unit: 'kg' | 'lb';
  exerciseName?: string;
  onApplyWeight?: (weight: number) => void;
}

export const PlateCalculatorModal: React.FC<Props> = ({
  open,
  onClose,
  initialWeight,
  unit,
  exerciseName,
  onApplyWeight,
}) => {
  const step = unit === 'lb' ? 5 : 2.5;
  const barOptions = unit === 'lb' ? [45, 35] : [20, 15];
  const [target, setTarget] = useState(initialWeight || barOptions[0]);
  const [targetText, setTargetText] = useState(String(initialWeight || barOptions[0]));
  const [barWeight, setBarWeight] = useState(barOptions[0]);

  const setWeightBoth = (val: number) => {
    const clean = Math.round(Math.max(0, Math.min(1000, val)) * 10) / 10;
    setTarget(clean);
    setTargetText(clean % 1 === 0 ? String(clean) : clean.toFixed(1));
  };

  useEffect(() => {
    if (open) {
      const start = initialWeight > 0 ? initialWeight : barOptions[0];
      setTarget(start);
      setTargetText(start % 1 === 0 ? String(start) : start.toFixed(1));
      setBarWeight(barOptions[0]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialWeight, unit]);

  const result = useMemo(
    () => calculateBarbellLoad(target, barWeight, unit),
    [target, barWeight, unit],
  );

  const commitTargetText = () => {
    const parsed = parseFloat(targetText);
    if (!Number.isFinite(parsed) || parsed < barWeight) {
      setWeightBoth(barWeight);
      return;
    }
    setWeightBoth(parsed);
  };

  if (!open) return null;

  const sidePlates = result.expandedSide.slice(0, 7);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-6 pb-safe sm:pb-6 animate-sheet-in">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#2B2B3D] sm:hidden" />

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-semibold text-[#F4F4F6]">Plate calculator</h2>
            {exerciseName && (
              <p className="mt-0.5 text-xs leading-snug text-[#8E8EA0]">{exerciseName}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close plate calculator"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Target Weight Direct Input + Stepper */}
        <div className="mt-5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setWeightBoth(Math.max(barWeight, target - step))}
            aria-label={`Subtract ${step} ${unit}`}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#232332] bg-[#0A0A0F] px-3.5 font-mono text-xs font-medium tabular-nums text-[#F4F4F6] hover:bg-[#1B1B26] shrink-0 cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
            <span>{step}</span>
          </button>

          <div className="flex flex-1 flex-col items-center">
            <div className="inline-flex items-baseline justify-center border-b border-[#232332] focus-within:border-[#00E5A0] transition-colors px-2 pb-0.5">
              <input
                type="text"
                inputMode="decimal"
                aria-label={`Target barbell weight in ${unit}`}
                value={targetText}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  const raw = e.target.value.replace(/[^0-9.]/g, '');
                  const parts = raw.split('.');
                  const cleaned = parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : raw;
                  setTargetText(cleaned);
                  const parsed = parseFloat(cleaned);
                  if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1000) {
                    setTarget(parsed);
                  }
                }}
                onBlur={commitTargetText}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    commitTargetText();
                    e.currentTarget.blur();
                  }
                }}
                className="w-28 bg-transparent text-center font-mono text-4xl font-bold tabular-nums tracking-tight text-[#F4F4F6] focus:outline-none"
              />
              <span className="ml-1 font-mono text-sm text-[#8E8EA0]">{unit}</span>
            </div>
            <span className="mt-1 text-[10px] text-[#8E8EA0]">Tap value to type directly</span>
          </div>

          <button
            type="button"
            onClick={() => setWeightBoth(target + step)}
            aria-label={`Add ${step} ${unit}`}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#232332] bg-[#0A0A0F] px-3.5 font-mono text-xs font-medium tabular-nums text-[#F4F4F6] hover:bg-[#1B1B26] shrink-0 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{step}</span>
          </button>
        </div>

        {/* Bar Selector */}
        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-xl border border-[#232332] bg-[#0A0A0F] p-1">
          {barOptions.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => setBarWeight(b)}
              className={`min-h-[38px] rounded-lg font-mono text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                barWeight === b ? 'bg-[#1B1B26] text-[#F4F4F6]' : 'text-[#8E8EA0] hover:text-[#F4F4F6]'
              }`}
            >
              {b} {unit} bar
            </button>
          ))}
        </div>

        {/* Symmetrical Barbell Sleeve SVG Diagram */}
        <div className="mt-5 flex h-36 items-center justify-center rounded-2xl border border-[#232332] bg-[#0A0A0F] px-3">
          <svg viewBox="0 0 360 130" className="h-full w-full" aria-label="Loaded barbell diagram">
            {/* Bar shaft */}
            <rect x="26" y="60" width="308" height="10" rx="5" fill="#4B4D5F" />
            {/* Center knurl indicator */}
            <rect x="148" y="60" width="64" height="10" fill="#63667B" />
            {/* Inner collars */}
            <rect x="108" y="50" width="6" height="30" rx="2" fill="#8E8EA0" />
            <rect x="246" y="50" width="6" height="30" rx="2" fill="#8E8EA0" />

            {/* Left side plates */}
            {(() => {
              let cursorX = 106;
              return sidePlates.map((w, i) => {
                const v = getPlateVisual(w, unit);
                cursorX -= v.width + 2;
                return (
                  <rect
                    key={`L-${i}`}
                    x={cursorX}
                    y={65 - v.height / 2}
                    width={v.width}
                    height={v.height}
                    rx="3"
                    fill={v.fill}
                    stroke={v.stroke}
                    strokeWidth="1"
                  />
                );
              });
            })()}

            {/* Right side plates */}
            {(() => {
              let cursorX = 254;
              return sidePlates.map((w, i) => {
                const v = getPlateVisual(w, unit);
                const x = cursorX;
                cursorX += v.width + 2;
                return (
                  <rect
                    key={`R-${i}`}
                    x={x}
                    y={65 - v.height / 2}
                    width={v.width}
                    height={v.height}
                    rx="3"
                    fill={v.fill}
                    stroke={v.stroke}
                    strokeWidth="1"
                  />
                );
              });
            })()}
          </svg>
        </div>

        {/* Per-Side Plate Breakdown */}
        <div className="mt-5">
          <div className="flex items-center justify-between text-xs font-medium text-[#8E8EA0] pb-2 border-b border-[#232332]">
            <span>Plates per side</span>
            <span className="font-mono tabular-nums text-[#F4F4F6]">
              {result.eachSideLoaded} {unit} / side
            </span>
          </div>

          {result.platesPerSide.length === 0 ? (
            <p className="py-4 text-center text-sm text-[#8E8EA0]">
              Empty {barWeight} {unit} bar
            </p>
          ) : (
            <ul className="divide-y divide-[#232332]">
              {result.platesPerSide.map((p) => (
                <li key={p.weight} className="flex min-h-[44px] items-center justify-between text-sm">
                  <span className="font-mono tabular-nums text-[#F4F4F6]">
                    {p.weight} {unit} plate
                  </span>
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#00E5A0]">
                    × {p.count}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <p className={`mt-3 text-center text-xs font-medium ${result.isExact ? 'text-[#00E5A0]' : 'text-[#F59E0B]'}`}>
            {result.isExact ? (
              <span className="inline-flex items-center gap-1">
                <Check className="h-3.5 w-3.5" /> Exact load matched ({result.totalLoaded} {unit})
              </span>
            ) : target < barWeight ? (
              `Target is below bar weight (${barWeight} ${unit})`
            ) : (
              `Closest load: ${result.totalLoaded} ${unit} (${result.remainderPerSide} ${unit}/side remainder)`
            )}
          </p>
        </div>

        {onApplyWeight && (
          <button
            type="button"
            onClick={() => {
              onApplyWeight(result.totalLoaded);
              onClose();
            }}
            className="mt-5 min-h-[46px] w-full rounded-xl bg-[#00E5A0] text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] active:scale-[0.99] transition-transform cursor-pointer"
          >
            Apply {result.totalLoaded} {unit} to set
          </button>
        )}
      </div>
    </div>
  );
};
