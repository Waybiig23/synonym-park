import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import welcomeBannerImg from './assets/images/welcome_synonym_sanctuary_1796136795100.jpg';
import {
  ADMIN_EMAIL,
  isAdminEmail,
  testConnection,
  subscribeAuth,
  signInWithGoogle,
  signOutAccount,
  upsertLearnerProfile,
  fetchLearnerRecordOnce,
  saveQuizScoreToCloud,
  syncExploredCountToCloud,
  fetchSharedAnalyticsOnce,
  subscribeMyLearners,
  subscribeWordOverrides,
  submitVisitorFeedback,
  subscribeVisitorFeedback,
  deleteVisitorFeedback,
  makeLearnerDocId,
  sanitizeDisplayName,
  sanitizeSchoolName,
  sanitizeGroupName,
  sanitizeAvatarIdentity,
  sanitizeAvatarColor,
} from './firebase';
import {
  computePairedSignificance,
  AVATAR_IDENTITIES,
  AVATAR_COLORS,
  type AvatarIdentity,
  type AvatarColor,
  type CatalogCategory,
  type FeedbackCategory,
  type PairedRecord,
  type VisitorFeedback,
  type WordOverride,
} from './stats';
import AdminPortalModal from './AdminPortalModal';
import { ParkEmblemLogo } from './ParkEmblemLogo';

export interface CloudSavePayload {
  phase: 'pre' | 'post';
  modeSize: 20 | 100;
  score: number;
  total: number;
  percentage: number;
  exploredCount: number;
}

export interface CloudBridge {
  getLearner: () => {
    displayName: string;
    schoolName: string;
    groupName: string;
    avatarIdentity: AvatarIdentity;
    avatarColor: AvatarColor;
    learnerId: string | null;
    isSignedIn: boolean;
    email: string;
    isAdmin: boolean;
  };
  isAdmin: () => boolean;
  getWordOverrides: () => WordOverride[];
  getProgressStatus: () => {
    hasCompletedPre: boolean;
    hasCompletedPost: boolean;
    exploredCount: number;
  };
  openEntryModal: () => void;
  openAnalyticsModal: (initialTab?: 'roster' | 'analytics') => void;
  openCertificateModal: () => void;
  openWelcomeModal: () => void;
  openFeedbackModal: () => void;
  openAdminModal: () => void;
  saveQuizResult: (payload: CloudSavePayload) => Promise<{ savedToCloud: boolean; message: string }>;
  syncExplored: (count: number) => void;
}

declare global {
  interface Window {
    SynonymGardenCloud?: CloudBridge;
    SynonymGardenWorld?: {
      openQuiz: (phase?: 'pre' | 'post', mandatory?: boolean) => void;
      getPostTestGateState?: () => {
        unlocked: boolean;
        hasPre: boolean;
        exploredCount: number;
        minRequired: number;
      };
    };
    __SYNONYM_EXPLORED_COUNT__?: () => number;
    __SYNONYM_TOTAL_DISCOVERABLES__?: () => number;
    __SYNONYM_DAILY_QUEST_STATUS__?: () => { completed: number; total: number };
    __SYNONYM_GET_CATALOG__?: () => CatalogCategory[];
  }
}

const LEARNER_LOCAL_KEY = 'thai_synonym_learner_v2';
const WELCOME_OPT_OUT_KEY = 'thai_synonym_welcome_optout_v1';

interface LocalLearnerState {
  displayName: string;
  schoolName: string;
  groupName: string;
  avatarIdentity: AvatarIdentity;
  avatarColor: AvatarColor;
  learnerId: string | null;
  sharedForAnalytics: boolean;
  localPre?: { score: number; total: number; pct: number } | null;
  localPost?: { score: number; total: number; pct: number } | null;
}

function loadLocalState(): LocalLearnerState {
  try {
    const raw = localStorage.getItem(LEARNER_LOCAL_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        displayName: String(parsed.displayName || ''),
        schoolName: String(parsed.schoolName || ''),
        groupName: String(parsed.groupName || ''),
        avatarIdentity: sanitizeAvatarIdentity(parsed.avatarIdentity),
        avatarColor: sanitizeAvatarColor(parsed.avatarColor),
        learnerId: typeof parsed.learnerId === 'string' ? parsed.learnerId : null,
        sharedForAnalytics: parsed.sharedForAnalytics !== false,
        localPre: parsed.localPre || null,
        localPost: parsed.localPost || null,
      };
    }
  } catch {
    // ignore localStorage restrictions
  }
  return {
    displayName: '',
    schoolName: '',
    groupName: '',
    avatarIdentity: 'male',
    avatarColor: 'navy_gold',
    learnerId: null,
    sharedForAnalytics: true,
    localPre: null,
    localPost: null,
  };
}

function persistLocalState(next: LocalLearnerState) {
  try {
    localStorage.setItem(LEARNER_LOCAL_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

function AvatarPreviewSvg({
  identity,
  colorId,
}: {
  identity: AvatarIdentity;
  colorId: AvatarColor;
}) {
  const palette = AVATAR_COLORS.find((c) => c.id === colorId) || AVATAR_COLORS[0];
  const isRainbow = colorId === 'rainbow_pride';
  return (
    <svg viewBox="0 0 88 96" className="w-16 h-[70px] shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id="avatarRainbowSbai" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F43F5E" />
          <stop offset="25%" stopColor="#F59E0B" />
          <stop offset="50%" stopColor="#10B981" />
          <stop offset="75%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#A855F7" />
        </linearGradient>
        <linearGradient id="avatarRobeGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={palette.robeTop} />
          <stop offset="100%" stopColor={palette.robeBot} />
        </linearGradient>
      </defs>
      {/* Subtle Aura */}
      <ellipse cx="44" cy="86" rx="22" ry="5" fill="rgba(15,23,42,0.12)" />
      {/* Flowing Back Hair for Female / LGBTQ */}
      {identity === 'female' && (
        <path d="M29 28 Q21 44 25 60 Q33 58 35 44 Z" fill="#1E293B" />
      )}
      {identity === 'lgbtq' && (
        <>
          <circle cx="29" cy="18" r="6" fill="#1E293B" />
          <circle cx="59" cy="18" r="5" fill="#1E293B" />
        </>
      )}
      {/* Lower Garment */}
      {identity === 'female' ? (
        <>
          <path d="M32 58 L28 83 Q44 86 60 83 L56 58 Z" fill={palette.robeBot} />
          <path
            d="M28.5 79 Q44 82 59.5 79"
            stroke={isRainbow ? 'url(#avatarRainbowSbai)' : palette.sbai}
            strokeWidth="3"
            fill="none"
          />
        </>
      ) : (
        <>
          <line x1="39" y1="70" x2="38" y2="83" stroke="#E5AF88" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="49" y1="70" x2="50" y2="83" stroke="#FAD4B4" strokeWidth="4.5" strokeLinecap="round" />
          <path d="M31 58 L30 74 L42 73 L46 73 L58 74 L57 58 Z" fill={palette.pants} />
        </>
      )}
      {/* Torso */}
      <path d="M31 38 Q44 34 57 38 L55 59 L33 59 Z" fill="url(#avatarRobeGrad)" />
      {/* Sbai Sash */}
      <path
        d="M34 38 L54 57"
        stroke={isRainbow ? 'url(#avatarRainbowSbai)' : palette.sbai}
        strokeWidth="6"
        strokeLinecap="round"
      />
      <path
        d="M35 37 L55 56"
        stroke={palette.sbaiEdge}
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      {/* Gold Belt & Collar */}
      <path d="M37 36 Q44 41 51 36" stroke="#FACC15" strokeWidth="2.4" fill="none" />
      <rect x="33" y="56" width="22" height="3.2" rx="1" fill="#FACC15" />
      {/* Neck & Face */}
      <rect x="40" y="31" width="8" height="7" fill="#E5AF88" />
      <circle cx="44" cy="23" r="12" fill="#FAD4B4" />
      {/* Rosy cheeks & Smile */}
      <circle cx="38" cy="25" r="2.2" fill="rgba(244,114,182,0.35)" />
      <circle cx="50" cy="25" r="2.2" fill="rgba(244,114,182,0.35)" />
      <circle cx="40" cy="21.5" r="1.5" fill="#1E293B" />
      <circle cx="48" cy="21.5" r="1.5" fill="#1E293B" />
      <path d="M41 26.5 Q44 29 47 26.5" stroke="#9A3412" strokeWidth="1.4" fill="none" strokeLinecap="round" />
      {/* Hair Top & Ornaments */}
      <path d="M32 21 Q34 9 44 9 Q54 9 56 21 Q48 16 32 21 Z" fill="#1E293B" />
      {identity === 'female' && (
        <>
          <circle cx="39" cy="9" r="5" fill="#1E293B" />
          <line x1="32" y1="8" x2="46" y2="11" stroke="#FACC15" strokeWidth="2" strokeLinecap="round" />
          <circle cx="32" cy="8" r="2.3" fill="#F43F5E" />
        </>
      )}
      {identity === 'lgbtq' && (
        <>
          <path d="M44 5 L45.3 8.2 L48.8 8.4 L46 10.6 L47 14 L44 12 L41 14 L42 10.6 L39.2 8.4 L42.7 8.2 Z" fill="#FACC15" stroke="#D97706" strokeWidth="0.6" />
          <circle cx="29" cy="14" r="2" fill="#EC4899" />
          <circle cx="59" cy="14" r="2" fill="#38BDF8" />
        </>
      )}
    </svg>
  );
}

export default function App() {
  const initial = useMemo(() => loadLocalState(), []);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);

  const [displayName, setDisplayName] = useState(initial.displayName);
  const [schoolName, setSchoolName] = useState(initial.schoolName);
  const [groupName, setGroupName] = useState(initial.groupName);
  const [avatarIdentity, setAvatarIdentity] = useState<AvatarIdentity>(initial.avatarIdentity);
  const [avatarColor, setAvatarColor] = useState<AvatarColor>(initial.avatarColor);
  const [learnerId, setLearnerId] = useState<string | null>(initial.learnerId);
  const [sharedForAnalytics, setSharedForAnalytics] = useState(initial.sharedForAnalytics);
  const [localPre, setLocalPre] = useState(initial.localPre || null);
  const [localPost, setLocalPost] = useState(initial.localPost || null);

  const [draftName, setDraftName] = useState(initial.displayName);
  const [draftSchool, setDraftSchool] = useState(initial.schoolName);
  const [draftGroup, setDraftGroup] = useState(initial.groupName);
  const [draftAvatarIdentity, setDraftAvatarIdentity] = useState<AvatarIdentity>(initial.avatarIdentity);
  const [draftAvatarColor, setDraftAvatarColor] = useState<AvatarColor>(initial.avatarColor);
  const [draftShared, setDraftShared] = useState(initial.sharedForAnalytics);

  const [showEntryModal, setShowEntryModal] = useState(true);
  const [showWelcomeModal, setShowWelcomeModal] = useState<boolean>(() => {
    try {
      return localStorage.getItem(WELCOME_OPT_OUT_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [welcomeOptOut, setWelcomeOptOut] = useState<boolean>(() => {
    try {
      return localStorage.getItem(WELCOME_OPT_OUT_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showFeedbackModal, setShowFeedbackModal] = useState(false);
  const [feedbackItems, setFeedbackItems] = useState<VisitorFeedback[]>([]);
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [feedbackError, setFeedbackError] = useState('');
  const [fbCategory, setFbCategory] = useState<FeedbackCategory>('praise');
  const [fbRating, setFbRating] = useState<number>(5);
  const [fbMessage, setFbMessage] = useState('');
  const [fbSubmitting, setFbSubmitting] = useState(false);
  const [fbSubmitNotice, setFbSubmitNotice] = useState('');

  const [showAnalyticsModal, setShowAnalyticsModal] = useState(false);
  const [analyticsTab, setAnalyticsTab] = useState<'roster' | 'analytics'>('roster');
  const [showCertificateModal, setShowCertificateModal] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [rosterCollapsed, setRosterCollapsed] = useState(false);
  const [schoolFilter, setSchoolFilter] = useState('ALL');
  const [rosterSort, setRosterSort] = useState<'score' | 'gain' | 'explored' | 'recent'>('score');
  const [entryError, setEntryError] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [liveExploredCount, setLiveExploredCount] = useState<number>(() =>
    window.__SYNONYM_EXPLORED_COUNT__ ? window.__SYNONYM_EXPLORED_COUNT__() : 0
  );
  const [sharedRecords, setSharedRecords] = useState<PairedRecord[]>([]);
  const [myRecords, setMyRecords] = useState<PairedRecord[]>([]);
  const [wordOverrides, setWordOverrides] = useState<WordOverride[]>([]);
  const wordOverridesRef = useRef<WordOverride[]>([]);
  const [catalogVersion, setCatalogVersion] = useState(0);
  const catalogStats = useMemo(() => {
    void catalogVersion;
    const fn = window.__SYNONYM_GET_CATALOG__;
    if (typeof fn !== 'function') return { cats: 161, words: 1925 };
    const cats = fn();
    if (!cats || !cats.length) return { cats: 161, words: 1925 };
    return {
      cats: cats.length,
      words: cats.reduce((sum, c) => sum + (c.wordsObj?.length || 0), 0),
    };
  }, [catalogVersion]);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState('');
  const [lastRosterFetchedAt, setLastRosterFetchedAt] = useState<number | null>(null);
  const [rosterCooldownSec, setRosterCooldownSec] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const certCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const sigImgRef = useRef<HTMLImageElement | null>(null);
  const [sigImgReady, setSigImgReady] = useState(false);
  const [sigImgFailed, setSigImgFailed] = useState(false);

  const lastSyncedCountRef = useRef<number>(-1);
  const pendingExploredCountRef = useRef<number | null>(null);
  const syncExploredTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRosterFetchedAtRef = useRef<number>(0);
  const rosterInFlightRef = useRef<boolean>(false);
  const autoPromptedPreKeyRef = useRef<string | null>(null);
  const stateRef = useRef({
    user,
    displayName,
    schoolName,
    groupName,
    avatarIdentity,
    avatarColor,
    learnerId,
    sharedForAnalytics,
    localPre,
    localPost,
  });
  stateRef.current = {
    user,
    displayName,
    schoolName,
    groupName,
    avatarIdentity,
    avatarColor,
    learnerId,
    sharedForAnalytics,
    localPre,
    localPost,
  };

  const hasVerifiedAuth = Boolean(user && user.emailVerified);
  const isAdmin = Boolean(hasVerifiedAuth && isAdminEmail(user?.email));
  const hasCompleteProfile = Boolean(displayName.trim() && schoolName.trim());
  const isGateLocked = !authReady || !hasVerifiedAuth || !hasCompleteProfile;

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      sigImgRef.current = img;
      setSigImgReady(true);
    };
    img.src = `${import.meta.env.BASE_URL}assets/aistudio/_________________73ab7c3d.png`;
  }, []);

  useEffect(() => {
    persistLocalState({
      displayName,
      schoolName,
      groupName,
      avatarIdentity,
      avatarColor,
      learnerId,
      sharedForAnalytics,
      localPre,
      localPost,
    });
    window.dispatchEvent(
      new CustomEvent('synonym-learner-updated', {
        detail: {
          displayName,
          schoolName,
          groupName,
          avatarIdentity,
          avatarColor,
          learnerId,
          isSignedIn: Boolean(user && user.emailVerified),
          email: user?.email || '',
        },
      })
    );
  }, [displayName, schoolName, groupName, avatarIdentity, avatarColor, learnerId, sharedForAnalytics, localPre, localPost, user]);

  useEffect(() => {
    void testConnection();
    const unsub = subscribeAuth((nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser?.displayName) {
        setDraftName((prev) => (prev.trim() ? prev : sanitizeDisplayName(nextUser.displayName || '')));
      }
      if (!nextUser || !nextUser.emailVerified) {
        setShowEntryModal(true);
      } else if (
        stateRef.current.displayName.trim() &&
        stateRef.current.schoolName.trim()
      ) {
        setShowEntryModal(false);
      }
    });
    return () => unsub();
  }, []);

  async function flushExploredSync(
    explicitCount?: number,
    options?: { createIfMissing?: boolean }
  ): Promise<void> {
    if (syncExploredTimerRef.current) {
      clearTimeout(syncExploredTimerRef.current);
      syncExploredTimerRef.current = null;
    }
    const target =
      typeof explicitCount === 'number' ? explicitCount : pendingExploredCountRef.current;
    if (target === null || target === undefined) return;
    pendingExploredCountRef.current = null;

    const cur = stateRef.current;
    if (!cur.user || !cur.user.emailVerified || !cur.learnerId) return;
    if (lastSyncedCountRef.current === -1 && target === 0 && !options?.createIfMissing) {
      lastSyncedCountRef.current = 0;
      return;
    }
    if (lastSyncedCountRef.current === target) return;
    try {
      const synced = await syncExploredCountToCloud(cur.learnerId, target, {
        displayName: cur.displayName,
        schoolName: cur.schoolName,
        groupName: cur.groupName,
        avatarIdentity: cur.avatarIdentity,
        avatarColor: cur.avatarColor,
        sharedForAnalytics: cur.sharedForAnalytics,
        createIfMissing: Boolean(options?.createIfMissing),
      });
      if (synced) {
        lastSyncedCountRef.current = target;
      }
    } catch {
      // non-blocking background sync
    }
  }

  async function refreshSharedAnalytics(options?: { force?: boolean; manual?: boolean }) {
    const activeUser = stateRef.current.user;
    if (!activeUser || !activeUser.emailVerified) return;
    if (rosterInFlightRef.current) return;

    const now = Date.now();
    const ageMs = now - lastRosterFetchedAtRef.current;
    if (options?.manual && ageMs < 10000) {
      setRosterCooldownSec(Math.max(1, Math.ceil((10000 - ageMs) / 1000)));
      return;
    }
    if (!options?.force && !options?.manual && lastRosterFetchedAtRef.current > 0 && ageMs < 30000) {
      return;
    }

    rosterInFlightRef.current = true;
    setAnalyticsLoading(true);
    setAnalyticsError('');
    try {
      const liveCount = window.__SYNONYM_EXPLORED_COUNT__ ? window.__SYNONYM_EXPLORED_COUNT__() : undefined;
      await flushExploredSync(liveCount);
      const rows = await fetchSharedAnalyticsOnce();
      const fetchedAt = Date.now();
      lastRosterFetchedAtRef.current = fetchedAt;
      setLastRosterFetchedAt(fetchedAt);
      setSharedRecords(rows);
      if (options?.manual) {
        setRosterCooldownSec(10);
      }
    } catch (err) {
      setAnalyticsError(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลสถิติได้');
    } finally {
      rosterInFlightRef.current = false;
      setAnalyticsLoading(false);
    }
  }

  useEffect(() => {
    if (rosterCooldownSec <= 0) return;
    const t = setTimeout(() => {
      setRosterCooldownSec((s) => Math.max(0, s - 1));
    }, 1000);
    return () => clearTimeout(t);
  }, [rosterCooldownSec]);

  useEffect(() => {
    const onExploredChanged = (ev: Event) => {
      const ce = ev as CustomEvent<{ count?: number }>;
      const nextCount =
        typeof ce.detail?.count === 'number'
          ? ce.detail.count
          : window.__SYNONYM_EXPLORED_COUNT__
            ? window.__SYNONYM_EXPLORED_COUNT__()
            : 0;
      setLiveExploredCount(nextCount);
    };
    window.addEventListener('synonym-explored-changed', onExploredChanged);
    return () => window.removeEventListener('synonym-explored-changed', onExploredChanged);
  }, []);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') {
        void flushExploredSync();
      }
    };
    const onPageHide = () => {
      void flushExploredSync();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      if (syncExploredTimerRef.current) {
        clearTimeout(syncExploredTimerRef.current);
        syncExploredTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setSharedRecords([]);
      setMyRecords([]);
      lastRosterFetchedAtRef.current = 0;
      setLastRosterFetchedAt(null);
      setRosterCooldownSec(0);
      return;
    }
    void refreshSharedAnalytics({ force: true });
    const unsubMine = subscribeMyLearners(
      user.uid,
      (rows) => {
        setMyRecords(rows);
      },
      (err) => {
        setAnalyticsError((prev) => prev || (err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูลผู้เรียนได้'));
      }
    );
    return () => {
      unsubMine();
    };
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      wordOverridesRef.current = [];
      setWordOverrides([]);
      window.dispatchEvent(new CustomEvent('synonym-words-updated', { detail: [] }));
      return;
    }
    const unsubOverrides = subscribeWordOverrides(
      (rows) => {
        wordOverridesRef.current = rows;
        setWordOverrides(rows);
        setCatalogVersion((v) => v + 1);
        window.dispatchEvent(new CustomEvent('synonym-words-updated', { detail: rows }));
      },
      () => {
        // fallback cleanly to base catalog if offline
      }
    );
    return () => {
      unsubOverrides();
    };
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) {
      setFeedbackItems([]);
      setFeedbackError('');
      setFeedbackLoading(false);
      return;
    }
    setFeedbackLoading(true);
    const unsubFb = subscribeVisitorFeedback(
      (items) => {
        setFeedbackItems(items);
        setFeedbackError('');
        setFeedbackLoading(false);
      },
      (err) => {
        setFeedbackError(err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อความคำแนะนำได้');
        setFeedbackLoading(false);
      }
    );
    return () => unsubFb();
  }, [authReady, user]);

  useEffect(() => {
    const onWorldCatalogChanged = () => setCatalogVersion((v) => v + 1);
    window.addEventListener('synonym-catalog-ready', onWorldCatalogChanged);
    return () => window.removeEventListener('synonym-catalog-ready', onWorldCatalogChanged);
  }, []);

  // Automatically enforce mandatory Pre-Test on returning-session auto-login if user has no Pre-Test yet
  useEffect(() => {
    if (isGateLocked || showEntryModal || showWelcomeModal || !user) return;
    const effectiveId =
      learnerId ||
      (displayName.trim() && schoolName.trim()
        ? makeLearnerDocId(user.uid, `${displayName}::${schoolName}`)
        : '');
    if (!effectiveId) return;
    if (!learnerId) setLearnerId(effectiveId);
    if (autoPromptedPreKeyRef.current === effectiveId) return;
    autoPromptedPreKeyRef.current = effectiveId;

    let cancelled = false;
    void (async () => {
      const cloudRec = await fetchLearnerRecordOnce(effectiveId).catch(() => null);
      if (cancelled) return;
      const localExplored = window.__SYNONYM_EXPLORED_COUNT__ ? window.__SYNONYM_EXPLORED_COUNT__() : 0;
      const cloudExplored = cloudRec?.exploredCount ?? 0;
      const bestExplored = Math.max(localExplored, cloudExplored);
      setLiveExploredCount(bestExplored);
      lastSyncedCountRef.current = bestExplored;
      if (cloudRec && localExplored > cloudExplored) {
        const cur = stateRef.current;
        await syncExploredCountToCloud(effectiveId, localExplored, {
          displayName: cur.displayName,
          schoolName: cur.schoolName,
          groupName: cur.groupName,
          avatarIdentity: cur.avatarIdentity,
          avatarColor: cur.avatarColor,
          sharedForAnalytics: cur.sharedForAnalytics,
        }).catch(() => {});
      }

      if (cloudRec && typeof cloudRec.preScore === 'number') {
        setLocalPre({
          score: cloudRec.preRaw ?? Math.round((cloudRec.preScore / 100) * (cloudRec.preTotal || 20)),
          total: cloudRec.preTotal || 20,
          pct: cloudRec.preScore,
        });
        if (typeof cloudRec.postScore === 'number') {
          setLocalPost({
            score: cloudRec.postRaw ?? Math.round((cloudRec.postScore / 100) * (cloudRec.postTotal || 20)),
            total: cloudRec.postTotal || 20,
            pct: cloudRec.postScore,
          });
        }
        return;
      }
      if (!stateRef.current.localPre) {
        setTimeout(() => {
          if (!cancelled) {
            window.SynonymGardenWorld?.openQuiz('pre', true);
          }
        }, 250);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isGateLocked, showEntryModal, showWelcomeModal, user, learnerId, displayName, schoolName]);

  useEffect(() => {
    window.SynonymGardenCloud = {
      getLearner: () => ({
        displayName: stateRef.current.displayName,
        schoolName: stateRef.current.schoolName,
        groupName: stateRef.current.groupName,
        avatarIdentity: stateRef.current.avatarIdentity,
        avatarColor: stateRef.current.avatarColor,
        learnerId: stateRef.current.learnerId,
        isSignedIn: Boolean(stateRef.current.user && stateRef.current.user.emailVerified),
        email: stateRef.current.user?.email || '',
        isAdmin: Boolean(
          stateRef.current.user &&
            stateRef.current.user.emailVerified &&
            isAdminEmail(stateRef.current.user.email)
        ),
      }),
      isAdmin: () =>
        Boolean(
          stateRef.current.user &&
            stateRef.current.user.emailVerified &&
            isAdminEmail(stateRef.current.user.email)
        ),
      getWordOverrides: () => wordOverridesRef.current,
      getProgressStatus: () => {
        const cur = stateRef.current;
        const exploredCount = window.__SYNONYM_EXPLORED_COUNT__
          ? window.__SYNONYM_EXPLORED_COUNT__()
          : 0;
        const myCur = myRecords.find((r) => r.id === cur.learnerId);
        const hasCompletedPre = Boolean(
          cur.localPre !== null || (myCur && typeof myCur.preScore === 'number')
        );
        const hasCompletedPost = Boolean(
          cur.localPost !== null || (myCur && typeof myCur.postScore === 'number')
        );
        return {
          hasCompletedPre,
          hasCompletedPost,
          exploredCount: Math.max(exploredCount, myCur?.exploredCount ?? 0),
        };
      },
      openEntryModal: () => {
        setDraftName(stateRef.current.displayName || sanitizeDisplayName(stateRef.current.user?.displayName || ''));
        setDraftSchool(stateRef.current.schoolName);
        setDraftGroup(stateRef.current.groupName);
        setDraftAvatarIdentity(stateRef.current.avatarIdentity);
        setDraftAvatarColor(stateRef.current.avatarColor);
        setDraftShared(stateRef.current.sharedForAnalytics);
        setEntryError('');
        setShowEntryModal(true);
      },
      openAnalyticsModal: (initialTab?: 'roster' | 'analytics') => {
        if (initialTab === 'roster' || initialTab === 'analytics') {
          setAnalyticsTab(initialTab);
        }
        setShowAnalyticsModal(true);
        void refreshSharedAnalytics({ force: true });
      },
      openCertificateModal: () => {
        setShowCertificateModal(true);
      },
      openWelcomeModal: () => {
        setShowWelcomeModal(true);
      },
      openFeedbackModal: () => {
        setFbSubmitNotice('');
        setShowFeedbackModal(true);
      },
      openAdminModal: () => {
        if (
          stateRef.current.user &&
          stateRef.current.user.emailVerified &&
          isAdminEmail(stateRef.current.user.email)
        ) {
          setShowAdminModal(true);
        }
      },
      saveQuizResult: async (payload: CloudSavePayload) => {
        const cur = stateRef.current;
        if (payload.phase === 'pre') {
          setLocalPre({ score: payload.score, total: payload.total, pct: payload.percentage });
        } else {
          setLocalPost({ score: payload.score, total: payload.total, pct: payload.percentage });
        }

        if (!cur.user || !cur.user.emailVerified) {
          setShowEntryModal(true);
          return {
            savedToCloud: false,
            message: 'กรุณาเข้าสู่ระบบด้วยอีเมล Google ก่อนบันทึกผลคะแนนลง Firebase',
          };
        }

        if (syncExploredTimerRef.current) {
          clearTimeout(syncExploredTimerRef.current);
          syncExploredTimerRef.current = null;
        }
        pendingExploredCountRef.current = null;
        lastSyncedCountRef.current = payload.exploredCount;
        setLiveExploredCount(payload.exploredCount);

        const safeName = sanitizeDisplayName(cur.displayName) || sanitizeDisplayName(cur.user.displayName || '') || 'ผู้สำรวจอักษร';
        const safeSchool = sanitizeSchoolName(cur.schoolName) || 'ไม่ระบุโรงเรียน';
        const res = await saveQuizScoreToCloud({
          learnerId: cur.learnerId,
          displayName: safeName,
          schoolName: safeSchool,
          groupName: cur.groupName,
          avatarIdentity: cur.avatarIdentity,
          avatarColor: cur.avatarColor,
          phase: payload.phase,
          modeSize: payload.modeSize,
          score: payload.score,
          total: payload.total,
          percentage: payload.percentage,
          exploredCount: payload.exploredCount,
          sharedForAnalytics: cur.sharedForAnalytics,
        });
        setLearnerId(res.learnerId);
        void refreshSharedAnalytics({ force: true });
        return {
          savedToCloud: true,
          message: `บันทึกผล${payload.phase === 'pre' ? 'ก่อนสำรวจ (Pre-Test)' : 'หลังสำรวจ (Post-Test)'} ลง Firebase Firestore สำเร็จ`,
        };
      },
      syncExplored: (count: number) => {
        setLiveExploredCount(count);
        const cur = stateRef.current;
        if (!cur.user || !cur.user.emailVerified || !cur.learnerId) return;
        if (lastSyncedCountRef.current === -1 && count === 0) {
          lastSyncedCountRef.current = 0;
          return;
        }
        if (lastSyncedCountRef.current === count) return;

        pendingExploredCountRef.current = count;
        const totalDisc = window.__SYNONYM_TOTAL_DISCOVERABLES__
          ? window.__SYNONYM_TOTAL_DISCOVERABLES__()
          : 86;
        const baseline = Math.max(0, lastSyncedCountRef.current);
        const delta = count - baseline;

        if (delta >= 2 || delta < 0 || (count > 0 && count >= totalDisc)) {
          void flushExploredSync(count, { createIfMissing: true });
        } else if (!syncExploredTimerRef.current) {
          syncExploredTimerRef.current = setTimeout(() => {
            void flushExploredSync(undefined, { createIfMissing: true });
          }, 1500);
        }
      },
    };
  }, [myRecords]);

  const mergedRecords = useMemo(() => {
    const map = new Map<string, PairedRecord>();
    for (const r of sharedRecords) map.set(r.id, r);
    for (const r of myRecords) map.set(r.id, r);
    return Array.from(map.values()).map((r) => {
      const isMe =
        (learnerId && r.id === learnerId) ||
        Boolean(displayName && r.displayName === displayName && (!schoolName || r.schoolName === schoolName));
      if (isMe) {
        return { ...r, exploredCount: Math.max(r.exploredCount, liveExploredCount) };
      }
      return r;
    });
  }, [sharedRecords, myRecords, learnerId, displayName, schoolName, liveExploredCount]);

  const activeRecord = useMemo(() => {
    if (learnerId) {
      const found = mergedRecords.find((r) => r.id === learnerId);
      if (found) return found;
    }
    if (myRecords.length > 0 && displayName) {
      const byName = myRecords.find((r) => r.displayName === displayName && (!schoolName || r.schoolName === schoolName));
      if (byName) return byName;
    }
    return null;
  }, [learnerId, mergedRecords, myRecords, displayName, schoolName]);

  const stats = useMemo(() => computePairedSignificance(mergedRecords), [mergedRecords]);

  const uniqueSchools = useMemo(() => {
    const set = new Set<string>();
    for (const r of mergedRecords) {
      if (r.schoolName && r.schoolName.trim()) set.add(r.schoolName.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'th'));
  }, [mergedRecords]);

  const rankedRoster = useMemo(() => {
    const list = mergedRecords.map((r) => {
      const bestScore = r.postScore ?? r.preScore ?? -1;
      const gain = r.preScore !== null && r.postScore !== null ? r.postScore - r.preScore : null;
      return { ...r, bestScore, gain };
    });
    list.sort((a, b) => {
      if (rosterSort === 'gain') {
        const ga = a.gain ?? -999;
        const gb = b.gain ?? -999;
        if (gb !== ga) return gb - ga;
      } else if (rosterSort === 'explored') {
        if (b.exploredCount !== a.exploredCount) return b.exploredCount - a.exploredCount;
      }
      if (rosterSort !== 'recent') {
        if (b.bestScore !== a.bestScore) return b.bestScore - a.bestScore;
        if (b.exploredCount !== a.exploredCount) return b.exploredCount - a.exploredCount;
      }
      return 0;
    });
    return list;
  }, [mergedRecords, rosterSort]);

  const topScoreRoster = useMemo(() => {
    const list = [...mergedRecords];
    list.sort((a, b) => {
      const sa = a.postScore ?? a.preScore ?? -1;
      const sb = b.postScore ?? b.preScore ?? -1;
      if (sb !== sa) return sb - sa;
      return b.exploredCount - a.exploredCount;
    });
    return list;
  }, [mergedRecords]);

  const myGlobalRank = useMemo(() => {
    if (!learnerId && !displayName) return null;
    const idx = topScoreRoster.findIndex(
      (r) => (learnerId && r.id === learnerId) || (displayName && r.displayName === displayName && r.schoolName === schoolName)
    );
    return idx >= 0 ? idx + 1 : null;
  }, [topScoreRoster, learnerId, displayName, schoolName]);

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rankedRoster.filter((r) => {
      if (schoolFilter !== 'ALL' && r.schoolName.trim() !== schoolFilter) return false;
      if (!q) return true;
      return (
        r.displayName.toLowerCase().includes(q) ||
        r.schoolName.toLowerCase().includes(q) ||
        r.groupName.toLowerCase().includes(q)
      );
    });
  }, [rankedRoster, searchTerm, schoolFilter]);

  async function handleGoogleSignInOnly() {
    setEntryError('');
    setSigningIn(true);
    try {
      const signedUser = await signInWithGoogle();
      if (signedUser?.displayName) {
        setDraftName((prev) => (prev.trim() ? prev : sanitizeDisplayName(signedUser.displayName || '')));
      }
    } catch (err) {
      setEntryError(err instanceof Error ? err.message : 'ไม่สามารถเข้าสู่ระบบด้วยอีเมล Google ได้ กรุณาลองใหม่');
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSaveAndEnter(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setEntryError('');
    setSavingProfile(true);
    try {
      let activeUser = user;
      if (!activeUser) {
        setSigningIn(true);
        activeUser = await signInWithGoogle();
        setSigningIn(false);
      }
      if (!activeUser || !activeUser.emailVerified) {
        setEntryError('กรุณาเข้าสู่ระบบด้วยอีเมล Google ที่ยืนยันตัวตนแล้วก่อนเข้าสู่อุทยาน');
        setSavingProfile(false);
        return;
      }

      const candidateName = draftName.trim() ? draftName : activeUser.displayName || '';
      const cleanName = sanitizeDisplayName(candidateName);
      if (cleanName && !draftName.trim()) {
        setDraftName(cleanName);
      }
      const cleanSchool = sanitizeSchoolName(draftSchool);
      const cleanGroup = sanitizeGroupName(draftGroup);

      if (!cleanName) {
        setEntryError('กรุณาพิมพ์ชื่อผู้เรียน / ชื่อเล่นก่อนเข้าสำรวจอุทยาน');
        setSavingProfile(false);
        return;
      }
      if (!cleanSchool) {
        setEntryError('กรุณาพิมพ์ชื่อโรงเรียนก่อนเข้าสำรวจอุทยาน');
        setSavingProfile(false);
        return;
      }

      const explored = window.__SYNONYM_EXPLORED_COUNT__ ? window.__SYNONYM_EXPLORED_COUNT__() : 0;
      const candidateId = makeLearnerDocId(activeUser.uid, `${cleanName}::${cleanSchool}`);
      const isSwitchingLearner = Boolean(stateRef.current.learnerId && candidateId !== stateRef.current.learnerId);

      // Update ref & localStorage synchronously so canvas avatar & NPC gender dialogue reflect changes immediately
      stateRef.current = {
        ...stateRef.current,
        displayName: cleanName,
        schoolName: cleanSchool,
        groupName: cleanGroup,
        avatarIdentity: draftAvatarIdentity,
        avatarColor: draftAvatarColor,
        learnerId: candidateId,
        sharedForAnalytics: draftShared,
        localPre: isSwitchingLearner ? null : stateRef.current.localPre,
        localPost: isSwitchingLearner ? null : stateRef.current.localPost,
      };
      persistLocalState({
        displayName: cleanName,
        schoolName: cleanSchool,
        groupName: cleanGroup,
        avatarIdentity: draftAvatarIdentity,
        avatarColor: draftAvatarColor,
        learnerId: candidateId,
        sharedForAnalytics: draftShared,
        localPre: stateRef.current.localPre,
        localPost: stateRef.current.localPost,
      });
      window.dispatchEvent(
        new CustomEvent('synonym-learner-updated', {
          detail: {
            displayName: cleanName,
            schoolName: cleanSchool,
            groupName: cleanGroup,
            avatarIdentity: draftAvatarIdentity,
            avatarColor: draftAvatarColor,
            learnerId: candidateId,
            isSignedIn: Boolean(activeUser && activeUser.emailVerified),
            email: activeUser.email || '',
          },
        })
      );

      setDisplayName(cleanName);
      setSchoolName(cleanSchool);
      setGroupName(cleanGroup);
      setAvatarIdentity(draftAvatarIdentity);
      setAvatarColor(draftAvatarColor);
      setSharedForAnalytics(draftShared);
      if (isSwitchingLearner) {
        setLocalPre(null);
        setLocalPost(null);
      }

      const existingCloudRec = await fetchLearnerRecordOnce(candidateId).catch(() => null);
      const bestExplored = Math.max(explored, existingCloudRec?.exploredCount ?? 0);

      const nextId = await upsertLearnerProfile({
        displayName: cleanName,
        schoolName: cleanSchool,
        groupName: cleanGroup,
        avatarIdentity: draftAvatarIdentity,
        avatarColor: draftAvatarColor,
        exploredCount: bestExplored,
        sharedForAnalytics: draftShared,
      });
      setLearnerId(nextId);
      setLiveExploredCount(bestExplored);
      lastSyncedCountRef.current = bestExplored;
      pendingExploredCountRef.current = null;

      let hasPreAlready = typeof existingCloudRec?.preScore === 'number';
      const activeLocalPre = isSwitchingLearner ? null : stateRef.current.localPre;
      const activeLocalPost = isSwitchingLearner ? null : stateRef.current.localPost;

      if (existingCloudRec && typeof existingCloudRec.preScore === 'number') {
        setLocalPre({
          score:
            existingCloudRec.preRaw ??
            Math.round((existingCloudRec.preScore / 100) * (existingCloudRec.preTotal || 20)),
          total: existingCloudRec.preTotal || 20,
          pct: existingCloudRec.preScore,
        });
      } else if (activeLocalPre) {
        hasPreAlready = true;
        await saveQuizScoreToCloud({
          learnerId: nextId,
          displayName: cleanName,
          schoolName: cleanSchool,
          groupName: cleanGroup,
          avatarIdentity: draftAvatarIdentity,
          avatarColor: draftAvatarColor,
          phase: 'pre',
          modeSize: activeLocalPre.total === 100 ? 100 : 20,
          score: activeLocalPre.score,
          total: activeLocalPre.total,
          percentage: activeLocalPre.pct,
          exploredCount: bestExplored,
          sharedForAnalytics: draftShared,
        });
      }

      if (existingCloudRec && typeof existingCloudRec.postScore === 'number') {
        setLocalPost({
          score:
            existingCloudRec.postRaw ??
            Math.round((existingCloudRec.postScore / 100) * (existingCloudRec.postTotal || 20)),
          total: existingCloudRec.postTotal || 20,
          pct: existingCloudRec.postScore,
        });
      } else if (activeLocalPost) {
        await saveQuizScoreToCloud({
          learnerId: nextId,
          displayName: cleanName,
          schoolName: cleanSchool,
          groupName: cleanGroup,
          avatarIdentity: draftAvatarIdentity,
          avatarColor: draftAvatarColor,
          phase: 'post',
          modeSize: activeLocalPost.total === 100 ? 100 : 20,
          score: activeLocalPost.score,
          total: activeLocalPost.total,
          percentage: activeLocalPost.pct,
          exploredCount: bestExplored,
          sharedForAnalytics: draftShared,
        });
      }

      // If WelcomeModal is currently open on first login and user has no Pre-Test yet,
      // keep autoPromptedPreKeyRef unset so closing WelcomeModal launches mandatory Pre-Test cleanly.
      autoPromptedPreKeyRef.current = !hasPreAlready && showWelcomeModal ? null : nextId;
      setShowEntryModal(false);
      void refreshSharedAnalytics({ force: true });

      if (!hasPreAlready && !showWelcomeModal) {
        setTimeout(() => {
          window.SynonymGardenWorld?.openQuiz('pre', true);
        }, 120);
      }
    } catch (err) {
      setSigningIn(false);
      setEntryError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลลง Firebase ได้ กรุณาลองใหม่อีกครั้ง');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSignOut() {
    if (syncExploredTimerRef.current) {
      clearTimeout(syncExploredTimerRef.current);
      syncExploredTimerRef.current = null;
    }
    pendingExploredCountRef.current = null;
    lastSyncedCountRef.current = -1;
    await signOutAccount();
    autoPromptedPreKeyRef.current = null;
    setLearnerId(null);
    setLocalPre(null);
    setLocalPost(null);
    setShowAdminModal(false);
    setShowFeedbackModal(false);
    setShowEntryModal(true);
  }

  async function handleSubmitFeedback(e: React.FormEvent) {
    e.preventDefault();
    setFbSubmitNotice('');
    if (!user || !user.emailVerified) {
      setFbSubmitNotice('กรุณาเข้าสู่ระบบด้วยอีเมล Google ก่อนส่งคำแนะนำ');
      return;
    }
    if (!fbMessage.trim()) {
      setFbSubmitNotice('กรุณาพิมพ์ข้อความก่อนกดส่ง');
      return;
    }
    setFbSubmitting(true);
    try {
      await submitVisitorFeedback({
        displayName: displayName || user.displayName || 'ผู้เยี่ยมชม',
        schoolName: schoolName || '',
        category: fbCategory,
        rating: fbRating,
        message: fbMessage,
      });
      setFbMessage('');
      setFbRating(5);
      setFbSubmitNotice('ขอบคุณสำหรับความคิดเห็น! บันทึกลงกระดานเรียบร้อยแล้ว');
    } catch (err) {
      setFbSubmitNotice(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ กรุณาลองใหม่');
    } finally {
      setFbSubmitting(false);
    }
  }

  async function handleDeleteFeedback(feedbackId: string) {
    try {
      await deleteVisitorFeedback(feedbackId);
    } catch (err) {
      setFbSubmitNotice(err instanceof Error ? err.message : 'ไม่สามารถลบข้อความได้');
    }
  }

  function toggleWelcomeOptOut(checked: boolean) {
    setWelcomeOptOut(checked);
    try {
      if (checked) localStorage.setItem(WELCOME_OPT_OUT_KEY, '1');
      else localStorage.removeItem(WELCOME_OPT_OUT_KEY);
    } catch {
      // ignore storage errors
    }
  }

  const formattedRosterTime = useMemo(() => {
    if (!lastRosterFetchedAt) return '';
    try {
      return new Intl.DateTimeFormat('th-TH', {
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(lastRosterFetchedAt));
    } catch {
      return '';
    }
  }, [lastRosterFetchedAt]);

  const prePct = activeRecord?.preScore ?? localPre?.pct ?? null;
  const postPct = activeRecord?.postScore ?? localPost?.pct ?? null;
  const personalDiff = prePct !== null && postPct !== null ? postPct - prePct : null;
  const canDownloadCert = postPct !== null && postPct > 90;

  function getHonorTitle(post: number | null, pre: number | null, explored: number): string {
    const best = post ?? pre ?? -1;
    if (best >= 90) return 'มหาบัณฑิตกวีศรีสยาม';
    if (best >= 75) return 'ราชบัณฑิตแห่งอุทยานอักษร';
    if (best >= 60) return 'จอมปราชญ์ภาษาไทย';
    if (best >= 40) return 'ศิษย์เอกหอตำราหลวง';
    if (explored >= 40) return 'จอมยุทธ์นักสำรวจ 6 ดินแดน';
    if (explored >= 15) return 'ผู้พิทักษ์สวนอักษร';
    return 'ยุวมานพนักสำรวจอักษร';
  }

  useEffect(() => {
    if (!showCertificateModal || !certCanvasRef.current) return;
    const canvas = certCanvasRef.current;
    const c = canvas.getContext('2d');
    if (!c) return;

    const W = 1400;
    const H = 990;
    const explored = Math.max(
      activeRecord?.exploredCount ?? 0,
      liveExploredCount,
      window.__SYNONYM_EXPLORED_COUNT__ ? window.__SYNONYM_EXPLORED_COUNT__() : 0
    );
    const totalDisc = window.__SYNONYM_TOTAL_DISCOVERABLES__ ? window.__SYNONYM_TOTAL_DISCOVERABLES__() : 86;
    const questStatus = window.__SYNONYM_DAILY_QUEST_STATUS__ ? window.__SYNONYM_DAILY_QUEST_STATUS__() : { completed: 0, total: 3 };
    const titleStr = getHonorTitle(postPct, prePct, explored);
    const learnerTitle = displayName || 'ผู้สำรวจอักษร';
    const schoolStr = schoolName ? `${schoolName}${groupName ? ` · ${groupName}` : ''}` : 'อุทยานคำไวพจน์ · The Synonym Park';
    const thaiDate = new Intl.DateTimeFormat('th-TH-u-ca-buddhist', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());

    // Background ivory parchment gradient
    const bg = c.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, 820);
    bg.addColorStop(0, '#FFFDF7');
    bg.addColorStop(0.65, '#FDF7E7');
    bg.addColorStop(1, '#F5E8C7');
    c.fillStyle = bg;
    c.fillRect(0, 0, W, H);

    // Subtle Thai lotus watermark center
    c.save();
    c.translate(W / 2, H / 2 + 25);
    c.fillStyle = 'rgba(217, 119, 6, 0.05)';
    for (let p = -3; p <= 3; p++) {
      c.save();
      c.rotate(p * 0.24);
      c.beginPath();
      c.ellipse(0, -135, 38, 130, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
    c.restore();

    // Outer Royal Navy + Gold Frame
    c.strokeStyle = '#0F172A';
    c.lineWidth = 18;
    c.strokeRect(28, 28, W - 56, H - 56);
    c.strokeStyle = '#D97706';
    c.lineWidth = 5;
    c.strokeRect(48, 48, W - 96, H - 96);
    c.strokeStyle = '#FACC15';
    c.lineWidth = 2;
    c.strokeRect(62, 62, W - 124, H - 124);

    // Corner Golden Thai Kanok Flourishes
    const corners = [
      [70, 70, 1, 1],
      [W - 70, 70, -1, 1],
      [70, H - 70, 1, -1],
      [W - 70, H - 70, -1, -1],
    ];
    corners.forEach(([cx, cy, sx, sy]) => {
      c.save();
      c.translate(cx, cy);
      c.scale(sx, sy);
      c.fillStyle = '#D97706';
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(54, 0);
      c.quadraticCurveTo(22, 14, 14, 22);
      c.quadraticCurveTo(14, 22, 0, 54);
      c.closePath();
      c.fill();
      c.fillStyle = '#FACC15';
      c.beginPath();
      c.arc(16, 16, 6, 0, Math.PI * 2);
      c.fill();
      c.restore();
    });

    // Top Gold & Emerald Contemporary Thai Emblem Seal
    c.save();
    c.translate(W / 2, 134);
    const sc = 48 / 48;
    c.scale(sc, sc);
    // 8 Outer Lotus Tips
    c.fillStyle = '#D97706';
    for (let i = 0; i < 8; i++) {
      c.save();
      c.rotate((i * Math.PI) / 4);
      c.beginPath();
      c.moveTo(0, -47);
      c.lineTo(5, -38);
      c.lineTo(0, -35);
      c.lineTo(-5, -38);
      c.closePath();
      c.fill();
      c.restore();
    }
    // Emerald Seal Medallion
    const sealG = c.createRadialGradient(0, -6, 4, 0, 0, 38);
    sealG.addColorStop(0, '#10B981');
    sealG.addColorStop(0.55, '#047857');
    sealG.addColorStop(1, '#022C22');
    c.fillStyle = sealG;
    c.beginPath();
    c.arc(0, 0, 38, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#D97706';
    c.lineWidth = 3.5;
    c.stroke();
    // Inner filigree ring
    c.save();
    c.setLineDash([3, 3]);
    c.strokeStyle = 'rgba(253, 230, 138, 0.55)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.arc(0, 0, 33, 0, Math.PI * 2);
    c.stroke();
    c.restore();
    // Golden Kranok Crown
    const kranokG = c.createLinearGradient(-14, -34, 14, -8);
    kranokG.addColorStop(0, '#FEF08A');
    kranokG.addColorStop(0.5, '#F59E0B');
    kranokG.addColorStop(1, '#B45309');
    c.fillStyle = kranokG;
    c.beginPath();
    c.moveTo(0, -33);
    c.bezierCurveTo(4, -27, 7, -23, 5.5, -16.5);
    c.bezierCurveTo(9.5, -19, 14, -17, 13.5, -11.5);
    c.bezierCurveTo(9.5, -10, 6, -10.5, 0, -12.5);
    c.bezierCurveTo(-6, -10.5, -9.5, -10, -13.5, -11.5);
    c.bezierCurveTo(-14, -17, -9.5, -19, -5.5, -16.5);
    c.bezierCurveTo(-7, -23, -4, -27, 0, -33);
    c.closePath();
    c.fill();
    // Emerald Faceted Gem
    c.fillStyle = '#10B981';
    c.strokeStyle = '#FEF08A';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(0, -24);
    c.lineTo(4.5, -17.5);
    c.lineTo(0, -11.5);
    c.lineTo(-4.5, -17.5);
    c.closePath();
    c.fill();
    c.stroke();
    // Open Palm-Leaf Manuscript
    c.fillStyle = '#FFFBEB';
    c.strokeStyle = '#F59E0B';
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(-23, -2);
    c.bezierCurveTo(-15, -4.5, -6.5, -3.5, 0, 1.5);
    c.bezierCurveTo(6.5, -3.5, 15, -4.5, 23, -2);
    c.lineTo(20.5, 15);
    c.bezierCurveTo(13, 12.5, 6, 13.5, 0, 18);
    c.bezierCurveTo(-6, 13.5, -13, 12.5, -20.5, 15);
    c.closePath();
    c.fill();
    c.stroke();
    c.strokeStyle = '#B45309';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(0, 1.5);
    c.lineTo(0, 17.5);
    c.stroke();
    c.strokeStyle = '#047857';
    c.lineWidth = 1.3;
    c.beginPath();
    c.moveTo(-17, 4);
    c.quadraticCurveTo(-10.5, 2.8, -4.5, 5.2);
    c.moveTo(17, 4);
    c.quadraticCurveTo(10.5, 2.8, 4.5, 5.2);
    c.stroke();
    // Lotus Pedestal
    c.fillStyle = kranokG;
    c.beginPath();
    c.moveTo(-15, 21);
    c.bezierCurveTo(-9, 25, 9, 25, 15, 21);
    c.bezierCurveTo(10.5, 26.5, 4.5, 28.5, 0, 28.5);
    c.bezierCurveTo(-4.5, 28.5, -10.5, 26.5, -15, 21);
    c.closePath();
    c.fill();
    c.restore();

    // Header text
    c.textAlign = 'center';
    c.fillStyle = '#065F46';
    c.font = '700 24px Prompt, sans-serif';
    c.fillText('อุทยานคำไวพจน์ · The Synonym Park', W / 2, 214);

    c.fillStyle = '#0F172A';
    c.font = '700 54px Prompt, sans-serif';
    c.fillText('เกียรติบัตรผู้เยี่ยมชม', W / 2, 276);

    c.fillStyle = '#475569';
    c.font = '500 24px Sarabun, sans-serif';
    c.fillText('ขอมอบเกียรติบัตรฉบับนี้เพื่อแสดงว่า', W / 2, 336);

    // Learner Name
    c.fillStyle = '#0F172A';
    c.font = '700 52px Prompt, sans-serif';
    c.fillText(learnerTitle, W / 2, 412);

    // Decorative gold underline
    const lineG = c.createLinearGradient(340, 442, W - 340, 442);
    lineG.addColorStop(0, 'rgba(217,119,6,0)');
    lineG.addColorStop(0.5, '#D97706');
    lineG.addColorStop(1, 'rgba(217,119,6,0)');
    c.strokeStyle = lineG;
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(320, 444);
    c.lineTo(W - 320, 444);
    c.stroke();

    // School
    c.fillStyle = '#065F46';
    c.font = '600 28px Prompt, sans-serif';
    c.fillText(schoolStr, W / 2, 492);

    // Honor Title & Citation
    c.fillStyle = '#1E293B';
    c.font = '500 24px Sarabun, sans-serif';
    c.fillText(
      `ได้ร่วมผจญภัยสำรวจคลังคำไวพจน์ภาษาไทยและผ่านการเรียนรู้ในระดับเกียรติยศ`,
      W / 2,
      548
    );
    c.fillStyle = '#B45309';
    c.font = '700 32px Prompt, sans-serif';
    c.fillText(`“${titleStr}”`, W / 2, 594);

    // Score & Exploration Metrics Box
    c.fillStyle = 'rgba(255, 255, 255, 0.85)';
    c.strokeStyle = '#D97706';
    c.lineWidth = 2;
    c.beginPath();
    c.roundRect(170, 636, W - 340, 126, 20);
    c.fill();
    c.stroke();

    const cols = [
      { label: 'ก่อนสำรวจ (Pre-Test)', val: prePct !== null ? `${prePct.toFixed(1)}%` : 'ยังไม่ทดสอบ', col: '#0F172A' },
      { label: 'หลังสำรวจ (Post-Test)', val: postPct !== null ? `${postPct.toFixed(1)}%` : 'ยังไม่ทดสอบ', col: '#047857' },
      { label: 'พัฒนาการ (Δ)', val: personalDiff !== null ? `${personalDiff >= 0 ? '+' : ''}${personalDiff.toFixed(1)}%` : '—', col: personalDiff !== null && personalDiff >= 0 ? '#047857' : '#B45309' },
      { label: 'สำรวจอุทยาน', val: `${explored} / ${totalDisc} แห่ง`, col: '#1D4ED8' },
    ];
    const colW = (W - 340) / 4;
    cols.forEach((item, idx) => {
      const cx = 170 + colW * idx + colW / 2;
      c.fillStyle = '#64748B';
      c.font = '500 20px Sarabun, sans-serif';
      c.fillText(item.label, cx, 678);
      c.fillStyle = item.col;
      c.font = '700 30px Prompt, sans-serif';
      c.fillText(item.val, cx, 722);
      if (idx > 0) {
        c.strokeStyle = '#E2E8F0';
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(170 + colW * idx, 656);
        c.lineTo(170 + colW * idx, 744);
        c.stroke();
      }
    });

    // Footer Date & Teacher Signature
    c.fillStyle = '#475569';
    c.font = '500 22px Sarabun, sans-serif';
    c.fillText(
      `ออกให้ ณ วันที่ ${thaiDate}${questStatus.completed > 0 ? ` · ภารกิจประจำวันสำเร็จ ${questStatus.completed}/${questStatus.total}` : ''}`,
      W / 2,
      796
    );

    // Real Teacher Handwritten Signature (Multiply onto ivory parchment)
    if (sigImgRef.current && sigImgRef.current.complete && sigImgRef.current.naturalWidth > 0) {
      c.save();
      c.globalCompositeOperation = 'multiply';
      c.drawImage(sigImgRef.current, W / 2 - 120, 794, 240, 114);
      c.restore();
    }

    // Signature block
    c.strokeStyle = '#64748B';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(W / 2 - 175, 890);
    c.lineTo(W / 2 + 175, 890);
    c.stroke();

    c.fillStyle = '#0F172A';
    c.font = '700 24px Prompt, sans-serif';
    c.fillText('( ว่าที่ ร.ต. สิวพล ท้าวอินต๊ะ · ครูเวย์บิ๊ก )', W / 2, 920);
    c.fillStyle = '#065F46';
    c.font = '600 19px Sarabun, sans-serif';
    c.fillText('ผู้พัฒนาสื่อการเรียนรู้ อุทยานคำไวพจน์ (The Synonym Park)', W / 2, 948);
  }, [showCertificateModal, sigImgReady, displayName, schoolName, groupName, prePct, postPct, personalDiff, activeRecord]);

  function handleDownloadCertificate() {
    if (!canDownloadCert || !certCanvasRef.current) return;
    const url = certCanvasRef.current.toDataURL('image/png');
    const a = document.createElement('a');
    const safeFile = (displayName || 'visitor').replace(/[^a-zA-Z0-9\u0E00-\u0E7F_-]+/g, '_');
    a.href = url;
    a.download = `เกียรติบัตรอุทยานคำไวพจน์_${safeFile}.png`;
    a.click();
  }

  return (
    <>
      {/* Grand & Cute Welcome Sanctuary + Mandatory Email Login Gate */}
      {(showEntryModal || isGateLocked) && (
        <div className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-xl flex items-center justify-center p-3 sm:p-6 overflow-y-auto touch-pan-y custom-scroll">
          <div className="relative w-full max-w-5xl rounded-3xl overflow-hidden shadow-[0_28px_80px_rgba(0,0,0,0.65)] border border-amber-300/35 bg-[#0D162B] grid grid-cols-1 lg:grid-cols-12 items-stretch my-auto">
            {/* Left Visual Storybook Showcase */}
            <div className="lg:col-span-6 relative flex flex-col justify-between bg-gradient-to-br from-[#0D1A33] via-[#12263A] to-[#0B2E26] text-white overflow-hidden min-h-[260px] sm:min-h-[340px]">
              {!bannerImgFailed ? (
                <img
                  src={welcomeBannerImg}
                  alt="ภาพประกอบวิมานสวรรค์ สระปทุม ช้างแก้ว หงส์ทอง และนางกินรีในอุทยานคำไวพจน์"
                  referrerPolicy="no-referrer"
                  onError={() => setBannerImgFailed(true)}
                  className="absolute inset-0 w-full h-full object-cover object-center"
                />
              ) : (
                <div className="absolute inset-0 bg-gradient-to-br from-emerald-950 via-slate-900 to-amber-950 flex items-center justify-center">
                  <svg className="w-28 h-28 text-amber-300/60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2">
                    <path d="M12 2L15 8.5L22 9.3L17 14L18.2 21L12 17.7L5.8 21L7 14L2 9.3L9 8.5L12 2Z" />
                  </svg>
                </div>
              )}

              {/* Contrast Scrim for WCAG AA Legibility */}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/55 to-slate-950/75" />

              <div className="relative z-10 p-5 sm:p-7 flex items-start gap-3.5 sm:gap-4">
                <ParkEmblemLogo size={64} className="mt-0.5" />
                <div className="space-y-1 min-w-0">
                  <div className="text-xs font-semibold text-emerald-300 tracking-wide">
                    สื่อการเรียนรู้ภาษาไทย 2.5D · โดย ครูเวย์บิ๊ก
                  </div>
                  <h1 className="font-display text-2xl sm:text-4xl font-bold text-white leading-tight [text-wrap:balance] drop-shadow-sm">
                    อุทยานคำไวพจน์
                  </h1>
                  <p className="font-display text-base sm:text-xl font-bold text-amber-300 tracking-wide">
                    The Synonym Park
                  </p>
                </div>
              </div>

              <div className="relative z-10 p-5 sm:p-7 pt-14 space-y-2.5">
                <p className="text-xs sm:text-sm text-slate-100 leading-relaxed max-w-md">
                  ออกผจญภัยสำรวจ 6 ดินแดนวรรณคดีไทย ขี่สัตว์หิมพานต์ สนทนากับเทพยดา ค้นคว้าตำราคำไวพจน์แท้ 161 หมวด พร้อมระบบเสียงอ่านภาษาไทยและวัดผลก่อน–หลังสำรวจแบบเรียลไทม์
                </p>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-amber-200/95 font-medium tabular-nums">
                  <span>6 ดินแดน interactive</span>
                  <span aria-hidden="true">·</span>
                  <span>{catalogStats.cats} หมวด ({catalogStats.words.toLocaleString()} คำแท้)</span>
                  <span aria-hidden="true">·</span>
                  <span>Pre/Post-Test + t-test</span>
                </div>
              </div>
            </div>

            {/* Right Login & School Registration Form */}
            <div className="lg:col-span-6 bg-[#F8F7F4] text-slate-900 p-5 sm:p-7 flex flex-col justify-between">
              <form onSubmit={handleSaveAndEnter} className="space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3.5">
                  <div>
                    <div className="text-xs font-semibold text-amber-700">
                      ลงทะเบียนผู้เข้าชมและยืนยันอีเมล
                    </div>
                    <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900 mt-0.5">
                      บันทึกผลเข้าสู่ฐานข้อมูล Firebase
                    </h2>
                  </div>
                  {!isGateLocked && (
                    <button
                      type="button"
                      onClick={() => setShowEntryModal(false)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-300 hover:bg-slate-200/70 text-slate-700 transition-colors shrink-0"
                    >
                      ปิด
                    </button>
                  )}
                </div>

                {/* Step 1: Mandatory Google Email Verification */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-700">
                      ขั้นที่ 1 · ยืนยันตัวตนด้วยอีเมล Google (บังคับ)
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        hasVerifiedAuth ? 'text-emerald-700' : 'text-amber-700'
                      }`}
                    >
                      {hasVerifiedAuth ? 'ยืนยันอีเมลแล้ว' : 'ยังไม่ได้ล็อกอิน'}
                    </span>
                  </div>

                  {hasVerifiedAuth && user ? (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-emerald-900 truncate flex items-center gap-1.5">
                          <span>{user.displayName || 'บัญชี Google'}</span>
                          {isAdmin && (
                            <span className="text-[11px] font-bold text-amber-700">· สิทธิ์แอดมิน</span>
                          )}
                        </div>
                        <div className="text-xs text-emerald-800 truncate mt-0.5">
                          {user.email}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setShowAdminModal(true)}
                            className="px-3 py-1.5 text-xs font-bold rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 transition-colors"
                          >
                            หน้าแอดมิน
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleSignOut}
                          className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-emerald-300 bg-white hover:bg-emerald-100 text-emerald-900 whitespace-nowrap transition-colors"
                        >
                          สลับบัญชี
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {typeof navigator !== 'undefined' &&
                        /Line\/|FBAN|FBAV|Instagram|Messenger/i.test(navigator.userAgent || '') && (
                          <div className="mb-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                            พบว่าเปิดจากเบราว์เซอร์ในแอป (เช่น LINE/Facebook) อาจล็อกอิน Google ไม่ผ่าน กรุณากดปุ่มแชร์/จุด 3 จุด แล้วเลือก{' '}
                            <span className="font-bold">เปิดใน Chrome หรือ Safari</span>
                          </div>
                        )}
                      <button
                        type="button"
                        disabled={signingIn || !authReady}
                        onClick={handleGoogleSignInOnly}
                        className="w-full px-4 py-3 rounded-2xl border border-slate-300 bg-white hover:bg-amber-50 hover:border-amber-400 text-slate-900 font-semibold text-sm transition-all shadow-sm flex items-center justify-center gap-3 disabled:opacity-60"
                      >
                        <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                          <path
                            fill="#4285F4"
                            d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                          />
                        </svg>
                        <span>
                          {!authReady
                            ? 'กำลังตรวจสอบสถานะบัญชี...'
                            : signingIn
                              ? 'กำลังเปิดหน้าต่างล็อกอิน Google...'
                              : 'เข้าสู่ระบบด้วยอีเมล Google เพื่อเริ่มต้น'}
                        </span>
                      </button>
                    </>
                  )}
                </div>

                {/* Step 2: Learner Details + School */}
                <div className="space-y-3 pt-1">
                  <div className="text-xs font-bold text-slate-700">
                    ขั้นที่ 2 · กรอกข้อมูลผู้เข้าชมและโรงเรียน
                  </div>

                  <div>
                    <label htmlFor="learnerNameInput" className="block text-sm font-semibold text-slate-800 mb-1">
                      ชื่อผู้เรียน / ชื่อ–สกุล <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="learnerNameInput"
                      type="text"
                      maxLength={60}
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="เช่น ด.ช. ต้นกล้า รักษ์อักษร"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="learnerSchoolInput" className="block text-sm font-semibold text-slate-800 mb-1">
                        โรงเรียน <span className="text-rose-600">*</span>
                      </label>
                      <input
                        id="learnerSchoolInput"
                        type="text"
                        maxLength={80}
                        value={draftSchool}
                        onChange={(e) => setDraftSchool(e.target.value)}
                        placeholder="เช่น โรงเรียน..."
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>

                    <div>
                      <label htmlFor="learnerGroupInput" className="block text-sm font-semibold text-slate-800 mb-1">
                        ห้องเรียน / ชั้น (ไม่บังคับ)
                      </label>
                      <input
                        id="learnerGroupInput"
                        type="text"
                        maxLength={40}
                        value={draftGroup}
                        onChange={(e) => setDraftGroup(e.target.value)}
                        placeholder="เช่น ป.6/1 หรือ ม.1/2"
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                      />
                    </div>
                  </div>

                  {/* Avatar Identity & Robe Color Picker with Live SVG Preview */}
                  <div className="rounded-2xl border border-slate-200 bg-white p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-700">
                        ขั้นที่ 3 · เลือกตัวละครผู้สำรวจและสีชุดไทย
                      </span>
                      <span className="text-[11px] font-medium text-amber-700">
                        {AVATAR_IDENTITIES.find((a) => a.id === draftAvatarIdentity)?.label} · {AVATAR_COLORS.find((c) => c.id === draftAvatarColor)?.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="rounded-xl bg-amber-50/80 border border-amber-200 p-1.5 flex items-center justify-center shrink-0">
                        <AvatarPreviewSvg identity={draftAvatarIdentity} colorId={draftAvatarColor} />
                      </div>
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="เลือกอัตลักษณ์ตัวละคร">
                          {AVATAR_IDENTITIES.map((opt) => {
                            const active = draftAvatarIdentity === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => setDraftAvatarIdentity(opt.id)}
                                className={`px-2 py-1.5 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1 ${
                                  active
                                    ? 'bg-slate-900 text-amber-300 border-slate-900 shadow-sm'
                                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-amber-50'
                                }`}
                              >
                                <span aria-hidden="true">{opt.symbol}</span>
                                <span className="truncate">{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label="เลือกสีชุดสไบและผ้านุ่ง">
                          {AVATAR_COLORS.map((col) => {
                            const active = draftAvatarColor === col.id;
                            const bgStyle =
                              col.id === 'rainbow_pride'
                                ? { background: 'linear-gradient(135deg, #F43F5E, #F59E0B, #10B981, #3B82F6, #A855F7)' }
                                : { background: `linear-gradient(135deg, ${col.robeTop} 55%, ${col.sbai} 55%)` };
                            return (
                              <button
                                key={col.id}
                                type="button"
                                title={col.label}
                                aria-label={col.label}
                                onClick={() => setDraftAvatarColor(col.id)}
                                className={`h-7 px-2 rounded-lg border text-[11px] font-medium flex items-center gap-1.5 transition-all ${
                                  active
                                    ? 'border-amber-500 ring-2 ring-amber-400/60 bg-amber-50 text-slate-900 font-bold'
                                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                                }`}
                              >
                                <span className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0" style={bgStyle} />
                                <span className="hidden sm:inline">{col.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 pt-0.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftShared}
                      onChange={(e) => setDraftShared(e.target.checked)}
                      className="mt-0.5 w-4 h-4 accent-emerald-600 rounded shrink-0"
                    />
                    <span className="text-xs text-slate-600 leading-snug">
                      อนุญาตให้นำชื่อ โรงเรียน และผลคะแนน Pre/Post เข้าร่วมคำนวณสถิติภาพรวม (Paired t-test) โดยไม่เปิดเผยอีเมลส่วนตัว
                    </span>
                  </label>
                </div>

                {entryError && (
                  <div className="text-xs sm:text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
                    {entryError}
                  </div>
                )}

                <div className="pt-2 border-t border-slate-200 flex flex-col gap-2">
                  <button
                    type="submit"
                    disabled={savingProfile || signingIn || !authReady}
                    className="w-full px-5 py-3 text-sm sm:text-base font-bold rounded-2xl bg-gradient-to-r from-amber-500 via-amber-400 to-amber-500 hover:from-amber-400 hover:to-amber-300 text-slate-950 transition-all shadow-md disabled:opacity-60"
                  >
                    {savingProfile
                      ? 'กำลังบันทึกข้อมูลเข้าสู่ Firebase...'
                      : hasVerifiedAuth
                        ? 'เข้าสู่อุทยานคำไวพจน์'
                        : 'ล็อกอินอีเมล Google และเข้าสู่อุทยาน'}
                  </button>
                  <div className="text-[11px] text-center text-slate-500">
                    ระบบบันทึกคะแนน Pre-Test, Post-Test และการสำรวจอัตโนมัติบน Firestore
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Admin Quick Access Floating Button (Positioned cleanly below Zoom/Fullscreen bar with zero overlap) */}
      {!showEntryModal && !isGateLocked && isAdmin && (
        <button
          type="button"
          onClick={() => setShowAdminModal(true)}
          className="fixed top-[calc(max(0.5rem,env(safe-area-inset-top))+108px)] sm:top-[calc(max(0.5rem,env(safe-area-inset-top))+120px)] right-2.5 sm:right-4 z-20 px-3.5 py-2 min-h-[38px] rounded-xl bg-slate-950/92 hover:bg-slate-900 text-amber-300 border border-amber-400/60 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md text-xs font-bold flex items-center gap-1.5 transition-all"
        >
          <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <path d="M12 3l8 4v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V7l8-4z" />
          </svg>
          <span>จัดการระบบ (Admin)</span>
        </button>
      )}

      {/* Floating Compact Visitor Roster Widget (Bottom Right on Desktop/Large Tablet) */}
      {!showEntryModal && !isGateLocked && (
        <aside
          aria-label="มุมรายนามผู้เยี่ยมชมและคะแนน"
          className="hidden lg:flex flex-col fixed bottom-12 right-3 z-20 w-72 bg-slate-950/86 backdrop-blur-xl border border-amber-400/35 shadow-[0_14px_38px_rgba(0,0,0,0.48)] rounded-2xl text-slate-100 overflow-hidden transition-all"
        >
          <div className="px-3.5 py-2 bg-slate-900/90 border-b border-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-display text-xs font-bold text-amber-300 flex items-center gap-1.5">
                <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
                <span className="truncate">รายนามผู้เยี่ยมชม ({mergedRecords.length})</span>
              </div>
              <div className="text-[11px] text-emerald-300 tabular-nums truncate">
                {myGlobalRank
                  ? `อันดับ #${myGlobalRank} ${postPct !== null ? `· Post ${postPct.toFixed(0)}%` : prePct !== null ? `· Pre ${prePct.toFixed(0)}%` : ''}`
                  : formattedRosterTime
                    ? `อัปเดต ${formattedRosterTime}`
                    : 'พร้อมใช้งาน'}
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                disabled={analyticsLoading || rosterCooldownSec > 0}
                onClick={() => void refreshSharedAnalytics({ manual: true })}
                title={rosterCooldownSec > 0 ? `รออีก ${rosterCooldownSec} วินาที` : 'รีเฟรชรายนามจาก Firebase'}
                className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-50 text-slate-200 flex items-center justify-center transition-colors"
                aria-label="รีเฟรชรายนาม"
              >
                <svg
                  className={`w-3.5 h-3.5 ${analyticsLoading ? 'animate-spin' : ''}`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                >
                  <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                  <polyline points="21 3 21 9 15 9" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAnalyticsTab('roster');
                  setShowAnalyticsModal(true);
                  void refreshSharedAnalytics({ force: true });
                }}
                title="เปิดแท็บรายนามเต็มจอ"
                className="px-2 py-1 text-[11px] font-semibold rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors"
              >
                เต็มจอ
              </button>
              <button
                type="button"
                onClick={() => setRosterCollapsed((v) => !v)}
                aria-label={rosterCollapsed ? 'กางมุมรายนาม' : 'พับมุมรายนาม'}
                className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center text-xs font-bold transition-colors"
              >
                {rosterCollapsed ? '+' : '−'}
              </button>
            </div>
          </div>

          {!rosterCollapsed && (
            <div className="p-2.5 space-y-2">
              {analyticsLoading ? (
                <div className="text-xs text-slate-400 text-center py-3">กำลังซิงก์รายนาม...</div>
              ) : topScoreRoster.length === 0 ? (
                <div className="text-xs text-slate-400 text-center py-3">ยังไม่มีผู้บันทึกคะแนนในฐานข้อมูล</div>
              ) : (
                <div className="space-y-1.5 max-h-44 overflow-y-auto custom-scroll pr-0.5">
                  {topScoreRoster.slice(0, 5).map((r, idx) => {
                    const isMe = r.id === learnerId;
                    const best = r.postScore ?? r.preScore;
                    const medal = idx === 0 ? '1.' : idx === 1 ? '2.' : idx === 2 ? '3.' : `${idx + 1}.`;
                    const avCol = AVATAR_COLORS.find((c) => c.id === r.avatarColor) || AVATAR_COLORS[0];
                    const avId = AVATAR_IDENTITIES.find((a) => a.id === r.avatarIdentity) || AVATAR_IDENTITIES[0];
                    return (
                      <div
                        key={r.id}
                        className={`px-2.5 py-1.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                          isMe ? 'bg-amber-500/20 border-amber-400/50 text-amber-100' : 'bg-white/5 border-white/10 text-slate-200'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-semibold truncate flex items-center gap-1">
                            <span className="text-amber-300 tabular-nums">{medal}</span>
                            <span
                              className="w-2.5 h-2.5 rounded-full inline-block shrink-0 border border-white/30"
                              style={{ background: r.avatarColor === 'rainbow_pride' ? 'linear-gradient(135deg,#F43F5E,#FACC15,#10B981,#3B82F6)' : avCol.robeTop }}
                              title={`${avId.label} · ${avCol.label}`}
                            />
                            <span className="truncate">{r.displayName}</span>
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {r.schoolName || 'ไม่ระบุโรงเรียน'}
                          </div>
                        </div>
                        <div className="text-right shrink-0 tabular-nums">
                          <div className="font-bold text-emerald-300">
                            {best !== null ? `${best.toFixed(0)}%` : `${r.exploredCount} จุด`}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {r.postScore !== null ? 'Post' : r.preScore !== null ? 'Pre' : 'สำรวจ'}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex items-center gap-1.5 pt-1 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setShowCertificateModal(true)}
                  className="flex-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                >
                  เกียรติบัตรผู้เยี่ยมชม
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAnalyticsTab('roster');
                    setShowAnalyticsModal(true);
                    void refreshSharedAnalytics({ force: true });
                  }}
                  className="px-2.5 py-1.5 text-[11px] font-medium rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 transition-colors"
                >
                  ทั้งหมด
                </button>
              </div>
            </div>
          )}
        </aside>
      )}

      {/* Full-Screen Visitor Roster & Pre/Post-Test Statistical Analytics Modal */}
      {showAnalyticsModal && (
        <div className="fixed inset-0 z-[70] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-2 sm:p-5">
          <div className="bg-[#F8F7F4] border border-slate-200 rounded-2xl shadow-2xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-900">
            <div className="px-4 sm:px-6 py-4 bg-slate-950 text-white border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                  {analyticsTab === 'roster'
                    ? 'ทำเนียบรายนามผู้เยี่ยมชมและคะแนน (Visitor Roster)'
                    : 'ผลคะแนนก่อน–หลังสำรวจ และนัยสำคัญทางสถิติ (Paired t-test)'}
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 mt-0.5 tabular-nums truncate">
                  ผู้เรียน: {displayName || 'ยังไม่ได้ลงชื่อ'}
                  {schoolName ? ` · ${schoolName}` : ''}
                  {myGlobalRank ? ` · อันดับ #${myGlobalRank} จาก ${mergedRecords.length} คน` : ''}
                  {formattedRosterTime ? ` · อัปเดตล่าสุด ${formattedRosterTime}` : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={analyticsLoading || rosterCooldownSec > 0}
                  onClick={() => void refreshSharedAnalytics({ manual: true })}
                  className="px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 disabled:opacity-55 text-white flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <svg
                    className={`w-3.5 h-3.5 ${analyticsLoading ? 'animate-spin' : ''}`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                  >
                    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                    <polyline points="21 3 21 9 15 9" />
                  </svg>
                  <span>
                    {analyticsLoading
                      ? 'กำลังรีเฟรช...'
                      : rosterCooldownSec > 0
                        ? `รีเฟรช (${rosterCooldownSec}วิ)`
                        : 'รีเฟรชรายนาม'}
                  </span>
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => setShowAdminModal(true)}
                    className="px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-xl border border-amber-400/50 bg-slate-900 hover:bg-slate-800 text-amber-300 transition-colors"
                  >
                    หน้าแอดมิน
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowCertificateModal(true)}
                  className="px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                >
                  ออกเกียรติบัตร
                </button>
                <button
                  type="button"
                  onClick={() => setShowAnalyticsModal(false)}
                  className="px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors"
                >
                  ปิด
                </button>
              </div>
            </div>

            {/* Dual Modal Tabs: Fullscreen Roster vs Paired t-test */}
            <div className="px-4 sm:px-6 py-2.5 bg-white border-b border-slate-200 flex items-center gap-2 shrink-0 overflow-x-auto touch-pan-x">
              <button
                type="button"
                onClick={() => setAnalyticsTab('roster')}
                className={`px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap transition-colors ${
                  analyticsTab === 'roster'
                    ? 'bg-slate-900 text-amber-300 shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                รายนามผู้เยี่ยมชม & คะแนน ({mergedRecords.length})
              </button>
              <button
                type="button"
                onClick={() => setAnalyticsTab('analytics')}
                className={`px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl whitespace-nowrap transition-colors ${
                  analyticsTab === 'analytics'
                    ? 'bg-slate-900 text-amber-300 shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                ผลวิเคราะห์ทางสถิติ Paired t-test (n = {stats.n})
              </button>
            </div>

            <div className="flex-1 overflow-y-auto touch-pan-y custom-scroll p-4 sm:p-6 space-y-5">
              {/* Personal Summary Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">คะแนนก่อนสำรวจ (Pre-Test)</div>
                  <div className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-1">
                    {prePct !== null ? `${prePct.toFixed(1)}%` : 'ยังไม่ทำ'}
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                    {activeRecord?.preRaw != null && activeRecord?.preTotal != null
                      ? `ทำถูก ${activeRecord.preRaw} / ${activeRecord.preTotal} ข้อ`
                      : localPre
                        ? `ทำถูก ${localPre.score} / ${localPre.total} ข้อ`
                        : 'เลือกโหมดก่อนสำรวจในแบบทดสอบ'}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">คะแนนหลังสำรวจ (Post-Test)</div>
                  <div className="font-display text-2xl font-bold text-emerald-700 tabular-nums mt-1">
                    {postPct !== null ? `${postPct.toFixed(1)}%` : 'ยังไม่ทำ'}
                  </div>
                  <div className="text-xs text-slate-500 tabular-nums mt-0.5">
                    {activeRecord?.postRaw != null && activeRecord?.postTotal != null
                      ? `ทำถูก ${activeRecord.postRaw} / ${activeRecord.postTotal} ข้อ`
                      : localPost
                        ? `ทำถูก ${localPost.score} / ${localPost.total} ข้อ`
                        : 'สำรวจอุทยานแล้วลองทำแบบทดสอบหลังสำรวจ'}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4">
                  <div className="text-xs text-slate-500">พัฒนาการรายบุคคล (Post − Pre)</div>
                  <div
                    className={`font-display text-2xl font-bold tabular-nums mt-1 ${
                      personalDiff === null
                        ? 'text-slate-400'
                        : personalDiff > 0
                          ? 'text-emerald-700'
                          : personalDiff < 0
                            ? 'text-rose-700'
                            : 'text-slate-700'
                    }`}
                  >
                    {personalDiff !== null
                      ? `${personalDiff > 0 ? '+' : ''}${personalDiff.toFixed(1)}%`
                      : 'รอผลครบทั้ง 2 รอบ'}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {personalDiff !== null && prePct !== null && prePct < 100
                      ? `Normalized Gain: ${(((postPct! - prePct) / (100 - prePct)) * 100).toFixed(1)}%`
                      : `ตำแหน่ง: ${getHonorTitle(postPct, prePct, activeRecord?.exploredCount ?? 0)}`}
                  </div>
                </div>
              </div>

              {analyticsTab === 'analytics' && (
                /* Statistical Significance Card */
                <div
                  className={`rounded-2xl border p-5 space-y-4 ${
                    stats.isSignificant05 && (stats.meanDiff ?? 0) > 0
                      ? 'bg-emerald-50/90 border-emerald-300'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="text-xs font-semibold text-slate-500">
                        ผลการทดสอบสมมติฐานทางสถิติ (Paired-Samples t-test · α = 0.05)
                      </div>
                      <h3 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                        {stats.headline}
                      </h3>
                      <p className="text-sm text-slate-700 leading-relaxed">{stats.summaryText}</p>
                    </div>
                    <span
                      className={`px-3 py-1.5 text-xs font-bold rounded-xl whitespace-nowrap shrink-0 ${
                        stats.n < 2
                          ? 'bg-slate-200 text-slate-700'
                          : stats.isSignificant05
                            ? 'bg-emerald-600 text-white'
                            : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {stats.n < 2
                        ? 'รอข้อมูลครบ 2 คนขึ้นไป'
                        : stats.isSignificant05
                          ? 'มีนัยสำคัญทางสถิติ'
                          : 'ยังไม่มีนัยสำคัญทางสถิติ'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    <div className="bg-white/90 border border-slate-200/80 rounded-xl p-3">
                      <div className="text-xs text-slate-500">กลุ่มตัวอย่าง (n)</div>
                      <div className="font-display text-lg font-bold text-slate-900 tabular-nums">{stats.n} คู่</div>
                    </div>
                    <div className="bg-white/90 border border-slate-200/80 rounded-xl p-3">
                      <div className="text-xs text-slate-500">เฉลี่ย Pre</div>
                      <div className="font-display text-lg font-bold text-slate-900 tabular-nums">
                        {stats.meanPre !== null ? `${stats.meanPre.toFixed(1)}%` : '—'}
                      </div>
                    </div>
                    <div className="bg-white/90 border border-slate-200/80 rounded-xl p-3">
                      <div className="text-xs text-slate-500">เฉลี่ย Post</div>
                      <div className="font-display text-lg font-bold text-emerald-700 tabular-nums">
                        {stats.meanPost !== null ? `${stats.meanPost.toFixed(1)}%` : '—'}
                      </div>
                    </div>
                    <div className="bg-white/90 border border-slate-200/80 rounded-xl p-3">
                      <div className="text-xs text-slate-500">ผลต่างเฉลี่ย (D̄)</div>
                      <div className="font-display text-lg font-bold text-slate-900 tabular-nums">
                        {stats.meanDiff !== null
                          ? `${stats.meanDiff >= 0 ? '+' : ''}${stats.meanDiff.toFixed(1)}%`
                          : '—'}
                      </div>
                    </div>
                    <div className="bg-white/90 border border-slate-200/80 rounded-xl p-3">
                      <div className="text-xs text-slate-500">ค่า t (df)</div>
                      <div className="font-display text-lg font-bold text-slate-900 tabular-nums">
                        {stats.tStat !== null ? `${stats.tStat.toFixed(2)} (${stats.df})` : '—'}
                      </div>
                    </div>
                    <div className="bg-white/90 border border-slate-200/80 rounded-xl p-3">
                      <div className="text-xs text-slate-500">p-value / d</div>
                      <div className="font-display text-lg font-bold text-slate-900 tabular-nums">
                        {stats.pValue !== null
                          ? `${stats.pValue < 0.001 ? '<0.001' : stats.pValue.toFixed(3)}`
                          : '—'}
                        {stats.cohensD !== null ? ` · ${stats.cohensD.toFixed(2)}` : ''}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Visitor Roster / Learner Table */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                  <div>
                    <h4 className="font-display text-sm font-bold text-slate-900">
                      รายนามผู้เยี่ยมชมอุทยานบน Firebase ({filteredRecords.length} คน · {uniqueSchools.length} โรงเรียน)
                    </h4>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                    <select
                      aria-label="กรองตามโรงเรียน"
                      value={schoolFilter}
                      onChange={(e) => setSchoolFilter(e.target.value)}
                      className="px-3 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      <option value="ALL">ทุกโรงเรียน ({uniqueSchools.length})</option>
                      {uniqueSchools.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <select
                      aria-label="เรียงลำดับรายนาม"
                      value={rosterSort}
                      onChange={(e) => setRosterSort(e.target.value as 'score' | 'gain' | 'explored' | 'recent')}
                      className="px-3 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                    >
                      <option value="score">เรียงตามคะแนนสูงสุด</option>
                      <option value="gain">เรียงตามพัฒนาการ (Δ)</option>
                      <option value="explored">เรียงตามจำนวนสำรวจ</option>
                      <option value="recent">อัปเดตล่าสุด</option>
                    </select>
                    <input
                      type="search"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      placeholder="ค้นหาชื่อ โรงเรียน หรือกลุ่ม..."
                      className="px-3 py-1.5 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500 flex-1 sm:w-56"
                    />
                  </div>
                </div>

                {analyticsLoading ? (
                  <div className="p-6 text-center text-sm text-slate-500">กำลังโหลดข้อมูลจาก Firebase...</div>
                ) : analyticsError ? (
                  <div className="p-6 text-center text-sm text-rose-700">{analyticsError}</div>
                ) : filteredRecords.length === 0 ? (
                  <div className="p-6 text-center text-sm text-slate-500">
                    ยังไม่มีข้อมูลผู้เรียนที่ตรงเงื่อนไข (กดทำแบบทดสอบ Pre-Test หรือ Post-Test เพื่อบันทึกคะแนน)
                  </div>
                ) : (
                  <div className="overflow-x-auto touch-pan-x">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold text-center w-14">อันดับ</th>
                          <th className="py-2.5 px-4 font-semibold">ชื่อผู้เยี่ยมชมและเกียรติยศ</th>
                          <th className="py-2.5 px-3 font-semibold">โรงเรียน</th>
                          <th className="py-2.5 px-3 font-semibold">ชั้น/กลุ่ม</th>
                          <th className="py-2.5 px-3 font-semibold text-right">ก่อนสำรวจ (Pre)</th>
                          <th className="py-2.5 px-3 font-semibold text-right">หลังสำรวจ (Post)</th>
                          <th className="py-2.5 px-3 font-semibold text-right">พัฒนาการ (Δ)</th>
                          <th className="py-2.5 px-4 font-semibold text-right">สำรวจโลก</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {filteredRecords.map((r, idx) => {
                          const diff =
                            r.preScore !== null && r.postScore !== null ? r.postScore - r.preScore : null;
                          const isMe = r.id === learnerId;
                          const honor = getHonorTitle(r.postScore, r.preScore, r.exploredCount);
                          const avCol = AVATAR_COLORS.find((c) => c.id === r.avatarColor) || AVATAR_COLORS[0];
                          const avId = AVATAR_IDENTITIES.find((a) => a.id === r.avatarIdentity) || AVATAR_IDENTITIES[0];
                          return (
                            <tr key={r.id} className={isMe ? 'bg-amber-50/80' : 'hover:bg-slate-50'}>
                              <td className="py-2.5 px-3 text-center font-bold text-slate-700">
                                {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                              </td>
                              <td className="py-2.5 px-4">
                                <div className="font-medium text-slate-900 flex items-center gap-1.5">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full inline-block shrink-0 border border-black/15"
                                    style={{ background: r.avatarColor === 'rainbow_pride' ? 'linear-gradient(135deg,#F43F5E,#FACC15,#10B981,#3B82F6)' : avCol.robeTop }}
                                    title={`${avId.label} · ${avCol.label}`}
                                  />
                                  <span>{r.displayName}</span>
                                  <span className="text-[11px] text-slate-400" title={avId.label}>{avId.symbol}</span>
                                  {isMe ? <span className="text-xs font-bold text-amber-700">· คุณ</span> : null}
                                </div>
                                <div className="text-[11px] text-slate-500">{honor}</div>
                              </td>
                              <td className="py-2.5 px-3 text-slate-700">{r.schoolName || '—'}</td>
                              <td className="py-2.5 px-3 text-slate-600">{r.groupName || '—'}</td>
                              <td className="py-2.5 px-3 text-right text-slate-800">
                                {r.preScore !== null ? `${r.preScore.toFixed(1)}%` : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-right font-semibold text-emerald-700">
                                {r.postScore !== null ? `${r.postScore.toFixed(1)}%` : '—'}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right font-semibold ${
                                  diff === null
                                    ? 'text-slate-400'
                                    : diff > 0
                                      ? 'text-emerald-700'
                                      : diff < 0
                                        ? 'text-rose-700'
                                        : 'text-slate-700'
                                }`}
                              >
                                {diff !== null ? `${diff > 0 ? '+' : ''}${diff.toFixed(1)}%` : '—'}
                              </td>
                              <td className="py-2.5 px-4 text-right text-slate-600">{r.exploredCount} แห่ง</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Visitor Certificate Generator Modal */}
      {showCertificateModal && (
        <div className="fixed inset-0 z-[75] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-5">
          <div className="bg-[#F8F7F4] border border-amber-300/60 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-900">
            <div className="px-4 sm:px-6 py-4 bg-slate-950 text-white border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <ParkEmblemLogo size={44} />
                <div className="min-w-0">
                  <h2 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                    เกียรติบัตรผู้เยี่ยมชม · อุทยานคำไวพจน์ (The Synonym Park) By ครูเวย์บิ๊ก
                  </h2>
                  <p className="text-xs sm:text-sm text-amber-200 mt-0.5">
                    {canDownloadCert
                      ? 'ผ่านเกณฑ์ Post-Test มากกว่า 90% แล้ว! สามารถดาวน์โหลดเกียรติบัตร PNG คมชัดสูงได้ทันที'
                      : 'ต้องทำแบบทดสอบหลังสำรวจ (Post-Test) ให้ได้คะแนนมากกว่า 90% จึงจะปลดล็อกดาวน์โหลด'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!canDownloadCert}
                  onClick={handleDownloadCertificate}
                  className={`px-4 py-2 text-xs sm:text-sm font-bold rounded-xl transition-colors shadow-sm ${
                    canDownloadCert
                      ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      : 'bg-slate-700 text-slate-400 cursor-not-allowed'
                  }`}
                >
                  {canDownloadCert
                    ? 'ดาวน์โหลดเกียรติบัตร (PNG)'
                    : 'ล็อกดาวน์โหลด (ต้อง Post-Test > 90%)'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCertificateModal(false)}
                  className="px-3.5 py-2 text-xs sm:text-sm font-medium rounded-xl border border-white/20 hover:bg-white/10 text-slate-200 transition-colors"
                >
                  ปิด
                </button>
              </div>
            </div>

            {!canDownloadCert && (
              <div className="px-4 sm:px-6 py-3 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex-1 min-w-[220px] space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-bold text-amber-900 tabular-nums">
                    <span>
                      เกณฑ์ปลดล็อกดาวน์โหลดเกียรติบัตร: Post-Test &gt; 90%
                    </span>
                    <span>
                      {postPct !== null ? `ปัจจุบัน ${postPct.toFixed(1)}%` : 'ยังไม่ทำ Post-Test'}
                    </span>
                  </div>
                  <div className="h-2 bg-amber-200/70 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-500 transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(0, postPct ?? 0))}%` }}
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowCertificateModal(false);
                    if (prePct === null && !isAdmin) {
                      window.SynonymGardenWorld?.openQuiz('pre', false);
                    } else if (!isAdmin && liveExploredCount < 15) {
                      return;
                    } else {
                      window.SynonymGardenWorld?.openQuiz('post', false);
                    }
                  }}
                  className="px-4 py-2 text-xs sm:text-sm font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-colors shrink-0"
                >
                  {prePct === null && !isAdmin
                    ? 'ทำ Pre-Test ก่อนปลดล็อก Post-Test'
                    : !isAdmin && liveExploredCount < 15
                      ? `สำรวจเพิ่มอีก ${15 - liveExploredCount} แห่ง เพื่อปลดล็อก Post-Test`
                      : 'ไปทำแบบทดสอบหลังสำรวจ (Post-Test)'}
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto touch-pan-y custom-scroll p-3 sm:p-6 bg-slate-900/10 flex items-center justify-center">
              <canvas
                ref={certCanvasRef}
                width={1400}
                height={990}
                className="w-full max-w-3xl h-auto rounded-xl shadow-2xl border border-amber-400/50 bg-[#FFFDF7]"
              />
            </div>
          </div>
        </div>
      )}

      {/* Welcome Overview & Teacher Guide Modal */}
      {showWelcomeModal && (
        <div className="fixed inset-0 z-[90] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-5">
          <div className="bg-[#F8F7F4] border border-amber-300/60 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-900">
            <div className="px-5 sm:px-7 py-4 sm:py-5 bg-slate-950 text-white border-b border-amber-400/35 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <ParkEmblemLogo size={56} />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-emerald-300 tracking-wide">
                    ยินดีต้อนรับสู่สื่อการเรียนรู้ภาษาไทย 2.5D
                  </div>
                  <h2 className="font-display text-lg sm:text-2xl font-bold text-white mt-0.5 leading-tight [text-wrap:balance]">
                    อุทยานคำไวพจน์ <span className="text-amber-300">· The Synonym Park</span>
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
                    แหล่งเรียนรู้คำไวพจน์ ๖ ดินแดน · อ้างอิงพจนานุกรม ฉบับราชบัณฑิตยสถาน พ.ศ. ๒๕๕๔ ({catalogStats.words.toLocaleString()} คำ)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWelcomeModal(false)}
                className="px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl border border-white/20 bg-white/10 hover:bg-white/20 text-white shrink-0 transition-colors"
              >
                ปิด
              </button>
            </div>

            <div className="flex-1 overflow-y-auto touch-pan-y custom-scroll p-4 sm:p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2.5 shadow-sm">
                  <h3 className="font-display text-base sm:text-lg font-bold text-emerald-900">
                    ภายในอุทยานคำไวพจน์มีอะไรบ้าง?
                  </h3>
                  <ul className="text-xs sm:text-sm text-slate-700 space-y-2 leading-relaxed list-disc list-inside">
                    <li>
                      <strong className="text-slate-900">โลกสำรวจ ๖ ดินแดนตำนานไทย:</strong> เมืองหลวง, สระปทุม, ป่าหิมพานต์, อ่าวมหาสมุทร, แดนสวรรค์ และยมโลก พร้อมตัวละคร สัตว์หิมพานต์ และพาหนะขี่ชมอุทยาน
                    </li>
                    <li>
                      <strong className="text-slate-900">ตำราคำไวพจน์ {catalogStats.cats} หมวด ({catalogStats.words.toLocaleString()} คำ):</strong> พร้อมคำอ่านชัดเจน เสียงอ่านภาษาไทย ๓ ระดับความเร็ว ความหมาย ตัวอย่างประโยค และแหล่งอ้างอิงราชบัณฑิตยสถาน (dictionary.orst.go.th)
                    </li>
                    <li>
                      <strong className="text-slate-900">ศูนย์ฝึกและมินิเกมครบวงจร:</strong> บัตรคำ Flashcard, เกมจับคู่ ๖ คู่, มินิเกมทายคำจากตัวละคร ๑๐ ข้อ และแบบทดสอบ Pre-Test / Post-Test
                    </li>
                  </ul>
                </section>

                <section className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-2.5 shadow-sm">
                  <h3 className="font-display text-base sm:text-lg font-bold text-amber-900">
                    ขั้นตอนการใช้งาน ๔ ขั้นตอน
                  </h3>
                  <ol className="text-xs sm:text-sm text-slate-700 space-y-2 leading-relaxed">
                    <li className="flex gap-2.5">
                      <span className="w-6 h-6 rounded-lg bg-slate-900 text-amber-300 font-bold text-xs flex items-center justify-center shrink-0">1</span>
                      <span><strong className="text-slate-900">ลงชื่อเข้าสู่ระบบ:</strong> เชื่อมต่อด้วยอีเมล Google ระบุชื่อ–โรงเรียน และแต่งชุดอวตารประจำตัว</span>
                    </li>
                    <li className="flex gap-2.5">
                      <span className="w-6 h-6 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs flex items-center justify-center shrink-0">2</span>
                      <span><strong className="text-slate-900">ทำแบบทดสอบก่อนสำรวจ (Pre-Test):</strong> เลือกชุด ๒๐ หรือ ๑๐๐ ข้อ เพื่อบันทึกคะแนนพื้นฐานก่อนเดินชม</span>
                    </li>
                    <li className="flex gap-2.5">
                      <span className="w-6 h-6 rounded-lg bg-emerald-600 text-white font-bold text-xs flex items-center justify-center shrink-0">3</span>
                      <span><strong className="text-slate-900">สำรวจอย่างน้อย ๑๕ แห่ง &amp; ฝึกตำรา:</strong> พูดคุยกับตัวละคร อ่านตำรา ฟังเสียงอ่าน และเล่นมินิเกมทบทวน</span>
                    </li>
                    <li className="flex gap-2.5">
                      <span className="w-6 h-6 rounded-lg bg-violet-600 text-white font-bold text-xs flex items-center justify-center shrink-0">4</span>
                      <span><strong className="text-slate-900">ปลดล็อก Post-Test &amp; รับเกียรติบัตร:</strong> ทำ Post-Test เพื่อเทียบพัฒนาการ (ผ่าน 90% ขึ้นไป ดาวน์โหลดเกียรติบัตร PNG ได้ทันที)</span>
                    </li>
                  </ol>
                </section>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <section className="bg-amber-50/85 border border-amber-200 rounded-2xl p-4 sm:p-5 space-y-2.5">
                  <div className="text-xs font-bold text-amber-800 tracking-wide">ผู้สร้างและพัฒนาสื่อการเรียนรู้</div>
                  <h3 className="font-display text-lg font-bold text-slate-950">
                    ว่าที่ ร.ต. สิวพล ท้าวอินต๊ะ (ครูเวย์บิ๊ก)
                  </h3>
                  <div className="flex flex-wrap items-center gap-3 pt-0.5">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-slate-900 text-amber-300 text-xs sm:text-sm font-semibold">
                      <span>IG : 9way_biig</span>
                    </div>
                    {!sigImgFailed && (
                      <div className="bg-[#FFFDF7] border border-amber-200/90 rounded-xl px-3.5 py-1 flex items-center gap-2.5 shadow-xs">
                        <img
                          src={`${import.meta.env.BASE_URL}assets/aistudio/_________________73ab7c3d.png`}
                          alt="ลายมือชื่อ ว่าที่ ร.ต. สิวพล ท้าวอินต๊ะ (ครูเวย์บิ๊ก)"
                          referrerPolicy="no-referrer"
                          onError={() => setSigImgFailed(true)}
                          className="h-11 w-auto object-contain mix-blend-multiply"
                        />
                        <span className="text-[11px] font-medium text-slate-600 whitespace-nowrap">ลายมือชื่อผู้พัฒนา</span>
                      </div>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed pt-0.5">
                    พัฒนาขึ้นเพื่อส่งเสริมการเรียนรู้คำไวพจน์และวรรณคดีไทยแบบเชิงรุก (Active Learning) ให้นักเรียนสนุกกับการสำรวจ ฟังเสียงอ่านที่ถูกต้อง และเข้าถึงคลังศัพท์มาตรฐานราชบัณฑิตยสถานได้ทุกอุปกรณ์
                  </p>
                </section>

                <section className="bg-emerald-50/85 border border-emerald-200 rounded-2xl p-4 sm:p-5 space-y-2">
                  <div className="text-xs font-bold text-emerald-800 uppercase tracking-wider">ประโยชน์สำหรับครูภาษาไทย</div>
                  <ul className="text-xs sm:text-sm text-slate-700 space-y-1.5 leading-relaxed list-disc list-inside">
                    <li><strong className="text-slate-900">วัดผลสัมฤทธิ์ทางสถิติอัตโนมัติ:</strong> มีผลคะแนน Pre/Post-Test พร้อมคำนวณ Paired Sample t-test และ Cohen&apos;s d แยกตามโรงเรียน</li>
                    <li><strong className="text-slate-900">ติดตามผู้เรียนรายบุคคล:</strong> ดูรายนามผู้เยี่ยมชม คะแนน และจำนวนสถานที่ที่สำรวจได้แบบเรียลไทม์</li>
                    <li><strong className="text-slate-900">คัดกรองจุดอ่อน–ทบทวนคำผิด:</strong> แสดงหมวดที่นักเรียนควรทบทวน และมีระบบรวบรวมคำที่ตอบผิดบ่อยให้ฝึกซ้ำอัตโนมัติ</li>
                  </ul>
                </section>
              </div>
            </div>

            <div className="px-4 sm:px-6 py-3.5 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={welcomeOptOut}
                  onChange={(e) => toggleWelcomeOptOut(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>ไม่แสดงหน้าแนะนำอัตโนมัติในครั้งถัดไป</span>
              </label>
              <div className="flex flex-wrap items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={() => {
                    setShowWelcomeModal(false);
                    setShowFeedbackModal(true);
                  }}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-900 transition-colors"
                >
                  กระดานคำแนะนำ
                </button>
                <button
                  type="button"
                  onClick={() => setShowWelcomeModal(false)}
                  className="px-5 py-2 text-xs sm:text-sm font-bold rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors shadow-sm"
                >
                  เข้าสู่อุทยานคำไวพจน์ →
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Visitor Feedback & Suggestions Board Modal */}
      {showFeedbackModal && (
        <div className="fixed inset-0 z-[75] bg-slate-950/75 backdrop-blur-md flex items-center justify-center p-2 sm:p-5">
          <div className="bg-[#F8F7F4] border border-slate-200 rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-900">
            <div className="px-4 sm:px-6 py-4 bg-slate-950 text-white border-b border-teal-500/35 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="font-display text-lg sm:text-xl font-bold text-white truncate">
                  กระดานคำแนะนำและข้อเสนอแนะพัฒนาเว็บ
                </h2>
                <p className="text-xs sm:text-sm text-teal-200/90 mt-0.5 truncate">
                  ร่วมส่งคำชื่นชม ข้อเสนอแนะ หรือแนะนำคำไวพจน์เพิ่มเติมแก่ครูเวย์บิ๊ก
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFeedbackModal(false)}
                className="px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors shrink-0"
              >
                ปิด
              </button>
            </div>

            <div className="flex-1 overflow-y-auto touch-pan-y custom-scroll p-4 sm:p-6 space-y-5">
              <form
                onSubmit={handleSubmitFeedback}
                className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-display text-base font-bold text-slate-900">
                    เขียนความประทับใจ / ข้อเสนอแนะของคุณ
                  </div>
                  <div className="text-xs text-slate-500">
                    ในนาม: <strong className="text-slate-800">{displayName || user?.displayName || 'ผู้เยี่ยมชม'}</strong>
                    {schoolName ? ` · ${schoolName}` : ''}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      ['praise', 'คำชื่นชม / กำลังใจ'],
                      ['suggestion', 'เสนอแนะพัฒนาเว็บ'],
                      ['vocabulary', 'แนะนำคำศัพท์ / เนื้อหา'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setFbCategory(val)}
                      className={`px-3 py-2 text-xs sm:text-sm font-semibold rounded-xl border transition-colors ${
                        fbCategory === val
                          ? 'border-teal-600 bg-teal-600 text-white shadow-sm'
                          : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-semibold text-slate-600 mr-1">ความพึงพอใจ:</span>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setFbRating(star)}
                        className={`w-8 h-8 rounded-lg text-base font-bold transition-colors ${
                          star <= fbRating
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-100 text-slate-400 hover:bg-slate-200'
                        }`}
                        aria-label={`ให้คะแนน ${star} ดาว`}
                      >
                        ★
                      </button>
                    ))}
                  </div>
                  <span className="text-xs text-slate-500 tabular-nums">{fbMessage.length}/500</span>
                </div>

                <textarea
                  value={fbMessage}
                  onChange={(e) => setFbMessage(e.target.value.slice(0, 500))}
                  maxLength={500}
                  rows={3}
                  placeholder="พิมพ์คำชม ความรู้สึกหลังสำรวจอุทยาน หรือข้อเสนอแนะเพื่อพัฒนาเว็บไซต์เพิ่มเติม..."
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 text-slate-900"
                />

                {fbSubmitNotice && (
                  <div className="text-xs sm:text-sm font-medium text-teal-800 bg-teal-50 border border-teal-200 rounded-xl px-3.5 py-2">
                    {fbSubmitNotice}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {!hasVerifiedAuth ? (
                    <button
                      type="button"
                      onClick={() => {
                        setShowFeedbackModal(false);
                        setShowEntryModal(true);
                      }}
                      className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-slate-900 text-amber-300 hover:bg-slate-800 transition-colors"
                    >
                      เข้าสู่ระบบ Google ก่อนส่งคำแนะนำ
                    </button>
                  ) : (
                    <div className="text-xs text-slate-500">ข้อความจะแสดงบนกระดานคำแนะนำทันที</div>
                  )}
                  <button
                    type="submit"
                    disabled={fbSubmitting || !hasVerifiedAuth}
                    className="px-5 py-2 text-xs sm:text-sm font-bold rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white transition-colors shadow-sm ml-auto"
                  >
                    {fbSubmitting ? 'กำลังส่ง...' : 'ส่งคำแนะนำ'}
                  </button>
                </div>
              </form>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-base font-bold text-slate-900 tabular-nums">
                    ความคิดเห็นจากผู้เยี่ยมชม ({feedbackItems.length})
                  </h3>
                </div>

                {feedbackError ? (
                  <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 text-xs sm:text-sm text-rose-800">
                    {feedbackError}
                  </div>
                ) : feedbackLoading ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                    กำลังโหลดความคิดเห็นจากฐานข้อมูล...
                  </div>
                ) : feedbackItems.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                    {hasVerifiedAuth
                      ? 'ยังไม่มีข้อความคำแนะนำ เชิญร่วมประเดิมข้อความแรกได้เลย!'
                      : 'กรุณาเข้าสู่ระบบด้วยอีเมล Google เพื่อดูและร่วมแสดงความคิดเห็น'}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {feedbackItems.map((item) => {
                      const canDelete = Boolean(isAdmin || (user && item.uid === user.uid));
                      const catLabel =
                        item.category === 'praise'
                          ? 'คำชื่นชม'
                          : item.category === 'vocabulary'
                            ? 'แนะนำคำศัพท์'
                            : 'เสนอแนะพัฒนาเว็บ';
                      const dateLabel = item.createdAtMs
                        ? new Intl.DateTimeFormat('th-TH', {
                            day: 'numeric',
                            month: 'short',
                            year: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          }).format(new Date(item.createdAtMs))
                        : 'เมื่อสักครู่';
                      return (
                        <div
                          key={item.id}
                          className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2 shadow-sm"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-display font-bold text-sm text-slate-900 truncate">
                                {item.displayName}
                                {item.schoolName && (
                                  <span className="font-sans font-normal text-xs text-slate-500 ml-1.5">
                                    · {item.schoolName}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-400">{dateLabel}</div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="px-2 py-0.5 text-[11px] font-semibold rounded-lg bg-teal-50 border border-teal-200 text-teal-800">
                                {catLabel}
                              </span>
                              <span className="text-amber-500 text-xs font-bold tracking-tight tabular-nums">
                                {'★'.repeat(item.rating)}
                              </span>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteFeedback(item.id)}
                                  className="px-2 py-0.5 text-[11px] font-semibold rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 transition-colors"
                                >
                                  ลบ
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                            {item.message}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Teacher Admin Portal Modal */}
      {isAdmin && (
        <AdminPortalModal
          open={showAdminModal}
          onClose={() => setShowAdminModal(false)}
          adminEmail={user?.email || ADMIN_EMAIL}
          wordOverrides={wordOverrides}
          catalogVersion={catalogVersion}
        />
      )}
    </>
  );
}
