import React, { useEffect, useMemo, useState } from 'react';
import { Ruler, X } from 'lucide-react';
import type { BodyMeasurementEntry, UserSettings } from '../types';
import { formatDateKey } from '../data/exercises';
import {
  calculateNavyBodyFat,
  convertMeasurementValue,
} from '../lib/bodyMeasurements';
import { triggerHaptic } from '../lib/feedback';

interface Props {
  open: boolean;
  settings: UserSettings;
  previousEntry?: BodyMeasurementEntry | null;
  editingEntry?: BodyMeasurementEntry | null;
  onClose: () => void;
  onSave: (entry: BodyMeasurementEntry) => void;
}

export const MeasurementLogModal: React.FC<Props> = ({
  open,
  settings,
  previousEntry,
  editingEntry,
  onClose,
  onSave,
}) => {
  const defaultUnit: 'cm' | 'in' = editingEntry?.unit ?? settings.bodyUnit ?? 'cm';
  const [unit, setUnit] = useState<'cm' | 'in'>(defaultUnit);
  const [dateKey, setDateKey] = useState<string>(editingEntry?.dateKey ?? formatDateKey());
  const [weightKg, setWeightKg] = useState('');
  const [neck, setNeck] = useState('');
  const [chest, setChest] = useState('');
  const [waist, setWaist] = useState('');
  const [tummy, setTummy] = useState('');
  const [hips, setHips] = useState('');
  const [bicep, setBicep] = useState('');
  const [thighs, setThighs] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const source = editingEntry ?? previousEntry ?? null;
    const nextUnit: 'cm' | 'in' = editingEntry?.unit ?? settings.bodyUnit ?? 'cm';
    setUnit(nextUnit);
    setDateKey(editingEntry?.dateKey ?? formatDateKey());
    setWeightKg(
      source?.weightKg
        ? String(source.weightKg)
        : settings.weightKg
          ? String(settings.weightKg)
          : '',
    );
    const fmt = (val: number | undefined) => {
      if (!source || !val) return '';
      const conv = convertMeasurementValue(val, source.unit, nextUnit);
      return conv ? String(conv) : '';
    };
    setNeck(fmt(source?.neck));
    setChest(fmt(source?.chest));
    setWaist(fmt(source?.waist));
    setTummy(fmt(source?.tummy));
    setHips(fmt(source?.hips));
    setBicep(fmt(source?.bicep));
    setThighs(fmt(source?.thighs));
    setNote(editingEntry?.note ?? '');
    setError(null);
  }, [open, editingEntry, previousEntry, settings.bodyUnit, settings.weightKg]);

  const toNum = (s: string): number | undefined => {
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : undefined;
  };

  const handleUnitSwitch = (nextUnit: 'cm' | 'in') => {
    if (nextUnit === unit) return;
    const conv = (s: string) => {
      const n = toNum(s);
      if (!n) return '';
      const c = convertMeasurementValue(n, unit, nextUnit);
      return c ? String(c) : '';
    };
    setNeck(conv(neck));
    setChest(conv(chest));
    setWaist(conv(waist));
    setTummy(conv(tummy));
    setHips(conv(hips));
    setBicep(conv(bicep));
    setThighs(conv(thighs));
    setUnit(nextUnit);
  };

  const navy = useMemo(
    () =>
      calculateNavyBodyFat({
        heightCm: settings.heightCm,
        weightKg: toNum(weightKg) ?? settings.weightKg,
        sex: settings.sex,
        unit,
        neck: toNum(neck),
        waist: toNum(waist),
        hips: toNum(hips),
      }),
    [settings.heightCm, settings.weightKg, settings.sex, unit, weightKg, neck, waist, hips],
  );

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const w = toNum(weightKg);
    const nk = toNum(neck);
    const ch = toNum(chest);
    const wa = toNum(waist);
    const tu = toNum(tummy);
    const hi = toNum(hips);
    const bi = toNum(bicep);
    const th = toNum(thighs);

    if (!w && !nk && !ch && !wa && !tu && !hi && !bi && !th) {
      setError('Enter at least one measurement or weight to save.');
      return;
    }

    const entry: BodyMeasurementEntry = {
      id: editingEntry?.id ?? `meas-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dateKey,
      unit,
      weightKg: w,
      neck: nk,
      chest: ch,
      waist: wa,
      tummy: tu,
      hips: hi,
      bicep: bi,
      thighs: th,
      computedBodyFatPct: navy.bodyFatPct ?? undefined,
      leanMassKg: navy.leanMassKg ?? undefined,
      fatMassKg: navy.fatMassKg ?? undefined,
      note: note.trim() || undefined,
      createdAtMs: editingEntry?.createdAtMs ?? Date.now(),
    };
    triggerHaptic(14);
    onSave(entry);
    onClose();
  };

  const fields: { label: string; value: string; setter: (v: string) => void; hint?: string }[] = [
    { label: `Neck (${unit})`, value: neck, setter: setNeck, hint: 'For Navy BF%' },
    { label: `Waist (${unit})`, value: waist, setter: setWaist, hint: 'At navel' },
    {
      label: `Hips (${unit})`,
      value: hips,
      setter: setHips,
      hint: settings.sex === 'female' ? 'Required for Navy BF%' : 'Optional',
    },
    { label: `Chest (${unit})`, value: chest, setter: setChest },
    { label: `Abdomen (${unit})`, value: tummy, setter: setTummy },
    { label: `Bicep (${unit})`, value: bicep, setter: setBicep },
    { label: `Thigh (${unit})`, value: thighs, setter: setThighs },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/55 dark:bg-black/80 backdrop-blur-sm">
      <div className="flex w-full max-w-md max-h-[92dvh] flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-hairline bg-surface obsidian-card animate-sheet-in">
        <div className="flex items-center justify-between border-b border-hairline px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Ruler className="h-5 w-5 shrink-0 text-emerald-accent" />
            <div className="min-w-0">
              <h2 className="truncate text-base font-bold text-ink">
                {editingEntry ? 'Edit Measurements' : 'Log Body Tape'}
              </h2>
              <p className="truncate text-[11px] text-ink-muted">
                Private on-device · Auto US Navy Body Fat %
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close body measurements"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <input
              type="date"
              value={dateKey}
              onChange={(e) => setDateKey(e.target.value)}
              className="min-h-[42px] flex-1 rounded-xl border border-hairline bg-canvas px-3 text-sm text-ink focus:border-emerald-accent focus:outline-none"
            />
            <div className="grid grid-cols-2 rounded-xl border border-hairline bg-canvas p-0.5">
              {(['cm', 'in'] as const).map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => handleUnitSwitch(u)}
                  className={`min-h-[36px] rounded-lg px-3 text-xs font-semibold cursor-pointer ${
                    unit === u ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>

          {/* Live US Navy Body Fat % Card */}
          <div className="rounded-2xl border border-emerald-accent/30 bg-emerald-accent/10 p-3.5">
            {navy.bodyFatPct !== null ? (
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-medium text-ink-muted">
                    Est. US Navy Body Fat · {navy.category}
                  </p>
                  <p className="mt-0.5 font-mono text-2xl font-bold tabular-nums text-emerald-accent">
                    {navy.bodyFatPct}%
                  </p>
                </div>
                {navy.leanMassKg !== null && navy.fatMassKg !== null && (
                  <div className="text-right font-mono text-xs tabular-nums text-ink-muted">
                    <p>
                      Lean <strong className="text-ink">{navy.leanMassKg} kg</strong>
                    </p>
                    <p>
                      Fat <strong className="text-ink">{navy.fatMassKg} kg</strong>
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-ink-muted">
                Enter <strong className="text-ink">{navy.missingFields.join(', ')}</strong> to calculate your estimated US Navy Body Fat %.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-ink-muted mb-1">Bodyweight (kg)</label>
              <input
                type="number"
                step="0.1"
                min="20"
                max="300"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                placeholder="e.g. 78.5"
                className="min-h-[42px] w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm text-ink focus:border-emerald-accent focus:outline-none"
              />
            </div>
            {fields.map((f) => (
              <div key={f.label}>
                <label className="block text-xs text-ink-muted mb-1 truncate">
                  {f.label}
                  {f.hint ? <span className="text-ink-subtle"> · {f.hint}</span> : null}
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="1"
                  value={f.value}
                  onChange={(e) => f.setter(e.target.value)}
                  placeholder="—"
                  className="min-h-[42px] w-full rounded-xl border border-hairline bg-canvas px-3 font-mono text-sm text-ink focus:border-emerald-accent focus:outline-none"
                />
              </div>
            ))}
          </div>

          <input
            type="text"
            maxLength={120}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional note (e.g. Morning, fasted)"
            className="min-h-[40px] w-full rounded-xl border border-hairline bg-canvas px-3 text-xs text-ink focus:border-emerald-accent focus:outline-none"
          />

          {error && <p className="text-xs text-rose-accent">{error}</p>}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[46px] rounded-xl border border-hairline px-4 text-sm font-medium text-ink-muted hover:text-ink cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[46px] flex-1 rounded-xl bg-emerald-cta text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
            >
              {editingEntry ? 'Update Check-in' : 'Save Check-in'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
