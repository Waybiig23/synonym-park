export type AvatarIdentity = 'male' | 'female' | 'lgbtq';
export type AvatarColor =
  | 'navy_gold'
  | 'ruby_gold'
  | 'emerald_jade'
  | 'violet_silver'
  | 'lotus_pink'
  | 'rainbow_pride';

export const AVATAR_IDENTITIES: readonly {
  id: AvatarIdentity;
  label: string;
  shortLabel: string;
  symbol: string;
}[] = [
  { id: 'male', label: 'ชาย', shortLabel: 'ชาย', symbol: '♂' },
  { id: 'female', label: 'หญิง', shortLabel: 'หญิง', symbol: '♀' },
  { id: 'lgbtq', label: 'เพศทางเลือก', shortLabel: 'ทางเลือก', symbol: '✦' },
];

export const AVATAR_COLORS: readonly {
  id: AvatarColor;
  label: string;
  robeTop: string;
  robeBot: string;
  pants: string;
  sbai: string;
  sbaiEdge: string;
}[] = [
  { id: 'navy_gold', label: 'คราม–ทอง', robeTop: '#2563EB', robeBot: '#1E3A8A', pants: '#0F172A', sbai: '#FACC15', sbaiEdge: '#FEF9C3' },
  { id: 'ruby_gold', label: 'ทับทิม–ทอง', robeTop: '#DC2626', robeBot: '#7F1D1D', pants: '#450A0A', sbai: '#FACC15', sbaiEdge: '#FFFBEB' },
  { id: 'emerald_jade', label: 'มรกต–หยก', robeTop: '#059669', robeBot: '#065F46', pants: '#022C22', sbai: '#FDE047', sbaiEdge: '#ECFDF5' },
  { id: 'violet_silver', label: 'นิล–เงิน', robeTop: '#7C3AED', robeBot: '#4C1D95', pants: '#1E1B4B', sbai: '#E2E8F0', sbaiEdge: '#F8FAFC' },
  { id: 'lotus_pink', label: 'บัวชมพู–ทอง', robeTop: '#EC4899', robeBot: '#9D174D', pants: '#500724', sbai: '#FEF3C7', sbaiEdge: '#FFFFFF' },
  { id: 'rainbow_pride', label: 'รุ้งประกาย', robeTop: '#4F46E5', robeBot: '#7C3AED', pants: '#1E1B4B', sbai: '#F472B6', sbaiEdge: '#FEF08A' },
];

export interface PairedRecord {
  id: string;
  uid?: string;
  displayName: string;
  schoolName: string;
  groupName: string;
  avatarIdentity?: AvatarIdentity;
  avatarColor?: AvatarColor;
  preScore: number | null;
  preRaw?: number | null;
  preTotal?: number | null;
  postScore: number | null;
  postRaw?: number | null;
  postTotal?: number | null;
  exploredCount: number;
  sharedForAnalytics?: boolean;
  updatedAtMs?: number;
  approxBytes?: number;
}

export type WordOverrideAction = 'add' | 'edit' | 'delete';

export interface WordOverride {
  id: string;
  action: WordOverrideAction;
  catId: string;
  targetWord: string;
  word: string;
  reading: string;
  meaning: string;
  example: string;
  updatedByUid: string;
  createdAtMs: number;
  updatedAtMs: number;
  approxBytes?: number;
}

export interface TestAttemptRecord {
  id: string;
  uid: string;
  learnerId: string;
  displayName: string;
  schoolName: string;
  phase: 'pre' | 'post';
  modeSize: 20 | 100;
  score: number;
  total: number;
  percentage: number;
  exploredAtAttempt: number;
  createdAtMs: number;
  approxBytes?: number;
}

export interface CatalogWordItem {
  word: string;
  reading: string;
  meaning: string;
  example: string;
  ref?: string;
  isCustom?: boolean;
  isEdited?: boolean;
}

export type FeedbackCategory = 'praise' | 'suggestion' | 'vocabulary';

export interface VisitorFeedback {
  id: string;
  uid: string;
  displayName: string;
  schoolName: string;
  category: FeedbackCategory;
  rating: number;
  message: string;
  createdAtMs: number;
}

export interface CatalogCategory {
  id: string;
  groupTitle: string;
  subTitle: string;
  title: string;
  wordsObj: CatalogWordItem[];
  baseWordsObj?: CatalogWordItem[];
}

export interface PairedSignificanceResult {
  n: number;
  meanPre: number | null;
  meanPost: number | null;
  meanDiff: number | null;
  sdDiff: number | null;
  tStat: number | null;
  df: number | null;
  pValue: number | null;
  cohensD: number | null;
  isSignificant05: boolean;
  isSignificant01: boolean;
  headline: string;
  summaryText: string;
}

// Lanczos log-gamma approximation for accurate two-tailed Student's t p-value
function logGamma(z: number): number {
  const g = 7;
  const p = [
    0.99999999999980993,
    676.5203681218851,
    -1259.1392167224028,
    771.32342877765313,
    -176.61502916214059,
    12.507343278686905,
    -0.13857109526572012,
    9.9843695780195716e-6,
    1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return Math.log(Math.PI) - Math.log(Math.sin(Math.PI * z)) - logGamma(1 - z);
  }
  const zm = z - 1;
  let x = p[0];
  for (let i = 1; i < g + 2; i++) {
    x += p[i] / (zm + i);
  }
  const t = zm + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm + 0.5) * Math.log(t) - t + Math.log(x);
}

function betacf(a: number, b: number, x: number): number {
  const MAXIT = 200;
  const EPS = 3e-12;
  const FPMIN = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function regularizedIncompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

export function twoTailedTTestPValue(tAbs: number, df: number): number {
  if (!Number.isFinite(tAbs) || df <= 0) return 1;
  if (tAbs === 0) return 1;
  const x = df / (df + tAbs * tAbs);
  const p = regularizedIncompleteBeta(df / 2, 0.5, x);
  return Math.max(0, Math.min(1, p));
}

export function computePairedSignificance(records: PairedRecord[]): PairedSignificanceResult {
  const paired = records.filter(
    (r) =>
      typeof r.preScore === 'number' &&
      Number.isFinite(r.preScore) &&
      typeof r.postScore === 'number' &&
      Number.isFinite(r.postScore)
  );
  const n = paired.length;
  if (n === 0) {
    return {
      n: 0,
      meanPre: null,
      meanPost: null,
      meanDiff: null,
      sdDiff: null,
      tStat: null,
      df: null,
      pValue: null,
      cohensD: null,
      isSignificant05: false,
      isSignificant01: false,
      headline: 'ยังไม่มีข้อมูลคู่ Pre-Test และ Post-Test',
      summaryText: 'กรุณาทำแบบทดสอบก่อนสำรวจ (Pre-Test) และหลังสำรวจ (Post-Test) เพื่อเริ่มเปรียบเทียบผลคะแนน',
    };
  }

  const preSum = paired.reduce((acc, r) => acc + (r.preScore as number), 0);
  const postSum = paired.reduce((acc, r) => acc + (r.postScore as number), 0);
  const diffs = paired.map((r) => (r.postScore as number) - (r.preScore as number));
  const meanPre = preSum / n;
  const meanPost = postSum / n;
  const meanDiff = diffs.reduce((acc, d) => acc + d, 0) / n;

  if (n < 2) {
    return {
      n,
      meanPre,
      meanPost,
      meanDiff,
      sdDiff: null,
      tStat: null,
      df: 0,
      pValue: null,
      cohensD: null,
      isSignificant05: false,
      isSignificant01: false,
      headline: 'เก็บข้อมูลครบแล้ว 1 คน (รอผู้เรียนคนที่ 2 เพื่อคำนวณ t-test)',
      summaryText: `ผลต่างคะแนนรายบุคคลอยู่ที่ ${meanDiff >= 0 ? '+' : ''}${meanDiff.toFixed(1)}% ระบบจะคำนวณค่า t และ p-value อัตโนมัติเมื่อมีข้อมูลครบอย่างน้อย 2 คน`,
    };
  }

  const sqSum = diffs.reduce((acc, d) => acc + (d - meanDiff) * (d - meanDiff), 0);
  const sdDiff = Math.sqrt(sqSum / (n - 1));
  const df = n - 1;

  if (sdDiff === 0) {
    const isSig = meanDiff !== 0;
    return {
      n,
      meanPre,
      meanPost,
      meanDiff,
      sdDiff: 0,
      tStat: meanDiff === 0 ? 0 : meanDiff > 0 ? 999 : -999,
      df,
      pValue: meanDiff === 0 ? 1 : 0,
      cohensD: meanDiff === 0 ? 0 : null,
      isSignificant05: isSig,
      isSignificant01: isSig,
      headline:
        meanDiff > 0
          ? 'คะแนนหลังสำรวจสูงกว่าก่อนสำรวจอย่างสม่ำเสมอทุกคน'
          : meanDiff < 0
            ? 'คะแนนหลังสำรวจลดลงสม่ำเสมอทุกคน'
            : 'คะแนนก่อนสำรวจและหลังสำรวจเท่ากันทุกประการ',
      summaryText:
        meanDiff === 0
          ? 'ผลต่างคะแนนของกลุ่มตัวอย่างเป็น 0 ทุกคู่ จึงยังไม่พบความแตกต่างอย่างมีนัยสำคัญ'
          : `ผู้เรียนทั้ง ${n} คนมีผลต่างคะแนนเท่ากันที่ ${meanDiff >= 0 ? '+' : ''}${meanDiff.toFixed(1)}% (SD = 0)`,
    };
  }

  const se = sdDiff / Math.sqrt(n);
  const tStat = meanDiff / se;
  const pValue = twoTailedTTestPValue(Math.abs(tStat), df);
  const cohensD = meanDiff / sdDiff;
  const isSignificant05 = pValue < 0.05;
  const isSignificant01 = pValue < 0.01;

  let headline = 'ยังไม่พบความแตกต่างอย่างมีนัยสำคัญทางสถิติ (p >= 0.05)';
  let summaryText = `ค่าเฉลี่ยหลังสำรวจ (${meanPost.toFixed(1)}%) เทียบกับก่อนสำรวจ (${meanPre.toFixed(1)}%) ยังไม่ถึงระดับนัยสำคัญ 0.05 (t = ${tStat.toFixed(2)}, p = ${pValue.toFixed(4)})`;

  if (isSignificant05 && meanDiff > 0) {
    headline = isSignificant01
      ? 'คะแนนหลังสำรวจสูงกว่าก่อนสำรวจอย่างมีนัยสำคัญยิ่งทางสถิติ (p < 0.01)'
      : 'คะแนนหลังสำรวจสูงกว่าก่อนสำรวจอย่างมีนัยสำคัญทางสถิติ (p < 0.05)';
    summaryText = `ผลต่างเฉลี่ย +${meanDiff.toFixed(1)}% (t(${df}) = ${tStat.toFixed(2)}, p = ${pValue < 0.0001 ? '< 0.0001' : pValue.toFixed(4)}, Cohen's d = ${cohensD.toFixed(2)}) แสดงว่าอุทยานคำไวพจน์ช่วยพัฒนาความรู้อย่างชัดเจน`;
  } else if (isSignificant05 && meanDiff < 0) {
    headline = 'คะแนนหลังสำรวจแตกต่างจากก่อนสำรวจอย่างมีนัยสำคัญทางสถิติ (p < 0.05)';
    summaryText = `ผลต่างเฉลี่ย ${meanDiff.toFixed(1)}% (t(${df}) = ${tStat.toFixed(2)}, p = ${pValue.toFixed(4)})`;
  }

  return {
    n,
    meanPre,
    meanPost,
    meanDiff,
    sdDiff,
    tStat,
    df,
    pValue,
    cohensD,
    isSignificant05,
    isSignificant01,
    headline,
    summaryText,
  };
}
