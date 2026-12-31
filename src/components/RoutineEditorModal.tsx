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
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm"
    >
      <form
        onSubmit={handleSubmit}
        className="flex w-full max-w-2xl max-h-[92dvh] flex-col rounded-t-3xl sm:rounded-3xl border border-[#232332] bg-[#14141C] obsidian-glass-card overflow-hidden animate-sheet-in"
      >
        {/* Drag Handle & Header */}
        <div className="shrink-0 px-5 pt-3 pb-4 border-b border-[#232332]">
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#2A2A3B] sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold tracking-tight text-[#F4F4F6]">
                Edit routine
              </h2>
              <p className="text-xs font-mono tabular-nums text-[#8E8EA0]">
                {exercises.length} / {MAX_EXERCISES} exercises
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close routine editor"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#8E8EA0] hover:bg-[#1B1B26] hover:text-[#F4F4F6] cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-5">
          {isCopyFallback && (
            <div className="rounded-2xl border border-[#F59E0B]/35 bg-[#F59E0B]/10 px-4 py-2.5 text-xs leading-relaxed text-[#F5C56B]">
              Created by another crew member — saving creates your own editable copy.
            </div>
          )}

          {/* Metadata Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="edit-routine-name"
                className="block text-xs font-medium text-[#8E8EA0] mb-1.5"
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
                className="min-h-[44px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-3.5 text-sm text-[#F4F4F6] placeholder:text-[#636375] focus:border-[#00E5A0] focus:outline-none"
              />
            </div>
            <div>
              <label
                htmlFor="edit-routine-focus"
                className="block text-xs font-medium text-[#8E8EA0] mb-1.5"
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
                className="min-h-[44px] w-full rounded-xl border border-[#232332] bg-[#0A0A0F] px-3.5 text-sm text-[#F4F4F6] placeholder:text-[#636375] focus:border-[#00E5A0] focus:outline-none"
              />
            </div>
          </div>

          {/* Exercise List */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#8E8EA0]">Exercises</span>
              <button
                type="button"
                disabled={exercises.length >= MAX_EXERCISES}
                onClick={() => setShowPicker((v) => !v)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[#00E5A0]/40 bg-[#00E5A0]/10 px-3 text-xs font-semibold text-[#00E5A0] hover:bg-[#00E5A0]/18 disabled:opacity-40 cursor-pointer"
              >
                {showPicker ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                <span>{showPicker ? 'Close picker' : 'Add exercise'}</span>
              </button>
            </div>

            {/* Inline Catalog Picker */}
            {showPicker && (
              <div className="rounded-2xl border border-[#232332] bg-[#0A0A0F] p-3.5 space-y-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8EA0]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={`Search ${EXERCISE_CATALOG.length}+ lifts (e.g. cable fly, neck curl, deadlift)`}
                    className="min-h-[42px] w-full rounded-xl border border-[#232332] bg-[#14141C] pl-9 pr-3 text-sm text-[#F4F4F6] placeholder:text-[#636375] focus:border-[#00E5A0] focus:outline-none"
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
                          ? 'border-[#00E5A0]/60 bg-[#00E5A0]/15 text-[#00E5A0]'
                          : 'border-[#232332] bg-[#14141C] text-[#8E8EA0] hover:text-[#F4F4F6]'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
                <ul className="max-h-56 overflow-y-auto divide-y divide-[#232332] rounded-xl border border-[#232332] bg-[#14141C]">
                  {filteredCatalog.length === 0 ? (
                    <li className="px-3.5 py-6 text-center text-xs text-[#8E8EA0]">
                      No matching exercises found.
                    </li>
                  ) : (
                    filteredCatalog.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => addExercise(item)}
                          className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left hover:bg-[#1B1B26] transition-colors cursor-pointer"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#F4F4F6] truncate">{item.name}</p>
                            <p className="text-[11px] text-[#8E8EA0]">
                              {item.muscleGroup} · {item.equipment}
                            </p>
                          </div>
                          <Plus className="h-4 w-4 shrink-0 text-[#00E5A0]" />
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            )}

            {exercises.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#2A2A3B] bg-[#0A0A0F]/60 px-4 py-8 text-center">
                <p className="text-sm font-medium text-[#C4C4D2]">No exercises left</p>
                <p className="mt-1 text-xs text-[#8E8EA0]">
                  Add at least 1 exercise to save this routine.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {exercises.map((ex, idx) => (
                  <div
                    key={`${ex.exerciseId}-${idx}`}
                    className="rounded-2xl border border-[#232332] bg-[#0A0A0F]/85 p-3.5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold tabular-nums text-[#00E5A0]">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <h3 className="text-sm font-semibold text-[#F4F4F6] truncate">
                            {ex.name}
                          </h3>
                        </div>
                        <p className="text-[11px] text-[#8E8EA0] pl-6">{ex.muscleGroup}</p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveExercise(idx, -1)}
                          aria-label={`Move ${ex.name} up`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#232332] bg-[#14141C] text-[#C4C4D2] hover:text-[#F4F4F6] disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === exercises.length - 1}
                          onClick={() => moveExercise(idx, 1)}
                          aria-label={`Move ${ex.name} down`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#232332] bg-[#14141C] text-[#C4C4D2] hover:text-[#F4F4F6] disabled:opacity-30 cursor-pointer"
                        >
                          <ChevronDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeExercise(idx)}
                          aria-label={`Remove ${ex.name}`}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#232332] bg-[#14141C] text-[#8E8EA0] hover:border-[#F43F5E]/50 hover:text-[#FB7185] cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Sets / Reps / Target Weight */}
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl border border-[#232332] bg-[#14141C] px-1.5 py-1.5">
                        <span className="block text-[10px] text-[#8E8EA0] text-center">Sets</span>
                        <div className="mt-0.5 flex items-center justify-between gap-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateExercise(idx, {
                                workingCount: Math.max(1, ex.workingCount - 1),
                              })
                            }
                            aria-label={`Decrease sets for ${ex.name}`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1B1B26] text-[#F4F4F6] cursor-pointer"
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
                            className="w-8 min-w-0 bg-transparent text-center font-mono text-sm font-semibold tabular-nums text-[#F4F4F6] focus:border-b focus:border-[#00E5A0] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateExercise(idx, {
                                workingCount: Math.min(12, ex.workingCount + 1),
                              })
                            }
                            aria-label={`Increase sets for ${ex.name}`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1B1B26] text-[#F4F4F6] cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <div className="rounded-xl border border-[#232332] bg-[#14141C] px-1.5 py-1.5">
                        <span className="block text-[10px] text-[#8E8EA0] text-center">Reps</span>
                        <div className="mt-0.5 flex items-center justify-between gap-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateExercise(idx, {
                                defaultReps: Math.max(1, ex.defaultReps - 1),
                              })
                            }
                            aria-label={`Decrease reps for ${ex.name}`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1B1B26] text-[#F4F4F6] cursor-pointer"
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
                            className="w-9 min-w-0 bg-transparent text-center font-mono text-sm font-semibold tabular-nums text-[#F4F4F6] focus:border-b focus:border-[#00E5A0] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateExercise(idx, {
                                defaultReps: Math.min(100, ex.defaultReps + 1),
                              })
                            }
                            aria-label={`Increase reps for ${ex.name}`}
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1B1B26] text-[#F4F4F6] cursor-pointer"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                        </div>
                      </div>

                      <div className="rounded-xl border border-[#232332] bg-[#14141C] px-1.5 py-1.5">
                        <span className="block text-[10px] text-[#8E8EA0] text-center">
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
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1B1B26] text-[#F4F4F6] cursor-pointer"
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
                            className="w-11 min-w-0 bg-transparent text-center font-mono text-xs font-semibold tabular-nums text-[#F4F4F6] focus:border-b focus:border-[#00E5A0] focus:outline-none"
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
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1B1B26] text-[#F4F4F6] cursor-pointer"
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
        <div className="shrink-0 flex items-center gap-3 border-t border-[#232332] bg-[#0A0A0F]/95 px-5 py-4 pb-safe sm:pb-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] flex-1 rounded-xl border border-[#232332] bg-[#14141C] px-4 text-sm font-medium text-[#C4C4D2] hover:text-[#F4F4F6] hover:bg-[#1B1B26] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSave}
            className="min-h-[46px] flex-[1.4] rounded-xl bg-[#00E5A0] px-5 text-sm font-semibold text-[#0A0A0F] hover:bg-[#19f0b0] disabled:opacity-40 cursor-pointer"
          >
            {isCopyFallback ? 'Save as my copy' : 'Save changes'}
          </button>
        </div>
      </form>
    </div>
  );
};
