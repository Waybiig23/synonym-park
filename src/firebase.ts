import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
  getDoc,
  setDoc,
  updateDoc,
  addDoc,
  deleteDoc,
  deleteField,
  getDocs,
  writeBatch,
  collection,
  query,
  where,
  limit,
  onSnapshot,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type {
  AvatarColor,
  AvatarIdentity,
  FeedbackCategory,
  PairedRecord,
  TestAttemptRecord,
  VisitorFeedback,
  WordOverride,
  WordOverrideAction,
} from './stats';

export const ADMIN_EMAIL = 'siwapon.4748@gmail.com';

export function isAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.trim().toLowerCase() === ADMIN_EMAIL);
}

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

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
  path: string | null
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
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const cred = await signInWithPopup(auth, provider);
    return cred.user;
  } catch (err: unknown) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'โดเมนนี้';
      throw new Error(
        `โดเมน "${host}" ยังไม่ได้รับอนุญาตให้ล็อกอินใน Firebase (auth/unauthorized-domain) กรุณาเพิ่มโดเมนนี้ใน Firebase Console > Authentication > Settings > Authorized domains`
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป Google Login กรุณากดอนุญาต Pop-ups แล้วลองใหม่อีกครั้ง');
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('ปิดหน้าต่างล็อกอินก่อนเสร็จสิ้น กรุณากดเข้าสู่ระบบใหม่อีกครั้ง');
    }
    const msg = err instanceof Error ? err.message : String(err || '');
    if (
      msg.includes('missing initial state') ||
      msg.includes('sessionStorage') ||
      code === 'auth/missing-initial-state'
    ) {
      throw new Error(
        'เบราว์เซอร์บล็อกหรือล้างข้อมูล sessionStorage ระหว่างล็อกอิน (มักเกิดเมื่อใช้โหมดไม่ระบุตัวตน, Safari ที่ปิดคุกกี้ข้ามเว็บ, เบราว์เซอร์ในแอป LINE/Facebook หรืออีเมล SSO) กรุณาเปิดผ่าน Chrome / Safari โหมดปกติและอนุญาตคุกกี้ชั่วคราวแล้วลองใหม่'
      );
    }
    throw err;
  }
}

export async function signOutAccount(): Promise<void> {
  await signOut(auth);
}

export function subscribeAuth(cb: (user: User | null) => void): Unsubscribe {
  return onAuthStateChanged(auth, cb);
}

export function sanitizeDisplayName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 60);
}

export function sanitizeSchoolName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 80);
}

export function sanitizeGroupName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, 40);
}

const VALID_IDENTITIES = new Set<AvatarIdentity>(['male', 'female', 'lgbtq']);
const VALID_COLORS = new Set<AvatarColor>([
  'navy_gold',
  'ruby_gold',
  'emerald_jade',
  'violet_silver',
  'lotus_pink',
  'rainbow_pride',
]);

export function sanitizeAvatarIdentity(raw?: string | null): AvatarIdentity {
  if (raw && VALID_IDENTITIES.has(raw as AvatarIdentity)) return raw as AvatarIdentity;
  return 'male';
}

export function sanitizeAvatarColor(raw?: string | null): AvatarColor {
  if (raw && VALID_COLORS.has(raw as AvatarColor)) return raw as AvatarColor;
  return 'navy_gold';
}

export function makeLearnerDocId(uid: string, displayName: string): string {
  const cleanUid = uid.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 64) || 'user';
  // Deterministic ASCII hash of Thai/Unicode displayName so document ID strictly satisfies ^[a-zA-Z0-9_\-]+$
  let hash = 2166136261;
  for (let i = 0; i < displayName.length; i++) {
    hash ^= displayName.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `${cleanUid}_${hex}`;
}

export interface UpsertLearnerInput {
  displayName: string;
  schoolName: string;
  groupName: string;
  avatarIdentity?: AvatarIdentity;
  avatarColor?: AvatarColor;
  exploredCount: number;
  sharedForAnalytics: boolean;
}

export interface LearnerFallbackProfile {
  displayName?: string;
  schoolName?: string;
  groupName?: string;
  avatarIdentity?: AvatarIdentity;
  avatarColor?: AvatarColor;
  sharedForAnalytics?: boolean;
  createIfMissing?: boolean;
}

const ALLOWED_LEARNER_DOC_KEYS = new Set([
  'uid',
  'displayName',
  'schoolName',
  'groupName',
  'avatarIdentity',
  'avatarColor',
  'preRaw',
  'preTotal',
  'preScore',
  'postRaw',
  'postTotal',
  'postScore',
  'exploredCount',
  'sharedForAnalytics',
  'createdAt',
  'updatedAt',
]);

function isValidFirestoreTimestamp(val: unknown): boolean {
  return Boolean(
    val &&
      typeof val === 'object' &&
      'toMillis' in val &&
      typeof (val as { toMillis?: unknown }).toMillis === 'function'
  );
}

function buildScoreGroupHeal(
  existingData: Record<string, unknown>,
  prefix: 'pre' | 'post'
): Record<string, unknown> {
  const rawKey = `${prefix}Raw`;
  const totalKey = `${prefix}Total`;
  const scoreKey = `${prefix}Score`;
  const hasAny =
    rawKey in existingData || totalKey in existingData || scoreKey in existingData;
  if (!hasAny) return {};

  const rawVal = existingData[rawKey];
  const totalVal = existingData[totalKey];
  const scoreVal = existingData[scoreKey];

  const isAlreadyValid =
    rawKey in existingData &&
    totalKey in existingData &&
    scoreKey in existingData &&
    typeof rawVal === 'number' &&
    Number.isFinite(rawVal) &&
    rawVal >= 0 &&
    typeof totalVal === 'number' &&
    (totalVal === 20 || totalVal === 100) &&
    rawVal <= totalVal &&
    typeof scoreVal === 'number' &&
    Number.isFinite(scoreVal) &&
    scoreVal >= 0 &&
    scoreVal <= 100;

  if (isAlreadyValid) return {};

  if (typeof scoreVal === 'number' && Number.isFinite(scoreVal)) {
    const pct = Math.max(0, Math.min(100, Math.round(scoreVal * 10) / 10));
    const total = totalVal === 100 ? 100 : 20;
    const raw =
      typeof rawVal === 'number' && Number.isFinite(rawVal) && rawVal >= 0 && rawVal <= total
        ? Math.round(rawVal)
        : Math.max(0, Math.min(total, Math.round((pct / 100) * total)));
    return {
      [rawKey]: raw,
      [totalKey]: total,
      [scoreKey]: pct,
    };
  }

  // Incomplete/corrupted score fields with no valid percentage -> strip cleanly
  const cleanup: Record<string, unknown> = {};
  if (rawKey in existingData) cleanup[rawKey] = deleteField();
  if (totalKey in existingData) cleanup[totalKey] = deleteField();
  if (scoreKey in existingData) cleanup[scoreKey] = deleteField();
  return cleanup;
}

function buildLearnerHealPatch(
  existingData: Record<string, unknown>,
  fallback?: LearnerFallbackProfile
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};

  for (const key of Object.keys(existingData)) {
    if (!ALLOWED_LEARNER_DOC_KEYS.has(key)) {
      patch[key] = deleteField();
    }
  }

  const curName =
    typeof existingData.displayName === 'string' ? sanitizeDisplayName(existingData.displayName) : '';
  if (!curName || existingData.displayName !== curName) {
    patch.displayName =
      curName || sanitizeDisplayName(fallback?.displayName || '') || 'ผู้สำรวจอักษร';
  }

  const curSchool =
    typeof existingData.schoolName === 'string' ? sanitizeSchoolName(existingData.schoolName) : '';
  if (!curSchool || existingData.schoolName !== curSchool) {
    patch.schoolName =
      curSchool || sanitizeSchoolName(fallback?.schoolName || '') || 'ไม่ระบุโรงเรียน';
  }

  if (typeof existingData.groupName !== 'string' || existingData.groupName.length > 40) {
    patch.groupName = sanitizeGroupName(
      typeof existingData.groupName === 'string'
        ? existingData.groupName
        : fallback?.groupName || ''
    );
  }

  if (
    'avatarIdentity' in existingData &&
    (typeof existingData.avatarIdentity !== 'string' ||
      !VALID_IDENTITIES.has(existingData.avatarIdentity as AvatarIdentity))
  ) {
    patch.avatarIdentity = sanitizeAvatarIdentity(fallback?.avatarIdentity);
  }

  if (
    'avatarColor' in existingData &&
    (typeof existingData.avatarColor !== 'string' ||
      !VALID_COLORS.has(existingData.avatarColor as AvatarColor))
  ) {
    patch.avatarColor = sanitizeAvatarColor(fallback?.avatarColor);
  }

  if (typeof existingData.sharedForAnalytics !== 'boolean') {
    patch.sharedForAnalytics =
      typeof fallback?.sharedForAnalytics === 'boolean' ? fallback.sharedForAnalytics : true;
  }

  if (!isValidFirestoreTimestamp(existingData.createdAt)) {
    patch.createdAt = serverTimestamp();
  }

  Object.assign(patch, buildScoreGroupHeal(existingData, 'pre'));
  Object.assign(patch, buildScoreGroupHeal(existingData, 'post'));

  return patch;
}

export async function upsertLearnerProfile(input: UpsertLearnerInput): Promise<string> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('กรุณาเข้าสู่ระบบด้วยอีเมล Google ที่ยืนยันตัวตนแล้วก่อนบันทึกข้อมูล');
  }

  const displayName = sanitizeDisplayName(input.displayName);
  if (!displayName) throw new Error('กรุณาระบุชื่อผู้เรียน');
  const schoolName = sanitizeSchoolName(input.schoolName);
  if (!schoolName) throw new Error('กรุณาระบุชื่อโรงเรียน');
  const groupName = sanitizeGroupName(input.groupName);
  const avatarIdentity = sanitizeAvatarIdentity(input.avatarIdentity);
  const avatarColor = sanitizeAvatarColor(input.avatarColor);
  const exploredCount = Math.max(0, Math.min(500, Math.round(input.exploredCount || 0)));
  const learnerId = makeLearnerDocId(user.uid, `${displayName}::${schoolName}`);
  const path = `learnerResults/${learnerId}`;
  const ref = doc(db, 'learnerResults', learnerId);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existingData = snap.data() as Record<string, unknown>;
      const healPatch = buildLearnerHealPatch(existingData, {
        displayName,
        schoolName,
        groupName,
        avatarIdentity,
        avatarColor,
        sharedForAnalytics: Boolean(input.sharedForAnalytics),
      });
      await updateDoc(ref, {
        ...healPatch,
        displayName,
        schoolName,
        groupName,
        avatarIdentity,
        avatarColor,
        exploredCount,
        sharedForAnalytics: Boolean(input.sharedForAnalytics),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        schoolName,
        groupName,
        avatarIdentity,
        avatarColor,
        exploredCount,
        sharedForAnalytics: Boolean(input.sharedForAnalytics),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return learnerId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface SaveQuizInput {
  learnerId?: string | null;
  displayName: string;
  schoolName: string;
  groupName: string;
  avatarIdentity?: AvatarIdentity;
  avatarColor?: AvatarColor;
  phase: 'pre' | 'post';
  modeSize: 20 | 100;
  score: number;
  total: number;
  percentage: number;
  exploredCount: number;
  sharedForAnalytics: boolean;
}

export async function saveQuizScoreToCloud(input: SaveQuizInput): Promise<{ learnerId: string }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('กรุณาเข้าสู่ระบบด้วยอีเมล Google ที่ยืนยันตัวตนแล้วก่อนบันทึกผลคะแนน');
  }

  const displayName = sanitizeDisplayName(input.displayName) || 'ผู้สำรวจอักษร';
  const schoolName = sanitizeSchoolName(input.schoolName) || 'ไม่ระบุโรงเรียน';
  const groupName = sanitizeGroupName(input.groupName);
  const avatarIdentity = sanitizeAvatarIdentity(input.avatarIdentity);
  const avatarColor = sanitizeAvatarColor(input.avatarColor);
  const exploredCount = Math.max(0, Math.min(500, Math.round(input.exploredCount || 0)));
  const modeSize: 20 | 100 = input.modeSize === 100 ? 100 : 20;
  const total = modeSize;
  const score = Math.max(0, Math.min(total, Math.round(input.score)));
  const percentage = Math.max(0, Math.min(100, Math.round((score / total) * 1000) / 10));

  const uidPrefix = `${user.uid.replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 64) || 'user'}_`;
  const learnerId =
    input.learnerId &&
    /^[a-zA-Z0-9_\-]+$/.test(input.learnerId) &&
    input.learnerId.startsWith(uidPrefix)
      ? input.learnerId
      : await upsertLearnerProfile({
          displayName,
          schoolName,
          groupName,
          avatarIdentity,
          avatarColor,
          exploredCount,
          sharedForAnalytics: input.sharedForAnalytics,
        });

  const learnerRef = doc(db, 'learnerResults', learnerId);
  const learnerPath = `learnerResults/${learnerId}`;
  try {
    const snap = await getDoc(learnerRef);
    const phaseFields =
      input.phase === 'pre'
        ? { preRaw: score, preTotal: total, preScore: percentage }
        : { postRaw: score, postTotal: total, postScore: percentage };

    if (snap.exists()) {
      const existingData = snap.data() as Record<string, unknown>;
      const healPatch = buildLearnerHealPatch(existingData, {
        displayName,
        schoolName,
        groupName,
        avatarIdentity,
        avatarColor,
        sharedForAnalytics: Boolean(input.sharedForAnalytics),
      });
      await updateDoc(learnerRef, {
        ...healPatch,
        displayName,
        schoolName,
        groupName,
        avatarIdentity,
        avatarColor,
        exploredCount,
        sharedForAnalytics: Boolean(input.sharedForAnalytics),
        ...phaseFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(learnerRef, {
        uid: user.uid,
        displayName,
        schoolName,
        groupName,
        avatarIdentity,
        avatarColor,
        exploredCount,
        sharedForAnalytics: Boolean(input.sharedForAnalytics),
        ...phaseFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, learnerPath);
  }

  const attemptsPath = 'testAttempts';
  try {
    await addDoc(collection(db, attemptsPath), {
      uid: user.uid,
      learnerId,
      displayName,
      schoolName,
      phase: input.phase,
      modeSize,
      score,
      total,
      percentage,
      exploredAtAttempt: exploredCount,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, attemptsPath);
  }

  return { learnerId };
}

export async function syncExploredCountToCloud(
  learnerId: string,
  exploredCount: number,
  fallback?: LearnerFallbackProfile
): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !learnerId || !/^[a-zA-Z0-9_\-]+$/.test(learnerId)) {
    return false;
  }
  const safeCount = Math.max(0, Math.min(500, Math.round(exploredCount || 0)));
  const path = `learnerResults/${learnerId}`;
  const ref = doc(db, 'learnerResults', learnerId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      const cleanName = sanitizeDisplayName(fallback?.displayName || '');
      const cleanSchool = sanitizeSchoolName(fallback?.schoolName || '');
      if (fallback?.createIfMissing && cleanName && cleanSchool) {
        await setDoc(ref, {
          uid: user.uid,
          displayName: cleanName,
          schoolName: cleanSchool,
          groupName: sanitizeGroupName(fallback.groupName || ''),
          avatarIdentity: sanitizeAvatarIdentity(fallback.avatarIdentity),
          avatarColor: sanitizeAvatarColor(fallback.avatarColor),
          exploredCount: safeCount,
          sharedForAnalytics:
            typeof fallback.sharedForAnalytics === 'boolean' ? fallback.sharedForAnalytics : true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return true;
      }
      return false;
    }

    const existingData = snap.data() as Record<string, unknown>;
    if (existingData.uid !== user.uid && !isAdminEmail(user.email)) {
      return false;
    }

    const healPatch = buildLearnerHealPatch(existingData, fallback);
    await updateDoc(ref, {
      ...healPatch,
      exploredCount: safeCount,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    const code = (error as { code?: string } | null)?.code;
    const msg = error instanceof Error ? error.message : String(error);
    if (code === 'not-found' || msg.includes('No document to update')) {
      return false;
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchSharedAnalyticsOnce(): Promise<PairedRecord[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return [];
  const path = 'learnerResults';
  const q = query(
    collection(db, path),
    where('sharedForAnalytics', '==', true),
    limit(200)
  );
  try {
    const snapshot = await getDocs(q);
    const rows = snapshot.docs.map((d) => mapLearnerDoc(d.id, d.data() as Record<string, unknown>));
    rows.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
    return rows;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeSharedAnalytics(
  onData: (records: PairedRecord[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'learnerResults';
  const q = query(
    collection(db, path),
    where('sharedForAnalytics', '==', true),
    limit(200)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => mapLearnerDoc(d.id, d.data() as Record<string, unknown>));
      rows.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export function subscribeMyLearners(
  uid: string,
  onData: (records: PairedRecord[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'learnerResults';
  const q = query(
    collection(db, path),
    where('uid', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => {
        const data = d.data();
        const ts = data.updatedAt && typeof data.updatedAt.toMillis === 'function' ? data.updatedAt.toMillis() : 0;
        return {
          ts,
          rec: {
            id: d.id,
            displayName: String(data.displayName || 'ไม่ระบุชื่อ'),
            schoolName: String(data.schoolName || ''),
            groupName: String(data.groupName || ''),
            avatarIdentity: sanitizeAvatarIdentity(data.avatarIdentity),
            avatarColor: sanitizeAvatarColor(data.avatarColor),
            preScore: typeof data.preScore === 'number' ? data.preScore : null,
            preRaw: typeof data.preRaw === 'number' ? data.preRaw : null,
            preTotal: typeof data.preTotal === 'number' ? data.preTotal : null,
            postScore: typeof data.postScore === 'number' ? data.postScore : null,
            postRaw: typeof data.postRaw === 'number' ? data.postRaw : null,
            postTotal: typeof data.postTotal === 'number' ? data.postTotal : null,
            exploredCount: typeof data.exploredCount === 'number' ? data.exploredCount : 0,
          } as PairedRecord,
        };
      });
      rows.sort((a, b) => b.ts - a.ts);
      onData(rows.map((r) => r.rec));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

function estimateBytes(obj: Record<string, unknown>): number {
  try {
    return new Blob([JSON.stringify(obj)]).size + 64;
  } catch {
    return 256;
  }
}

function fnv1aHex(str: string): string {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function mapLearnerDoc(id: string, data: Record<string, unknown>): PairedRecord {
  const updatedAtObj = data.updatedAt as { toMillis?: () => number } | undefined;
  const updatedAtMs =
    updatedAtObj && typeof updatedAtObj.toMillis === 'function' ? updatedAtObj.toMillis() : 0;
  return {
    id,
    uid: typeof data.uid === 'string' ? data.uid : undefined,
    displayName: String(data.displayName || 'ไม่ระบุชื่อ'),
    schoolName: String(data.schoolName || ''),
    groupName: String(data.groupName || ''),
    avatarIdentity: sanitizeAvatarIdentity(data.avatarIdentity as string | undefined),
    avatarColor: sanitizeAvatarColor(data.avatarColor as string | undefined),
    preScore: typeof data.preScore === 'number' ? data.preScore : null,
    preRaw: typeof data.preRaw === 'number' ? data.preRaw : null,
    preTotal: typeof data.preTotal === 'number' ? data.preTotal : null,
    postScore: typeof data.postScore === 'number' ? data.postScore : null,
    postRaw: typeof data.postRaw === 'number' ? data.postRaw : null,
    postTotal: typeof data.postTotal === 'number' ? data.postTotal : null,
    exploredCount: typeof data.exploredCount === 'number' ? data.exploredCount : 0,
    sharedForAnalytics: Boolean(data.sharedForAnalytics),
    updatedAtMs,
    approxBytes: estimateBytes(data),
  };
}

export async function fetchLearnerRecordOnce(learnerId: string): Promise<PairedRecord | null> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !learnerId || !/^[a-zA-Z0-9_\-]+$/.test(learnerId)) return null;
  const path = `learnerResults/${learnerId}`;
  try {
    const snap = await getDoc(doc(db, 'learnerResults', learnerId));
    if (!snap.exists()) return null;
    return mapLearnerDoc(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeWordOverrides(
  onData: (overrides: WordOverride[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'wordOverrides';
  const q = query(collection(db, path), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => {
        const data = d.data();
        const createdAtMs =
          data.createdAt && typeof data.createdAt.toMillis === 'function' ? data.createdAt.toMillis() : 0;
        const updatedAtMs =
          data.updatedAt && typeof data.updatedAt.toMillis === 'function' ? data.updatedAt.toMillis() : 0;
        const action: WordOverrideAction =
          data.action === 'edit' || data.action === 'delete' ? data.action : 'add';
        return {
          id: d.id,
          action,
          catId: String(data.catId || ''),
          targetWord: String(data.targetWord || ''),
          word: String(data.word || ''),
          reading: String(data.reading || ''),
          meaning: String(data.meaning || ''),
          example: String(data.example || ''),
          updatedByUid: String(data.updatedByUid || ''),
          createdAtMs,
          updatedAtMs,
          approxBytes: estimateBytes(data as Record<string, unknown>),
        } as WordOverride;
      });
      rows.sort((a, b) => a.createdAtMs - b.createdAtMs || a.id.localeCompare(b.id));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export interface SaveWordOverrideInput {
  id?: string;
  action: WordOverrideAction;
  catId: string;
  targetWord?: string;
  word?: string;
  reading?: string;
  meaning?: string;
  example?: string;
}

export async function saveWordOverride(input: SaveWordOverrideInput): Promise<string> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !isAdminEmail(user.email)) {
    throw new Error('สิทธิ์เฉพาะแอดมิน (siwapon.4748@gmail.com) เท่านั้น');
  }

  const catId = input.catId.trim().replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 64);
  if (!catId) throw new Error('รหัสหมวดหมู่คำศัพท์ไม่ถูกต้อง');

  const action: WordOverrideAction =
    input.action === 'edit' || input.action === 'delete' ? input.action : 'add';
  const targetWord = action === 'add' ? '' : (input.targetWord || '').trim().slice(0, 80);
  const word = action === 'delete' ? '' : (input.word || '').trim().slice(0, 80);
  const reading = action === 'delete' ? '' : (input.reading || '').trim().slice(0, 120);
  const meaning = action === 'delete' ? '' : (input.meaning || '').trim().slice(0, 240);
  const example = action === 'delete' ? '' : (input.example || '').trim().slice(0, 320);

  if (action === 'add' && (!word || !meaning)) {
    throw new Error('กรุณาระบุคำศัพท์และความหมายก่อนบันทึก');
  }
  if (action === 'edit' && (!targetWord || !word || !meaning)) {
    throw new Error('กรุณาระบุคำเดิม คำใหม่ และความหมายให้ครบถ้วน');
  }
  if (action === 'delete' && !targetWord) {
    throw new Error('ไม่พบคำศัพท์เดิมที่ต้องการลบ');
  }

  const safeCat = catId.slice(0, 32);
  const overrideId =
    input.id && /^[a-zA-Z0-9_\-]+$/.test(input.id)
      ? input.id.slice(0, 128)
      : action === 'add'
        ? `ov_add_${safeCat}_${Date.now().toString(36)}_${fnv1aHex(word)}`
        : `ov_${safeCat}_${fnv1aHex(targetWord)}`;

  const path = `wordOverrides/${overrideId}`;
  const ref = doc(db, 'wordOverrides', overrideId);

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        action,
        catId,
        targetWord,
        word,
        reading,
        meaning,
        example,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        action,
        catId,
        targetWord,
        word,
        reading,
        meaning,
        example,
        updatedByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return overrideId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteWordOverride(overrideId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !isAdminEmail(user.email)) {
    throw new Error('สิทธิ์เฉพาะแอดมินเท่านั้น');
  }
  if (!overrideId || !/^[a-zA-Z0-9_\-]+$/.test(overrideId)) {
    throw new Error('รหัสคำแก้ไขไม่ถูกต้อง');
  }
  const path = `wordOverrides/${overrideId}`;
  try {
    await deleteDoc(doc(db, 'wordOverrides', overrideId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeAdminAllLearners(
  onData: (records: PairedRecord[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'learnerResults';
  const q = query(collection(db, path), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => mapLearnerDoc(d.id, d.data() as Record<string, unknown>));
      rows.sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export function subscribeAdminAllAttempts(
  onData: (attempts: TestAttemptRecord[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'testAttempts';
  const q = query(collection(db, path), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const rows = snapshot.docs.map((d) => {
        const data = d.data();
        const createdAtMs =
          data.createdAt && typeof data.createdAt.toMillis === 'function' ? data.createdAt.toMillis() : 0;
        return {
          id: d.id,
          uid: String(data.uid || ''),
          learnerId: String(data.learnerId || ''),
          displayName: String(data.displayName || 'ไม่ระบุชื่อ'),
          schoolName: String(data.schoolName || ''),
          phase: data.phase === 'post' ? 'post' : 'pre',
          modeSize: data.modeSize === 100 ? 100 : 20,
          score: typeof data.score === 'number' ? data.score : 0,
          total: typeof data.total === 'number' ? data.total : 20,
          percentage: typeof data.percentage === 'number' ? data.percentage : 0,
          exploredAtAttempt: typeof data.exploredAtAttempt === 'number' ? data.exploredAtAttempt : 0,
          createdAtMs,
          approxBytes: estimateBytes(data as Record<string, unknown>),
        } as TestAttemptRecord;
      });
      rows.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(rows);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

async function commitBatchDeletes(refs: ReturnType<typeof doc>[]): Promise<void> {
  const CHUNK = 450;
  for (let i = 0; i < refs.length; i += CHUNK) {
    const slice = refs.slice(i, i + CHUNK);
    const batch = writeBatch(db);
    slice.forEach((r) => batch.delete(r));
    await batch.commit();
  }
}

export async function deleteLearnerAndAttempts(
  learnerId: string
): Promise<{ deletedAttempts: number }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !isAdminEmail(user.email)) {
    throw new Error('สิทธิ์เฉพาะแอดมินเท่านั้น');
  }
  if (!learnerId || !/^[a-zA-Z0-9_\-]+$/.test(learnerId)) {
    throw new Error('รหัสผู้เรียนไม่ถูกต้อง');
  }

  const path = `learnerResults/${learnerId}`;
  try {
    const attemptSnap = await getDocs(
      query(collection(db, 'testAttempts'), where('learnerId', '==', learnerId), limit(500))
    );
    const refs = attemptSnap.docs.map((d) => d.ref);
    refs.push(doc(db, 'learnerResults', learnerId));
    await commitBatchDeletes(refs);
    return { deletedAttempts: attemptSnap.docs.length };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchDeleteLearners(
  learnerIds: string[]
): Promise<{ deletedLearners: number; deletedAttempts: number }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !isAdminEmail(user.email)) {
    throw new Error('สิทธิ์เฉพาะแอดมินเท่านั้น');
  }
  const cleanIds = Array.from(
    new Set(learnerIds.filter((id) => Boolean(id) && /^[a-zA-Z0-9_\-]+$/.test(id)))
  );
  if (cleanIds.length === 0) return { deletedLearners: 0, deletedAttempts: 0 };

  try {
    const refs: ReturnType<typeof doc>[] = [];
    let deletedAttempts = 0;
    for (const lid of cleanIds) {
      const attemptSnap = await getDocs(
        query(collection(db, 'testAttempts'), where('learnerId', '==', lid), limit(500))
      );
      attemptSnap.docs.forEach((d) => {
        refs.push(d.ref);
        deletedAttempts++;
      });
      refs.push(doc(db, 'learnerResults', lid));
    }
    await commitBatchDeletes(refs);
    return { deletedLearners: cleanIds.length, deletedAttempts };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'learnerResults');
  }
}

export async function deleteTestAttempt(attemptId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !isAdminEmail(user.email)) {
    throw new Error('สิทธิ์เฉพาะแอดมินเท่านั้น');
  }
  if (!attemptId || !/^[a-zA-Z0-9_\-]+$/.test(attemptId)) {
    throw new Error('รหัสประวัติการสอบไม่ถูกต้อง');
  }
  const path = `testAttempts/${attemptId}`;
  try {
    await deleteDoc(doc(db, 'testAttempts', attemptId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function batchDeleteAttempts(attemptIds: string[]): Promise<number> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !isAdminEmail(user.email)) {
    throw new Error('สิทธิ์เฉพาะแอดมินเท่านั้น');
  }
  const cleanIds = Array.from(
    new Set(attemptIds.filter((id) => Boolean(id) && /^[a-zA-Z0-9_\-]+$/.test(id)))
  );
  if (cleanIds.length === 0) return 0;

  try {
    const refs = cleanIds.map((id) => doc(db, 'testAttempts', id));
    await commitBatchDeletes(refs);
    return cleanIds.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'testAttempts');
  }
}

export function sanitizeFeedbackMessage(raw: string): string {
  return String(raw || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 500);
}

export async function submitVisitorFeedback(input: {
  displayName: string;
  schoolName: string;
  category: FeedbackCategory;
  rating: number;
  message: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('กรุณาเข้าสู่ระบบด้วยอีเมล Google ที่ยืนยันแล้วก่อนส่งคำแนะนำ');
  }
  const displayName = sanitizeDisplayName(input.displayName) || 'ผู้เยี่ยมชม';
  const schoolName = sanitizeSchoolName(input.schoolName);
  const category: FeedbackCategory =
    input.category === 'praise' || input.category === 'vocabulary' ? input.category : 'suggestion';
  const rating = Math.max(1, Math.min(5, Math.round(Number(input.rating) || 5)));
  const message = sanitizeFeedbackMessage(input.message);
  if (!message) {
    throw new Error('กรุณาพิมพ์ข้อความคำแนะนำหรือความประทับใจก่อนส่ง');
  }

  const path = 'visitorFeedback';
  try {
    const docRef = await addDoc(collection(db, path), {
      uid: user.uid,
      displayName,
      schoolName,
      category,
      rating,
      message,
      createdAt: serverTimestamp(),
    });
    return docRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeVisitorFeedback(
  onData: (items: VisitorFeedback[]) => void,
  onError: (err: unknown) => void
): Unsubscribe {
  const path = 'visitorFeedback';
  const q = query(collection(db, path), limit(150));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => {
        const data = d.data();
        const createdAtMs =
          data.createdAt && typeof data.createdAt.toMillis === 'function' ? data.createdAt.toMillis() : 0;
        const cat: FeedbackCategory =
          data.category === 'praise' || data.category === 'vocabulary' ? data.category : 'suggestion';
        return {
          id: d.id,
          uid: String(data.uid || ''),
          displayName: String(data.displayName || 'ผู้เยี่ยมชม'),
          schoolName: String(data.schoolName || ''),
          category: cat,
          rating: typeof data.rating === 'number' ? Math.max(1, Math.min(5, Math.round(data.rating))) : 5,
          message: String(data.message || ''),
          createdAtMs,
        } as VisitorFeedback;
      });
      items.sort((a, b) => b.createdAtMs - a.createdAtMs);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function deleteVisitorFeedback(feedbackId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('กรุณาเข้าสู่ระบบด้วยอีเมล Google ก่อนลบข้อความ');
  }
  if (!feedbackId || !/^[a-zA-Z0-9_\-]+$/.test(feedbackId)) {
    throw new Error('รหัสข้อความไม่ถูกต้อง');
  }
  const path = `visitorFeedback/${feedbackId}`;
  try {
    await deleteDoc(doc(db, 'visitorFeedback', feedbackId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}


