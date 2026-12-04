import React, { useEffect, useMemo, useState } from 'react';
import {
  ADMIN_EMAIL,
  batchDeleteAttempts,
  batchDeleteLearners,
  deleteLearnerAndAttempts,
  deleteTestAttempt,
  deleteWordOverride,
  saveWordOverride,
  subscribeAdminAllAttempts,
  subscribeAdminAllLearners,
} from './firebase';
import type {
  CatalogCategory,
  PairedRecord,
  TestAttemptRecord,
  WordOverride,
} from './stats';

interface AdminPortalModalProps {
  open: boolean;
  onClose: () => void;
  adminEmail: string;
  wordOverrides: WordOverride[];
  catalogVersion: number;
}

type AdminTab = 'words' | 'database';
type DbSubTab = 'learners' | 'attempts';

interface WordFormState {
  mode: 'add' | 'edit';
  overrideId?: string;
  catId: string;
  targetWord: string;
  word: string;
  reading: string;
  meaning: string;
  example: string;
}

function formatBytesThai(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTimeThai(ms: number): string {
  if (!ms) return '—';
  try {
    return new Intl.DateTimeFormat('th-TH', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(new Date(ms));
  } catch {
    return '—';
  }
}

export default function AdminPortalModal({
  open,
  onClose,
  adminEmail,
  wordOverrides,
  catalogVersion,
}: AdminPortalModalProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('words');

  // --- Vocabulary Manager State ---
  const [selectedCatId, setSelectedCatId] = useState<string>('ALL');
  const [wordSearch, setWordSearch] = useState('');
  const [onlyModified, setOnlyModified] = useState(false);
  const [wordForm, setWordForm] = useState<WordFormState | null>(null);
  const [wordBusy, setWordBusy] = useState(false);
  const [wordMsg, setWordMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [confirmDeleteWord, setConfirmDeleteWord] = useState<{
    catId: string;
    word: string;
    isCustom: boolean;
    overrideId?: string;
  } | null>(null);

  // --- Database Manager State ---
  const [dbSubTab, setDbSubTab] = useState<DbSubTab>('learners');
  const [adminLearners, setAdminLearners] = useState<PairedRecord[]>([]);
  const [adminAttempts, setAdminAttempts] = useState<TestAttemptRecord[]>([]);
  const [dbLoading, setDbLoading] = useState(false);
  const [dbError, setDbError] = useState('');
  const [dbMsg, setDbMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [dbSearch, setDbSearch] = useState('');
  const [dbSchoolFilter, setDbSchoolFilter] = useState('ALL');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [confirmTarget, setConfirmTarget] = useState<{
    kind: 'single_learner' | 'batch_learners' | 'single_attempt' | 'batch_attempts';
    ids: string[];
    label: string;
  } | null>(null);
  const [dbBusy, setDbBusy] = useState(false);

  // Subscribe to full admin Firestore datasets while portal is open
  useEffect(() => {
    if (!open) return;
    setDbLoading(true);
    setDbError('');
    const unsubLearners = subscribeAdminAllLearners(
      (rows) => {
        setAdminLearners(rows);
        setDbLoading(false);
      },
      (err) => {
        setDbLoading(false);
        setDbError(err instanceof Error ? err.message : 'โหลดข้อมูลผู้เรียนไม่สำเร็จ');
      }
    );
    const unsubAttempts = subscribeAdminAllAttempts(
      (rows) => {
        setAdminAttempts(rows);
      },
      (err) => {
        setDbError((prev) => prev || (err instanceof Error ? err.message : 'โหลดประวัติการสอบไม่สำเร็จ'));
      }
    );
    return () => {
      unsubLearners();
      unsubAttempts();
    };
  }, [open]);

  // Clear selections when switching DB sub-tabs
  useEffect(() => {
    setSelectedIds(new Set());
    setConfirmTarget(null);
  }, [dbSubTab]);

  // Read live catalog from index.html bridge
  const catalog: CatalogCategory[] = useMemo(() => {
    void catalogVersion;
    void wordOverrides;
    if (!open) return [];
    const fn = window.__SYNONYM_GET_CATALOG__;
    return typeof fn === 'function' ? fn() : [];
  }, [open, catalogVersion, wordOverrides]);

  const totalCurrentWords = useMemo(
    () => catalog.reduce((acc, c) => acc + (c.wordsObj?.length || 0), 0),
    [catalog]
  );

  // Index overrides for quick lookup
  const overrideMap = useMemo(() => {
    const byCatTarget = new Map<string, WordOverride>();
    const deletedByCat = new Map<string, WordOverride[]>();
    const addedByCat = new Map<string, WordOverride[]>();
    for (const ov of wordOverrides) {
      if (ov.action === 'delete') {
        const list = deletedByCat.get(ov.catId) || [];
        list.push(ov);
        deletedByCat.set(ov.catId, list);
      } else if (ov.action === 'add') {
        const list = addedByCat.get(ov.catId) || [];
        list.push(ov);
        addedByCat.set(ov.catId, list);
      } else if (ov.action === 'edit') {
        byCatTarget.set(`${ov.catId}::${ov.targetWord}`, ov);
        byCatTarget.set(`${ov.catId}::${ov.word}`, ov);
      }
    }
    return { byCatTarget, deletedByCat, addedByCat };
  }, [wordOverrides]);

  const wordRows = useMemo(() => {
    const q = wordSearch.trim().toLowerCase();
    const rows: {
      key: string;
      catId: string;
      catTitle: string;
      groupTitle: string;
      word: string;
      targetWord: string;
      reading: string;
      meaning: string;
      example: string;
      ref?: string;
      status: 'base' | 'added' | 'edited' | 'deleted';
      overrideId?: string;
    }[] = [];

    const catsToScan =
      selectedCatId === 'ALL' ? catalog : catalog.filter((c) => c.id === selectedCatId);

    for (const cat of catsToScan) {
      for (const w of cat.wordsObj || []) {
        const customOv = w.isCustom
          ? (overrideMap.addedByCat.get(cat.id) || []).find((o) => o.word === w.word)
          : undefined;
        const editOv = !w.isCustom
          ? overrideMap.byCatTarget.get(`${cat.id}::${w.word}`)
          : undefined;

        const status: 'base' | 'added' | 'edited' = customOv
          ? 'added'
          : editOv
            ? 'edited'
            : 'base';

        if (onlyModified && status === 'base') continue;
        if (q) {
          const hay = `${w.word} ${w.reading} ${w.meaning} ${cat.title} ${cat.groupTitle}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }

        rows.push({
          key: `${cat.id}::${status}::${w.word}`,
          catId: cat.id,
          catTitle: cat.title,
          groupTitle: cat.groupTitle,
          word: w.word,
          targetWord: editOv?.targetWord || w.word,
          reading: w.reading || '',
          meaning: w.meaning || '',
          example: w.example || '',
          ref: w.ref || '',
          status,
          overrideId: customOv?.id || editOv?.id,
        });
      }

      // Also list deleted (hidden) base words so admin can restore them anytime
      const deletedList = overrideMap.deletedByCat.get(cat.id) || [];
      for (const delOv of deletedList) {
        const baseItem = (cat.baseWordsObj || []).find((bw) => bw.word === delOv.targetWord);
        if (q) {
          const hay = `${delOv.targetWord} ${baseItem?.meaning || ''} ${cat.title}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        rows.push({
          key: `${cat.id}::deleted::${delOv.id}`,
          catId: cat.id,
          catTitle: cat.title,
          groupTitle: cat.groupTitle,
          word: delOv.targetWord,
          targetWord: delOv.targetWord,
          reading: baseItem?.reading || '',
          meaning: baseItem?.meaning || 'ถูกลบ/ซ่อนโดยแอดมิน',
          example: baseItem?.example || '',
          status: 'deleted',
          overrideId: delOv.id,
        });
      }
    }

    return rows;
  }, [catalog, selectedCatId, wordSearch, onlyModified, overrideMap]);

  const visibleWordRows = useMemo(() => wordRows.slice(0, 150), [wordRows]);

  // --- DB Computations ---
  const totalBytesEstimate = useMemo(() => {
    const lBytes = adminLearners.reduce((s, r) => s + (r.approxBytes || 256), 0);
    const aBytes = adminAttempts.reduce((s, r) => s + (r.approxBytes || 220), 0);
    const oBytes = wordOverrides.reduce((s, r) => s + (r.approxBytes || 220), 0);
    return lBytes + aBytes + oBytes;
  }, [adminLearners, adminAttempts, wordOverrides]);

  const dbUniqueSchools = useMemo(() => {
    const s = new Set<string>();
    adminLearners.forEach((r) => {
      if (r.schoolName) s.add(r.schoolName);
    });
    adminAttempts.forEach((a) => {
      if (a.schoolName) s.add(a.schoolName);
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'th'));
  }, [adminLearners, adminAttempts]);

  const filteredLearners = useMemo(() => {
    const q = dbSearch.trim().toLowerCase();
    return adminLearners.filter((r) => {
      if (dbSchoolFilter !== 'ALL' && r.schoolName !== dbSchoolFilter) return false;
      if (!q) return true;
      return (
        r.displayName.toLowerCase().includes(q) ||
        r.schoolName.toLowerCase().includes(q) ||
        r.groupName.toLowerCase().includes(q) ||
        r.id.toLowerCase().includes(q)
      );
    });
  }, [adminLearners, dbSearch, dbSchoolFilter]);

  const filteredAttempts = useMemo(() => {
    const q = dbSearch.trim().toLowerCase();
    return adminAttempts.filter((a) => {
      if (dbSchoolFilter !== 'ALL' && a.schoolName !== dbSchoolFilter) return false;
      if (!q) return true;
      return (
        a.displayName.toLowerCase().includes(q) ||
        a.schoolName.toLowerCase().includes(q) ||
        a.learnerId.toLowerCase().includes(q)
      );
    });
  }, [adminAttempts, dbSearch, dbSchoolFilter]);

  const currentVisibleIds = useMemo(
    () =>
      dbSubTab === 'learners'
        ? filteredLearners.map((r) => r.id)
        : filteredAttempts.map((a) => a.id),
    [dbSubTab, filteredLearners, filteredAttempts]
  );

  const allVisibleSelected =
    currentVisibleIds.length > 0 && currentVisibleIds.every((id) => selectedIds.has(id));

  function toggleSelectOne(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAllVisible() {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        currentVisibleIds.forEach((id) => next.delete(id));
      } else {
        currentVisibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  }

  // --- Word CRUD Handlers ---
  async function handleSubmitWordForm(e: React.FormEvent) {
    e.preventDefault();
    if (!wordForm) return;
    setWordMsg(null);
    setWordBusy(true);
    try {
      await saveWordOverride({
        id: wordForm.overrideId,
        action: wordForm.mode,
        catId: wordForm.catId,
        targetWord: wordForm.mode === 'edit' ? wordForm.targetWord : '',
        word: wordForm.word,
        reading: wordForm.reading,
        meaning: wordForm.meaning,
        example: wordForm.example,
      });
      setWordMsg({
        type: 'ok',
        text:
          wordForm.mode === 'add'
            ? `เพิ่มคำว่า “${wordForm.word.trim()}” และซิงค์ไปยังตำรา แผนที่ ข้อสอบ และมินิเกมแล้ว`
            : `แก้ไขคำว่า “${wordForm.word.trim()}” และซิงค์ทั้งระบบเรียบร้อยแล้ว`,
      });
      setWordForm(null);
    } catch (err) {
      setWordMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'บันทึกคำศัพท์ไม่สำเร็จ',
      });
    } finally {
      setWordBusy(false);
    }
  }

  async function handleConfirmDeleteWord() {
    if (!confirmDeleteWord) return;
    setWordBusy(true);
    setWordMsg(null);
    try {
      if (confirmDeleteWord.isCustom && confirmDeleteWord.overrideId) {
        await deleteWordOverride(confirmDeleteWord.overrideId);
        setWordMsg({
          type: 'ok',
          text: `ลบคำที่เพิ่มใหม่ “${confirmDeleteWord.word}” ออกจากระบบแล้ว`,
        });
      } else {
        await saveWordOverride({
          action: 'delete',
          catId: confirmDeleteWord.catId,
          targetWord: confirmDeleteWord.word,
        });
        setWordMsg({
          type: 'ok',
          text: `ลบ/ซ่อนคำว่า “${confirmDeleteWord.word}” จากทุกส่วนในระบบแล้ว (กู้คืนได้ทุกเมื่อ)`,
        });
      }
      setConfirmDeleteWord(null);
    } catch (err) {
      setWordMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'ลบคำศัพท์ไม่สำเร็จ',
      });
    } finally {
      setWordBusy(false);
    }
  }

  async function handleRestoreWord(overrideId: string, wordLabel: string) {
    setWordBusy(true);
    setWordMsg(null);
    try {
      await deleteWordOverride(overrideId);
      setWordMsg({
        type: 'ok',
        text: `คืนค่าคำว่า “${wordLabel}” กลับเป็นข้อมูลต้นฉบับแล้ว`,
      });
    } catch (err) {
      setWordMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'คืนค่าคำศัพท์ไม่สำเร็จ',
      });
    } finally {
      setWordBusy(false);
    }
  }

  // --- DB Delete Handlers ---
  async function executeDbDelete() {
    if (!confirmTarget) return;
    setDbBusy(true);
    setDbMsg(null);
    try {
      if (confirmTarget.kind === 'single_learner') {
        const res = await deleteLearnerAndAttempts(confirmTarget.ids[0]);
        setDbMsg({
          type: 'ok',
          text: `ลบข้อมูลผู้เรียนและประวัติการสอบที่เกี่ยวข้อง ${res.deletedAttempts} รายการออกจาก Firebase แล้ว`,
        });
      } else if (confirmTarget.kind === 'batch_learners') {
        const res = await batchDeleteLearners(confirmTarget.ids);
        setDbMsg({
          type: 'ok',
          text: `ลบผู้เรียน ${res.deletedLearners} คน และประวัติการสอบ ${res.deletedAttempts} รายการเรียบร้อยแล้ว`,
        });
        setSelectedIds(new Set());
      } else if (confirmTarget.kind === 'single_attempt') {
        await deleteTestAttempt(confirmTarget.ids[0]);
        setDbMsg({
          type: 'ok',
          text: 'ลบประวัติการสอบรายครั้งเรียบร้อยแล้ว',
        });
      } else if (confirmTarget.kind === 'batch_attempts') {
        const cnt = await batchDeleteAttempts(confirmTarget.ids);
        setDbMsg({
          type: 'ok',
          text: `ลบประวัติการสอบที่เลือก ${cnt} รายการเรียบร้อยแล้ว`,
        });
        setSelectedIds(new Set());
      }
      setConfirmTarget(null);
    } catch (err) {
      setDbMsg({
        type: 'err',
        text: err instanceof Error ? err.message : 'ลบข้อมูลจาก Firebase ไม่สำเร็จ',
      });
    } finally {
      setDbBusy(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-5">
      <div className="bg-[#F8F7F4] border border-amber-400/50 rounded-2xl shadow-2xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden text-slate-900">
        {/* Top Admin Bar */}
        <div className="px-4 sm:px-6 py-4 bg-slate-950 text-white border-b border-amber-500/30 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-amber-300">
              Admin Console · สิทธิ์ผู้ดูแลหลัก ({adminEmail || ADMIN_EMAIL})
            </div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-white mt-0.5">
              ระบบจัดการคลังคำไวพจน์และฐานข้อมูล Firebase
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 transition-colors"
          >
            ปิดหน้าแอดมิน
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-4 sm:px-6 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('words')}
              className={`px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-colors ${
                activeTab === 'words'
                  ? 'bg-slate-900 text-amber-300 shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              จัดการคำไวพจน์ทั้งระบบ ({totalCurrentWords.toLocaleString()} คำ · แก้ไขคลาวด์ {wordOverrides.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('database')}
              className={`px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl transition-colors ${
                activeTab === 'database'
                  ? 'bg-slate-900 text-amber-300 shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              จัดการข้อมูล Firebase ({adminLearners.length} คน · {adminAttempts.length} ครั้ง)
            </button>
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            พื้นที่ใช้ไปโดยประมาณ: {formatBytesThai(totalBytesEstimate)} / 1 GB (Spark Free)
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto touch-pan-y custom-scroll p-4 sm:p-6 space-y-4">
          {activeTab === 'words' ? (
            <>
              {/* Word Manager Controls */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      เพิ่ม แก้ไข หรือลบ/ซ่อนคำไวพจน์ (ซิงค์คลาวด์ทันที)
                    </h3>
                    <p className="text-xs text-slate-600">
                      การเปลี่ยนแปลงมีผลทันทีกับตำราคำไวพจน์ ตัวละครในแผนที่ ข้อสอบ Pre/Post-Test, Flashcard และเกมจับคู่สำหรับผู้เรียนทุกคน
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const fallbackCat =
                        selectedCatId !== 'ALL' ? selectedCatId : catalog[0]?.id || 'sun';
                      setWordForm({
                        mode: 'add',
                        catId: fallbackCat,
                        targetWord: '',
                        word: '',
                        reading: '',
                        meaning: '',
                        example: '',
                      });
                      setWordMsg(null);
                    }}
                    className="px-4 py-2 text-xs sm:text-sm font-bold rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-colors shrink-0"
                  >
                    + เพิ่มคำไวพจน์ใหม่
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                  <select
                    aria-label="เลือกหมวดหมู่คำไวพจน์"
                    value={selectedCatId}
                    onChange={(e) => setSelectedCatId(e.target.value)}
                    className="md:col-span-5 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="ALL">ทุกหมวดหมู่ ({catalog.length} หมวด)</option>
                    {catalog.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.title} ({cat.wordsObj.length} คำ) · {cat.groupTitle}
                      </option>
                    ))}
                  </select>
                  <input
                    type="search"
                    value={wordSearch}
                    onChange={(e) => setWordSearch(e.target.value)}
                    placeholder="ค้นหาคำศัพท์ คำอ่าน หรือความหมาย..."
                    className="md:col-span-4 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                  <label className="md:col-span-3 flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer px-2">
                    <input
                      type="checkbox"
                      checked={onlyModified}
                      onChange={(e) => setOnlyModified(e.target.checked)}
                      className="w-4 h-4 accent-amber-600 rounded"
                    />
                    <span>เฉพาะคำที่แก้ไข/เพิ่ม/ลบ ({wordOverrides.length})</span>
                  </label>
                </div>
              </div>

              {wordMsg && (
                <div
                  className={`rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-medium ${
                    wordMsg.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-rose-50 border-rose-300 text-rose-800'
                  }`}
                >
                  {wordMsg.text}
                </div>
              )}

              {/* Inline Add/Edit Word Form */}
              {wordForm && (
                <form
                  onSubmit={handleSubmitWordForm}
                  className="bg-amber-50/90 border border-amber-300 rounded-2xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-display text-sm sm:text-base font-bold text-slate-900">
                      {wordForm.mode === 'add'
                        ? 'เพิ่มคำไวพจน์ใหม่ลงคลาวด์'
                        : `แก้ไขคำศัพท์: ${wordForm.targetWord}`}
                    </div>
                    <button
                      type="button"
                      onClick={() => setWordForm(null)}
                      className="px-3 py-1 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                    >
                      ยกเลิก
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        หมวดหมู่คำไวพจน์
                      </label>
                      <select
                        value={wordForm.catId}
                        disabled={wordForm.mode === 'edit'}
                        onChange={(e) => setWordForm({ ...wordForm, catId: e.target.value })}
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl text-slate-900 disabled:opacity-60"
                      >
                        {catalog.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.title} ({cat.id})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        คำไวพจน์ <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={wordForm.word}
                        onChange={(e) => setWordForm({ ...wordForm, word: e.target.value })}
                        placeholder="เช่น ทิวากร"
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        คำอ่าน
                      </label>
                      <input
                        type="text"
                        maxLength={120}
                        value={wordForm.reading}
                        onChange={(e) => setWordForm({ ...wordForm, reading: e.target.value })}
                        placeholder="เช่น ทิ-วา-กอน"
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        ความหมาย / นัยยะ <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={240}
                        value={wordForm.meaning}
                        onChange={(e) => setWordForm({ ...wordForm, meaning: e.target.value })}
                        placeholder="เช่น พระอาทิตย์ ผู้ทำความสว่างในเวลากลางวัน"
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        ตัวอย่างการใช้ / ประโยค
                      </label>
                      <input
                        type="text"
                        maxLength={320}
                        value={wordForm.example}
                        onChange={(e) => setWordForm({ ...wordForm, example: e.target.value })}
                        placeholder="เช่น ทิวากรทอแสงอรุณรุ่งทั่วอุทยาน"
                        className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-300 rounded-xl text-slate-900"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="submit"
                      disabled={wordBusy}
                      className="px-5 py-2 text-xs sm:text-sm font-bold rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 disabled:opacity-60"
                    >
                      {wordBusy ? 'กำลังบันทึกขึ้นคลาวด์...' : 'บันทึกและซิงค์ทั้งระบบ'}
                    </button>
                  </div>
                </form>
              )}

              {/* Inline Delete Word Confirmation */}
              {confirmDeleteWord && (
                <div className="bg-rose-50 border border-rose-300 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs sm:text-sm text-rose-900 font-medium">
                    ยืนยัน{confirmDeleteWord.isCustom ? 'ลบถาวร' : 'ลบ/ซ่อน'}คำว่า{' '}
                    <span className="font-bold">“{confirmDeleteWord.word}”</span> จากหมวด{' '}
                    <span className="font-bold">{confirmDeleteWord.catId}</span> หรือไม่?
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteWord(null)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-300 bg-white text-slate-700"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={wordBusy}
                      onClick={handleConfirmDeleteWord}
                      className="px-4 py-1.5 text-xs font-bold rounded-xl bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-60"
                    >
                      {wordBusy ? 'กำลังดำเนินการ...' : 'ยืนยันลบคำนี้'}
                    </button>
                  </div>
                </div>
              )}

              {/* Words Table */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600 tabular-nums">
                  <span>
                    แสดงผล {visibleWordRows.length} จาก {wordRows.length} คำที่ตรงเงื่อนไข
                  </span>
                  {wordRows.length > 150 && (
                    <span className="text-amber-700 font-medium">
                      กรองตามหมวดหมู่หรือพิมพ์คำค้นหาเพื่อดูรายการเฉพาะเจาะจง
                    </span>
                  )}
                </div>

                {visibleWordRows.length === 0 ? (
                  <div className="p-6 text-center text-sm text-slate-500">
                    ไม่พบคำศัพท์ที่ตรงกับการค้นหา
                  </div>
                ) : (
                  <div className="overflow-x-auto touch-pan-x">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                        <tr>
                          <th className="py-2.5 px-4 font-semibold">คำศัพท์ / สถานะ</th>
                          <th className="py-2.5 px-3 font-semibold">หมวดหมู่</th>
                          <th className="py-2.5 px-3 font-semibold">คำอ่าน & ความหมาย</th>
                          <th className="py-2.5 px-4 font-semibold text-right w-48">จัดการ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleWordRows.map((row) => (
                          <tr
                            key={row.key}
                            className={
                              row.status === 'deleted'
                                ? 'bg-rose-50/50 text-slate-400'
                                : row.status === 'added'
                                  ? 'bg-emerald-50/40'
                                  : row.status === 'edited'
                                    ? 'bg-amber-50/50'
                                    : 'hover:bg-slate-50'
                            }
                          >
                            <td className="py-2.5 px-4 align-top">
                              <div
                                className={`font-bold text-slate-900 ${
                                  row.status === 'deleted' ? 'line-through text-rose-700' : ''
                                }`}
                              >
                                {row.word}
                              </div>
                              <div className="text-[11px] mt-0.5">
                                {row.status === 'added' && (
                                  <span className="text-emerald-700 font-semibold">เพิ่มใหม่บนคลาวด์</span>
                                )}
                                {row.status === 'edited' && (
                                  <span className="text-amber-700 font-semibold">
                                    แก้ไขจาก “{row.targetWord}”
                                  </span>
                                )}
                                {row.status === 'deleted' && (
                                  <span className="text-rose-700 font-semibold">ซ่อน/ลบออกจากระบบแล้ว</span>
                                )}
                                {row.status === 'base' && (
                                  <span className="text-slate-400">คลังตั้งต้น</span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 align-top">
                              <div className="font-medium text-slate-800">{row.catTitle}</div>
                              <div className="text-[11px] text-slate-500">{row.groupTitle}</div>
                            </td>
                            <td className="py-2.5 px-3 align-top">
                              {row.reading && (
                                <div className="text-[11px] text-slate-500">[{row.reading}]</div>
                              )}
                              <div className="text-slate-800">{row.meaning}</div>
                              {row.example && (
                                <div className="text-[11px] text-slate-500 italic mt-0.5">
                                  “{row.example}”
                                </div>
                              )}
                              {row.ref && (
                                <div className="text-[11px] text-slate-400 mt-0.5">
                                  อ้างอิง: {row.ref}
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-4 align-top text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {row.status !== 'deleted' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmDeleteWord(null);
                                        setWordForm({
                                          mode: row.status === 'added' ? 'add' : 'edit',
                                          overrideId: row.overrideId,
                                          catId: row.catId,
                                          targetWord: row.targetWord,
                                          word: row.word,
                                          reading: row.reading,
                                          meaning: row.meaning,
                                          example: row.example,
                                        });
                                      }}
                                      className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-amber-50 text-slate-800"
                                    >
                                      แก้ไข
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setWordForm(null);
                                        setConfirmDeleteWord({
                                          catId: row.catId,
                                          word: row.targetWord || row.word,
                                          isCustom: row.status === 'added',
                                          overrideId: row.overrideId,
                                        });
                                      }}
                                      className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
                                    >
                                      ลบ
                                    </button>
                                  </>
                                )}
                                {(row.status === 'edited' || row.status === 'deleted') &&
                                  row.overrideId && (
                                    <button
                                      type="button"
                                      disabled={wordBusy}
                                      onClick={() => handleRestoreWord(row.overrideId!, row.word)}
                                      className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800"
                                    >
                                      คืนค่าเดิม
                                    </button>
                                  )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Database Overview Metrics Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
                  <div className="text-xs text-slate-500">โปรไฟล์ผู้เรียน (learnerResults)</div>
                  <div className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
                    {adminLearners.length.toLocaleString()} <span className="text-xs font-normal text-slate-500">รายการ</span>
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
                  <div className="text-xs text-slate-500">ประวัติการสอบ (testAttempts)</div>
                  <div className="font-display text-2xl font-bold text-slate-900 tabular-nums mt-0.5">
                    {adminAttempts.length.toLocaleString()} <span className="text-xs font-normal text-slate-500">รายการ</span>
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
                  <div className="text-xs text-slate-500">คำศัพท์แก้ไขบนคลาวด์ (wordOverrides)</div>
                  <div className="font-display text-2xl font-bold text-amber-700 tabular-nums mt-0.5">
                    {wordOverrides.length.toLocaleString()} <span className="text-xs font-normal text-slate-500">รายการ</span>
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-2xl p-3.5">
                  <div className="text-xs text-slate-500">ปริมาณข้อมูลโดยประมาณ</div>
                  <div className="font-display text-2xl font-bold text-emerald-700 tabular-nums mt-0.5">
                    {formatBytesThai(totalBytesEstimate)}
                  </div>
                </div>
              </div>

              {/* Sub-tab & Filter Bar */}
              <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setDbSubTab('learners')}
                      className={`px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-xl transition-colors ${
                        dbSubTab === 'learners'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      โปรไฟล์ผู้เรียน ({filteredLearners.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDbSubTab('attempts')}
                      className={`px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-xl transition-colors ${
                        dbSubTab === 'attempts'
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                      }`}
                    >
                      ประวัติการสอบรายครั้ง ({filteredAttempts.length})
                    </button>
                  </div>

                  {selectedIds.size > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmTarget({
                          kind: dbSubTab === 'learners' ? 'batch_learners' : 'batch_attempts',
                          ids: Array.from(selectedIds),
                          label: `${selectedIds.size} รายการที่เลือก`,
                        })
                      }
                      className="px-4 py-1.5 text-xs sm:text-sm font-bold rounded-xl bg-rose-600 hover:bg-rose-500 text-white transition-colors"
                    >
                      ลบที่เลือก ({selectedIds.size} รายการ)
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <select
                    aria-label="กรองตามโรงเรียน"
                    value={dbSchoolFilter}
                    onChange={(e) => setDbSchoolFilter(e.target.value)}
                    className="sm:col-span-5 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900"
                  >
                    <option value="ALL">ทุกโรงเรียน ({dbUniqueSchools.length})</option>
                    {dbUniqueSchools.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <input
                    type="search"
                    value={dbSearch}
                    onChange={(e) => setDbSearch(e.target.value)}
                    placeholder="ค้นหาชื่อผู้เรียน โรงเรียน ห้อง หรือ Document ID..."
                    className="sm:col-span-7 px-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-300 rounded-xl text-slate-900"
                  />
                </div>
              </div>

              {dbMsg && (
                <div
                  className={`rounded-xl border px-4 py-2.5 text-xs sm:text-sm font-medium ${
                    dbMsg.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-rose-50 border-rose-300 text-rose-800'
                  }`}
                >
                  {dbMsg.text}
                </div>
              )}

              {/* Inline Confirmation Bar for Single or Batch DB Deletion */}
              {confirmTarget && (
                <div className="bg-rose-50 border border-rose-300 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs sm:text-sm text-rose-900 font-medium">
                    ยืนยันการลบถาวรจาก Firebase:{' '}
                    <span className="font-bold">{confirmTarget.label}</span>
                    {confirmTarget.kind.includes('learner') &&
                      ' (จะลบประวัติการสอบ testAttempts ของผู้เรียนที่เลือกออกทั้งหมดด้วย)'}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmTarget(null)}
                      className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-300 bg-white text-slate-700"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="button"
                      disabled={dbBusy}
                      onClick={executeDbDelete}
                      className="px-4 py-1.5 text-xs font-bold rounded-xl bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-60"
                    >
                      {dbBusy ? 'กำลังลบ...' : 'ยืนยันลบถาวร'}
                    </button>
                  </div>
                </div>
              )}

              {dbError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs sm:text-sm text-rose-800">
                  {dbError}
                </div>
              )}

              {/* Database Table */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                {dbLoading ? (
                  <div className="p-6 text-center text-sm text-slate-500">
                    กำลังดึงข้อมูลจาก Firebase Firestore...
                  </div>
                ) : dbSubTab === 'learners' ? (
                  filteredLearners.length === 0 ? (
                    <div className="p-6 text-center text-sm text-slate-500">
                      ไม่พบโปรไฟล์ผู้เรียนที่ตรงเงื่อนไข
                    </div>
                  ) : (
                    <div className="overflow-x-auto touch-pan-x">
                      <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                          <tr>
                            <th className="py-2.5 px-3 w-10 text-center">
                              <input
                                type="checkbox"
                                aria-label="เลือกทั้งหมด"
                                checked={allVisibleSelected}
                                onChange={toggleSelectAllVisible}
                                className="w-4 h-4 accent-rose-600 rounded"
                              />
                            </th>
                            <th className="py-2.5 px-3 font-semibold">ผู้เรียน & โรงเรียน</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Pre / Post</th>
                            <th className="py-2.5 px-3 font-semibold text-right">สำรวจ</th>
                            <th className="py-2.5 px-3 font-semibold text-right">อัปเดตล่าสุด</th>
                            <th className="py-2.5 px-4 font-semibold text-right w-24">ลบ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 tabular-nums">
                          {filteredLearners.map((r) => (
                            <tr key={r.id} className="hover:bg-slate-50">
                              <td className="py-2.5 px-3 text-center">
                                <input
                                  type="checkbox"
                                  aria-label={`เลือก ${r.displayName}`}
                                  checked={selectedIds.has(r.id)}
                                  onChange={() => toggleSelectOne(r.id)}
                                  className="w-4 h-4 accent-rose-600 rounded"
                                />
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-slate-900">{r.displayName}</div>
                                <div className="text-[11px] text-slate-500">
                                  {r.schoolName || 'ไม่ระบุโรงเรียน'}
                                  {r.groupName ? ` · ${r.groupName}` : ''}
                                  {!r.sharedForAnalytics ? ' · (ไม่เผยแพร่ในรายนาม)' : ''}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <span className="text-slate-700">
                                  {r.preScore !== null ? `${r.preScore.toFixed(0)}%` : '—'}
                                </span>
                                <span className="mx-1 text-slate-400">/</span>
                                <span className="font-semibold text-emerald-700">
                                  {r.postScore !== null ? `${r.postScore.toFixed(0)}%` : '—'}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-right text-slate-600">
                                {r.exploredCount} แห่ง
                              </td>
                              <td className="py-2.5 px-3 text-right text-xs text-slate-500">
                                {formatDateTimeThai(r.updatedAtMs || 0)}
                              </td>
                              <td className="py-2.5 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmTarget({
                                      kind: 'single_learner',
                                      ids: [r.id],
                                      label: `${r.displayName} (${r.schoolName || 'ไม่ระบุ'})`,
                                    })
                                  }
                                  className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
                                >
                                  ลบ
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : filteredAttempts.length === 0 ? (
                  <div className="p-6 text-center text-sm text-slate-500">
                    ไม่พบประวัติการสอบที่ตรงเงื่อนไข
                  </div>
                ) : (
                  <div className="overflow-x-auto touch-pan-x">
                    <table className="w-full text-left text-xs sm:text-sm">
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                        <tr>
                          <th className="py-2.5 px-3 w-10 text-center">
                            <input
                              type="checkbox"
                              aria-label="เลือกทั้งหมด"
                              checked={allVisibleSelected}
                              onChange={toggleSelectAllVisible}
                              className="w-4 h-4 accent-rose-600 rounded"
                            />
                          </th>
                          <th className="py-2.5 px-3 font-semibold">ผู้สอบ & โรงเรียน</th>
                          <th className="py-2.5 px-3 font-semibold">รอบ / ชุด</th>
                          <th className="py-2.5 px-3 font-semibold text-right">คะแนน</th>
                          <th className="py-2.5 px-3 font-semibold text-right">วันเวลาที่ส่ง</th>
                          <th className="py-2.5 px-4 font-semibold text-right w-24">ลบ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 tabular-nums">
                        {filteredAttempts.map((a) => (
                          <tr key={a.id} className="hover:bg-slate-50">
                            <td className="py-2.5 px-3 text-center">
                              <input
                                type="checkbox"
                                aria-label={`เลือกประวัติการสอบของ ${a.displayName}`}
                                checked={selectedIds.has(a.id)}
                                onChange={() => toggleSelectOne(a.id)}
                                className="w-4 h-4 accent-rose-600 rounded"
                              />
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-slate-900">{a.displayName}</div>
                              <div className="text-[11px] text-slate-500">{a.schoolName}</div>
                            </td>
                            <td className="py-2.5 px-3">
                              <span
                                className={`font-semibold ${
                                  a.phase === 'post' ? 'text-emerald-700' : 'text-amber-700'
                                }`}
                              >
                                {a.phase === 'post' ? 'Post-Test' : 'Pre-Test'}
                              </span>
                              <span className="text-xs text-slate-500"> · {a.modeSize} ข้อ</span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-semibold text-slate-900">
                              {a.score}/{a.total} ({a.percentage.toFixed(0)}%)
                            </td>
                            <td className="py-2.5 px-3 text-right text-xs text-slate-500">
                              {formatDateTimeThai(a.createdAtMs)}
                            </td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmTarget({
                                    kind: 'single_attempt',
                                    ids: [a.id],
                                    label: `${a.phase === 'post' ? 'Post' : 'Pre'}-Test ของ ${a.displayName} (${a.percentage.toFixed(0)}%)`,
                                  })
                                }
                                className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700"
                              >
                                ลบ
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
