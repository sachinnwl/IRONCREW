import React, { useMemo, useState } from 'react';
import {
  Edit3,
  Plus,
  Ruler,
  Trash2,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { BodyMeasurementEntry, UserSettings } from '../types';
import {
  buildMeasurementChartSeries,
  convertMeasurementValue,
  getMeasurementDelta,
  sortMeasurementsDesc,
  type BodyMetricKey,
} from '../lib/bodyMeasurements';

interface Props {
  settings: UserSettings;
  entries: BodyMeasurementEntry[];
  onLogNew: () => void;
  onEditEntry: (entry: BodyMeasurementEntry) => void;
  onDeleteEntry: (id: string) => void;
}

const CHART_METRICS: { key: BodyMetricKey; label: string }[] = [
  { key: 'bodyFatPct', label: 'Body Fat %' },
  { key: 'waist', label: 'Waist' },
  { key: 'weightKg', label: 'Weight' },
  { key: 'chest', label: 'Chest' },
  { key: 'bicep', label: 'Arms' },
  { key: 'thighs', label: 'Thighs' },
];

export const BodyMeasurementsSection: React.FC<Props> = ({
  settings,
  entries,
  onLogNew,
  onEditEntry,
  onDeleteEntry,
}) => {
  const unit: 'cm' | 'in' = settings.bodyUnit ?? 'cm';
  const [chartMetric, setChartMetric] = useState<BodyMetricKey>('bodyFatPct');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const sorted = useMemo(() => sortMeasurementsDesc(entries), [entries]);
  const latest = sorted[0] ?? null;
  const previous = sorted[1] ?? null;

  const series = useMemo(
    () => buildMeasurementChartSeries(entries, chartMetric, unit, settings.weightUnit),
    [entries, chartMetric, unit, settings.weightUnit],
  );

  const latestWaist = latest ? convertMeasurementValue(latest.waist, latest.unit, unit) : undefined;
  const prevWaist = previous ? convertMeasurementValue(previous.waist, previous.unit, unit) : undefined;
  const waistDelta = getMeasurementDelta(latestWaist, prevWaist);
  const bfDelta = getMeasurementDelta(latest?.computedBodyFatPct, previous?.computedBodyFatPct);

  const fmtUnit =
    chartMetric === 'bodyFatPct' ? '%' : chartMetric === 'weightKg' ? ` ${settings.weightUnit}` : ` ${unit}`;

  return (
    <div className="space-y-5">
      {/* Header Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-ink">Body measurements</h3>
          <p className="text-xs text-ink-muted">
            Tape check-ins &amp; US Navy body fat % · Stored privately on-device
          </p>
        </div>
        <button
          type="button"
          onClick={onLogNew}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-cta px-4 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          Log tape
        </button>
      </div>

      {/* Latest KPI Strip */}
      {latest ? (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-hairline bg-surface obsidian-card p-4">
            <p className="text-xs text-ink-muted">Body fat %</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-emerald-accent">
              {latest.computedBodyFatPct !== undefined ? `${latest.computedBodyFatPct}%` : '—'}
            </p>
            <p className="mt-0.5 text-xs tabular-nums text-ink-muted">
              {bfDelta !== null ? `${bfDelta > 0 ? '+' : ''}${bfDelta}% vs prev` : latest.dateKey}
            </p>
          </div>
          <div className="rounded-2xl border border-hairline bg-surface obsidian-card p-4">
            <p className="text-xs text-ink-muted">Waist</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">
              {latestWaist !== undefined ? `${latestWaist} ${unit}` : '—'}
            </p>
            <p className="mt-0.5 text-xs tabular-nums text-ink-muted">
              {waistDelta !== null ? `${waistDelta > 0 ? '+' : ''}${waistDelta} ${unit} vs prev` : 'At navel'}
            </p>
          </div>
          <div className="rounded-2xl border border-hairline bg-surface obsidian-card p-4">
            <p className="text-xs text-ink-muted">Lean mass</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">
              {latest.leanMassKg !== undefined ? `${latest.leanMassKg} kg` : '—'}
            </p>
            <p className="mt-0.5 text-xs tabular-nums text-ink-muted">
              {latest.fatMassKg !== undefined ? `${latest.fatMassKg} kg fat` : 'Add neck & waist'}
            </p>
          </div>
          <div className="rounded-2xl border border-hairline bg-surface obsidian-card p-4">
            <p className="text-xs text-ink-muted">Weight</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-ink">
              {latest.weightKg !== undefined ? `${latest.weightKg} kg` : '—'}
            </p>
            <p className="mt-0.5 text-xs tabular-nums text-ink-muted">{latest.dateKey}</p>
          </div>
        </section>
      ) : (
        <section className="rounded-2xl border border-dashed border-hairline bg-surface/60 p-8 text-center space-y-2.5">
          <Ruler className="mx-auto h-7 w-7 text-emerald-accent" />
          <h4 className="text-sm font-semibold text-ink">Track real fat loss beyond the scale</h4>
          <p className="mx-auto max-w-sm text-xs leading-relaxed text-ink-muted">
            Log waist, neck, chest, arms, and thighs weekly to unlock automatic US Navy body fat % and trend charts.
          </p>
        </section>
      )}

      {/* Trend Chart */}
      {entries.length > 0 && (
        <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5 space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {CHART_METRICS.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setChartMetric(m.key)}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-medium transition-colors cursor-pointer ${
                  chartMetric === m.key
                    ? 'bg-emerald-cta text-on-accent'
                    : 'border border-hairline bg-canvas text-ink-muted hover:text-ink'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {series.length < 2 ? (
            <p className="py-8 text-center text-xs text-ink-muted">
              Log at least 2 check-ins with {CHART_METRICS.find((m) => m.key === chartMetric)?.label.toLowerCase()} to plot your trend line.
            </p>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
                  <CartesianGrid stroke="var(--ic-border)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="date" stroke="var(--ic-ink-muted)" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis
                    domain={['auto', 'auto']}
                    stroke="var(--ic-ink-muted)"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    formatter={(val) => [`${val}${fmtUnit}`, CHART_METRICS.find((m) => m.key === chartMetric)?.label ?? 'Value']}
                    contentStyle={{
                      backgroundColor: 'var(--ic-surface)',
                      borderColor: 'var(--ic-border)',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: 'var(--ic-ink)',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey="value"
                    stroke="var(--ic-emerald)"
                    strokeWidth={2.5}
                    dot={{ r: 4, fill: 'var(--ic-emerald)', stroke: 'var(--ic-surface)', strokeWidth: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      )}

      {/* Chronological History List */}
      {sorted.length > 0 && (
        <section className="rounded-2xl border border-hairline bg-surface obsidian-card p-5">
          <h4 className="text-sm font-semibold text-ink mb-2">Check-in history</h4>
          <div className="divide-y divide-hairline">
            {sorted.map((entry) => {
              const waistDisplay = convertMeasurementValue(entry.waist, entry.unit, unit);
              const chestDisplay = convertMeasurementValue(entry.chest, entry.unit, unit);
              const bicepDisplay = convertMeasurementValue(entry.bicep, entry.unit, unit);
              const confirming = confirmDeleteId === entry.id;
              return (
                <div key={entry.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold tabular-nums text-ink">
                      {entry.dateKey}
                      {entry.computedBodyFatPct !== undefined ? (
                        <span className="ml-2 font-mono text-xs text-emerald-accent">
                          {entry.computedBodyFatPct}% BF
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-muted">
                      {[
                        entry.weightKg !== undefined ? `${entry.weightKg} kg` : null,
                        waistDisplay !== undefined ? `W ${waistDisplay}${unit}` : null,
                        chestDisplay !== undefined ? `C ${chestDisplay}${unit}` : null,
                        bicepDisplay !== undefined ? `Arm ${bicepDisplay}${unit}` : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') || 'Check-in logged'}
                    </p>
                    {entry.note && <p className="mt-0.5 text-[11px] text-ink-subtle">{entry.note}</p>}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {confirming ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[36px] rounded-xl border border-hairline px-2.5 text-xs text-ink-muted cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteId(null);
                            onDeleteEntry(entry.id);
                          }}
                          className="min-h-[36px] rounded-xl bg-danger-accent/15 border border-danger-accent/50 px-2.5 text-xs font-semibold text-danger-accent cursor-pointer"
                        >
                          Delete
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onEditEntry(entry)}
                          aria-label={`Edit ${entry.dateKey} check-in`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
                        >
                          <Edit3 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(entry.id)}
                          aria-label={`Delete ${entry.dateKey} check-in`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-danger-accent cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
