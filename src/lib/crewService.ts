import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type {
  CardioActivityRecord,
  CrewGymConfig,
  CrewInfo,
  CrewMemberProfile,
  DailyLogRecord,
  ReactionKind,
  ReactionRecord,
  RoutineTemplate,
  UserSettings,
  WorkoutRecord,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now()}-${rand}`;
}

export function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function parseCrewGym(d: Record<string, unknown>): CrewGymConfig | null {
  if (
    typeof d.gymLat === 'number' &&
    typeof d.gymLng === 'number' &&
    typeof d.gymName === 'string' &&
    d.gymName.trim().length >= 2
  ) {
    return {
      name: d.gymName.trim().slice(0, 48),
      lat: d.gymLat,
      lng: d.gymLng,
      radiusM:
        typeof d.gymRadiusM === 'number'
          ? Math.min(500, Math.max(50, Math.round(d.gymRadiusM)))
          : 120,
      updatedAtMs: typeof d.gymUpdatedAtMs === 'number' ? d.gymUpdatedAtMs : undefined,
    };
  }
  return null;
}

function mapCrewInfo(id: string, d: Record<string, unknown>): CrewInfo {
  return {
    id,
    name: String(d.name || 'Crew'),
    inviteCode: String(d.inviteCode || ''),
    ownerId: String(d.ownerId || ''),
    memberIds: Array.isArray(d.memberIds) ? (d.memberIds as string[]) : [],
    gym: parseCrewGym(d),
  };
}

export async function upsertUserProfile(
  uid: string,
  settings: UserSettings,
  streakCurrent: number,
  streakBest: number,
  monthlySessions: number,
): Promise<void> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  const basePayload: Record<string, unknown> = {
    uid,
    displayName: settings.displayName.slice(0, 48) || 'Member',
    avatarInitial: (settings.avatarInitial || settings.displayName.slice(0, 1) || 'M').toUpperCase().slice(0, 2),
    trainingWindow: settings.trainingWindow,
    windowStart: settings.windowStart,
    windowEnd: settings.windowEnd,
    restSeconds: Math.min(600, Math.max(15, settings.restSeconds)),
    auditHour: Math.min(23, Math.max(12, settings.auditHour)),
    weightUnit: settings.weightUnit,
    bodyUnit: settings.bodyUnit,
    streakCurrent: Math.min(3650, Math.max(0, streakCurrent)),
    streakBest: Math.min(3650, Math.max(0, streakBest)),
    monthlySessions: Math.min(31, Math.max(0, monthlySessions)),
    updatedAt: serverTimestamp(),
  };
  if (settings.crewId) {
    basePayload.crewId = settings.crewId.slice(0, 64);
  }
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, basePayload);
    } else {
      await setDoc(ref, basePayload);
    }
  } catch (err) {
    handleFirestoreError(err, existingErrorOp(err), path);
  }
}

function existingErrorOp(_err: unknown): OperationType {
  return OperationType.WRITE;
}

export async function fetchUserProfile(uid: string): Promise<Partial<UserSettings> | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      displayName: d.displayName,
      avatarInitial: d.avatarInitial,
      crewId: d.crewId,
      trainingWindow: d.trainingWindow,
      windowStart: d.windowStart,
      windowEnd: d.windowEnd,
      restSeconds: d.restSeconds,
      auditHour: d.auditHour,
      weightUnit: d.weightUnit,
      bodyUnit: d.bodyUnit,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function upsertCrewMemberProfile(
  crewId: string,
  uid: string,
  displayName: string,
  avatarInitial?: string,
): Promise<void> {
  const path = `crews/${crewId}/members/${uid}`;
  const cleanName = (displayName.trim() || 'Member').slice(0, 48);
  const cleanInitial = (avatarInitial || cleanName.slice(0, 1) || 'M').trim().toUpperCase().slice(0, 2) || 'M';
  const ref = doc(db, 'crews', crewId, 'members', uid);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const prev = existing.data();
      if (prev.displayName === cleanName && prev.avatarInitial === cleanInitial) {
        return; // Zero no-op writes
      }
      await updateDoc(ref, {
        displayName: cleanName,
        avatarInitial: cleanInitial,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        displayName: cleanName,
        avatarInitial: cleanInitial,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking: crew still works offline or while rules propagate
  }
}

export async function createCrewInCloud(
  uid: string,
  name: string,
  displayName = 'Captain',
  avatarInitial?: string,
): Promise<CrewInfo> {
  const crewId = makeSafeId('crew');
  const inviteCode = generateInviteCode();
  const batch = writeBatch(db);
  batch.set(doc(db, 'crews', crewId), {
    name: name.trim().slice(0, 48),
    inviteCode,
    ownerId: uid,
    memberIds: [uid],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'invites', inviteCode), {
    crewId,
    crewName: name.trim().slice(0, 48),
    ownerId: uid,
    createdAt: serverTimestamp(),
  });
  try {
    await batch.commit();
    await upsertCrewMemberProfile(crewId, uid, displayName, avatarInitial);
    return { id: crewId, name: name.trim().slice(0, 48), inviteCode, ownerId: uid, memberIds: [uid] };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `crews/${crewId}`);
  }
}

export async function joinCrewByCode(
  uid: string,
  rawCode: string,
  displayName = 'Member',
  avatarInitial?: string,
): Promise<CrewInfo> {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-Z0-9]{6,12}$/.test(code)) {
    throw new Error('Invite code must be 6 to 12 letters or digits.');
  }
  const invitePath = `invites/${code}`;
  let crewId = '';
  try {
    const inviteSnap = await getDoc(doc(db, 'invites', code));
    if (!inviteSnap.exists()) {
      throw new Error('Crew invite code not found.');
    }
    crewId = String(inviteSnap.data().crewId);
  } catch (err) {
    if (err instanceof Error && err.message.includes('not found')) throw err;
    handleFirestoreError(err, OperationType.GET, invitePath);
  }

  const crewRef = doc(db, 'crews', crewId);
  try {
    await updateDoc(crewRef, {
      memberIds: arrayUnion(uid),
      updatedAt: serverTimestamp(),
    });
    await upsertCrewMemberProfile(crewId, uid, displayName, avatarInitial);
    const crewSnap = await getDoc(crewRef);
    const d = crewSnap.data()!;
    return mapCrewInfo(crewSnap.id, d);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `crews/${crewId}`);
  }
}

export async function fetchMyCrew(uid: string, crewId?: string): Promise<CrewInfo | null> {
  if (crewId) {
    try {
      const snap = await getDoc(doc(db, 'crews', crewId));
      if (snap.exists()) {
        return mapCrewInfo(snap.id, snap.data());
      }
    } catch {
      // Fall through to membership query
    }
  }
  try {
    const q = query(collection(db, 'crews'), where('memberIds', 'array-contains', uid), limit(1));
    const snaps = await getDocs(q);
    if (snaps.empty) return null;
    const s = snaps.docs[0];
    return mapCrewInfo(s.id, s.data());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'crews');
  }
}

export async function updateCrewGymInCloud(
  crewId: string,
  gym: CrewGymConfig,
): Promise<CrewGymConfig> {
  const path = `crews/${crewId}`;
  const clean: CrewGymConfig = {
    name: gym.name.trim().slice(0, 48) || 'Crew Gym',
    lat: Math.max(-90, Math.min(90, Number(gym.lat.toFixed(6)))),
    lng: Math.max(-180, Math.min(180, Number(gym.lng.toFixed(6)))),
    radiusM: Math.min(500, Math.max(50, Math.round(gym.radiusM))),
    updatedAtMs: Date.now(),
  };
  try {
    await updateDoc(doc(db, 'crews', crewId), {
      gymName: clean.name,
      gymLat: clean.lat,
      gymLng: clean.lng,
      gymRadiusM: clean.radiusM,
      gymUpdatedAtMs: clean.updatedAtMs,
      updatedAt: serverTimestamp(),
    });
    return clean;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function clearCrewGymInCloud(crewId: string): Promise<void> {
  const path = `crews/${crewId}`;
  try {
    await updateDoc(doc(db, 'crews', crewId), {
      gymName: deleteField(),
      gymLat: deleteField(),
      gymLng: deleteField(),
      gymRadiusM: deleteField(),
      gymUpdatedAtMs: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateGymPresenceInCloud(
  crewId: string,
  uid: string,
  displayName: string,
  avatarInitial: string,
  atGym: boolean,
): Promise<void> {
  const path = `crews/${crewId}/members/${uid}`;
  const cleanName = (displayName.trim() || 'Member').slice(0, 48);
  const cleanInitial = (avatarInitial || cleanName.slice(0, 1) || 'M').trim().toUpperCase().slice(0, 2) || 'M';
  const ref = doc(db, 'crews', crewId, 'members', uid);
  const checkInAtMs = atGym ? Date.now() : 0;
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        displayName: cleanName,
        avatarInitial: cleanInitial,
        atGym,
        gymCheckInAtMs: checkInAtMs,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid,
        displayName: cleanName,
        avatarInitial: cleanInitial,
        atGym,
        gymCheckInAtMs: checkInAtMs,
        joinedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveCardioActivityToCloud(
  crewId: string,
  activity: CardioActivityRecord,
): Promise<void> {
  const path = `crews/${crewId}/activities/${activity.id}`;
  const payload: Record<string, unknown> = {
    authorId: activity.authorId,
    authorName: activity.authorName.slice(0, 48),
    type: activity.type,
    dateKey: activity.dateKey,
    distanceMeters: Math.min(200000, Math.max(0, Math.round(activity.distanceMeters))),
    durationSec: Math.min(86400, Math.max(0, Math.round(activity.durationSec))),
    paceSecPerKm: Math.min(3600, Math.max(0, Math.round(activity.paceSecPerKm))),
    approxSteps: Math.min(200000, Math.max(0, Math.round(activity.approxSteps))),
    caloriesBurned: Math.min(20000, Math.max(0, Math.round(activity.caloriesBurned))),
    startMs: Math.max(1, Math.round(activity.startMs)),
    endMs: Math.max(Math.round(activity.startMs), Math.round(activity.endMs)),
    createdAt: serverTimestamp(),
  };
  if (activity.note && activity.note.trim()) {
    payload.note = activity.note.trim().slice(0, 140);
  }
  try {
    await setDoc(doc(db, 'crews', crewId, 'activities', activity.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteCardioActivityFromCloud(
  crewId: string,
  activityId: string,
): Promise<void> {
  const path = `crews/${crewId}/activities/${activityId}`;
  try {
    await deleteDoc(doc(db, 'crews', crewId, 'activities', activityId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function leaveCrewInCloud(uid: string, crewId: string): Promise<void> {
  try {
    // Delete member roster badge BEFORE removing UID so isCrewMember(crewId) passes
    await deleteDoc(doc(db, 'crews', crewId, 'members', uid)).catch(() => {});
    await updateDoc(doc(db, 'crews', crewId), {
      memberIds: arrayRemove(uid),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `crews/${crewId}`);
  }
}

export async function saveWorkoutToCloud(crewId: string, workout: WorkoutRecord): Promise<void> {
  const path = `crews/${crewId}/workouts/${workout.id}`;
  try {
    await setDoc(doc(db, 'crews', crewId, 'workouts', workout.id), {
      authorId: workout.authorId,
      authorName: workout.authorName.slice(0, 48),
      title: workout.title.slice(0, 64),
      dateKey: workout.dateKey,
      exercises: workout.exercises.slice(0, 20),
      totalVolume: Math.min(500000, Math.max(0, workout.totalVolume)),
      workingSetsCount: Math.min(200, Math.max(0, workout.workingSetsCount)),
      prCount: Math.min(50, Math.max(0, workout.prCount)),
      bestE1rm: Math.min(1000, Math.max(0, workout.bestE1rm)),
      durationSec: Math.min(28800, Math.max(0, workout.durationSec)),
      backfilled: Boolean(workout.backfilled),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteWorkoutFromCloud(crewId: string, workoutId: string): Promise<void> {
  const path = `crews/${crewId}/workouts/${workoutId}`;
  try {
    await deleteDoc(doc(db, 'crews', crewId, 'workouts', workoutId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchCrewWorkouts(crewId: string): Promise<WorkoutRecord[]> {
  const path = `crews/${crewId}/workouts`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(250));
    const snaps = await getDocs(q);
    return snaps.docs.map((s) => {
      const d = s.data();
      return {
        id: s.id,
        authorId: d.authorId,
        authorName: d.authorName,
        title: d.title,
        dateKey: d.dateKey,
        exercises: d.exercises || [],
        totalVolume: Number(d.totalVolume || 0),
        workingSetsCount: Number(d.workingSetsCount || 0),
        prCount: Number(d.prCount || 0),
        bestE1rm: Number(d.bestE1rm || 0),
        durationSec: Number(d.durationSec || 0),
        backfilled: Boolean(d.backfilled),
        createdAtMs: toMs(d.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveRoutineToCloud(crewId: string, routine: RoutineTemplate): Promise<void> {
  const path = `crews/${crewId}/routines/${routine.id}`;
  try {
    await setDoc(doc(db, 'crews', crewId, 'routines', routine.id), {
      authorId: routine.authorId,
      authorName: routine.authorName.slice(0, 48),
      name: routine.name.slice(0, 64),
      focus: routine.focus.slice(0, 48),
      exercises: routine.exercises.slice(0, 20),
      cloneCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function incrementRoutineClone(crewId: string, routineId: string): Promise<void> {
  const path = `crews/${crewId}/routines/${routineId}`;
  try {
    await updateDoc(doc(db, 'crews', crewId, 'routines', routineId), {
      cloneCount: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateRoutineInCloud(
  crewId: string,
  routine: RoutineTemplate,
): Promise<void> {
  const path = `crews/${crewId}/routines/${routine.id}`;
  try {
    await updateDoc(doc(db, 'crews', crewId, 'routines', routine.id), {
      name: routine.name.slice(0, 64),
      focus: routine.focus.slice(0, 48),
      exercises: routine.exercises.slice(0, 20),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteRoutineFromCloud(
  crewId: string,
  routineId: string,
): Promise<void> {
  const path = `crews/${crewId}/routines/${routineId}`;
  try {
    await deleteDoc(doc(db, 'crews', crewId, 'routines', routineId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchCrewRoutines(crewId: string): Promise<RoutineTemplate[]> {
  const path = `crews/${crewId}/routines`;
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(25));
    const snaps = await getDocs(q);
    return snaps.docs.map((s) => {
      const d = s.data();
      return {
        id: s.id,
        authorId: d.authorId,
        authorName: d.authorName,
        name: d.name,
        focus: d.focus,
        exercises: d.exercises || [],
        cloneCount: Number(d.cloneCount || 0),
        updatedAtMs: toMs(d.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveDailyLogToCloud(crewId: string, log: DailyLogRecord): Promise<void> {
  const path = `crews/${crewId}/dailyLogs/${log.id}`;
  const ref = doc(db, 'crews', crewId, 'dailyLogs', log.id);
  const payload = {
    authorId: log.authorId,
    authorName: log.authorName.slice(0, 48),
    dateKey: log.dateKey,
    waterDone: Boolean(log.waterDone),
    foodDone: Boolean(log.foodDone),
    workoutDone: Boolean(log.workoutDone),
    recoveryScore: Math.min(100, Math.max(0, Math.round(log.recoveryScore))),
    restingHr: Math.min(220, Math.max(0, Math.round(log.restingHr))),
    strain: Math.min(25, Math.max(0, Math.round(log.strain * 10) / 10)),
    sleepHours: Math.min(24, Math.max(0, Math.round(log.sleepHours * 10) / 10)),
    sleepQuality: Math.min(100, Math.max(0, Math.round(log.sleepQuality))),
    totalVolume: Math.min(500000, Math.max(0, log.totalVolume)),
    streakDay: Math.min(3650, Math.max(0, log.streakDay)),
    posterReady: Boolean(log.posterReady),
    expiresAtMs: log.expiresAtMs,
    updatedAt: serverTimestamp(),
  };
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, { ...payload, createdAt: serverTimestamp() });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchAndPurgeExpiredDailyLogs(
  crewId: string,
  currentUid?: string,
  crewOwnerId?: string,
): Promise<DailyLogRecord[]> {
  const path = `crews/${crewId}/dailyLogs`;
  const now = Date.now();
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(60));
    const snaps = await getDocs(q);
    const active: DailyLogRecord[] = [];
    for (const s of snaps.docs) {
      const d = s.data();
      const rec: DailyLogRecord = {
        id: s.id,
        authorId: d.authorId,
        authorName: d.authorName,
        dateKey: d.dateKey,
        waterDone: Boolean(d.waterDone),
        foodDone: Boolean(d.foodDone),
        workoutDone: Boolean(d.workoutDone),
        recoveryScore: Number(d.recoveryScore || 0),
        restingHr: Number(d.restingHr || 0),
        strain: Number(d.strain || 0),
        sleepHours: Number(d.sleepHours || 0),
        sleepQuality: Number(d.sleepQuality || 0),
        totalVolume: Number(d.totalVolume || 0),
        streakDay: Number(d.streakDay || 0),
        posterReady: Boolean(d.posterReady),
        expiresAtMs: Number(d.expiresAtMs || 0),
        updatedAtMs: toMs(d.updatedAt),
      };
      if (rec.expiresAtMs > 0 && rec.expiresAtMs <= now) {
        // Strictly delete only if allowed by firestore.rules (author or crew owner)
        if (currentUid && (rec.authorId === currentUid || crewOwnerId === currentUid)) {
          deleteDoc(doc(db, path, s.id)).catch(() => {});
        }
      } else {
        active.push(rec);
      }
    }
    return active;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export function makeReactionId(targetId: string, authorId: string, kind: ReactionKind): string {
  const clean = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  return `rx-${clean(targetId)}-${clean(authorId)}-${kind}`;
}

export async function toggleReactionInCloud(
  crewId: string,
  authorId: string,
  targetId: string,
  kind: ReactionKind,
  currentlyReacted: boolean,
): Promise<'added' | 'removed'> {
  const id = makeReactionId(targetId, authorId, kind);
  const path = `crews/${crewId}/reactions/${id}`;
  const ref = doc(db, 'crews', crewId, 'reactions', id);
  try {
    if (currentlyReacted) {
      await deleteDoc(ref);
      return 'removed';
    }
    await setDoc(ref, {
      authorId,
      targetId,
      kind,
      createdAt: serverTimestamp(),
    });
    return 'added';
  } catch (err) {
    handleFirestoreError(err, currentlyReacted ? OperationType.DELETE : OperationType.CREATE, path);
  }
}

export async function addReactionToCloud(
  crewId: string,
  authorId: string,
  targetId: string,
  kind: ReactionKind,
): Promise<ReactionRecord> {
  const id = makeReactionId(targetId, authorId, kind);
  const path = `crews/${crewId}/reactions/${id}`;
  try {
    await setDoc(doc(db, 'crews', crewId, 'reactions', id), {
      authorId,
      targetId,
      kind,
      createdAt: serverTimestamp(),
    });
    return { id, authorId, targetId, kind, createdAtMs: Date.now() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchCrewReactions(crewId: string): Promise<ReactionRecord[]> {
  const path = `crews/${crewId}/reactions`;
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(120));
    const snaps = await getDocs(q);
    return snaps.docs.map((s) => {
      const d = s.data();
      return {
        id: s.id,
        authorId: d.authorId,
        targetId: d.targetId,
        kind: d.kind,
        createdAtMs: toMs(d.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/**
 * Live real-time Crew subscriptions powered by persistent offline cache.
 * Zero extra polling — automatically cleans up on unmount or sign-out.
 */
export function subscribeCrewData(
  crewId: string,
  currentUid: string,
  crewOwnerId: string,
  callbacks: {
    onWorkouts: (rows: WorkoutRecord[]) => void;
    onRoutines: (rows: RoutineTemplate[]) => void;
    onDailyLogs: (rows: DailyLogRecord[]) => void;
    onReactions: (rows: ReactionRecord[]) => void;
    onMembers?: (rows: CrewMemberProfile[]) => void;
    onActivities?: (rows: CardioActivityRecord[]) => void;
    onCrewMeta?: (crew: CrewInfo) => void;
  },
): () => void {
  const unsubWorkouts = onSnapshot(
    query(collection(db, `crews/${crewId}/workouts`), orderBy('createdAt', 'desc'), limit(250)),
    (snaps) => {
      callbacks.onWorkouts(
        snaps.docs.map((s) => {
          const d = s.data();
          return {
            id: s.id,
            authorId: d.authorId,
            authorName: d.authorName,
            title: d.title,
            dateKey: d.dateKey,
            exercises: d.exercises || [],
            totalVolume: Number(d.totalVolume || 0),
            workingSetsCount: Number(d.workingSetsCount || 0),
            prCount: Number(d.prCount || 0),
            bestE1rm: Number(d.bestE1rm || 0),
            durationSec: Number(d.durationSec || 0),
            backfilled: Boolean(d.backfilled),
            createdAtMs: toMs(d.createdAt),
          };
        }),
      );
    },
    () => {},
  );

  const unsubRoutines = onSnapshot(
    query(collection(db, `crews/${crewId}/routines`), orderBy('updatedAt', 'desc'), limit(30)),
    (snaps) => {
      callbacks.onRoutines(
        snaps.docs.map((s) => {
          const d = s.data();
          return {
            id: s.id,
            authorId: d.authorId,
            authorName: d.authorName,
            name: d.name,
            focus: d.focus,
            exercises: d.exercises || [],
            cloneCount: Number(d.cloneCount || 0),
            updatedAtMs: toMs(d.updatedAt),
          };
        }),
      );
    },
    () => {},
  );

  const unsubLogs = onSnapshot(
    query(collection(db, `crews/${crewId}/dailyLogs`), orderBy('updatedAt', 'desc'), limit(60)),
    (snaps) => {
      const now = Date.now();
      const active: DailyLogRecord[] = [];
      for (const s of snaps.docs) {
        const d = s.data();
        const rec: DailyLogRecord = {
          id: s.id,
          authorId: d.authorId,
          authorName: d.authorName,
          dateKey: d.dateKey,
          waterDone: Boolean(d.waterDone),
          foodDone: Boolean(d.foodDone),
          workoutDone: Boolean(d.workoutDone),
          recoveryScore: Number(d.recoveryScore || 0),
          restingHr: Number(d.restingHr || 0),
          strain: Number(d.strain || 0),
          sleepHours: Number(d.sleepHours || 0),
          sleepQuality: Number(d.sleepQuality || 0),
          totalVolume: Number(d.totalVolume || 0),
          streakDay: Number(d.streakDay || 0),
          posterReady: Boolean(d.posterReady),
          expiresAtMs: Number(d.expiresAtMs || 0),
          updatedAtMs: toMs(d.updatedAt),
        };
        if (rec.expiresAtMs > 0 && rec.expiresAtMs <= now) {
          if (rec.authorId === currentUid || crewOwnerId === currentUid) {
            deleteDoc(doc(db, `crews/${crewId}/dailyLogs`, s.id)).catch(() => {});
          }
        } else {
          active.push(rec);
        }
      }
      callbacks.onDailyLogs(active);
    },
    () => {},
  );

  const unsubReactions = onSnapshot(
    query(collection(db, `crews/${crewId}/reactions`), orderBy('createdAt', 'desc'), limit(120)),
    (snaps) => {
      callbacks.onReactions(
        snaps.docs.map((s) => {
          const d = s.data();
          return {
            id: s.id,
            authorId: d.authorId,
            targetId: d.targetId,
            kind: d.kind,
            createdAtMs: toMs(d.createdAt),
          };
        }),
      );
    },
    () => {},
  );

  const unsubMembers = callbacks.onMembers
    ? onSnapshot(
        query(collection(db, `crews/${crewId}/members`), limit(5)),
        (snaps) => {
          callbacks.onMembers?.(
            snaps.docs.map((s) => {
              const d = s.data();
              return {
                uid: String(d.uid || s.id),
                displayName: String(d.displayName || 'Teammate'),
                avatarInitial: String(d.avatarInitial || 'T').slice(0, 2).toUpperCase(),
                joinedAtMs: toMs(d.joinedAt),
                updatedAtMs: toMs(d.updatedAt),
                atGym: typeof d.atGym === 'boolean' ? d.atGym : false,
                gymCheckInAtMs: typeof d.gymCheckInAtMs === 'number' ? d.gymCheckInAtMs : 0,
              };
            }),
          );
        },
        () => {},
      )
    : () => {};

  const unsubActivities = callbacks.onActivities
    ? onSnapshot(
        query(collection(db, `crews/${crewId}/activities`), orderBy('createdAt', 'desc'), limit(80)),
        (snaps) => {
          callbacks.onActivities?.(
            snaps.docs.map((s) => {
              const d = s.data();
              return {
                id: s.id,
                authorId: String(d.authorId || ''),
                authorName: String(d.authorName || 'Teammate'),
                type: d.type === 'run' ? 'run' : 'walk',
                dateKey: String(d.dateKey || ''),
                distanceMeters: Number(d.distanceMeters || 0),
                durationSec: Number(d.durationSec || 0),
                paceSecPerKm: Number(d.paceSecPerKm || 0),
                approxSteps: Number(d.approxSteps || 0),
                caloriesBurned: Number(d.caloriesBurned || 0),
                note: typeof d.note === 'string' ? d.note : undefined,
                startMs: Number(d.startMs || toMs(d.createdAt)),
                endMs: Number(d.endMs || toMs(d.createdAt)),
                createdAtMs: toMs(d.createdAt),
              };
            }),
          );
        },
        () => {},
      )
    : () => {};

  const unsubCrewMeta = callbacks.onCrewMeta
    ? onSnapshot(
        doc(db, 'crews', crewId),
        (snap) => {
          if (snap.exists()) {
            callbacks.onCrewMeta?.(mapCrewInfo(snap.id, snap.data()));
          }
        },
        () => {},
      )
    : () => {};

  return () => {
    unsubWorkouts();
    unsubRoutines();
    unsubLogs();
    unsubReactions();
    unsubMembers();
    unsubActivities();
    unsubCrewMeta();
  };
}

