/**
 * Bộ đọc lịch tập (D-120): chữ người dùng dán từ Claude web → `Plan` đã kiểm, hoặc danh sách chỗ cần sửa.
 * Thuần, không DOM, không Date.now. Bộ lọc SVG được truyền vào (svg.ts) để test thay bằng hàm giả.
 *
 * Hai bước:
 * 1. Tách: tìm khối JSON có "format": "orbit.workout" giữa lời của Claude, đếm ngoặc có tôn trọng chuỗi.
 *    Trong khối đó, bỏ những thứ không bao giờ hợp lệ trong JSON và hay gặp khi dán nối hai phần:
 *    - dòng hàng rào ``` hoặc ~~~ (có thể kèm tên ngôn ngữ: ```json);
 *    - dòng chen giữa như "(còn tiếp)", "tiếp", "Phần tiếp theo:", "Phần 2/2", "continued", "...";
 *    - ngoài chuỗi: dòng chữ thường không có ký tự JSON nào ({ } [ ] " ,), ví dụ "Đây là phần còn lại";
 *    - trong chuỗi bị cắt đôi: dòng không có dấu nháy kép. Phần còn lại thật của chuỗi phải đóng nháy ngay trên dòng
 *      của nó (JSON không cho xuống dòng trong chuỗi), nên dòng không có nháy chỉ có thể là lời chen;
 *    - xuống dòng trần trong chuỗi (JSON không cho phép, chỉ xuất hiện ở chỗ nối) và xuống dòng giữa hai mẩu của
 *      một số hay một từ (12⏎0, nu⏎ll): nối liền lại;
 *    - dấu phẩy thừa trước } hoặc ].
 *    Cả văn bản: bỏ BOM và dấu cách độ rộng 0, đổi CRLF thành LF, dấu cách không ngắt (NBSP) thành dấu cách.
 * 2. Kiểm và dựng lại từ danh sách trường cho phép: gom mọi lỗi một lượt theo thứ tự trong file,
 *    chỉ chỗ bằng tên buổi, tên bài, lời tiếng Việt cho người không lập trình.
 * Nhiều khối lịch thì khối cuối thắng (`extract`). Đọc được thì kèm lời lưu ý sức khỏe Claude viết trước hay sau khối lịch
 * (`leadText`, v0.17.4); khi lưu, lời này ghép vào ghi chú của bản sao sẽ lưu (`withLead`).
 */
import { addDays, isISODate, weekday } from '../dates';
import { CATALOG_IDS } from './catalog';
import { sanitizeSvg as realSanitizeSvg, utf8Bytes, type SanitizeResult } from './svg';
import { EQUIPMENTS, LIMITS, LOAD_UNITS, REGIONS, WORKOUT_FORMAT, WORKOUT_VERSION } from './types';
import type { Equipment, Exercise, ExerciseImage, Issue, LoadUnit, ParseResult, Plan, PlanDay, PlanItem, Region } from './types';

export type SanitizeSvg = (svg: string) => SanitizeResult;

export interface ParseOptions {
  catalogIds: ReadonlySet<string>;
  sanitizeSvg: SanitizeSvg;
}

/** Trần số lỗi (và số cảnh báo) hiện ra; chỗ cuối cùng gộp phần còn lại. */
const MAX_ISSUES = 20;
const TOP = 'Phần chung';
/** Lời khi không tìm thấy lịch: người dùng đọc trên màn hình, nên nói bằng chữ thường (lời nhờ Claude sửa đã nói rõ khối JSON). */
const NO_PLAN = 'không thấy lịch tập trong chữ đã dán. Hãy dán nguyên câu trả lời của Claude';
const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// ───────────────────────── Bước 1: tách khối JSON ─────────────────────────

function normalizeText(s: string): string {
  return s
    .replace(/\r\n?/g, '\n')
    .replace(/[﻿​]/g, '')
    .replace(/[   ]/g, ' ');
}

const FENCE_RE = /^\s*(```|~~~)[\w-]*\s*$/;
const FILLER_WORDS = new Set([
  '',
  'còn tiếp',
  'tiếp',
  'tiếp tục',
  'tiếp theo',
  'phần tiếp',
  'phần tiếp theo',
  'phần sau',
  'phần còn lại',
  'continued',
  'continue',
  'cont',
  'to be continued',
]);

/** Dòng chen dài nhất được nhận ra; dòng dài hơn không bao giờ là dòng chen (và giữ phép thử tuyến tính). */
const MAX_FILLER_CHARS = 40;

/** Dòng chen giữa hai phần dán. Dòng trống không tính: đó là khoảng trắng bình thường. */
function isFillerLine(line: string): boolean {
  if (line.length > MAX_FILLER_CHARS * 2) return false;
  const s = line.normalize('NFC').trim().toLowerCase();
  if (!s || s.length > MAX_FILLER_CHARS) return false;
  const core = s.replace(/^[(*_.…\s-]+|[)*_.…:\s-]+$/g, '');
  return FILLER_WORDS.has(core) || /^(phần|part)\s*\d+(\s*\/\s*\d+)?$/.test(core);
}

/**
 * Ngoài chuỗi: dòng có chữ cái mà không có ký tự JSON nào thì không thể là JSON, chỉ có thể là lời chen.
 * Một mẩu ASCII liền (số, true, null bị cắt đôi) thì giữ.
 */
function isProseLine(line: string): boolean {
  const s = line.trim();
  if (!s || /[{}[\]",]/.test(s) || /:./.test(s)) return false;
  if (/^[\w.+-]+$/.test(s)) return false;
  return /\p{L}/u.test(s);
}

/** Từ đầu dòng `i`, bỏ qua các dòng hàng rào và dòng chen; trả về vị trí ký tự thật kế tiếp. */
function skipFillers(t: string, i: number, inStr: boolean): number {
  while (i < t.length) {
    const e = t.indexOf('\n', i);
    const line = t.slice(i, e < 0 ? t.length : e);
    const filler = inStr ? !line.includes('"') : FENCE_RE.test(line) || isFillerLine(line) || isProseLine(line);
    if (!filler) return i;
    i = e < 0 ? t.length : e + 1;
  }
  return i;
}

const JOIN_RE = /[0-9A-Za-z.+-]/;

interface Scan {
  closed: boolean;
  json: string;
  /** Vị trí ngay sau dấu `}` đóng khối (khi `closed`): chữ sau đó là lời Claude viết sau khối lịch. */
  end: number;
}

/** Số ký tự còn được quét, chung cho mọi lần thử: chữ cố tình phá (nghìn dấu `{` lồng nhau) không làm treo máy. */
interface Budget {
  left: number;
}

/**
 * Đếm ngoặc từ `start` (một dấu `{`), dựng lại chữ JSON đã dọn. `marker` ≥ 0: vị trí của "format" phải nằm ngay
 * trong khối này (độ sâu 1, ngoài chuỗi), không thì trả null để thử dấu `{` khác.
 */
function scanObject(t: string, start: number, marker: number, budget: Budget): Scan | null {
  const out: string[] = [];
  let depth = 0;
  let inStr = false;
  let escaped = false;
  let markerSeen = marker < 0;
  let i = start;
  while (i < t.length) {
    if (--budget.left < 0) return null;
    if (!markerSeen && i >= marker) {
      if (i !== marker || inStr || depth !== 1) return null;
      markerSeen = true;
    }
    const c = t[i];
    if (c === '\n') {
      const j = skipFillers(t, i + 1, inStr);
      budget.left -= j - i;
      // Trong chuỗi, xuống dòng trần chỉ có ở chỗ nối: nối liền. Ngoài chuỗi, nối liền khi hai bên là mẩu của một số/từ.
      if (!inStr && !(JOIN_RE.test(out[out.length - 1] ?? '') && JOIN_RE.test(t[j] ?? ''))) out.push('\n');
      i = j;
      continue;
    }
    if (inStr) {
      out.push(c);
      // Ký tự sau dấu \ thuộc chuỗi, kể cả khi chỗ nối nằm ngay giữa hai ký tự đó.
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inStr = false;
      i++;
      continue;
    }
    if (c === '/' && (t[i + 1] === '/' || t[i + 1] === '*')) {
      // Chú thích ngoài chuỗi (// … hết dòng, /* … */): bỏ. `/*` không có `*/` thì không phải chú thích, giữ nguyên.
      if (t[i + 1] === '/') {
        const e = t.indexOf('\n', i);
        budget.left -= (e < 0 ? t.length : e) - i;
        i = e < 0 ? t.length : e;
        continue;
      }
      const e = t.indexOf('*/', i + 2);
      if (e >= 0) {
        budget.left -= e + 2 - i;
        for (let k = i; k < e; k++) if (t[k] === '\n') out.push('\n');
        if (!out.length || !/\s/.test(out[out.length - 1])) out.push(' ');
        i = e + 2;
        continue;
      }
    }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') {
      let k = out.length - 1;
      while (k >= 0 && /\s/.test(out[k])) k--;
      if (out[k] === ',') out.splice(k, 1);
      depth--;
      if (depth === 0) {
        out.push(c);
        return markerSeen ? { closed: true, json: out.join(''), end: i + 1 } : null;
      }
    }
    out.push(c);
    i++;
  }
  return { closed: false, json: '', end: t.length };
}

type Extracted =
  /** `start`, `end`: vị trí dấu `{` mở và ngay sau dấu `}` đóng khối lịch; chữ hai bên là lời của Claude (`leadText`). */
  | { kind: 'ok'; value: unknown; start: number; end: number }
  | { kind: 'truncated' }
  | { kind: 'bad-json'; line: number; snippet: string }
  | { kind: 'none' };

/**
 * Vị trí lỗi trong lời báo của JSON.parse. Mỗi trình duyệt viết một kiểu: Chrome "at position 123",
 * Firefox "at line 5 column 3", Safari không nói vị trí. Không biết thì trả null, không đoán.
 */
function errorPosition(json: string, message: string): number | null {
  const pos = /position (\d+)/.exec(message);
  if (pos) return Math.min(Number(pos[1]), json.length);
  const lc = /line (\d+) column (\d+)/.exec(message);
  if (!lc) return null;
  let at = 0;
  for (let k = 1; k < Number(lc[1]); k++) {
    const nl = json.indexOf('\n', at);
    if (nl < 0) return null;
    at = nl + 1;
  }
  return Math.min(at + Number(lc[2]) - 1, json.length);
}

function tryParse(json: string, start: number, end: number): Extracted {
  try {
    return { kind: 'ok', value: JSON.parse(json) as unknown, start, end };
  } catch (e) {
    const pos = errorPosition(json, e instanceof Error ? e.message : '');
    if (pos === null) return { kind: 'bad-json', line: 0, snippet: '' };
    const before = json.slice(0, pos);
    const line = before.split('\n').length;
    const lineStart = before.lastIndexOf('\n') + 1;
    const lineEnd = json.indexOf('\n', pos);
    const snippet = json.slice(lineStart, lineEnd < 0 ? json.length : lineEnd).trim();
    return { kind: 'bad-json', line, snippet: [...snippet].length > 50 ? [...snippet].slice(0, 49).join('') + '…' : snippet };
  }
}

const MARKER_RE = /"format"\s*:\s*"orbit\.workout"/g;
/** Số dấu hiệu "format" được xét (các dấu hiệu cuối cùng): chặn chữ cố tình phá. */
const MAX_MARKERS = 10;

/**
 * Khối JSON chứa dấu hiệu ở `at`. Dấu `{` gần "format" nhất trước; dấu `{` trong lời hoặc trong chuỗi sẽ trượt phép thử độ sâu
 * hoặc JSON.parse. Khối con đứng trước "format" đóng lại trước khi tới nó nên bị loại nhanh; trần số lần thử chỉ chặn chữ cố tình
 * phá. Không khối nào đọc được: lỗi chữ JSON đầu tiên, hay "bị cắt" nếu khối chưa đóng, hay `none`.
 */
function blockAt(t: string, at: number, budget: Budget): Extracted {
  let bad: Extracted | null = null;
  let s = t.lastIndexOf('{', at);
  for (let tries = 0; s >= 0 && tries < 2000 && budget.left > 0; tries++) {
    const scan = scanObject(t, s, at, budget);
    if (scan && !scan.closed) return bad ?? { kind: 'truncated' };
    if (scan) {
      const parsed = tryParse(scan.json, s, scan.end);
      if (parsed.kind === 'ok') return parsed;
      bad ??= parsed;
    }
    s = s > 0 ? t.lastIndexOf('{', s - 1) : -1;
  }
  return bad ?? { kind: 'none' };
}

/** Khối có dáng một lịch đủ (có `days` hay `exercises`), không phải mẩu nhỏ chỉ ghi "format". */
const looksFull = (v: unknown): boolean => isObj(v) && (!absent(get(v, 'days')) || !absent(get(v, 'exercises')));

/**
 * Chọn khối lịch trong chữ dán vào. Có nhiều khối "format": "orbit.workout" thì khối CUỐI thắng: dán cả cuộc trò chuyện thì khối
 * ví dụ trong lời nhắc của app đứng trước câu trả lời của Claude, và bản Claude sửa lại đứng sau bản cũ. Xét từ cuối lên:
 * - khối đọc được, có dáng lịch đủ: lấy;
 * - khối đọc được mà chỉ là mẩu nhỏ (không có days, exercises): nhớ làm dự phòng, xét tiếp khối trước;
 * - khối bị cắt hay lỗi chữ: báo lỗi của nó, không lùi về khối cũ hơn (không thì chữ dán thiếu đuôi lặng lẽ nhập khối ví dụ).
 * Mỗi dấu hiệu một phần ngân sách quét, để một dấu hiệu lạc (trong lời sau khối) không ăn hết phần của khối thật.
 */
function extract(t: string): Extracted {
  const markers = [...t.matchAll(MARKER_RE)].slice(-MAX_MARKERS);
  const share = Math.floor((8 * t.length + 100_000) / Math.max(1, markers.length));
  let small: Extracted | null = null;
  for (let k = markers.length - 1; k >= 0; k--) {
    const r = blockAt(t, markers[k].index, { left: share });
    if (r.kind === 'none') continue;
    if (r.kind !== 'ok') return r;
    if (looksFull(r.value)) return r;
    small ??= r;
  }
  if (small) return small;
  // Không thấy "format": "orbit.workout" (bị cắt trước đó, hoặc dấu hiệu bị cắt đôi ở chỗ nối): lấy khối JSON đầu tiên.
  const first = /\{\s*(?="|$)/.exec(t);
  if (!first) return { kind: 'none' };
  const scan = scanObject(t, first.index, -1, { left: 2 * t.length + 100_000 });
  if (!scan) return { kind: 'none' };
  if (!scan.closed) return { kind: 'truncated' };
  return tryParse(scan.json, first.index, scan.end);
}

// ───────────────────────── Bước 2: kiểm và dựng lại ─────────────────────────

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Chỉ đọc thuộc tính riêng: khóa như `__proto__`, `constructor` trong file không bao giờ được dùng tới. */
const get = (o: Obj, k: string): unknown => (Object.hasOwn(o, k) ? o[k] : undefined);
const absent = (v: unknown) => v === undefined || v === null;
const isInt = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const NUM_TEXT_RE = /^\s*\d+([.,]\d+)?\s*$/;
/** Số viết thành chữ ("3", "2,5") thành số; mọi giá trị khác giữ nguyên để bước kiểm báo lỗi như cũ. */
const coerce = (v: unknown): unknown => (typeof v === 'string' && NUM_TEXT_RE.test(v) ? Number(v.trim().replace(',', '.')) : v);

function show(v: unknown): string {
  let s: string;
  try {
    s = typeof v === 'string' ? `"${v}"` : (JSON.stringify(v) ?? String(v));
  } catch {
    s = String(v);
  }
  const cps = [...s];
  return cps.length > 40 ? cps.slice(0, 39).join('') + '…' : s;
}

function str(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const s = v.normalize('NFC').trim();
  return s || null;
}

function clip(s: string, n: number): { text: string; cut: boolean } {
  const cps = [...s];
  return cps.length > n ? { text: cps.slice(0, n - 1).join('') + '…', cut: true } : { text: s, cut: false };
}

/** Bỏ dấu, đ → d, chữ thường, gạch và gạch dưới thành dấu cách: "Lưng_dưới" → "lung duoi". */
function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[-_\s]+/g, ' ')
    .trim();
}

type EnumRead<T> = { value: T } | { ambiguous: T[] } | null;

/** Đọc giá trị liệt kê: khớp đúng (không kể hoa thường), rồi khớp không dấu nếu chỉ ra một giá trị duy nhất. */
function enumReader<T extends string>(values: readonly T[], aliases: Record<string, T>) {
  const exact = new Map<string, T>();
  const folded = new Map<string, T[]>();
  for (const v of values) {
    exact.set(v, v);
    const f = fold(v);
    folded.set(f, [...(folded.get(f) ?? []), v]);
  }
  for (const [k, v] of Object.entries(aliases)) if (!folded.has(fold(k))) folded.set(fold(k), [v]);
  return (raw: unknown): EnumRead<T> => {
    if (typeof raw !== 'string') return null;
    const s = raw.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' ');
    const hit = exact.get(s as T);
    if (hit) return { value: hit };
    const list = folded.get(fold(s));
    if (!list) return null;
    return list.length === 1 ? { value: list[0] } : { ambiguous: list };
  };
}

const readEquipment = enumReader<Equipment>(EQUIPMENTS, {
  machine: 'máy',
  cable: 'cáp',
  'tạ tay': 'tạ đơn',
  dumbbell: 'tạ đơn',
  barbell: 'tạ đòn',
  bodyweight: 'thân người',
  'body weight': 'thân người',
  thân: 'thân người',
});
const readUnit = enumReader<LoadUnit>(LOAD_UNITS, {
  kgs: 'kg',
  kilogram: 'kg',
  'thân người': 'thân',
  bodyweight: 'thân',
});
const readRegion = enumReader<Region>(REGIONS, {
  neck: 'cổ',
  shoulder: 'vai',
  elbow: 'khuỷu',
  'khuỷu tay': 'khuỷu',
  wrist: 'cổ tay',
  'upper back': 'lưng trên',
  'lower back': 'lưng dưới',
  hip: 'hông',
  knee: 'gối',
  'đầu gối': 'gối',
  ankle: 'cổ chân',
});

const quoteList = (xs: readonly string[]) => xs.map((x) => `"${x}"`).join(', ');

function capIssues(list: Issue[]): Issue[] {
  if (list.length <= MAX_ISSUES) return list;
  const keep = list.slice(0, MAX_ISSUES - 1);
  return [...keep, { code: 'more-issues', where: TOP, message: `…và ${list.length - keep.length} chỗ khác` }];
}

interface Ctx {
  errors: Issue[];
  warnings: Issue[];
  opts: ParseOptions;
}

const err = (c: Ctx, code: string, where: string, message: string) => void c.errors.push({ code, where, message });
const warn = (c: Ctx, code: string, where: string, message: string) => void c.warnings.push({ code, where, message });

function exWhere(name: string | null, id: string | null, i: number): string {
  if (name) return `Bài "${clip(name, LIMITS.nameChars).text}"`;
  if (id) return `Bài "${id}"`;
  return `Bài thứ ${i + 1}`;
}

function dayWhere(name: string, i: number): string {
  if (!name) return `Buổi thứ ${i + 1}`;
  return /^buổi(\s|$)/iu.test(name) ? name : `Buổi ${name}`;
}

/** Danh sách chữ ngắn (setup, cues): bỏ chuỗi rỗng, cắt chữ quá dài và phần thừa kèm cảnh báo. */
function readStrings(
  c: Ctx,
  raw: unknown,
  where: string,
  f: { key: string; label: string; maxItems: number; maxChars: number },
): string[] {
  if (absent(raw)) return [];
  if (!Array.isArray(raw) || raw.some((x) => typeof x !== 'string')) {
    err(c, `bad-${f.key}`, where, `${f.label} (${f.key}) phải là danh sách chữ, ví dụ ["…", "…"]; file ghi ${show(raw)}`);
    return [];
  }
  const out: string[] = [];
  for (const x of raw as string[]) {
    const s = str(x);
    if (!s) continue;
    const { text, cut } = clip(s, f.maxChars);
    if (cut) warn(c, `${f.key}-too-long`, where, `${f.label} "${text}" dài quá ${f.maxChars} ký tự, đã cắt bớt`);
    out.push(text);
  }
  if (out.length > f.maxItems) {
    warn(c, `too-many-${f.key}`, where, `${f.label} có ${out.length} mục, app chỉ giữ ${f.maxItems} mục đầu`);
    out.length = f.maxItems;
  }
  return out;
}

function readImage(c: Ctx, raw: Obj, where: string): ExerciseImage | undefined {
  const cat = get(raw, 'catalog');
  if (!absent(cat)) {
    const id = typeof cat === 'string' ? cat.trim() : '';
    if (id && c.opts.catalogIds.has(id)) return { kind: 'catalog', id };
    warn(c, 'unknown-catalog', where, `kho hình của app không có hình ${show(cat)}; bài này sẽ không lấy hình từ kho`);
  }
  const img = get(raw, 'image');
  if (absent(img)) return undefined;
  const s = typeof img === 'string' ? img.trim() : '';
  if (s.toLowerCase() === 'same') return { kind: 'same' };
  // Chỉ lọc thô thứ rõ ràng không phải hình (đường dẫn, tên tệp); mọi thứ mở bằng `<` để bộ lọc SVG quyết.
  if (!s.startsWith('<')) {
    warn(c, 'bad-image', where, `hình (image) phải là "same" hoặc một hình <svg>…</svg>; file ghi ${show(img)}, đã bỏ hình`);
    return undefined;
  }
  if (utf8Bytes(s, LIMITS.svgBytes) > LIMITS.svgBytes) {
    warn(c, 'image-too-large', where, `hình vẽ nặng quá ${LIMITS.svgBytes / 1000} kB, đã bỏ hình`);
    return undefined;
  }
  let r: ReturnType<SanitizeSvg>;
  try {
    r = c.opts.sanitizeSvg(s);
  } catch {
    r = { ok: false, reason: 'không đọc được hình' };
  }
  if (r.ok) return { kind: 'svg', svg: r.svg };
  warn(c, 'bad-image', where, `hình vẽ không dùng được (${r.reason}), đã bỏ hình`);
  return undefined;
}

interface ExerciseRefs {
  ids: Set<string>;
  names: Map<string, string>;
  /** Không có danh sách bài đọc được: không báo từng chỗ trỏ tới, tránh một lỗi thành hàng chục. */
  listed: boolean;
}

function readExercise(c: Ctx, raw: unknown, i: number, refs: ExerciseRefs, seen: Set<string>): Exercise | null {
  if (!isObj(raw)) {
    err(c, 'bad-exercise', `Bài thứ ${i + 1}`, 'mỗi bài phải là một khối { … } có id, name, equipment, unit');
    return null;
  }
  const before = c.errors.length;
  const rawId = get(raw, 'id');
  const id = str(rawId);
  const rawName = str(get(raw, 'name'));
  const where = exWhere(rawName, id, i);

  if (!id) err(c, 'missing-id', where, 'thiếu mã bài (id), ví dụ "keo-xo-may"');
  else if (!ID_RE.test(id)) err(c, 'bad-id', where, `mã bài (id) chỉ gồm chữ thường không dấu, số và gạch nối, ví dụ "keo-xo-may"; file ghi ${show(id)}`);
  else if (id.length > LIMITS.nameChars) err(c, 'bad-id', where, `mã bài (id) dài quá ${LIMITS.nameChars} ký tự`);
  else if (seen.has(id)) err(c, 'duplicate-id', where, `mã bài "${id}" bị dùng cho hai bài; mỗi bài cần một mã riêng`);
  if (id) seen.add(id);

  let name = '';
  if (!rawName) err(c, 'missing-name', where, 'thiếu tên bài (name)');
  else {
    const { text, cut } = clip(rawName, LIMITS.nameChars);
    if (cut) warn(c, 'name-too-long', where, `tên bài dài quá ${LIMITS.nameChars} ký tự, đã cắt bớt`);
    name = text;
  }

  const rawEq = get(raw, 'equipment');
  const eq = readEquipment(rawEq);
  let equipment: Equipment | null = null;
  if (absent(rawEq)) err(c, 'missing-equipment', where, `thiếu loại dụng cụ (equipment): một trong ${quoteList(EQUIPMENTS)}`);
  else if (eq && 'value' in eq) equipment = eq.value;
  else if (eq) err(c, 'bad-equipment', where, `không rõ dụng cụ ${show(rawEq)} là ${quoteList(eq.ambiguous)}; hãy viết có dấu`);
  else err(c, 'bad-equipment', where, `dụng cụ (equipment) ${show(rawEq)} không có trong danh sách: ${quoteList(EQUIPMENTS)}`);

  const rawUnit = get(raw, 'unit');
  const un = readUnit(rawUnit);
  let unit: LoadUnit | null = null;
  if (absent(rawUnit)) err(c, 'missing-unit', where, `thiếu đơn vị tạ (unit): một trong ${quoteList(LOAD_UNITS)}`);
  else if (un && 'value' in un) unit = un.value;
  else err(c, 'bad-unit', where, `đơn vị tạ (unit) ${show(rawUnit)} không có trong danh sách: ${quoteList(LOAD_UNITS)}`);

  let step = 0;
  const rawStepText = get(raw, 'step');
  const rawStep = coerce(rawStepText);
  if (unit !== 'thân') {
    if (absent(rawStep)) err(c, 'missing-step', where, 'thiếu bước tăng tạ (step), ví dụ 5 (kg) hoặc 1 (nấc)');
    else if (!isNum(rawStep) || rawStep <= 0) err(c, 'bad-step', where, `bước tăng tạ (step) phải là số lớn hơn 0; file ghi ${show(rawStepText)}`);
    else step = rawStep;
  }

  const setup = readStrings(c, get(raw, 'setup'), where, { key: 'setup', label: 'chỗ chỉnh máy', maxItems: LIMITS.setup, maxChars: LIMITS.nameChars });

  const regions: Region[] = [];
  const rawRegions = get(raw, 'regions');
  if (!absent(rawRegions)) {
    if (!Array.isArray(rawRegions)) err(c, 'bad-regions', where, `vùng cơ thể (regions) phải là danh sách, ví dụ ["gối", "hông"]; file ghi ${show(rawRegions)}`);
    else
      for (const r of rawRegions) {
        const hit = readRegion(r);
        if (hit && 'value' in hit) {
          if (!regions.includes(hit.value)) regions.push(hit.value);
        } else warn(c, 'unknown-region', where, `vùng cơ thể ${show(r)} không có trong danh sách (${quoteList(REGIONS)}), đã bỏ`);
      }
  }

  const cues = readStrings(c, get(raw, 'cues'), where, { key: 'cues', label: 'ý hướng dẫn', maxItems: LIMITS.cues, maxChars: LIMITS.cueChars });

  const alternatives: string[] = [];
  const rawAlts = get(raw, 'alternatives');
  if (!absent(rawAlts)) {
    if (!Array.isArray(rawAlts)) err(c, 'bad-alternatives', where, `bài thay thế (alternatives) phải là danh sách mã bài; file ghi ${show(rawAlts)}`);
    else
      for (const a of rawAlts) {
        const alt = str(a);
        if (!alt || !refs.ids.has(alt)) err(c, 'unknown-exercise', where, `bài thay thế ${show(a)} không có trong danh sách bài (exercises) của lịch`);
        else if (alt === id) err(c, 'self-alternative', where, 'bài không thể là bài thay thế của chính nó');
        else if (!alternatives.includes(alt)) alternatives.push(alt);
      }
  }
  if (alternatives.length > LIMITS.alternatives) {
    warn(c, 'too-many-alternatives', where, `có ${alternatives.length} bài thay thế, app chỉ giữ ${LIMITS.alternatives} bài đầu`);
    alternatives.length = LIMITS.alternatives;
  }
  if ((equipment === 'máy' || equipment === 'cáp') && alternatives.length === 0)
    warn(c, 'no-alternative', where, 'bài trên máy hoặc cáp mà không có bài thay thế (alternatives): khi máy bận, app không gợi ý được bài khác');

  let next: string | undefined;
  const rawNext = get(raw, 'next');
  if (!absent(rawNext)) {
    const n = str(rawNext);
    if (!n || !refs.ids.has(n)) err(c, 'unknown-exercise', where, `biến thể khó hơn (next) ${show(rawNext)} không có trong danh sách bài (exercises) của lịch`);
    else if (n === id) err(c, 'self-next', where, 'biến thể khó hơn (next) không thể là chính bài này');
    else next = n;
  }

  const image = readImage(c, raw, where);

  if (c.errors.length > before || !id || !equipment || !unit) return null;
  const ex: Exercise = { id, name, equipment, unit, step, setup, regions, cues, alternatives };
  if (next) ex.next = next;
  if (image) ex.image = image;
  return ex;
}

function readReps(v: unknown): [number, number] | null {
  let lo: unknown;
  let hi: unknown;
  if (typeof v === 'number') lo = hi = v;
  else if (Array.isArray(v) && (v.length === 1 || v.length === 2)) [lo, hi = lo] = v.map(coerce);
  else if (typeof v === 'string') {
    const m = /^\s*(\d+)\s*(?:[-–]\s*(\d+)\s*)?$/.exec(v);
    if (!m) return null;
    lo = Number(m[1]);
    hi = m[2] === undefined ? lo : Number(m[2]);
  } else return null;
  if (!isInt(lo, 1, 100) || !isInt(hi, 1, 100) || lo > hi) return null;
  return [lo, hi];
}

function readItem(c: Ctx, raw: unknown, where0: string, k: number, refs: ExerciseRefs, units: Map<string, LoadUnit>): PlanItem | null {
  if (!isObj(raw)) {
    err(c, 'bad-item', `${where0}, bài ${k + 1}`, 'mỗi bài trong buổi phải là một khối { … } có exercise, sets, reps hoặc sec, restSec');
    return null;
  }
  const before = c.errors.length;
  const rawEx = get(raw, 'exercise');
  const exercise = str(rawEx);
  const name = exercise ? refs.names.get(exercise) : undefined;
  const where = `${where0}, bài ${k + 1}${name ? ` "${clip(name, LIMITS.nameChars).text}"` : ''}`;

  if (!exercise) err(c, 'missing-exercise', where, 'thiếu mã bài (exercise), ví dụ "keo-xo-may"');
  else if (refs.listed && !refs.ids.has(exercise)) err(c, 'unknown-exercise', where, `bài "${exercise}" không có trong danh sách bài (exercises) của lịch`);

  const sets = coerce(get(raw, 'sets'));
  if (absent(sets)) err(c, 'missing-sets', where, 'thiếu số hiệp (sets)');
  else if (!isInt(sets, 1, LIMITS.sets)) err(c, 'bad-sets', where, `số hiệp (sets) phải là số nguyên từ 1 đến ${LIMITS.sets}; file ghi ${show(sets)}`);

  const rawReps = get(raw, 'reps');
  const rawSecText = get(raw, 'sec');
  const rawSec = coerce(rawSecText);
  let reps: [number, number] | null = null;
  if (absent(rawReps) && absent(rawSecText)) err(c, 'missing-reps', where, 'thiếu số lần (reps) hoặc số giây (sec)');
  else if (!absent(rawReps) && !absent(rawSecText)) err(c, 'both-reps-and-sec', where, 'có cả số lần (reps) lẫn số giây (sec); chỉ giữ một trong hai');
  else if (!absent(rawReps)) {
    reps = readReps(rawReps);
    if (!reps) err(c, 'bad-reps', where, `số lần (reps) phải là một số hoặc khoảng [đáy, đỉnh] từ 1 đến 100, đáy không lớn hơn đỉnh; file ghi ${show(rawReps)}`);
  } else if (!isInt(rawSec, 5, 600)) err(c, 'bad-sec', where, `số giây mỗi hiệp (sec) phải là số nguyên từ 5 đến 600; file ghi ${show(rawSecText)}`);

  const rawLoadText = get(raw, 'load');
  const rawLoad = coerce(rawLoadText);
  let load: number | null = null;
  if (!absent(rawLoad)) {
    if (!isNum(rawLoad) || rawLoad < 0) err(c, 'bad-load', where, `mức tạ (load) phải là số không âm, hoặc null nếu chưa biết; file ghi ${show(rawLoadText)}`);
    else load = rawLoad;
  }

  const restText = get(raw, 'restSec');
  const rest = coerce(restText);
  if (absent(rest)) err(c, 'missing-rest', where, 'thiếu thời gian nghỉ giữa hiệp (restSec, tính bằng giây)');
  else if (!isInt(rest, 0, 600)) err(c, 'bad-rest', where, `thời gian nghỉ (restSec) phải là số giây nguyên từ 0 đến 600; file ghi ${show(restText)}`);

  if (c.errors.length > before || !exercise || !refs.ids.has(exercise)) return null;
  // Bài tập bằng thân người không có mức tạ (types.ts: load null khi `thân`).
  if (units.get(exercise) === 'thân') load = null;
  const item: PlanItem = { exercise, sets: sets as number, load, restSec: rest as number };
  if (reps) item.reps = reps;
  else item.sec = rawSec as number;
  return item;
}

function readDays(c: Ctx, rawDays: unknown, refs: ExerciseRefs, units: Map<string, LoadUnit>, used: Set<string>): PlanDay[] {
  if (absent(rawDays)) {
    err(c, 'missing-days', TOP, 'thiếu danh sách buổi tập (days)');
    return [];
  }
  if (!Array.isArray(rawDays) || rawDays.length === 0) {
    err(c, 'bad-days', TOP, 'danh sách buổi tập (days) cần ít nhất một buổi');
    return [];
  }
  if (rawDays.length > LIMITS.days) err(c, 'too-many-days', TOP, `lịch có ${rawDays.length} buổi khác nhau, tối đa ${LIMITS.days}`);
  const days: PlanDay[] = [];
  const seen = new Set<string>();
  rawDays.slice(0, LIMITS.days).forEach((raw: unknown, i) => {
    if (!isObj(raw)) {
      err(c, 'bad-day', `Buổi thứ ${i + 1}`, 'mỗi buổi phải là một khối { … } có id, name, items');
      return;
    }
    const before = c.errors.length;
    // Mã buổi không được trỏ tới từ đâu, nên mã quá dài chỉ cắt bớt; kiểm trùng trên mã đã cắt.
    const rawDayId = str(get(raw, 'id'));
    const id = rawDayId && clip(rawDayId, LIMITS.nameChars).text;
    let name = str(get(raw, 'name')) ?? (id ? `Buổi ${id}` : '');
    const nameClip = clip(name, LIMITS.nameChars);
    name = nameClip.text;
    const where = dayWhere(name, i);
    if (nameClip.cut) warn(c, 'name-too-long', where, `tên buổi dài quá ${LIMITS.nameChars} ký tự, đã cắt bớt`);
    if (!id) err(c, 'missing-day-id', where, 'thiếu mã buổi (id), ví dụ "A"');
    else if (seen.has(id)) err(c, 'duplicate-day-id', where, `mã buổi "${id}" bị dùng cho hai buổi`);
    if (id) seen.add(id);

    const rawItems = get(raw, 'items');
    const items: PlanItem[] = [];
    if (!Array.isArray(rawItems)) err(c, 'bad-items', where, 'thiếu danh sách bài của buổi (items)');
    else if (rawItems.length === 0) err(c, 'empty-day', where, 'buổi này chưa có bài nào (items rỗng)');
    else {
      if (rawItems.length > LIMITS.itemsPerDay) err(c, 'too-many-items', where, `buổi có ${rawItems.length} bài, tối đa ${LIMITS.itemsPerDay}`);
      rawItems.slice(0, LIMITS.itemsPerDay).forEach((r: unknown, k) => {
        const item = readItem(c, r, where, k, refs, units);
        if (item) items.push(item);
        if (isObj(r)) {
          const e = str(get(r, 'exercise'));
          if (e) used.add(e);
        }
      });
    }
    if (c.errors.length === before && id) days.push({ id, name, items });
  });
  return days;
}

function readPlan(c: Ctx, root: Obj): Plan | null {
  const format = get(root, 'format');
  if (format !== WORKOUT_FORMAT) {
    err(c, 'wrong-format', TOP, `đây không phải lịch tập của Orbit: cần "format": "${WORKOUT_FORMAT}", file ghi ${absent(format) ? 'không có' : show(format)}`);
    return null;
  }
  const rawVersion = get(root, 'version');
  // "1" viết thành chuỗi vẫn là phiên bản 1; báo "file viết theo phiên bản "1", app chỉ đọc phiên bản 1" thì vô lý.
  const version = typeof rawVersion === 'string' && rawVersion.trim() === String(WORKOUT_VERSION) ? WORKOUT_VERSION : rawVersion;
  if (absent(version)) err(c, 'missing-version', TOP, `thiếu số phiên bản ("version": ${WORKOUT_VERSION})`);
  else if (version !== WORKOUT_VERSION) {
    // Sai phiên bản thì mọi lỗi khác đều vô nghĩa: chỉ nói một điều.
    c.errors.length = 0;
    c.warnings.length = 0;
    err(c, 'unsupported-version', TOP, `file viết theo phiên bản ${show(version)}, app này chỉ đọc phiên bản ${WORKOUT_VERSION}. Hãy nhờ Claude xuất lại theo phiên bản ${WORKOUT_VERSION}`);
    return null;
  }

  let title = '';
  const rawTitle = get(root, 'title');
  if (absent(rawTitle) || str(rawTitle) === null) {
    if (typeof rawTitle === 'string' || absent(rawTitle)) err(c, 'missing-title', TOP, 'thiếu tên lịch (title)');
    else err(c, 'bad-title', TOP, `tên lịch (title) phải là chữ; file ghi ${show(rawTitle)}`);
  } else {
    const { text, cut } = clip(str(rawTitle) as string, LIMITS.nameChars);
    if (cut) warn(c, 'title-too-long', TOP, `tên lịch dài quá ${LIMITS.nameChars} ký tự, đã cắt bớt`);
    title = text;
  }

  const weeksText = get(root, 'weeks');
  const weeks = coerce(weeksText);
  if (absent(weeks)) err(c, 'missing-weeks', TOP, 'thiếu số tuần của chu kỳ (weeks)');
  else if (!isInt(weeks, 1, LIMITS.weeks)) err(c, 'bad-weeks', TOP, `số tuần (weeks) phải là số nguyên từ 1 đến ${LIMITS.weeks}; file ghi ${show(weeksText)}`);
  const weeksOk = isInt(weeks, 1, LIMITS.weeks);

  const rawStart = get(root, 'startDate');
  const startDate = typeof rawStart === 'string' ? rawStart.trim() : rawStart;
  if (absent(startDate)) err(c, 'missing-start-date', TOP, 'thiếu ngày bắt đầu (startDate), dạng "2026-12-14"');
  else if (!isISODate(startDate)) err(c, 'bad-start-date', TOP, `ngày bắt đầu (startDate) phải là ngày có thật dạng năm-tháng-ngày, ví dụ "2026-12-14"; file ghi ${show(rawStart)}`);

  let daysPerWeek = 0;
  let weekdays: number[] = [];
  const sched = get(root, 'schedule');
  if (absent(sched)) err(c, 'missing-schedule', TOP, 'thiếu lịch trong tuần (schedule) với số buổi mỗi tuần (daysPerWeek)');
  else if (!isObj(sched)) err(c, 'bad-schedule', TOP, `lịch trong tuần (schedule) phải là một khối { "daysPerWeek": 3, "weekdays": [1, 3, 5] }; file ghi ${show(sched)}`);
  else {
    const dpwText = get(sched, 'daysPerWeek');
    const dpw = coerce(dpwText);
    if (absent(dpw)) err(c, 'missing-days-per-week', TOP, 'thiếu số buổi mỗi tuần (schedule.daysPerWeek)');
    else if (!isInt(dpw, 1, 7)) err(c, 'bad-days-per-week', TOP, `số buổi mỗi tuần (daysPerWeek) phải là số nguyên từ 1 đến 7; file ghi ${show(dpwText)}`);
    else daysPerWeek = dpw;
    const wdText = get(sched, 'weekdays');
    const wd = Array.isArray(wdText) ? wdText.map(coerce) : wdText;
    if (!absent(wd)) {
      if (!Array.isArray(wd) || !wd.every((d) => isInt(d, 1, 7)) || new Set(wd).size !== wd.length)
        err(c, 'bad-weekdays', TOP, `thứ tập trong tuần (weekdays) phải là các số khác nhau từ 1 (thứ Hai) đến 7 (Chủ nhật); file ghi ${show(wdText)}`);
      else weekdays = [...(wd as number[])].sort((a, b) => a - b);
    }
    if (daysPerWeek && weekdays.length && weekdays.length !== daysPerWeek)
      warn(c, 'weekdays-mismatch', TOP, `tập ${daysPerWeek} buổi mỗi tuần nhưng ghi ${weekdays.length} thứ trong tuần (weekdays)`);
  }

  let deloadWeeks: number[] = [];
  const dlText = get(root, 'deloadWeeks');
  const dl = Array.isArray(dlText) ? dlText.map(coerce) : dlText;
  if (!absent(dl)) {
    const hi = weeksOk ? (weeks as number) : LIMITS.weeks;
    if (!Array.isArray(dl) || !dl.every((w) => isInt(w, 1, hi)))
      err(c, 'bad-deload-weeks', TOP, `tuần nhẹ (deloadWeeks) phải là các số tuần từ 1 đến ${hi}; file ghi ${show(dlText)}`);
    else deloadWeeks = [...new Set(dl as number[])].sort((a, b) => a - b);
  }

  // Bài: lượt đầu gom mã và tên để kiểm chỗ trỏ tới và để gọi tên trong lời báo lỗi.
  const rawEx = get(root, 'exercises');
  const refs: ExerciseRefs = { ids: new Set(), names: new Map(), listed: false };
  let exList: unknown[] = [];
  if (absent(rawEx)) err(c, 'missing-exercises', TOP, 'thiếu danh sách bài (exercises)');
  else if (!Array.isArray(rawEx) || rawEx.length === 0) err(c, 'bad-exercises', TOP, 'danh sách bài (exercises) cần ít nhất một bài');
  else {
    if (rawEx.length > LIMITS.exercises) err(c, 'too-many-exercises', TOP, `lịch có ${rawEx.length} bài, tối đa ${LIMITS.exercises}`);
    exList = rawEx.slice(0, LIMITS.exercises);
    refs.listed = true;
    for (const e of exList) {
      if (!isObj(e)) continue;
      const id = str(get(e, 'id'));
      if (!id) continue;
      refs.ids.add(id);
      const n = str(get(e, 'name'));
      if (n && !refs.names.has(id)) refs.names.set(id, n);
    }
  }
  const exercises: Exercise[] = [];
  const seen = new Set<string>();
  exList.forEach((e, i) => {
    const ex = readExercise(c, e, i, refs, seen);
    if (ex) exercises.push(ex);
  });

  const units = new Map(exercises.map((e) => [e.id, e.unit]));
  const used = new Set<string>();
  for (const e of exercises) {
    for (const a of e.alternatives) used.add(a);
    if (e.next) used.add(e.next);
  }
  const days = readDays(c, get(root, 'days'), refs, units, used);

  exercises.forEach((e) => {
    if (!used.has(e.id))
      warn(c, 'unused-exercise', exWhere(e.name, e.id, 0), 'bài này không có trong buổi nào và không là bài thay thế của bài nào; app sẽ không dùng tới');
  });

  if (c.errors.length) return null;
  const plan: Plan = {
    format: WORKOUT_FORMAT,
    version: WORKOUT_VERSION,
    title,
    weeks: weeks as number,
    startDate: startDate as string,
    schedule: { daysPerWeek, weekdays },
    exercises,
    days,
    deloadWeeks,
  };
  const notes = str(get(root, 'notes'));
  // Ghi chú dài thì cắt, không báo lỗi: đây là chữ cho người đọc, không ảnh hưởng buổi tập.
  if (notes) plan.notes = sliceUnits(notes, LIMITS.notesChars);
  return plan;
}

// ───────────────────────── Lời lưu ý quanh khối lịch (v0.17.4) ─────────────────────────
// Độ dài ở đây đếm như bộ đọc cắt ghi chú: đơn vị UTF-16 (`String.length`), để ghi chú đã ghép không bao giờ quá 500 đơn vị và
// nhập lại không cắt đôi một ký tự ngoài BMP (emoji).

/**
 * Đoạn lưu ý dài hơn chừng này không thể là "tối đa ba câu lưu ý" như lời nhắc dặn (mẫu 2b viết năm câu, 531 ký tự): thường là
 * dán cả cuộc trò chuyện, lời nhắc của app có câu nói về sức khỏe cách xa lời Claude. Bỏ cả.
 */
export const LEAD_RAW_MAX = 2 * LIMITS.notesChars;
/** Đoạn lưu ý ngắn hơn chừng này là mẩu vụn ("Đau."), không phải lời khuyên. */
export const LEAD_MIN_CHARS = 10;
/** Mỗi phía của khối lịch chỉ đọc chừng này ký tự sát khối: lời lưu ý nằm ngay cạnh khối, và chữ rất dài không làm chậm máy. */
const LEAD_SCAN = 20_000;

const wordsRe = (words: readonly string[]): RegExp =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map((w) => w.replace(/[-\s]+/g, '[-\\s]+')).join('|')})(?![\\p{L}\\p{N}])`, 'iu');

/**
 * Từ nói về sức khỏe, đủ để một câu là câu lưu ý (so nguyên từ, có dấu, không kể hoa thường): triệu chứng, bệnh, thuốc, khám,
 * lời dặn an toàn. Danh sách rộng có chủ ý: bỏ sót một lời lưu ý thật hại hơn giữ một câu kể việc.
 */
const HEALTH_WORDS: readonly string[] = [
  'bác sĩ', 'khám', 'y tế', 'chuyên gia', 'vật lý trị liệu', 'phẫu thuật', 'mổ', 'thuốc', 'bệnh', 'bệnh nền',
  'đau', 'nhói', 'nhức', 'tê', 'sưng', 'viêm', 'chuột rút', 'sốt', 'mệt', 'chóng mặt', 'choáng', 'ngất', 'buồn nôn',
  'tức ngực', 'khó thở', 'hụt hơi', 'thở', 'tim', 'huyết áp', 'tiểu đường', 'đường huyết', 'hen', 'suyễn',
  'chấn thương', 'thoát vị', 'thoái hóa', 'thoái hoá', 'mang thai', 'có thai', 'sau sinh',
  'sức khỏe', 'sức khoẻ', 'an toàn', 'cẩn thận', 'khó chịu', 'quá sức', 'cố quá', 'gắng sức',
  'doctor', 'gp', 'physician', 'physio', 'medical', 'medication', 'pain', 'painful', 'hurt', 'hurts', 'injury', 'injured',
  'numb', 'numbness', 'cramp', 'cramps', 'fever', 'dizzy', 'dizziness', 'faint', 'chest pain', 'short of breath', 'breathe',
  'breathing', 'heart', 'blood pressure', 'pregnant', 'pregnancy', 'careful', 'safe', 'safety', 'overdo',
];
/**
 * Từ chỉ là câu lưu ý khi đi cùng một lời dặn (`ADVICE_WORDS`): vùng cơ thể và khởi động hay có trong câu kể việc ("Mình đã bỏ
 * đẩy vai, thêm phần khởi động", "Đẩy ngực máy thay ép ngực"), nhưng "Nhớ khởi động kỹ", "Tránh xuống sâu ở gối" là lời dặn.
 */
const BODY_WORDS: readonly string[] = [
  ...REGIONS, 'lưng', 'ngực', 'đầu gối', 'mắt cá', 'khớp', 'xương', 'gân', 'dây chằng', 'sụn', 'cột sống', 'khởi động',
  'knee', 'knees', 'back', 'shoulder', 'hip', 'neck', 'wrist', 'ankle', 'elbow', 'chest', 'warm up', 'warm-up',
];
const ADVICE_WORDS: readonly string[] = [
  'nên', 'hãy', 'đừng', 'tránh', 'cần', 'nhớ', 'lưu ý', 'ngưng', 'ngừng', 'dừng', 'không được',
  'should', 'avoid', "don't", 'don’t', 'do not', 'make sure', 'stop', 'never',
];
const HEALTH_RE = wordsRe(HEALTH_WORDS);
const BODY_RE = wordsRe(BODY_WORDS);
const ADVICE_RE = wordsRe(ADVICE_WORDS);

/** Câu lưu ý sức khỏe: có từ sức khỏe, hoặc có từ vùng cơ thể (hay khởi động) đi cùng một lời dặn. */
export function isHealthSentence(sentence: string): boolean {
  const t = sentence.normalize('NFC');
  return HEALTH_RE.test(t) || (BODY_RE.test(t) && ADVICE_RE.test(t));
}

/** Cuối câu: . ! ? … (có thể kèm nháy, ngoặc đóng) rồi khoảng trắng hay hết chữ; dấu chấm trong "2.5 kg" không phải cuối câu. */
const SENTENCE_END_RE = /[.!?…]+["'”’)\]»]*(?=\s|$)/gu;
/** Câu đã có dấu kết (kể cả ":" của dòng tiêu đề, ";"), có thể kèm nháy, ngoặc đóng. */
const ENDED_RE = /[.!?…:;]["'”’)\]»]*$/u;
const HAS_WORD_RE = /[\p{L}\p{N}]/u;
/** Dòng hàng rào ``` hay ~~~ (như `FENCE_RE`, cho cả chữ nhiều dòng). */
const LEAD_FENCE_RE = /^[ \t]*(?:```|~~~)[\w-]*[ \t]*$/gm;

/** Các câu trọn (có dấu cuối câu, có chữ hoặc số) và phần đuôi chưa hết câu. */
function splitSentences(s: string): { sentences: string[]; tail: string } {
  const sentences: string[] = [];
  let from = 0;
  for (const m of s.matchAll(SENTENCE_END_RE)) {
    const end = m.index + m[0].length;
    const piece = s.slice(from, end).trim();
    if (HAS_WORD_RE.test(piece)) sentences.push(piece);
    from = end;
  }
  return { sentences, tail: s.slice(from).trim() };
}

/** Các câu và phần đuôi của một đoạn, theo thứ tự. */
function pieces(s: string): string[] {
  const { sentences, tail } = splitSentences(s);
  return HAS_WORD_RE.test(tail) ? [...sentences, tail] : sentences;
}

/** Cắt tối đa `n` đơn vị UTF-16, không cắt đôi một cặp thay thế (emoji). */
function sliceUnits(s: string, n: number): string {
  const cut = s.slice(0, n);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

/** Tối đa `max` đơn vị: giữ trọn các câu đầu vừa trần; câu đầu đã dài quá thì cắt giữa chừng, thêm "…". */
function capText(s: string, max: number): string {
  if (s.length <= max) return s;
  let out = '';
  for (const p of pieces(s)) {
    const next = out ? `${out} ${p}` : p;
    if (next.length > max) break;
    out = next;
  }
  return out || (max > 1 ? `${sliceUnits(s, max - 1)}…` : '');
}

/** Bỏ dấu markdown hay gặp trong lời của Claude: tiêu đề #, trích >, gạch đầu dòng, số thứ tự, chữ đậm, nghiêng, mã. */
function plainLine(line: string): string {
  return line.replace(/^\s*(?:#{1,6}\s+|>\s*|[-*•]\s+|\d{1,2}[.)]\s+)/u, '').replace(/[*`]+|__/g, '');
}

/** Dòng mở một mục riêng: gạch đầu dòng, số thứ tự, tiêu đề #, trích >. */
const ITEM_START_RE = /^\s*(?:#{1,6}\s|>|[-*•]\s|\d{1,2}[.)]\s)/u;

/**
 * Các câu của một vùng chữ: mỗi dòng không rỗng là một câu (gạch đầu dòng, tiêu đề không có dấu chấm), dòng dài tách theo dấu cuối
 * câu. Ngoại lệ: dòng kết bằng dấu phẩy, hay chưa có dấu kết mà dòng sau viết thường và không mở mục mới, là một câu bị xuống dòng
 * giữa chừng: nối với dòng sau. Câu chưa có dấu kết được thêm dấu chấm, để các câu ghép lại vẫn đọc được. Các câu cuối kết bằng ":"
 * là lời dẫn vào khối lịch ("Đây là lịch của bạn:"), bỏ.
 */
function leadUnits(region: string): string[] {
  const lines: string[] = [];
  let open = false;
  for (const raw of region.split('\n')) {
    const line = plainLine(raw).replace(/\s+/g, ' ').trim();
    if (!HAS_WORD_RE.test(line)) {
      open = false;
      continue;
    }
    const prev = lines[lines.length - 1];
    const joins = open && !ITEM_START_RE.test(raw) && (prev.endsWith(',') || /^\p{Ll}/u.test(line));
    if (joins) lines[lines.length - 1] = `${prev} ${line}`;
    else lines.push(line);
    open = !ENDED_RE.test(lines[lines.length - 1]);
  }
  const out = lines.flatMap(pieces);
  while (out.length && /:["'”’)\]»]*$/u.test(out[out.length - 1])) out.pop();
  return out.map((u) => (ENDED_RE.test(u) ? u : `${u}.`));
}

/**
 * Đoạn lưu ý của một vùng chữ: từ câu lưu ý đầu tiên tới câu lưu ý cuối cùng (`isHealthSentence`); câu xen giữa là ngữ cảnh của
 * lời lưu ý nên giữ, câu kể việc trước và sau đoạn đó bỏ. Đoạn dài quá `LEAD_RAW_MAX` hay ngắn hơn `LEAD_MIN_CHARS`: không có.
 */
function cautionSpan(region: string): string[] {
  const units = leadUnits(region);
  const first = units.findIndex(isHealthSentence);
  if (first < 0) return [];
  let last = units.length - 1;
  while (!isHealthSentence(units[last])) last--;
  const span = units.slice(first, last + 1);
  const len = span.join(' ').length;
  return len > LEAD_RAW_MAX || len < LEAD_MIN_CHARS ? [] : span;
}

/** Khóa so câu: chữ thường, mọi thứ không phải chữ hay số thành một dấu cách. */
const noteKey = (s: string): string =>
  s
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * Lời lưu ý Claude viết quanh khối lịch (lời nhắc cho phép tối đa ba câu lưu ý sức khỏe trước khối; Claude có khi viết sau).
 * `before`: chữ trước dấu `{` mở khối; `after`: chữ sau dấu `}` đóng khối. Luật:
 * 1. Vùng trước: chữ giữa hàng rào đóng của khối trước đó (nếu có, ví dụ khối ví dụ trong lời nhắc) và hàng rào mở của khối lịch.
 *    Vùng sau: chữ từ sau hàng rào đóng của khối lịch tới hàng rào kế tiếp hay hết chữ. Mỗi vùng chỉ đọc 20.000 ký tự sát khối.
 * 2. Bỏ dấu markdown. Mỗi dòng không rỗng là một câu; dòng dài tách theo dấu cuối câu. Các câu cuối kết bằng ":" là lời dẫn, bỏ.
 * 3. Câu lưu ý: có từ sức khỏe (`HEALTH_WORDS`: bác sĩ, khám, đau, tê, tức ngực, thuốc, cẩn thận…), hoặc từ vùng cơ thể hay khởi
 *    động (`BODY_WORDS`) đi cùng một lời dặn (`ADVICE_WORDS`: nên, hãy, đừng, tránh, dừng…). Mỗi vùng giữ đoạn từ câu lưu ý đầu tới
 *    câu lưu ý cuối; lời chào, câu kể việc ("Mình đã sửa các chỗ bạn nêu") trước và sau đoạn đó bỏ.
 * 4. Đoạn dài quá 1.000 ký tự (dán cả cuộc trò chuyện) hay ngắn hơn 10 ký tự: bỏ.
 * 5. Ghép đoạn trước rồi đoạn sau, bỏ câu lặp (cùng khóa câu), trần 500 đơn vị (`LIMITS.notesChars`), giữ trọn các câu đầu.
 * Không có lưu ý thì undefined. Không bao giờ ném, không làm việc đọc lịch thất bại.
 */
export function leadText(before: string, after = ''): string | undefined {
  // Vùng trước: bỏ hàng rào mở của khối lịch, rồi chỉ lấy chữ sau hàng rào cuối cùng còn lại.
  let pre = before.slice(-LEAD_SCAN).replace(/(?:^|\n)[ \t]*(?:```|~~~)[\w-]*[ \t]*\s*$/, '');
  const fences = [...pre.matchAll(LEAD_FENCE_RE)];
  if (fences.length) pre = pre.slice(fences[fences.length - 1].index + fences[fences.length - 1][0].length);
  // Vùng sau: bỏ hàng rào đóng của khối lịch, rồi chỉ lấy chữ trước hàng rào kế tiếp.
  let post = after.slice(0, LEAD_SCAN).replace(/^[ \t]*\n?[ \t]*(?:```|~~~)[ \t]*(?=\n|$)/, '');
  const next = /^[ \t]*(?:```|~~~)[\w-]*[ \t]*$/m.exec(post);
  if (next) post = post.slice(0, next.index);

  const seen = new Set<string>();
  const kept: string[] = [];
  for (const u of [...cautionSpan(pre), ...cautionSpan(post)]) {
    const k = noteKey(u);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    kept.push(u);
  }
  return kept.length ? capText(kept.join(' '), LIMITS.notesChars) : undefined;
}

/**
 * Lời lưu ý quanh khối lịch (`lead`) ghép với ghi chú của lịch (`notes`) thành ghi chú sẽ lưu, tối đa 500 đơn vị:
 * - Câu của ghi chú trùng hẳn một câu của lời lưu ý (cùng khóa câu, không so mẩu chữ) thì bỏ: Claude nói lặp.
 * - Lời lưu ý đứng trước: đó là lời Claude viết riêng ra ngoài file để cảnh báo, và Hôm nay chỉ hiện 2 dòng đầu.
 * - Ghi chú của Claude luôn còn ít nhất nửa trần (hay cả ghi chú nếu ngắn hơn), để lời lưu ý dài không đẩy mất ghi chú.
 * - Mỗi phần cắt thì giữ trọn các câu đầu.
 * Không có lời lưu ý: trả nguyên ghi chú. Cả hai rỗng: undefined.
 */
export function mergeNotes(lead: string | undefined, notes: string | undefined): string | undefined {
  const max = LIMITS.notesChars;
  const a = lead?.trim() ?? '';
  const b = notes?.trim() ?? '';
  if (!a) return b || undefined;
  if (!b) return capText(a, max);
  const leadKeys = new Set(pieces(a).map(noteKey));
  const own = pieces(b);
  const rest = own.filter((p) => !leadKeys.has(noteKey(p)));
  const extra = rest.length === own.length ? b : rest.join(' ');
  if (!extra) return capText(a, max);
  if (a.length + 1 + extra.length <= max) return `${a} ${extra}`;
  const head = capText(a, max - 1 - Math.min(extra.length, Math.floor(max / 2)));
  return `${head} ${capText(extra, max - 1 - head.length)}`;
}

/**
 * Lịch sẽ lưu khi nhập: bản sao sâu có lời lưu ý quanh khối lịch ghép vào ghi chú (`mergeNotes`). Như `withStart`, lịch đọc được
 * không bị sửa, lịch đã lưu cũng không (D-120). Không có lời lưu ý thì bản sao giữ nguyên ghi chú.
 */
export function withLead(plan: Plan, lead: string | undefined): Plan {
  const copy = structuredClone(plan);
  const notes = mergeNotes(lead, plan.notes);
  if (notes !== undefined) copy.notes = notes;
  return copy;
}

// ───────────────────────── API ─────────────────────────

/** Kết quả đọc lịch; đọc được thì kèm lời lưu ý Claude viết quanh khối lịch (`leadText`), nếu có. */
export type PlanReadResult = ParseResult & { lead?: string };

const fail = (errors: Issue[], warnings: Issue[], truncated = false): ParseResult => ({
  ok: false,
  errors: capIssues(errors),
  warnings: capIssues(warnings),
  truncated,
});

/**
 * Đọc chữ người dùng dán (cả câu trả lời của Claude, có thể là hai phần nối nhau). Không bao giờ ném lỗi. Đọc được thì `lead` là
 * lời lưu ý quanh khối lịch (`leadText`), lấy từ chữ gốc (giữ nháy cong) vì đổi nháy không đổi vị trí ký tự.
 */
export function parsePlanText(text: string, opts: ParseOptions): PlanReadResult {
  if (typeof text !== 'string') return fail([{ code: 'no-plan', where: TOP, message: 'chưa có chữ nào được dán vào' }], []);
  if (utf8Bytes(text, LIMITS.textBytes) > LIMITS.textBytes)
    return fail([{ code: 'too-large', where: TOP, message: `chữ dán vào quá dài (hơn ${LIMITS.textBytes / 1_000_000} MB); một lịch tập thường dưới 100 kB` }], []);

  const norm = normalizeText(text);
  let found = extract(norm);
  if (found.kind !== 'ok' && /[“”„‘’]/.test(norm)) {
    // Dấu nháy cong (Word, Zalo, ghi chú trên điện thoại hay tự đổi): thử đổi thành nháy thẳng, trước hết chỉ “ ”, rồi cả ‘ ’.
    // Chỉ thử khi bản gốc lỗi, nên dấu cong trong chuỗi của một file đọc được vẫn giữ nguyên.
    for (const re of [/[“”„]/g, /[“”„‘’]/g]) {
      const retry = extract(norm.replace(re, '"'));
      if (retry.kind === 'ok') {
        found = retry;
        break;
      }
      // Bản đổi nháy vẫn lỗi: lời báo của nó chỉ đúng chỗ lỗi thật hơn "không thấy lịch tập".
      if (retry.kind !== 'none' && (found.kind === 'none' || re.source.includes('‘'))) found = retry;
    }
  }
  switch (found.kind) {
    case 'none':
      return fail([{ code: 'no-plan', where: TOP, message: NO_PLAN }], []);
    case 'truncated':
      return fail(
        [{ code: 'truncated', where: TOP, message: 'chữ dán vào dừng giữa chừng, thiếu phần cuối của lịch. Hãy nhắn Claude "tiếp", rồi dán phần sau nối vào đây' }],
        [],
        true,
      );
    case 'bad-json':
      return fail(
        [
          {
            code: 'bad-json',
            where: TOP,
            message: `khối lịch bị lỗi chữ${found.line > 0 ? ` ở dòng ${found.line} ("${found.snippet}")` : ''}: thường do thiếu dấu phẩy, ngoặc hoặc dấu nháy. Hãy nhờ Claude xuất lại file`,
          },
        ],
        [],
      );
  }
  if (!isObj(found.value))
    return fail([{ code: 'no-plan', where: TOP, message: NO_PLAN }], []);

  const c: Ctx = { errors: [], warnings: [], opts };
  const plan = readPlan(c, found.value);
  if (!plan) return fail(c.errors, c.warnings);
  let lead: string | undefined;
  try {
    lead = leadText(norm.slice(0, found.start), norm.slice(found.end));
  } catch {
    lead = undefined;
  }
  return lead ? { ok: true, plan, warnings: capIssues(c.warnings), lead } : { ok: true, plan, warnings: capIssues(c.warnings) };
}

/** Đọc chữ dán vào với bộ lọc SVG thật và kho hình của app: hàm giao diện gọi. */
export function parsePlan(text: string): PlanReadResult {
  return parsePlanText(text, { catalogIds: CATALOG_IDS, sanitizeSvg: realSanitizeSvg });
}

/** Thay hình "same" bằng hình của cùng mã bài trong lịch trước; không có thì bỏ hình. Không sửa `plan`. */
export function resolveImages(plan: Plan, previous: Plan | null): Plan {
  const prev = new Map<string, ExerciseImage>();
  for (const e of previous?.exercises ?? []) if (e.image && e.image.kind !== 'same') prev.set(e.id, e.image);
  return {
    ...plan,
    exercises: plan.exercises.map((e) => {
      if (e.image?.kind !== 'same') return { ...e };
      const { image: _same, ...rest } = e;
      const img = prev.get(e.id);
      return img ? { ...rest, image: img } : rest;
    }),
  };
}

/** So hai lịch theo mã bài: giữ nguyên, thêm mới, bỏ đi (theo thứ tự trong lịch tương ứng). */
export function comparePlans(next: Plan, previous: Plan): { kept: string[]; added: string[]; removed: string[] } {
  const prevIds = new Set(previous.exercises.map((e) => e.id));
  const nextIds = new Set(next.exercises.map((e) => e.id));
  return {
    kept: next.exercises.filter((e) => prevIds.has(e.id)).map((e) => e.id),
    added: next.exercises.filter((e) => !prevIds.has(e.id)).map((e) => e.id),
    removed: previous.exercises.filter((e) => !nextIds.has(e.id)).map((e) => e.id),
  };
}

/** Tên bài để so giữa hai lịch: bỏ dấu (đ thành d), chữ thường, mọi ký tự khác chữ và số thành một dấu cách. */
export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Bài của lịch `other` ứng với bài `ex` của lịch `own`: cùng mã thì là nó. Không có mã đó thì nhận bài cùng tên (bỏ dấu) chỉ
 * khi chắc chắn: tên là duy nhất trong cả hai lịch, cùng dụng cụ, cùng đơn vị, và mã của bài kia không có trong `own`
 * (không thì một bài cũ có thể ứng với hai bài mới). Không chắc thì undefined.
 */
export function matchExercise(ex: Exercise, own: Plan, other: Plan): Exercise | undefined {
  const byId = other.exercises.find((e) => e.id === ex.id);
  if (byId) return byId;
  const key = nameKey(ex.name);
  if (key === '') return undefined;
  const theirs = other.exercises.filter((e) => nameKey(e.name) === key);
  if (theirs.length !== 1 || own.exercises.filter((e) => nameKey(e.name) === key).length !== 1) return undefined;
  const o = theirs[0];
  if (o.unit !== ex.unit || o.equipment !== ex.equipment || own.exercises.some((e) => e.id === o.id)) return undefined;
  return o;
}

export interface PlanDiff {
  /** Bài của lịch mới có trong lịch cũ (cùng mã, hoặc cùng tên theo `matchExercise`), theo thứ tự lịch mới. */
  kept: Exercise[];
  /** Bài mới hẳn, theo thứ tự lịch mới. */
  added: Exercise[];
  /** Bài của lịch cũ không còn, theo thứ tự lịch cũ. */
  dropped: Exercise[];
  /** Phần của `kept` nhận theo tên vì Claude đổi mã. Mức mang sang, lịch sử bài và kỷ lục đều nối theo `matchExercise`. */
  renamed: { from: Exercise; to: Exercise }[];
}

/** So lịch cũ với lịch mới, chi tiết hơn `comparePlans`: trả về chính các bài (không sao chép, không sửa hai lịch). */
export function comparePlansDetail(oldPlan: Plan, newPlan: Plan): PlanDiff {
  const out: PlanDiff = { kept: [], added: [], dropped: [], renamed: [] };
  const matched = new Set<string>();
  for (const e of newPlan.exercises) {
    const o = matchExercise(e, newPlan, oldPlan);
    if (!o) {
      out.added.push(e);
      continue;
    }
    out.kept.push(e);
    matched.add(o.id);
    if (o.id !== e.id) out.renamed.push({ from: o, to: e });
  }
  out.dropped = oldPlan.exercises.filter((e) => !matched.has(e.id));
  return out;
}

/** Thứ Hai đầu tiên sau `today` (hôm nay là thứ Hai thì thứ Hai tuần sau). */
export function comingMonday(today: string): string {
  const wd = weekday(today);
  return addDays(today, wd === 1 ? 7 : (8 - wd) % 7);
}

/** Ngày bắt đầu ghi trong lịch đã qua (trước `today`): nên hỏi người dùng đổi thành hôm nay hoặc thứ Hai tới. Ngày hỏng thì false. */
export function staleStart(plan: Plan, today: string): boolean {
  return isISODate(plan.startDate) && isISODate(today) && plan.startDate < today;
}

/** Bản sao sâu của lịch với ngày bắt đầu mới; lịch đã nhập không bị sửa (D-120). Ngày hỏng thì giữ ngày cũ. */
export function withStart(plan: Plan, date: string): Plan {
  const copy = structuredClone(plan);
  if (isISODate(date)) copy.startDate = date;
  return copy;
}

/** Số buổi của cả chu kỳ: tuần × buổi mỗi tuần. */
export function totalSessions(plan: Plan): number {
  return plan.weeks * plan.schedule.daysPerWeek;
}
