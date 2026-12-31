import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Minus,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { MuscleGroup, RoutineExerciseSpec, RoutineTemplate } from '../types';
import { EXERCISE_CATALOG } from '../data/exercises';
import { matchesMultiWordQuery } from '../lib/analytics';
import { triggerHaptic } from '../lib/feedback';

interface Props {
  open: boolean;
  routine: RoutineTemplate | null;
  weightUnit: 'kg' | 'lb';
  isCopyFallback: boolean;
  onClose: () => void;
  onSave: (updated: RoutineTemplate, saveAsCopy: boolean) => void;
}

const MUSCLE_FILTERS: ('All' | MuscleGroup)[] = [
  'All',
  'Chest',
  'Back',
  'Shoulders',
  'Legs',
  'Arms',
  'Core',
];

const MAX_EXERCISES = 20;

export const RoutineEditorModal: React.FC<Props> = ({
  open,
  routine,
  weightUnit,
  isCopyFallback,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const [focus, setFocus] = useState('');
  const [exercises, setExercises] = useState<RoutineExerciseSpec[]>([]);
  const [showPicker, setShowPicker] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<'All' | MuscleGroup>('All');
  const [weightDrafts, setWeightDrafts] = useState<Record<number, string>>({});

  useEffect(() => {
    if (open && routine) {
      setName(routine.name);
      setFocus(routine.focus);
      setExercises(routine.exercises.map((ex) => ({ ...ex })));
      setWeightDrafts({});
      setShowPicker(false);
      setSearchQuery('');
      setMuscleFilter('All');
    }
  }, [open, routine]);

  const filteredCatalog = useMemo(() => {
    return EXERCISE_CATALOG.filter((item) => {
      if (muscleFilter !== 'All' && item.muscleGroup !== muscleFilter) return false;
      if (!searchQuery.trim()) return true;
      return matchesMultiWordQuery(
        searchQuery,
        item.name,
        item.muscleGroup,
        item.equipment,
        ...(item.aliases ?? []),
        ...(item.secondaryMuscles ?? []),
      );
    }).slice(0, 250);
  }, [muscleFilter, searchQuery]);

  if (!open || !routine) return null;

  const weightStep = weightUnit === 'lb' ? 5 : 2.5;
  const canSave = exercises.length > 0;

  const updateExercise = (index: number, patch: Partial<RoutineExerciseSpec>) => {
    setExercises((prev) =>
      prev.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );
  };

  const moveExercise = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= exercises.length) return;
    triggerHaptic(8);
    setWeightDrafts({});
    setExercises((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const removeExercise = (index: number) => {
    triggerHaptic(10);
    setWeightDrafts({});
    setExercises((prev) => prev.filter((_, i) => i !== index));
  };

  const addExercise = (catalogItem: (typeof EXERCISE_CATALOG)[number]) => {
    if (exercises.length >= MAX_EXERCISES) return;
    triggerHaptic(12);
    const isBw = catalogItem.equipment.toLowerCase().includes('bodyweight');
    const defaultWeight = isBw
      ? 0
      : weightUnit === 'lb'
        ? catalogItem.mechanics === 'compound' ? 95 : 25
        : catalogItem.mechanics === 'compound' ? 40 : 12.5;
    const spec: RoutineExerciseSpec = {
      exerciseId: catalogItem.id,
      name: catalogItem.name,
      muscleGroup: catalogItem.muscleGroup,
      warmupCount: catalogItem.mechanics === 'compound' ? 1 : 0,
      workingCount: 3,
      cooldownCount: 0,
      defaultWeight,
      defaultReps: catalogItem.mechanics === 'compound' ? 8 : 12,
      supersetGroup: null,
    };
    setExercises((prev) => [...prev, spec]);
    setShowPicker(false);
    setSearchQuery('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    const cleanedName = name.trim().slice(0, 64) || routine.name;
    const cleanedFocus = focus.trim().slice(0, 48) || 'Custom Split';
    const sanitizedExercises = exercises.slice(0, MAX_EXERCISES).map((ex) => ({
      ...ex,
      workingCount: Math.max(1, Math.min(12, Math.round(ex.workingCount || 3))),
      defaultReps: Math.max(1, Math.min(100, Math.round(ex.defaultReps || 8))),
      defaultWeight: Math.max(0, Math.min(1000, Math.round((ex.defaultWeight || 0) * 10) / 10)),
    }));
    triggerHaptic(16);
    onSave(
      {
        ...routine,
        name: cleanedName,
        focus: cleanedFocus,
        exercises: sanitizedExercises,
        updatedAtMs: Date.now(),
      },
      isCopyFallback,
    );
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Edit routine"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#0F121D]/45 dark:bg-black/75 backdrop-blur-sm"
    >
      <form
        onSubmit={handleSubmit}
        className="flex w-full max-w-2xl max-h-[92dvh] flex-col rounded-t-3xl sm:rounded-3xl border border-hairline bg-surface obsidian-glass-card overflow-hidden animate-sheet-in"
      >
        {/* Drag Handle & Header */}
        <div className="shrink-0 px-5 pt-3 pb-4 border-b border-hairline">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-surface-hover sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold tracking-tight text-ink">
                Edit routine
              </h2>
              <p className="text-xs font-mono tabular-nums text-ink-muted">
                {exercises.length} / {MAX_EXERCISES} exercises
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close routine editor"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-ink-muted hover:bg-surface-raised hover:text-ink cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {isCopyFallback && (
            <div className="rounded-2xl border border-amber-accent/35 bg-amber-accent/10 px-4 py-2.5 text-xs leading-relaxed text-amber-soft">
              Created by another crew member — saving creates your own editable copy.
            </div>
          )}

          {/* Metadata Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-routine-name"
                className="block text-xs font-medium text-ink-muted mb-1.5"
              >
                Routine name
              </label>
              <input
                id="edit-routine-name"
                type="text"
                maxLength={64}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Push A"
                className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-faint focus:border-emerald-accent focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="edit-routine-focus"
                className="block text-xs font-medium text-ink-muted mb-1.5"
              >
                Focus
              </label>
              <input
                id="edit-routine-focus"
                type="text"
                maxLength={48}
                value={focus}
                onChange={(e) => setFocus(e.target.value)}
                placeholder="e.g. Chest · Shoulders · Triceps"
                className="min-h-[44px] w-full rounded-xl border border-hairline bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-faint focus:border-emerald-accent focus:outline-none"
              />
            </div>
          </div>

          {/* Exercise List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-ink-muted">Exercises</span>
              <button
                type="button"
                disabled={exercises.length >= MAX_EXERCISES}
                onClick={() => setShowPicker((v) => !v)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-emerald-accent/40 bg-emerald-accent/10 px-3 text-xs font-semibold text-emerald-accent hover:bg-emerald-accent/18 disabled:opacity-40 cursor-pointer"
              >
                {showPicker ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                <span>{showPicker ? 'Close picker' : 'Add exercise'}</span>
              </button>
            </div>

            {/* Inline Catalog Picker */}
            {showPicker && (
              <div className="rounded-2xl border border-hairline bg-canvas p-3.5 space-y-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search ${EXERCISE_CATALOG.length}+ lifts (e.g. cable fly, neck curl, deadlift)`}
                    className="min-h-[42px] w-full rounded-xl border border-hairline bg-surface pl-9 pr-3 text-sm text-ink placeholder:text-ink-faint focus:border-emerald-accent focus:outline-none"
                  />
                </div>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {MUSCLE_FILTERS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setMuscleFilter(m)}
                      className={`min-h-[32px] shrink-0 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                        muscleFilter === m
                          ? 'border-emerald-accent/60 bg-emerald-accent/15 text-emerald-accent'
                          : 'border-hairline bg-surface text-ink-muted hover:text-ink'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <ul className="max-h-56 overflow-y-auto divide-y divide-hairline rounded-xl border border-hairline bg-surface">
                  {filteredCatalog.length === 0 ? (
                    <li className="px-3.5 py-6 text-center text-xs text-ink-muted">
                      No matching exercises found.
                    </li>
                  ) : (
                    filteredCatalog.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => addExercise(item)}
                          className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-surface-raised transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-ink truncate">{item.name}</p>
                            <p className="text-[11px] text-ink-muted">
                              {item.muscleGroup} · {item.equipment}
                            </p>
                          </div>
                          <Plus className="h-4 w-4 shrink-0 text-emerald-accent" />
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            )}

            {exercises.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-hairline-strong bg-canvas/60 px-4 py-8 text-center">
                <p className="text-sm font-medium text-ink-soft">No exercises left</p>
                <p className="mt-1 text-xs text-ink-muted">
                  Add at least 1 exercise to save this routine.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {exercises.map((ex, idx) => (
                  <div
                    key={`${ex.exerciseId}-${idx}`}
                    className="rounded-2xl border border-hairline bg-canvas/85 p-3.5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold tabular-nums text-emerald-accent">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <h3 className="text-sm font-semibold text-ink truncate">
                            {ex.name}
                          </h3>
                        </div>
                        <p className="text-[11px] text-ink-muted pl-6">{ex.muscleGroup}</p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveExercise(idx, -1)}
                          aria-label={`Move ${ex.name} up`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-soft hover:text-ink disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === exercises.length - 1}
                          onClick={() => moveExercise(idx, 1)}
                          aria-label={`Move ${ex.name} down`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-soft hover:text-ink disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeExercise(idx)}
                          aria-label={`Remove ${ex.name}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-hairline bg-surface text-ink-muted hover:border-rose-accent/50 hover:text-rose-soft cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Sets / Reps / Target Weight */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl border border-hairline bg-surface px-1.5 py-1.5">
                        <span className="block text-[10px] text-ink-muted text-center">Sets</span>
                        <div className="mt-0.5 flex items-center justify-between gap-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateExercise(idx, {
                                workingCount: Math.max(1, ex.workingCount - 1),
                              })
                            }
                            aria-label={`Decrease sets for ${ex.name}`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-ink cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <input
                            type="text"
                            inputMode="numeric"
                            aria-label={`Sets for ${ex.name}`}
                            value={String(ex.workingCount)}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => {
                              const cleaned = e.target.value.replace(/[^0-9]/g, '');
                              updateExercise(idx, {
                                workingCount: cleaned ? Math.min(12, Math.max(0, Number(cleaned))) : 0,
                              });
                            }}
                            onBlur={() => {
                              if (ex.workingCount < 1) updateExercise(idx, { workingCount: 1 });
                            }}
                            className="w-8 min-w-0 bg-transparent text-center font-mono text-sm font-semibold tabular-nums text-ink focus:border-b focus:border-emerald-accent focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateExercise(idx, {
                                workingCount: Math.min(12, ex.workingCount + 1),
                              })
                            }
                            aria-label={`Increase sets for ${ex.name}`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-ink cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <div className="rounded-xl border border-hairline bg-surface px-1.5 py-1.5">
                        <span className="block text-[10px] text-ink-muted text-center">Reps</span>
                        <div className="mt-0.5 flex items-center justify-between gap-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateExercise(idx, {
                                defaultReps: Math.max(1, ex.defaultReps - 1),
                              })
                            }
                            aria-label={`Decrease reps for ${ex.name}`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-ink cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <input
                            type="text"
                            inputMode="numeric"
                            aria-label={`Reps for ${ex.name}`}
                            value={String(ex.defaultReps)}
                            onFocus={(e) => e.currentTarget.select()}
                            onChange={(e) => {
                              const cleaned = e.target.value.replace(/[^0-9]/g, '');
                              updateExercise(idx, {
                                defaultReps: cleaned ? Math.min(100, Math.max(0, Number(cleaned))) : 0,
                              });
                            }}
                            onBlur={() => {
                              if (ex.defaultReps < 1) updateExercise(idx, { defaultReps: 1 });
                            }}
                            className="w-9 min-w-0 bg-transparent text-center font-mono text-sm font-semibold tabular-nums text-ink focus:border-b focus:border-emerald-accent focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateExercise(idx, {
                                defaultReps: Math.min(100, ex.defaultReps + 1),
                              })
                            }
                            aria-label={`Increase reps for ${ex.name}`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-ink cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <div className="rounded-xl border border-hairline bg-surface px-1.5 py-1.5">
                        <span className="block text-[10px] text-ink-muted text-center">
                          Target ({weightUnit})
                        </span>
                        <div className="mt-0.5 flex items-center justify-between gap-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              const nextW = Math.max(
                                0,
                                Math.round((ex.defaultWeight - weightStep) * 10) / 10,
                              );
                              updateExercise(idx, { defaultWeight: nextW });
                              setWeightDrafts((prev) => {
                                const copy = { ...prev };
                                delete copy[idx];
                                return copy;
                              });
                            }}
                            aria-label={`Decrease target weight for ${ex.name}`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-ink cursor-pointer"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label={`Target weight in ${weightUnit} for ${ex.name}`}
                            value={weightDrafts[idx] ?? String(ex.defaultWeight)}
                            onFocus={(e) => {
                              setWeightDrafts((prev) => ({
                                ...prev,
                                [idx]: String(ex.defaultWeight),
                              }));
                              e.currentTarget.select();
                            }}
                            onChange={(e) => {
                              const raw = e.target.value.replace(/[^0-9.]/g, '');
                              const parts = raw.split('.');
                              const cleaned =
                                parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : raw;
                              setWeightDrafts((prev) => ({ ...prev, [idx]: cleaned }));
                              const parsed = parseFloat(cleaned);
                              if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1000) {
                                updateExercise(idx, {
                                  defaultWeight: Math.round(parsed * 10) / 10,
                                });
                              }
                            }}
                            onBlur={() => {
                              const draft = weightDrafts[idx];
                              if (draft !== undefined) {
                                const parsed = parseFloat(draft);
                                const clean =
                                  Number.isFinite(parsed) && parsed >= 0
                                    ? Math.min(1000, Math.round(parsed * 10) / 10)
                                    : 0;
                                updateExercise(idx, { defaultWeight: clean });
                                setWeightDrafts((prev) => {
                                  const copy = { ...prev };
                                  delete copy[idx];
                                  return copy;
                                });
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.currentTarget.blur();
                              }
                            }}
                            className="w-11 min-w-0 bg-transparent text-center font-mono text-xs font-semibold tabular-nums text-ink focus:border-b focus:border-emerald-accent focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const nextW = Math.min(
                                1000,
                                Math.round((ex.defaultWeight + weightStep) * 10) / 10,
                              );
                              updateExercise(idx, { defaultWeight: nextW });
                              setWeightDrafts((prev) => {
                                const copy = { ...prev };
                                delete copy[idx];
                                return copy;
                              });
                            }}
                            aria-label={`Increase target weight for ${ex.name}`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-ink cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 flex items-center gap-3 border-t border-hairline bg-canvas/95 px-5 py-4 pb-safe sm:pb-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] flex-1 rounded-xl border border-hairline bg-surface px-4 text-sm font-medium text-ink-soft hover:text-ink hover:bg-surface-raised cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSave}
            className="min-h-[46px] flex-[1.4] rounded-xl bg-emerald-cta px-5 text-sm font-semibold text-on-accent hover:bg-emerald-cta-hover disabled:opacity-40 cursor-pointer"
          >
            {isCopyFallback ? 'Save as my copy' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
};
