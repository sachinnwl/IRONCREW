import React, { useMemo, useRef, useState } from 'react';
import {
  Camera,
  Columns2,
  HardDrive,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { PhotoMilestone, TransformationPhoto, UserSettings } from '../types';
import { formatDateKey } from '../data/exercises';
import { getBodyMetricHistory } from '../lib/analytics';
import { compressImageToDataUrl } from '../lib/indexedDb';

interface Props {
  settings: UserSettings;
  photos: TransformationPhoto[];
  onAddPhoto: (photo: TransformationPhoto) => Promise<void>;
  onDeletePhoto: (id: string) => Promise<void>;
  onNotify: (text: string, tone?: 'success' | 'info' | 'warn') => void;
}

const MILESTONES: PhotoMilestone[] = ['Weekly', 'Monthly', 'Semi-Annual', 'Annual'];

export const TransformView: React.FC<Props> = ({
  settings,
  photos,
  onAddPhoto,
  onDeletePhoto,
  onNotify,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [compareMode, setCompareMode] = useState<'slider' | 'side'>('slider');
  const [sliderPos, setSliderPos] = useState(50);
  const [beforeId, setBeforeId] = useState<string>('');
  const [afterId, setAfterId] = useState<string>('');
  const [milestoneFilter, setMilestoneFilter] = useState<'All' | PhotoMilestone>('All');

  const [dateKey, setDateKey] = useState(formatDateKey());
  const [milestone, setMilestone] = useState<PhotoMilestone>('Monthly');
  const [pose, setPose] = useState('Front relaxed');
  const [note, setNote] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [metrics, setMetrics] = useState({
    bicep: 36,
    chest: 100,
    waist: 82,
    tummy: 84,
    thighs: 57,
    bodyweight: 74,
  });
  const [saving, setSaving] = useState(false);

  const filteredPhotos = useMemo(() => {
    if (milestoneFilter === 'All') return photos;
    return photos.filter((p) => p.milestone === milestoneFilter);
  }, [photos, milestoneFilter]);

  React.useEffect(() => {
    if (photos.length >= 2) {
      const sorted = [...photos].sort((a, b) => a.dateKey.localeCompare(b.dateKey));
      if (!beforeId || !photos.some((p) => p.id === beforeId)) {
        setBeforeId(sorted[0].id);
      }
      if (!afterId || !photos.some((p) => p.id === afterId)) {
        setAfterId(sorted[sorted.length - 1].id);
      }
    } else if (photos.length === 1) {
      setBeforeId(photos[0].id);
      setAfterId(photos[0].id);
    }
  }, [photos, beforeId, afterId]);

  const beforePhoto = photos.find((p) => p.id === beforeId) ?? null;
  const afterPhoto = photos.find((p) => p.id === afterId) ?? null;

  const metricChartData = useMemo(() => getBodyMetricHistory(photos), [photos]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageToDataUrl(file);
      setPreviewUrl(compressed);
    } catch {
      onNotify('Could not read that image file', 'warn');
    }
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewUrl) {
      onNotify('Choose or capture a progress photo first', 'warn');
      return;
    }
    setSaving(true);
    try {
      await onAddPhoto({
        id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        dateKey,
        milestone,
        pose: pose.trim() || 'Front',
        note: note.trim(),
        dataUrl: previewUrl,
        metrics: {
          bicep: Number(metrics.bicep),
          chest: Number(metrics.chest),
          waist: Number(metrics.waist),
          tummy: Number(metrics.tummy),
          thighs: Number(metrics.thighs),
          bodyweight: Number(metrics.bodyweight) || undefined,
        },
        unit: settings.bodyUnit,
        createdAtMs: Date.now(),
      });
      setPreviewUrl(null);
      setNote('');
      if (fileRef.current) fileRef.current.value = '';
      onNotify('Saved privately on this device (0 KB cloud used)', 'success');
    } catch {
      onNotify('Could not save photo to local storage', 'warn');
    } finally {
      setSaving(false);
    }
  };

  const metricDelta = (key: keyof typeof metrics) => {
    if (!beforePhoto || !afterPhoto || beforePhoto.id === afterPhoto.id) return null;
    const a = Number(afterPhoto.metrics[key] ?? 0);
    const b = Number(beforePhoto.metrics[key] ?? 0);
    const diff = Math.round((a - b) * 10) / 10;
    return diff;
  };

  return (
    <div className="space-y-6">
      {/* On-Device Storage Guarantee */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-[#8E8EA0]">
        <HardDrive className="h-4 w-4 text-[#00E5A0] shrink-0" />
        <span>All progress photos remain strictly in on-device IndexedDB storage · Zero cloud upload or storage fees.</span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Pin Photo & Body Metrics Form */}
        <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6 lg:col-span-5">
          <h2 className="text-base font-semibold text-[#F4F4F6]">Pin progress frame</h2>
          <form onSubmit={handleSaveEntry} className="mt-4 space-y-4">
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex min-h-[140px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-dashed border-[#232332] bg-[#0A0A0F] text-center hover:border-[#00E5A0]/60 transition-colors cursor-pointer"
            >
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Selected progress frame"
                  className="h-48 w-full object-cover"
                />
              ) : (
                <div className="p-4">
                  <Camera className="mx-auto h-6 w-6 text-[#00E5A0]" />
                  <p className="mt-2 text-sm font-medium text-[#F4F4F6]">Take or upload photo</p>
                  <p className="mt-0.5 text-xs text-[#8E8EA0]">Compressed on-device · Never leaves your phone</p>
                </div>
              )}
            </button>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#8E8EA0]" htmlFor="photo-date">Date</label>
                <input
                  id="photo-date"
                  type="date"
                  value={dateKey}
                  onChange={(e) => setDateKey(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-3 font-mono text-xs text-[#F4F4F6]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#8E8EA0]" htmlFor="photo-milestone">Milestone</label>
                <select
                  id="photo-milestone"
                  value={milestone}
                  onChange={(e) => setMilestone(e.target.value as PhotoMilestone)}
                  className="min-h-[42px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-3 text-xs text-[#F4F4F6]"
                >
                  {MILESTONES.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs text-[#8E8EA0]" htmlFor="photo-pose">Pose label</label>
                <input
                  id="photo-pose"
                  type="text"
                  value={pose}
                  onChange={(e) => setPose(e.target.value)}
                  className="min-h-[42px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-3 text-xs text-[#F4F4F6]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#8E8EA0]" htmlFor="photo-bw">Weight ({settings.weightUnit})</label>
                <input
                  id="photo-bw"
                  type="number"
                  step="0.1"
                  value={metrics.bodyweight}
                  onChange={(e) => setMetrics({ ...metrics, bodyweight: Number(e.target.value) })}
                  className="min-h-[42px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-3 font-mono text-xs tabular-nums text-[#F4F4F6]"
                />
              </div>
            </div>

            {/* Required Body Metrics */}
            <div className="border-t border-[#232332] pt-4">
              <p className="mb-2.5 text-xs font-medium text-[#8E8EA0]">
                Body metrics ({settings.bodyUnit})
              </p>
              <div className="grid grid-cols-3 gap-2.5">
                {([
                  { key: 'bicep', label: 'Bicep' },
                  { key: 'chest', label: 'Chest' },
                  { key: 'waist', label: 'Waist' },
                  { key: 'tummy', label: 'Tummy' },
                  { key: 'thighs', label: 'Thighs' },
                ] as const).map((field) => (
                  <div key={field.key}>
                    <label className="mb-1 block text-[11px] text-[#8E8EA0]" htmlFor={`m-${field.key}`}>
                      {field.label}
                    </label>
                    <input
                      id={`m-${field.key}`}
                      type="number"
                      step="0.1"
                      min={0}
                      value={metrics[field.key]}
                      onChange={(e) =>
                        setMetrics({ ...metrics, [field.key]: Number(e.target.value) || 0 })
                      }
                      className="min-h-[42px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-2.5 font-mono text-xs tabular-nums text-[#F4F4F6]"
                    />
                  </div>
                ))}
              </div>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[46px] w-full rounded-xl bg-[#00E5A0] text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving locally...' : 'Save frame & metrics'}
            </button>
          </form>
        </section>

        {/* Right: Interactive Side-by-Side & Slider Comparison Studio */}
        <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[#F4F4F6]">Timeline comparison</h2>
            <div className="inline-flex rounded-xl border border-[#232332] bg-[#0A0A0F] p-1">
              <button
                type="button"
                onClick={() => setCompareMode('slider')}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium cursor-pointer ${
                  compareMode === 'slider' ? 'bg-[#1B1B26] text-[#F4F4F6]' : 'text-[#8E8EA0]'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Slider</span>
              </button>
              <button
                type="button"
                onClick={() => setCompareMode('side')}
                className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium cursor-pointer ${
                  compareMode === 'side' ? 'bg-[#1B1B26] text-[#F4F4F6]' : 'text-[#8E8EA0]'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span>Side-by-side</span>
              </button>
            </div>
          </div>

          {photos.length === 0 ? (
            <div className="mt-6 flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-dashed border-[#232332] bg-[#0A0A0F] p-8 text-center">
              <Camera className="h-7 w-7 text-[#8E8EA0]" />
              <p className="mt-3 text-sm font-medium text-[#F4F4F6]">No local progress photos yet</p>
              <p className="mt-1 max-w-sm text-xs text-[#8E8EA0]">
                Pin at least two frames with your bicep, chest, waist, tummy, and thigh measurements to unlock interactive side-by-side and slider comparisons.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="mb-1 block text-[11px] text-[#8E8EA0]">Before</label>
                  <select
                    value={beforeId}
                    onChange={(e) => setBeforeId(e.target.value)}
                    className="min-h-[40px] w-full truncate rounded-xl border border-[#232332] bg-[#0A0A0F] px-2.5 text-xs text-[#F4F4F6]"
                  >
                    {photos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.dateKey} · {p.milestone}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="min-w-0">
                  <label className="mb-1 block text-[11px] text-[#8E8EA0]">After</label>
                  <select
                    value={afterId}
                    onChange={(e) => setAfterId(e.target.value)}
                    className="min-h-[40px] w-full truncate rounded-xl border border-[#232332] bg-[#0A0A0F] px-2.5 text-xs text-[#F4F4F6]"
                  >
                    {photos.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.dateKey} · {p.milestone}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {beforePhoto && afterPhoto && compareMode === 'slider' && (
                <div className="space-y-2">
                  <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[#232332] bg-[#0A0A0F] select-none">
                    <img
                      src={afterPhoto.dataUrl}
                      alt={`After ${afterPhoto.dateKey}`}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                    <div
                      className="absolute inset-0 overflow-hidden"
                      style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
                    >
                      <img
                        src={beforePhoto.dataUrl}
                        alt={`Before ${beforePhoto.dateKey}`}
                        className="absolute inset-0 h-full w-full object-cover"
                      />
                    </div>
                    <div
                      className="pointer-events-none absolute top-0 bottom-0 w-0.5 bg-[#00E5A0]"
                      style={{ left: `${sliderPos}%` }}
                    />
                    <span className="absolute top-3 left-3 rounded-lg bg-black/70 px-2 py-1 font-mono text-[11px] text-[#F4F4F6]">
                      {beforePhoto.dateKey}
                    </span>
                    <span className="absolute top-3 right-3 rounded-lg bg-black/70 px-2 py-1 font-mono text-[11px] text-[#00E5A0]">
                      {afterPhoto.dateKey}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={sliderPos}
                      onChange={(e) => setSliderPos(Number(e.target.value))}
                      aria-label="Comparison slider"
                      className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
                    />
                  </div>
                </div>
              )}

              {beforePhoto && afterPhoto && compareMode === 'side' && (
                <div className="grid grid-cols-2 gap-3">
                  <div className="relative aspect-[3/4] overflow-hidden rounded-2xl border border-[#232332] bg-[#0A0A0F]">
                    <img src={beforePhoto.dataUrl} alt={beforePhoto.dateKey} className="h-full w-full object-cover" />
                    <span className="absolute bottom-2.5 left-2.5 rounded-lg bg-black/70 px-2 py-1 font-mono text-[11px] text-[#F4F4F6]">
                      {beforePhoto.dateKey}
                    </span>
                  </div>
                  <div className="relative aspect-[3/4] overflow-hidden rounded-2xl border border-[#232332] bg-[#0A0A0F]">
                    <img src={afterPhoto.dataUrl} alt={afterPhoto.dateKey} className="h-full w-full object-cover" />
                    <span className="absolute bottom-2.5 left-2.5 rounded-lg bg-black/70 px-2 py-1 font-mono text-[11px] text-[#00E5A0]">
                      {afterPhoto.dateKey}
                    </span>
                  </div>
                </div>
              )}

              {/* Delta Strip */}
              {beforePhoto && afterPhoto && (
                <div className="grid grid-cols-5 gap-1.5 sm:gap-2 border-t border-[#232332] pt-4 text-center">
                  {([
                    { key: 'bicep', label: 'Bicep' },
                    { key: 'chest', label: 'Chest' },
                    { key: 'waist', label: 'Waist' },
                    { key: 'tummy', label: 'Tummy' },
                    { key: 'thighs', label: 'Thighs' },
                  ] as const).map((m) => {
                    const delta = metricDelta(m.key);
                    return (
                      <div key={m.key} className="min-w-0">
                        <p className="text-[10px] sm:text-[11px] text-[#8E8EA0]">{m.label}</p>
                        <p className="mt-0.5 font-mono text-xs sm:text-sm font-semibold tabular-nums text-[#F4F4F6]">
                          {afterPhoto.metrics[m.key]}
                        </p>
                        {delta !== null && (
                          <p
                            className={`font-mono text-[11px] tabular-nums ${
                              delta === 0 ? 'text-[#8E8EA0]' : 'text-[#00E5A0]'
                            }`}
                          >
                            {delta > 0 ? `+${delta}` : delta}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Body Metrics Progression Chart + Milestone Gallery */}
      {metricChartData.length >= 2 && (
        <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
          <h3 className="text-base font-semibold text-[#F4F4F6]">Body measurement trend ({settings.bodyUnit})</h3>
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={metricChartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <XAxis dataKey="date" stroke="#8E8EA0" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="#8E8EA0" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#14141C',
                    borderColor: '#232332',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#F4F4F6',
                  }}
                />
                <Line type="monotone" dataKey="chest" name="Chest" stroke="#00E5A0" strokeWidth={2} />
                <Line type="monotone" dataKey="waist" name="Waist" stroke="#F4F4F6" strokeWidth={2} />
                <Line type="monotone" dataKey="tummy" name="Tummy" stroke="#F59E0B" strokeWidth={1.75} />
                <Line type="monotone" dataKey="thighs" name="Thighs" stroke="#8E8EA0" strokeWidth={1.75} />
                <Line type="monotone" dataKey="bicep" name="Bicep" stroke="#38BDF8" strokeWidth={1.75} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {photos.length > 0 && (
        <section className="rounded-2xl border border-[#232332] bg-[#14141C] obsidian-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-[#F4F4F6]">Saved frames ({filteredPhotos.length})</h3>
            <div className="flex flex-wrap items-center gap-1 rounded-xl border border-[#232332] bg-[#0A0A0F] p-1">
              {(['All', ...MILESTONES] as const).map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setMilestoneFilter(tag)}
                  className={`min-h-[34px] rounded-lg px-2.5 text-xs font-medium whitespace-nowrap cursor-pointer ${
                    milestoneFilter === tag ? 'bg-[#1B1B26] text-[#F4F4F6]' : 'text-[#8E8EA0]'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {filteredPhotos.map((p) => (
              <article key={p.id} className="overflow-hidden rounded-2xl border border-[#232332] bg-[#0A0A0F]">
                <img src={p.dataUrl} alt={`${p.milestone} ${p.dateKey}`} className="aspect-[3/4] w-full object-cover" />
                <div className="p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-xs font-semibold tabular-nums text-[#F4F4F6]">{p.dateKey}</p>
                      <p className="text-[11px] leading-snug text-[#8E8EA0]">{p.milestone} · {p.pose}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeletePhoto(p.id)}
                      aria-label={`Delete ${p.dateKey} frame`}
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8E8EA0] hover:text-[#F59E0B] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <p className="mt-2 font-mono text-[11px] tabular-nums text-[#8E8EA0]">
                    B{p.metrics.bicep} · C{p.metrics.chest} · W{p.metrics.waist} · T{p.metrics.tummy} · Th{p.metrics.thighs}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
