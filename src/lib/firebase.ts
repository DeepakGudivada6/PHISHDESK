import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  INITIAL_ALERTS,
  INITIAL_TICKETS,
  type AlertCategory,
  type AnalysisResult,
  type ReviewTicket,
  type ScamAlert,
  type Severity,
  type TicketVerdict,
} from '../data/mockData';
import { defangDomain, normalizeDomain, normalizeLink } from './ruleEngine';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const BOOTSTRAPPED_ADMIN_EMAIL = 'sathwikgundu70@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
    return false;
  }
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  await upsertUserProfile(cred.user);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await firebaseSignOut(auth);
}

export async function checkIsAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email === BOOTSTRAPPED_ADMIN_EMAIL) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists() && snap.data()?.enabled === true;
  } catch {
    return false;
  }
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128) || 'group-unknown';
}

function formatRelativeTime(ts: unknown): string {
  if (!ts || typeof ts !== 'object' || !('toMillis' in ts)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - (ts as Timestamp).toMillis()) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

function extractMillis(ts: unknown): number | undefined {
  if (ts && typeof ts === 'object' && 'toMillis' in ts) {
    return (ts as Timestamp).toMillis();
  }
  return undefined;
}

export async function upsertUserProfile(user: User): Promise<void> {
  const ref = doc(db, 'users', user.uid);
  const displayName = (user.displayName || 'Campus Member').trim().slice(0, 120) || 'Campus Member';
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function fetchAlerts(): Promise<ScamAlert[]> {
  const path = 'alerts';
  try {
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        title: String(data.title ?? ''),
        domain: String(data.domain ?? ''),
        category: data.category as AlertCategory,
        categoryLabel: String(data.categoryLabel ?? ''),
        severity: data.severity as Severity,
        severityLabel: String(data.severityLabel ?? ''),
        description: String(data.description ?? ''),
        reports: Number(data.reports ?? 1),
        status: String(data.status ?? 'Verified by Campus SOC'),
        detected: formatRelativeTime(data.createdAt),
        confirmedAtMs: extractMillis(data.updatedAt ?? data.createdAt),
        warningSigns: Array.isArray(data.warningSigns)
          ? data.warningSigns.map(String).slice(0, 8)
          : undefined,
        precautions: Array.isArray(data.precautions)
          ? data.precautions.map(String).slice(0, 8)
          : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchReports(uid: string, isAdmin: boolean): Promise<ReviewTicket[]> {
  const path = 'reports';
  try {
    const q = isAdmin
      ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(100))
      : query(collection(db, path), where('reporterId', '==', uid), limit(100));
    const snap = await getDocs(q);
    const docs = [...snap.docs].sort((a, b) => {
      const ta = a.data().createdAt?.toMillis?.() ?? 0;
      const tb = b.data().createdAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
    return docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        trackingCode: String(data.trackingCode ?? d.id),
        title: String(data.title ?? ''),
        domain: String(data.domain ?? ''),
        category: String(data.category ?? ''),
        riskScore: Number(data.riskScore ?? 0),
        duplicateMatch: Number(data.duplicateMatch ?? 0),
        priorReports: Number(data.priorReports ?? 0),
        sender: String(data.sender ?? 'Unknown sender'),
        timestamp: formatRelativeTime(data.createdAt),
        createdAtMs: extractMillis(data.createdAt),
        evidenceText: String(data.evidenceText ?? ''),
        reviewerNotes: String(data.reviewerNotes ?? ''),
        reviewedByUid: data.reviewedByUid ? String(data.reviewedByUid) : undefined,
        reviewedByName: data.reviewedByName ? String(data.reviewedByName) : undefined,
        reviewedAt: data.reviewedAt ? formatRelativeTime(data.reviewedAt) : undefined,
        verdict: data.verdict as TicketVerdict,
        threatGroupKey: data.threatGroupKey ? String(data.threatGroupKey) : undefined,
        attachmentName: data.attachmentName ? String(data.attachmentName) : undefined,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

async function upsertThreatGroup(
  rawDomain: string,
  riskScore: number,
  category: string,
): Promise<{ groupKey: string; reportCount: number }> {
  const normalizedKey = sanitizeId(normalizeDomain(rawDomain) || normalizeLink(rawDomain) || rawDomain);
  const displayDomain = defangDomain(rawDomain);
  const ref = doc(db, 'threatGroups', normalizedKey);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const prev = snap.data();
      const nextCount = Number(prev.reportCount ?? 1) + 1;
      const nextRisk = Math.max(Number(prev.highestRisk ?? 0), Math.round(riskScore));
      await updateDoc(ref, {
        reportCount: nextCount,
        highestRisk: Math.min(100, Math.max(0, nextRisk)),
        latestCategory: category.slice(0, 60),
        updatedAt: serverTimestamp(),
      });
      return { groupKey: normalizedKey, reportCount: nextCount };
    }

    await setDoc(ref, {
      normalizedKey,
      displayDomain: displayDomain.slice(0, 200),
      reportCount: 1,
      highestRisk: Math.min(100, Math.max(0, Math.round(riskScore))),
      status: 'Pending Review',
      latestCategory: category.slice(0, 60),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { groupKey: normalizedKey, reportCount: 1 };
  } catch {
    return { groupKey: normalizedKey, reportCount: 1 };
  }
}

export async function createReport(input: {
  reporterId: string;
  trackingCode: string;
  title: string;
  domain: string;
  category: 'Fake Internship' | 'Tuition / Payment' | 'Scholarship' | 'SSO Phishing';
  riskScore: number;
  duplicateMatch: number;
  priorReports: number;
  sender: string;
  evidenceText: string;
  attachmentName?: string;
}): Promise<{ id: string; groupKey: string; groupReportCount: number }> {
  const id = sanitizeId(input.trackingCode);
  const path = `reports/${id}`;
  const { groupKey, reportCount } = await upsertThreatGroup(
    input.domain,
    input.riskScore,
    input.category,
  );
  try {
    const payload: Record<string, unknown> = {
      reporterId: input.reporterId,
      trackingCode: input.trackingCode,
      title: input.title.trim().slice(0, 140),
      domain: input.domain.trim().slice(0, 200),
      category: input.category,
      riskScore: Math.max(0, Math.min(100, Math.round(input.riskScore))),
      duplicateMatch: Math.max(0, Math.min(100, Math.round(input.duplicateMatch))),
      priorReports: Math.max(0, Math.max(input.priorReports, reportCount - 1)),
      sender: input.sender.trim().slice(0, 160),
      evidenceText: input.evidenceText.trim().slice(0, 2000),
      threatGroupKey: groupKey,
      reviewerNotes: 'Submitted via PhishDesk campus reporting form. Awaiting analyst verification.',
      verdict: 'Pending Review',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.attachmentName) {
      payload.attachmentName = input.attachmentName.trim().slice(0, 160);
    }
    await setDoc(doc(db, 'reports', id), payload);
    return { id, groupKey, groupReportCount: reportCount };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateReportVerdict(
  reportId: string,
  verdict: TicketVerdict,
  reviewerNotes: string,
  reviewer?: { uid: string; displayName: string },
  threatGroupKey?: string,
): Promise<void> {
  const safeId = sanitizeId(reportId);
  const path = `reports/${safeId}`;
  try {
    const payload: Record<string, unknown> = {
      verdict,
      reviewerNotes: reviewerNotes.trim().slice(0, 1000),
      reviewedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (reviewer) {
      payload.reviewedByUid = sanitizeId(reviewer.uid);
      payload.reviewedByName = (reviewer.displayName || 'Campus Analyst').trim().slice(0, 120);
    }
    await updateDoc(doc(db, 'reports', safeId), payload);

    if (threatGroupKey) {
      const groupRef = doc(db, 'threatGroups', sanitizeId(threatGroupKey));
      const groupSnap = await getDoc(groupRef);
      if (groupSnap.exists()) {
        await updateDoc(groupRef, {
          status: verdict,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function publishAlert(input: {
  id: string;
  title: string;
  domain: string;
  category: AlertCategory;
  categoryLabel: string;
  severity: Severity;
  severityLabel: string;
  description: string;
  reports: number;
  status: string;
  warningSigns?: string[];
  precautions?: string[];
  createdBy: string;
}): Promise<void> {
  const safeId = sanitizeId(input.id);
  const path = `alerts/${safeId}`;
  try {
    const ref = doc(db, 'alerts', safeId);
    const snap = await getDoc(ref);
    const payload: Record<string, unknown> = {
      title: input.title.trim().slice(0, 140),
      domain: input.domain.trim().slice(0, 200),
      category: input.category,
      categoryLabel: input.categoryLabel.trim().slice(0, 60),
      severity: input.severity,
      severityLabel: input.severityLabel.trim().slice(0, 60),
      description: input.description.trim().slice(0, 500),
      reports: Math.max(1, Math.round(input.reports)),
      status: input.status.trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    };
    if (input.warningSigns && input.warningSigns.length > 0) {
      payload.warningSigns = input.warningSigns.slice(0, 8).map((s) => s.slice(0, 120));
    }
    if (input.precautions && input.precautions.length > 0) {
      payload.precautions = input.precautions.slice(0, 8).map((s) => s.slice(0, 160));
    }
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        ...payload,
        createdBy: input.createdBy,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveScanRecord(
  ownerId: string,
  targetUrl: string,
  result: AnalysisResult,
): Promise<string> {
  const id = `scan-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const path = `scans/${id}`;
  try {
    await setDoc(doc(db, 'scans', id), {
      ownerId,
      targetUrl: targetUrl.trim().slice(0, 500),
      score: Math.max(0, Math.min(100, Math.round(result.riskScore ?? result.score))),
      level: result.level,
      verdictLabel: (result.classification || result.verdictLabel).trim().slice(0, 60),
      title: result.title.trim().slice(0, 160),
      summary: result.summary.trim().slice(0, 600),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export interface ScanHistoryItem {
  id: string;
  targetUrl: string;
  score: number;
  level: 'safe' | 'suspicious' | 'high_risk';
  verdictLabel: string;
  title: string;
  createdAtLabel: string;
}

export async function fetchUserScans(ownerId: string): Promise<ScanHistoryItem[]> {
  const path = 'scans';
  try {
    const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(25));
    const snap = await getDocs(q);
    const docs = [...snap.docs].sort((a, b) => {
      const ta = a.data().createdAt?.toMillis?.() ?? 0;
      const tb = b.data().createdAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
    return docs.slice(0, 15).map((d) => {
      const data = d.data();
      return {
        id: d.id,
        targetUrl: String(data.targetUrl ?? ''),
        score: Number(data.score ?? 0),
        level: data.level as 'safe' | 'suspicious' | 'high_risk',
        verdictLabel: String(data.verdictLabel ?? ''),
        title: String(data.title ?? ''),
        createdAtLabel: formatRelativeTime(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteScanRecord(scanId: string): Promise<void> {
  const safeId = sanitizeId(scanId);
  const path = `scans/${safeId}`;
  try {
    await deleteDoc(doc(db, 'scans', safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface QuizAttemptItem {
  id: string;
  correctCount: number;
  totalQuestions: number;
  createdAtLabel: string;
}

export async function saveQuizAttempt(
  ownerId: string,
  correctCount: number,
  totalQuestions: number,
): Promise<void> {
  const id = `quiz-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const path = `quizAttempts/${id}`;
  try {
    await setDoc(doc(db, 'quizAttempts', id), {
      ownerId,
      correctCount: Math.max(0, Math.min(totalQuestions, Math.round(correctCount))),
      totalQuestions: Math.max(1, Math.min(20, Math.round(totalQuestions))),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchUserQuizAttempts(ownerId: string): Promise<QuizAttemptItem[]> {
  const path = 'quizAttempts';
  try {
    const q = query(collection(db, path), where('ownerId', '==', ownerId), limit(20));
    const snap = await getDocs(q);
    const docs = [...snap.docs].sort((a, b) => {
      const ta = a.data().createdAt?.toMillis?.() ?? 0;
      const tb = b.data().createdAt?.toMillis?.() ?? 0;
      return tb - ta;
    });
    return docs.slice(0, 8).map((d) => {
      const data = d.data();
      return {
        id: d.id,
        correctCount: Number(data.correctCount ?? 0),
        totalQuestions: Number(data.totalQuestions ?? 1),
        createdAtLabel: formatRelativeTime(data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function seedStarterData(
  adminUid: string,
): Promise<{ alertsAdded: number; reportsAdded: number }> {
  let alertsAdded = 0;
  let reportsAdded = 0;

  for (const alert of INITIAL_ALERTS) {
    const safeId = sanitizeId(alert.id);
    const snap = await getDoc(doc(db, 'alerts', safeId));
    if (!snap.exists()) {
      await publishAlert({
        id: safeId,
        title: alert.title,
        domain: alert.domain,
        category: alert.category,
        categoryLabel: alert.categoryLabel,
        severity: alert.severity,
        severityLabel: alert.severityLabel,
        description: alert.description,
        reports: alert.reports,
        status: alert.status,
        warningSigns: alert.warningSigns,
        precautions: alert.precautions,
        createdBy: adminUid,
      });
      alertsAdded++;
    }
  }

  for (const ticket of INITIAL_TICKETS) {
    const safeId = sanitizeId(ticket.id);
    const snap = await getDoc(doc(db, 'reports', safeId));
    if (!snap.exists()) {
      const cat =
        ticket.category === 'Tuition / Payment' ||
        ticket.category === 'Fake Internship' ||
        ticket.category === 'Scholarship' ||
        ticket.category === 'SSO Phishing'
          ? ticket.category
          : 'SSO Phishing';
      await createReport({
        reporterId: adminUid,
        trackingCode: ticket.id,
        title: ticket.title,
        domain: ticket.domain,
        category: cat,
        riskScore: ticket.riskScore,
        duplicateMatch: ticket.duplicateMatch,
        priorReports: ticket.priorReports,
        sender: ticket.sender,
        evidenceText: ticket.evidenceText,
      });
      reportsAdded++;
    }
  }

  return { alertsAdded, reportsAdded };
}

export interface PracticeLeaderboardEntry {
  uid: string;
  displayName: string;
  score: number;
  bestStreak: number;
  totalAnswered: number;
  correctCount: number;
}

export async function savePracticeProgress(
  user: User,
  stats: {
    score: number;
    bestStreak: number;
    totalAnswered: number;
    correctCount: number;
  },
): Promise<void> {
  const uid = sanitizeId(user.uid);
  const path = `practiceProgress/${uid}`;
  try {
    const rawName = (user.displayName || user.email?.split('@')[0] || 'Campus Member').trim();
    const displayName = rawName.slice(0, 80) || 'Campus Member';
    const totalAnswered = Math.max(0, Math.min(10000, Math.round(stats.totalAnswered)));
    const correctCount = Math.max(0, Math.min(totalAnswered, Math.round(stats.correctCount)));
    await setDoc(doc(db, 'practiceProgress', uid), {
      uid,
      displayName,
      score: Math.max(0, Math.min(100000, Math.round(stats.score))),
      bestStreak: Math.max(0, Math.min(10000, Math.round(stats.bestStreak))),
      totalAnswered,
      correctCount,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchPracticeLeaderboard(): Promise<PracticeLeaderboardEntry[]> {
  try {
    const q = query(collection(db, 'practiceProgress'), orderBy('score', 'desc'), limit(15));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        uid: String(data.uid ?? d.id),
        displayName: String(data.displayName ?? 'Campus Member'),
        score: Number(data.score ?? 0),
        bestStreak: Number(data.bestStreak ?? 0),
        totalAnswered: Number(data.totalAnswered ?? 0),
        correctCount: Number(data.correctCount ?? 0),
      };
    });
  } catch {
    return [];
  }
}

/**
 * Verifies owner-scoped write/read/delete in /selftest/{uid} AND verifies
 * security rules block an unauthorized write to another user's selftest doc.
 */
export async function runFirestoreSelftest(uid: string): Promise<{
  crudOk: boolean;
  crudDetail: string;
  unauthBlocked: boolean;
  unauthDetail: string;
}> {
  const safeUid = sanitizeId(uid);
  const myRef = doc(db, 'selftest', safeUid);
  const marker = `probe-${Date.now()}`;

  let crudOk = false;
  let crudDetail = '';
  try {
    await setDoc(myRef, {
      ownerId: safeUid,
      marker,
      createdAt: serverTimestamp(),
    });
    const snap = await getDocFromServer(myRef);
    const readMarker = snap.exists() ? String(snap.data().marker ?? '') : '';
    await deleteDoc(myRef);
    if (readMarker === marker) {
      crudOk = true;
      crudDetail = 'Created, read back from server, and deleted test doc in selftest collection.';
    } else {
      crudDetail = `Read mismatch: expected "${marker}", got "${readMarker}".`;
    }
  } catch (err) {
    crudDetail = err instanceof Error ? err.message : 'CRUD test failed.';
  }

  let unauthBlocked = false;
  let unauthDetail = '';
  const fakeOtherRef = doc(db, 'selftest', `unauthorized_probe_${safeUid.slice(0, 8)}`);
  try {
    await setDoc(fakeOtherRef, {
      ownerId: `other_${safeUid.slice(0, 8)}`,
      marker: 'should-fail',
      createdAt: serverTimestamp(),
    });
    // Unexpected success — clean up immediately
    await deleteDoc(fakeOtherRef).catch(() => {});
    unauthBlocked = false;
    unauthDetail = 'WARNING: Unauthorized write to another user selftest doc was allowed!';
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    unauthBlocked = /permission|insufficient|denied/i.test(msg);
    unauthDetail = unauthBlocked
      ? 'Security rules properly blocked unauthorized write (permission-denied).'
      : `Write failed with unexpected error: ${msg}`;
  }

  return { crudOk, crudDetail, unauthBlocked, unauthDetail };
}

