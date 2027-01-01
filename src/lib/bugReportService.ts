import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import type {
  BugReportCategory,
  BugReportRecord,
  BugReportSeverity,
  BugReportStatus,
} from '../types';
import { db, handleFirestoreError, OperationType } from './firebase';
import { isNativeAndroid } from './nativeBridge';

export const ADMIN_EMAIL = 'sachin.nwl@gmail.com';
export const GITHUB_ISSUES_NEW_URL = 'https://github.com/sachinnwl/IRONCREW/issues/new';

export const BUG_CATEGORY_OPTIONS: { id: BugReportCategory; label: string }[] = [
  { id: 'crash', label: 'Crash / Error' },
  { id: 'ui', label: 'UI / Theme' },
  { id: 'workout', label: 'Workout / Timer' },
  { id: 'fuel', label: 'Fuel / Food DB' },
  { id: 'crew', label: 'Crew / Sync' },
  { id: 'other', label: 'Other' },
];

export const BUG_SEVERITY_OPTIONS: { id: BugReportSeverity; label: string; hint: string }[] = [
  { id: 'minor', label: 'Minor', hint: 'Small visual quirk' },
  { id: 'annoying', label: 'Annoying', hint: 'Slows me down' },
  { id: 'blocking', label: 'Blocking', hint: "Can't use feature" },
];

export const BUG_STATUS_META: Record<BugReportStatus, { label: string; tone: string }> = {
  open: {
    label: 'Open',
    tone: 'border-rose-500/40 bg-rose-500/10 text-rose-500',
  },
  in_progress: {
    label: 'In progress',
    tone: 'border-amber-accent/45 bg-amber-accent/10 text-amber-accent',
  },
  fixed: {
    label: 'Fixed',
    tone: 'border-emerald-accent/45 bg-emerald-accent/10 text-emerald-accent',
  },
  dismissed: {
    label: 'Dismissed',
    tone: 'border-hairline bg-canvas text-ink-muted',
  },
};

export function isAdminUser(
  email?: string | null,
  emailVerified?: boolean | null,
): boolean {
  if (!email || emailVerified !== true) return false;
  return email.trim().toLowerCase() === ADMIN_EMAIL;
}

export function detectBugPlatform(): 'android' | 'web' | 'pwa' {
  if (isNativeAndroid()) return 'android';
  try {
    if (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as { standalone?: boolean }).standalone === true
    ) {
      return 'pwa';
    }
  } catch {
    // ignore matchMedia errors
  }
  return 'web';
}

function generateReportId(): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, 'x');
  return `bug_${ts}_${rand}`;
}

export interface BugReportDraft {
  category: BugReportCategory;
  severity: BugReportSeverity;
  title: string;
  description: string;
  steps?: string;
  appVersion: string;
  platform: 'android' | 'web' | 'pwa';
  theme: 'dark' | 'light';
  screenTab: string;
  authorName?: string;
  reportId?: string;
}

export function buildGitHubIssueUrl(draft: BugReportDraft): string {
  const catLabel = BUG_CATEGORY_OPTIONS.find((c) => c.id === draft.category)?.label ?? draft.category;
  const sevLabel = BUG_SEVERITY_OPTIONS.find((s) => s.id === draft.severity)?.label ?? draft.severity;
  const issueTitle = `[${sevLabel.toUpperCase()}][${catLabel}] ${draft.title.trim()}`;
  const lines = [
    `### Summary`,
    draft.description.trim(),
    '',
    ...(draft.steps?.trim() ? [`### Steps to Reproduce`, draft.steps.trim(), ''] : []),
    `### Diagnostics`,
    `- **App Version:** v${draft.appVersion}`,
    `- **Platform:** ${draft.platform}`,
    `- **Theme:** ${draft.theme}`,
    `- **Active Tab:** ${draft.screenTab}`,
    `- **Category:** ${catLabel}`,
    `- **Severity:** ${sevLabel}`,
    ...(draft.authorName ? [`- **Reporter:** ${draft.authorName}`] : []),
    ...(draft.reportId ? [`- **Inbox Ref:** \`${draft.reportId}\``] : []),
  ];
  const params = new URLSearchParams({
    title: issueTitle.slice(0, 140),
    body: lines.join('\n').slice(0, 3500),
  });
  return `${GITHUB_ISSUES_NEW_URL}?${params.toString()}`;
}

export function buildBugSummaryText(draft: BugReportDraft): string {
  const catLabel = BUG_CATEGORY_OPTIONS.find((c) => c.id === draft.category)?.label ?? draft.category;
  return [
    `IronCrew Bug Report (${draft.reportId ? `#${draft.reportId}` : `v${draft.appVersion}`})`,
    `Title: ${draft.title.trim()}`,
    `Category: ${catLabel} · Severity: ${draft.severity}`,
    `Device: v${draft.appVersion} · ${draft.platform} · ${draft.theme} · ${draft.screenTab} tab`,
    `Details: ${draft.description.trim()}`,
    ...(draft.steps?.trim() ? [`Steps: ${draft.steps.trim()}`] : []),
  ].join('\n');
}

function toMillis(ts: unknown): number {
  if (ts instanceof Timestamp) return ts.toMillis();
  if (typeof ts === 'number' && Number.isFinite(ts)) return ts;
  return Date.now();
}

export async function submitBugReportToCloud(input: {
  uid: string;
  authorName: string;
  category: BugReportCategory;
  severity: BugReportSeverity;
  title: string;
  description: string;
  steps?: string;
  appVersion: string;
  platform: 'android' | 'web' | 'pwa';
  theme: 'dark' | 'light';
  screenTab: string;
}): Promise<string> {
  const reportId = generateReportId();
  const path = `bugReports/${reportId}`;
  const cleanSteps = input.steps?.trim().slice(0, 600);

  const payload: Record<string, unknown> = {
    authorId: input.uid.trim().slice(0, 128),
    authorName: (input.authorName.trim() || 'Member').slice(0, 48),
    category: input.category,
    severity: input.severity,
    title: input.title.trim().slice(0, 80),
    description: input.description.trim().slice(0, 1000),
    appVersion: input.appVersion.trim().slice(0, 20),
    platform: input.platform,
    theme: input.theme,
    screenTab: (input.screenTab.trim() || 'train').slice(0, 24),
    status: 'open' as BugReportStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (cleanSteps) {
    payload.steps = cleanSteps;
  }

  try {
    await setDoc(doc(db, 'bugReports', reportId), payload);
    return reportId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchBugReportsForAdmin(maxItems = 25): Promise<BugReportRecord[]> {
  const colPath = 'bugReports';
  try {
    const q = query(
      collection(db, colPath),
      orderBy('createdAt', 'desc'),
      limit(Math.max(1, Math.min(50, maxItems))),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        authorId: String(data.authorId ?? ''),
        authorName: String(data.authorName ?? 'Member'),
        category: (data.category as BugReportCategory) ?? 'other',
        severity: (data.severity as BugReportSeverity) ?? 'minor',
        title: String(data.title ?? 'Untitled report'),
        description: String(data.description ?? ''),
        steps: typeof data.steps === 'string' && data.steps.trim() ? data.steps : undefined,
        appVersion: String(data.appVersion ?? '1.4.4'),
        platform: (data.platform as 'android' | 'web' | 'pwa') ?? 'android',
        theme: (data.theme as 'dark' | 'light') ?? 'dark',
        screenTab: String(data.screenTab ?? 'train'),
        status: (data.status as BugReportStatus) ?? 'open',
        adminNote: typeof data.adminNote === 'string' && data.adminNote.trim() ? data.adminNote : undefined,
        createdAtMs: toMillis(data.createdAt),
        updatedAtMs: toMillis(data.updatedAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, colPath);
  }
}

export async function updateBugReportStatus(
  reportId: string,
  status: BugReportStatus,
  adminNote?: string,
): Promise<void> {
  const path = `bugReports/${reportId}`;
  const patch: Record<string, unknown> = {
    status,
    updatedAt: serverTimestamp(),
  };
  if (typeof adminNote === 'string') {
    patch.adminNote = adminNote.trim().slice(0, 400);
  }
  try {
    await updateDoc(doc(db, 'bugReports', reportId), patch);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteBugReport(reportId: string): Promise<void> {
  const path = `bugReports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'bugReports', reportId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}
