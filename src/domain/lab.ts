/**
 * Phép thử máy v0.17 (SPEC-v0.14 mục 3, bước 1–3): thống kê số đo và cổng đạt / chưa đạt. Thuần, không đụng DOM.
 *
 * Cổng của spec: khởi động nguội dưới 2,5 s và cuộn mượt. Spec không định lượng "mượt"; bộ thử dùng ngưỡng tạm
 * (SMOOTH_*), chủ dự án đọc cả số thô để tự quyết.
 */

/** Khởi động nguội: trung vị thời gian từ lúc tiến trình bắt đầu tới lúc màn đầu đã yên phải dưới mức này (ms). */
export const COLD_START_GATE_MS = 2500;
/** Khung trễ: khoảng cách hai khung lớn hơn 1,5 lần chu kỳ màn hình. */
export const LATE_FACTOR = 1.5;
/** Cuộn mượt (ngưỡng tạm của bộ thử): khung trễ không quá 5% và không khung nào dài quá 100 ms. */
export const SMOOTH_MAX_LATE_RATIO = 0.05;
export const SMOOTH_MAX_FRAME_MS = 100;
/** Số lần gần nhất giữ lại cho mỗi phép đo. */
export const KEEP_RUNS = 10;

/** Trung vị (số chẵn phần tử: trung bình hai phần tử giữa). Mảng rỗng: NaN. */
export function median(xs: readonly number[]): number {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Phân vị theo hạng gần nhất (p trong 0..100): phần tử nhỏ nhất mà ít nhất p% số phần tử không lớn hơn nó. */
export function percentile(xs: readonly number[], p: number): number {
  if (xs.length === 0) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const rank = Math.ceil((Math.min(100, Math.max(0, p)) / 100) * s.length);
  return s[Math.max(0, rank - 1)]!;
}

/** Khoảng cách giữa các mốc thời gian liên tiếp (ms). */
export function intervals(timestamps: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 1; i < timestamps.length; i++) out.push(timestamps[i]! - timestamps[i - 1]!);
  return out;
}

/** Chu kỳ màn hình (ms) đo khi rảnh: trung vị khoảng cách giữa các khung. */
export function refreshPeriod(idleTimestamps: readonly number[]): number {
  return median(intervals(idleTimestamps));
}

export interface FrameStats {
  frames: number;
  /** Chu kỳ màn hình dùng để xét khung trễ (ms) và tần số tương ứng (Hz). */
  periodMs: number;
  hz: number;
  medianMs: number;
  p95Ms: number;
  maxMs: number;
  /** Tỉ lệ khoảng cách lớn hơn LATE_FACTOR × chu kỳ. */
  lateRatio: number;
}

/**
 * Thống kê khung hình của một lần cuộn. Chu kỳ xét khung trễ = min(chu kỳ đo lúc rảnh, trung vị khung của lần cuộn): màn
 * hình tần số thích ứng có thể chạy chậm lúc rảnh rồi tăng tần số khi cuộn. Không có `periodMs` thì lấy trung vị.
 */
export function frameStats(timestamps: readonly number[], periodMs?: number): FrameStats {
  const iv = intervals(timestamps);
  const scrollMedian = median(iv);
  const period = periodMs && periodMs > 0 ? (Number.isFinite(scrollMedian) ? Math.min(periodMs, scrollMedian) : periodMs) : scrollMedian;
  const late = iv.filter((d) => d > LATE_FACTOR * period).length;
  return {
    frames: iv.length,
    periodMs: period,
    hz: period > 0 ? 1000 / period : NaN,
    medianMs: median(iv),
    p95Ms: percentile(iv, 95),
    maxMs: iv.length ? Math.max(...iv) : NaN,
    lateRatio: iv.length ? late / iv.length : NaN,
  };
}

export function scrollSmooth(s: FrameStats): boolean {
  return s.frames > 0 && s.lateRatio <= SMOOTH_MAX_LATE_RATIO && s.maxMs <= SMOOTH_MAX_FRAME_MS;
}

/** Thêm một lần đo vào đầu danh sách, giữ KEEP_RUNS lần gần nhất. */
export function keepRecent<T>(list: readonly T[], item: T, n = KEEP_RUNS): T[] {
  return [item, ...list].slice(0, n);
}

export interface ColdRun {
  /** Lúc đo (ms epoch). */
  at: number;
  /** Màn đầu là Tổng quan hay màn chào (máy chưa có dữ liệu). */
  screen: 'overview' | 'onboarding';
  /** Từ lúc tiến trình bắt đầu tới lúc số ở Tổng quan (hoặc màn chào) hiện (ms). */
  shownMs: number;
  /**
   * Tới lúc yên: không còn đọc IndexedDB đang chờ, 1,2 s không có sự kiện IndexedDB hay long task (ms). null = người dùng
   * chạm hay gõ phím trước khi yên ("chạm trước khi yên"): chỉ giữ thời điểm hiện, không vào trung vị tới lúc yên.
   */
  settledMs: number | null;
  /** Lần không tính vào cổng, kèm lý do (ví dụ tiến trình đã được hệ thống khởi động sẵn từ trước). */
  skip?: string;
  /** Lần mở đầu tiên sau khi cài hoặc cập nhật APK. */
  firstAfterInstall: boolean;
  /** Số khoản lúc đo, kèm "thử" nếu là dữ liệu do màn Phép thử máy nạp. */
  dataset: string;
  /** Bộ dữ liệu nhận từ nội dung lúc đo (classifyData): "thật", "2000", "20000", "trống". Cổng chỉ xét cùng bộ với lần gần nhất. */
  set?: string;
}

export interface SaveRun {
  at: number;
  /** Bấm Lưu → thông báo hiện (ms). */
  ms: number;
  dataset: string;
}

export interface ScrollRun extends FrameStats {
  at: number;
  dataset: string;
  /** Số khoản trong cơ sở dữ liệu lúc đo (danh sách ảo hóa chỉ dựng phần đang thấy). */
  rows: number;
}

export type Verdict = 'pass' | 'fail' | 'none';

export interface ColdSummary {
  /** Số lần được xét (Tổng quan, không phải lần đầu sau khi cài, cùng bộ dữ liệu, không bị loại). */
  n: number;
  /** Trong số đó, số lần chạm trước khi yên (chỉ có thời điểm hiện). */
  touched: number;
  /** Số lần không tính (skip) trong danh sách. */
  skipped: number;
  shownMs: number;
  settledMs: number;
  verdict: Verdict;
  first?: ColdRun;
  set?: string;
}

/**
 * Cổng khởi động nguội: trung vị tới lúc yên, chỉ xét các lần có Tổng quan, không phải lần đầu sau khi cài (lần đó báo
 * riêng), không bị loại (skip), cùng bộ dữ liệu với lần gần nhất (đổi từ dữ liệu thật sang 20.000 khoản thử thì không
 * trộn số). Lần chạm trước khi yên vào trung vị thời điểm hiện nhưng không vào trung vị tới lúc yên.
 */
export function coldStartSummary(runs: readonly ColdRun[]): ColdSummary {
  const counted = runs.filter((r) => !r.skip);
  const set = counted[0]?.set;
  const normal = counted.filter((r) => r.screen === 'overview' && !r.firstAfterInstall && r.set === set);
  const settled = normal.flatMap((r) => (r.settledMs === null ? [] : [r.settledMs]));
  const settledMs = median(settled);
  return {
    n: normal.length,
    touched: normal.length - settled.length,
    skipped: runs.length - counted.length,
    shownMs: median(normal.map((r) => r.shownMs)),
    settledMs,
    verdict: settled.length === 0 ? 'none' : settledMs < COLD_START_GATE_MS ? 'pass' : 'fail',
    first: counted.find((r) => r.firstAfterInstall),
    set,
  };
}

/** Lần mở mà tiến trình đã chạy sẵn quá lâu trước khi trang bắt đầu tải thì không phải khởi động nguội (ms). */
export const PRESTART_LIMIT_MS = 5000;

/** Lý do không tính một lần mở, hoặc undefined nếu tính được. `navStartMs`: lúc trang bắt đầu tải, tính từ lúc tiến trình bắt đầu. */
export function prestartSkip(navStartMs: number): string | undefined {
  return navStartMs > PRESTART_LIMIT_MS ? `tiến trình đã chạy sẵn ${(navStartMs / 1000).toFixed(1).replace('.', ',')} s trước khi mở trang` : undefined;
}

/** Số liệu đếm từ cơ sở dữ liệu để biết máy đang có dữ liệu gì (không dựa vào nhãn đã lưu). */
export interface DataStats {
  /** Số giao dịch, số giao dịch có id dạng của bộ gieo (`tx` + 6 chữ số), có `tx000001` không. */
  tx: number;
  seededTx: number;
  hasFirstSeed: boolean;
  plans: number;
  /** Quỹ, khoản vay không phải của bộ gieo (bộ gieo tạo g1, g2, d1, d2). */
  extraGoals: number;
  extraDebts: number;
  goals: number;
  debts: number;
  habits: number;
  splits: number;
  hasKey: boolean;
}

export interface DataKind {
  set: 'trống' | '2000' | '20000' | 'thật';
  /** Có dữ liệu người dùng tự nhập (hoặc không chắc): phải nhắc sao lưu. */
  real: boolean;
}

/**
 * Nhận bộ dữ liệu từ nội dung. Là dữ liệu thử khi mọi giao dịch có id của bộ gieo, có `tx000001`, số khoản đúng cỡ của
 * bộ 2.000 hay 20.000 khoản, và không có gì bộ gieo không tạo (quỹ, khoản vay khác, thói quen, chia tiền, key OpenAI).
 * Trống khi không có gì. Còn lại là dữ liệu thật.
 */
export function classifyData(s: DataStats): DataKind {
  const userOnly = s.habits + s.splits + (s.hasKey ? 1 : 0);
  if (s.tx === 0 && s.plans + s.goals + s.debts + userOnly === 0) return { set: 'trống', real: false };
  const size = s.tx >= 1900 && s.tx <= 2000 ? '2000' : s.tx >= 19000 && s.tx <= 20000 ? '20000' : null;
  if (size && s.hasFirstSeed && s.seededTx === s.tx && s.extraGoals + s.extraDebts + userOnly === 0) return { set: size, real: false };
  return { set: 'thật', real: true };
}

/** Nhãn số khoản ghi kèm số đo. */
export function datasetLabel(s: DataStats, kind: DataKind): string {
  return kind.set === '2000' || kind.set === '20000' ? `${s.tx} khoản thử` : `${s.tx} khoản`;
}

/** "yên 1.234 ms" hoặc "chạm trước khi yên". */
export function coldSettledText(x: ColdRun): string {
  return x.settledMs === null ? 'chạm trước khi yên' : `yên ${ms(x.settledMs)}`;
}

/** Cổng cuộn: xét lần đo gần nhất. */
export function scrollVerdict(runs: readonly ScrollRun[]): Verdict {
  const last = runs[0];
  return last ? (scrollSmooth(last) ? 'pass' : 'fail') : 'none';
}

export const VERDICT_TEXT: Record<Verdict, string> = { pass: 'ĐẠT', fail: 'CHƯA ĐẠT', none: 'chưa đo' };

/** Số ms làm tròn, có dấu chấm ngăn nghìn kiểu Việt ("1.234 ms"); NaN thành "—". */
export function ms(x: number): string {
  if (!Number.isFinite(x)) return '—';
  return `${Math.round(x).toLocaleString('vi-VN')} ms`;
}

export function pct(x: number): string {
  if (!Number.isFinite(x)) return '—';
  return `${(x * 100).toFixed(1).replace('.', ',')}%`;
}

export interface DeviceInfo {
  android?: string;
  sdk?: number;
  model?: string;
  webView?: string;
  /** Tổng RAM máy báo (byte), từ plugin; deviceMemory của trình duyệt (GB, làm tròn) ghi riêng. */
  totalRam?: number;
  deviceMemory?: number;
  storageUsed?: number;
  storageQuota?: number;
  /** Tần số màn hình hệ thống báo, và đo được bằng requestAnimationFrame. */
  displayHz?: number;
  measuredHz?: number;
  fontScale?: number;
  textZoom?: number;
  userAgent?: string;
}

export interface SpeechTrial {
  sentence: string;
  heard: string;
  /** Chủ dự án tự chấm: true đúng, false sai, null chưa chấm. */
  ok: boolean | null;
}

export interface OcrRun {
  at: number;
  ms: number;
  chars: number;
  text: string;
}

export interface LabResults {
  cold: ColdRun[];
  save: SaveRun[];
  scroll: ScrollRun[];
  speech: SpeechTrial[];
  speechNote?: string;
  ocr: OcrRun[];
  device?: DeviceInfo;
}

export function emptyResults(): LabResults {
  return { cold: [], save: [], scroll: [], speech: [], ocr: [] };
}

const gb = (b?: number) => (b === undefined ? '—' : `${(b / 1024 ** 3).toFixed(2).replace('.', ',')} GB`);
const mb = (b?: number) => (b === undefined ? '—' : `${(b / 1024 ** 2).toFixed(1).replace('.', ',')} MB`);

/** Khối chữ "Chép kết quả" (C7h): mọi số trên màn Phép thử máy, để dán lại cho người đọc. */
export function formatResults(r: LabResults, meta: { version: string; now: Date }): string {
  const L: string[] = [];
  const d = r.device ?? {};
  L.push(`Orbit phép thử máy · bản ${meta.version} · ${meta.now.toISOString()}`);
  L.push(`Máy: ${d.model ?? '—'} · Android ${d.android ?? '—'} (SDK ${d.sdk ?? '—'}) · WebView ${d.webView ?? '—'}`);
  L.push(
    `RAM: ${gb(d.totalRam)} (deviceMemory ${d.deviceMemory ?? '—'} GB) · lưu trữ đã dùng ${mb(d.storageUsed)} / ${mb(d.storageQuota)} · màn hình ${d.displayHz?.toFixed(0) ?? '—'} Hz, đo được ${d.measuredHz?.toFixed(1) ?? '—'} Hz`,
  );
  L.push(`Cỡ chữ hệ thống: fontScale ${d.fontScale ?? '—'} · textZoom của WebView ${d.textZoom ?? '—'}%`);
  const c = coldStartSummary(r.cold);
  L.push('');
  L.push(`[Khởi động nguội] cổng < ${ms(COLD_START_GATE_MS)} (trung vị tới lúc yên): ${VERDICT_TEXT[c.verdict]}`);
  L.push(
    `  trung vị ${c.n} lần cùng bộ dữ liệu "${c.set ?? '—'}": hiện ${ms(c.shownMs)}, yên ${ms(c.settledMs)} (${c.n - c.touched} lần có số yên; ${c.touched} lần chạm trước khi yên; ${c.skipped} lần không tính)`,
  );
  for (const x of r.cold)
    L.push(
      `  ${new Date(x.at).toISOString()} ${x.screen === 'overview' ? 'Tổng quan' : 'màn chào'} hiện ${ms(x.shownMs)} ${coldSettledText(x)} · dữ liệu ${x.dataset}${x.firstAfterInstall ? ' · LẦN ĐẦU SAU KHI CÀI' : ''}${x.skip ? ` · KHÔNG TÍNH: ${x.skip}` : ''}`,
    );
  L.push('');
  L.push(`[Lưu → thông báo] trung vị ${r.save.length} lần: ${ms(median(r.save.map((x) => x.ms)))}`);
  L.push(`  ${r.save.map((x) => `${Math.round(x.ms)} (${x.dataset})`).join(', ') || '—'}`);
  L.push('');
  L.push(`[Cuộn Giao dịch] cổng (khung trễ ≤ ${pct(SMOOTH_MAX_LATE_RATIO)}, khung dài nhất ≤ ${ms(SMOOTH_MAX_FRAME_MS)}): ${VERDICT_TEXT[scrollVerdict(r.scroll)]}`);
  for (const s of r.scroll)
    L.push(
      `  ${new Date(s.at).toISOString()} ${s.rows} khoản · ${s.frames} khung · chu kỳ ${s.periodMs.toFixed(1)} ms (${s.hz.toFixed(0)} Hz) · trung vị ${s.medianMs.toFixed(1)} · p95 ${s.p95Ms.toFixed(1)} · dài nhất ${s.maxMs.toFixed(0)} ms · trễ ${pct(s.lateRatio)} · dữ liệu ${s.dataset}`,
    );
  L.push('');
  const graded = r.speech.filter((s) => s.ok !== null);
  L.push(`[Giọng nói vi-VN] ${graded.filter((s) => s.ok).length}/${graded.length} câu đúng (chấm tay)${r.speechNote ? ` · ${r.speechNote}` : ''}`);
  for (const s of r.speech) L.push(`  ${s.ok === null ? '?' : s.ok ? 'Đ' : 'S'} "${s.sentence}" → "${s.heard}"`);
  L.push('');
  L.push(`[Đọc chữ ML Kit Latin] ${r.ocr.length} lần`);
  for (const o of r.ocr) L.push(`  ${ms(o.ms)} · ${o.chars} ký tự · "${o.text.replace(/\s+/g, ' ').slice(0, 160)}"`);
  return L.join('\n');
}
