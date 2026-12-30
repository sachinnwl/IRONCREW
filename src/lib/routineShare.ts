import type { RoutineTemplate } from '../types';

const PREFIX = 'IRONCREW_R1:';

export function encodeRoutineConfig(routine: RoutineTemplate): string {
  const payload = {
    name: routine.name,
    focus: routine.focus,
    exercises: routine.exercises,
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return `${PREFIX}${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

export function decodeRoutineConfig(
  raw: string,
  authorId: string,
  authorName: string,
): RoutineTemplate | null {
  try {
    const trimmed = raw.trim();
    if (!trimmed.startsWith(PREFIX)) return null;
    const b64 = trimmed
      .slice(PREFIX.length)
      .replace(/-/g, '+')
      .replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
      name?: string;
      focus?: string;
      exercises?: RoutineTemplate['exercises'];
    };
    if (!parsed.name || !Array.isArray(parsed.exercises) || parsed.exercises.length === 0) {
      return null;
    }
    return {
      id: `routine-clone-${Date.now()}`,
      authorId,
      authorName,
      name: String(parsed.name).slice(0, 64),
      focus: String(parsed.focus || 'Custom Split').slice(0, 48),
      exercises: parsed.exercises.slice(0, 20),
      cloneCount: 0,
      updatedAtMs: Date.now(),
    };
  } catch {
    return null;
  }
}
