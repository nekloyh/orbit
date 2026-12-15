/**
 * Bộ đọc SVG tập con chặt cho hình minh họa bài tập (D-120). Thuần: không DOM, không DOMParser, không thư viện.
 *
 * SVG đến từ chữ do LLM viết rồi người dùng dán vào, nên coi là không tin được. Giao diện chỉ hiện qua
 * `<img src="data:image/svg+xml,...">` (trình duyệt không chạy script, không tải gì bên ngoài), nhưng ta vẫn chỉ lưu
 * hình khối đơn giản: đọc theo một tập con nhỏ của XML, dựng cây, rồi viết lại từ cây theo dạng chuẩn. Không trả lại
 * nguyên văn phần nào của đầu vào ngoài giá trị thuộc tính đã qua kiểm. Gặp thứ nằm ngoài tập con thì từ chối cả hình,
 * không "sửa giúp".
 *
 * Thuộc tính lạ: từ chối, trừ `id`, `class`, `version`, `xml:space`, `role`, `aria-*` và `width`/`height` trên thẻ `svg`
 * (bỏ đi lặng lẽ vì LLM hay viết, và không bao giờ được viết lại ra đầu ra).
 *
 * Chạy tuyến tính: chỉ quét tay và `indexOf`, không có biểu thức chính quy có thể quay lui bùng nổ.
 */
import { LIMITS } from './types';

export type SanitizeResult = { ok: true; svg: string } | { ok: false; reason: string };

const SVG_NS = 'http://www.w3.org/2000/svg';
const MAX_ELEMENTS = 200;
const MAX_DEPTH = 8;
const MAX_VIEW_SIZE = 2000;
/** Trần độ lớn của mọi số: khung hình tối đa 2000, nên tọa độ quá 10 000 là vô nghĩa, và chặn số quá cỡ làm trình vẽ chậm. */
const MAX_ABS = 1e4;
/** Tổng một chu kỳ nét đứt tối thiểu: nét đứt quá mịn trên đường dài bắt trình vẽ dựng hàng triệu đoạn. */
const MIN_DASH_PERIOD = 1;
const MAX_LIST_CHARS = 4000;

/** Thuộc tính trình bày dùng chung cho mọi thẻ. */
const PRESENTATION = [
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'stroke-opacity',
  'opacity',
] as const;

/** Thuộc tính hình học theo từng thẻ; ngoài danh sách này và PRESENTATION là từ chối. */
/** Thẻ chỉ có chữ mà LLM hay chèn để mô tả hình: bỏ cả thẻ lẫn chữ bên trong, không từ chối hình. */
const SILENT_DROP_TAGS = new Set(['title', 'desc']);

const ELEMENT_ATTRS: Record<string, readonly string[]> = {
  svg: ['xmlns', 'viewBox'],
  g: ['transform'],
  path: ['d', 'transform'],
  circle: ['cx', 'cy', 'r', 'transform'],
  ellipse: ['cx', 'cy', 'rx', 'ry', 'transform'],
  rect: ['x', 'y', 'width', 'height', 'rx', 'ry', 'transform'],
  line: ['x1', 'y1', 'x2', 'y2', 'transform'],
  polyline: ['points', 'transform'],
  polygon: ['points', 'transform'],
};

/** Thứ tự cố định khi viết lại, để đầu ra là một dạng chuẩn duy nhất. */
const ATTR_ORDER = [
  'xmlns',
  'viewBox',
  'd',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'width',
  'height',
  'points',
  'transform',
  ...PRESENTATION,
];
const ATTR_RANK = new Map(ATTR_ORDER.map((name, k) => [name, k]));

/** Thuộc tính độ dài: LLM hay viết kèm `px` ("7px"); bỏ đuôi đó khi viết lại (đơn vị khác vẫn bị từ chối). */
const LENGTH_ATTRS = new Set(['x', 'y', 'x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'rx', 'ry', 'width', 'height', 'stroke-width']);

const DROPPED_ANY = new Set(['id', 'class', 'version', 'xml:space', 'role']);
const DROPPED_ON_SVG = new Set(['width', 'height']);

const COLOR_NAMES = new Set(['black', 'white', 'gray', 'grey', 'red', 'green', 'blue', 'orange', 'yellow', 'transparent']);
const LINECAPS = new Set(['butt', 'round', 'square']);
const LINEJOINS = new Set(['miter', 'round', 'bevel']);
const FILL_RULES = new Set(['nonzero', 'evenodd']);
const PATH_COMMANDS = 'MmLlHhVvCcSsQqTtAaZz';
/** Số đối số hợp lệ của từng phép biến đổi. */
const TRANSFORM_ARGS: Record<string, readonly number[]> = {
  translate: [1, 2],
  scale: [1, 2],
  rotate: [1, 3],
  matrix: [6],
};

interface SvgNode {
  tag: string;
  attrs: [string, string][];
  children: SvgNode[];
}

/** Lỗi nội bộ mang lý do cho người dùng; chỉ dùng để thoát sớm khỏi bộ đọc, luôn được bắt ở `sanitizeSvg`. */
class Rejected extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}

function fail(reason: string): never {
  throw new Rejected(reason);
}

/** Tên lấy từ đầu vào chỉ gồm ký tự tên (đã quét), nhưng vẫn cắt ngắn để lý do không thành một đoạn dài. */
function shortName(name: string): string {
  return name.length > 24 ? `${name.slice(0, 24)}…` : name;
}

const isWs = (c: number) => c === 0x20 || c === 0x09 || c === 0x0a || c === 0x0d;
const isDigit = (c: number) => c >= 0x30 && c <= 0x39;
const isAlpha = (c: number) => (c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a);
const isNameChar = (c: number) => isAlpha(c) || isDigit(c) || c === 0x2d || c === 0x5f || c === 0x3a || c === 0x2e;

/** Số byte UTF-8 của `s`; dừng đếm sớm khi đã vượt `stopAbove`. */
export function utf8Bytes(s: string, stopAbove = Infinity): number {
  let n = 0;
  for (let k = 0; k < s.length && n <= stopAbove; k++) {
    const c = s.charCodeAt(k);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff && k + 1 < s.length) {
      const d = s.charCodeAt(k + 1);
      if (d >= 0xdc00 && d <= 0xdfff) {
        n += 4;
        k++;
      } else n += 3;
    } else n += 3;
  }
  return n;
}

// ---------- Giá trị thuộc tính ----------

/** Quét một số thập phân bắt đầu ở `i`; trả vị trí ngay sau số, hoặc -1 nếu không có số. */
function scanNumber(s: string, i: number): number {
  let j = i;
  const sign = s.charCodeAt(j);
  if (sign === 0x2b || sign === 0x2d) j++;
  let digits = 0;
  while (isDigit(s.charCodeAt(j))) {
    j++;
    digits++;
  }
  // Dấu chấm chỉ thuộc số khi có chữ số theo sau: `5.` không phải số trong CSS.
  if (s.charCodeAt(j) === 0x2e && isDigit(s.charCodeAt(j + 1))) {
    j++;
    while (isDigit(s.charCodeAt(j))) {
      j++;
      digits++;
    }
  }
  if (digits === 0) return -1;
  const e = s.charCodeAt(j);
  if (e === 0x65 || e === 0x45) {
    let k = j + 1;
    const es = s.charCodeAt(k);
    if (es === 0x2b || es === 0x2d) k++;
    const start = k;
    while (isDigit(s.charCodeAt(k))) k++;
    // `e` không theo sau bởi chữ số thì không thuộc số; nơi gọi sẽ gặp `e` và từ chối.
    if (k > start) j = k;
  }
  return j;
}

/** Đọc số ở `i`, kiểm hữu hạn và trong trần; trả [giá trị, vị trí sau số] hoặc null. */
function readNumber(s: string, i: number): [number, number] | null {
  const end = scanNumber(s, i);
  if (end < 0) return null;
  const n = Number(s.slice(i, end));
  if (!Number.isFinite(n) || Math.abs(n) > MAX_ABS) return null;
  return [n, end];
}

/**
 * Bỏ khoảng trắng rồi tối đa một dấu phẩy (và khoảng trắng sau nó) ở `i`.
 * Trả [vị trí sau đó, có dấu phẩy không].
 */
function skipCommaWs(v: string, i: number): [number, boolean] {
  while (isWs(v.charCodeAt(i))) i++;
  if (v.charCodeAt(i) !== 0x2c) return [i, false];
  i++;
  while (isWs(v.charCodeAt(i))) i++;
  return [i, true];
}

/**
 * Danh sách số theo ngữ pháp SVG: các số cách nhau bằng khoảng trắng và/hoặc đúng một dấu phẩy; không có dấu phẩy
 * ở đầu, ở cuối hay hai dấu liền nhau (trình duyệt bỏ cả thuộc tính khi gặp các dạng đó). Trả mảng số, hoặc null.
 */
function numberList(v: string): number[] | null {
  if (v.length > MAX_LIST_CHARS) return null;
  const out: number[] = [];
  let i = 0;
  while (isWs(v.charCodeAt(i))) i++;
  while (i < v.length) {
    const r = readNumber(v, i);
    if (!r) return null;
    out.push(r[0]);
    const [next, comma] = skipCommaWs(v, r[1]);
    if (comma && next >= v.length) return null;
    i = next;
  }
  return out;
}

function singleNumber(v: string): number | null {
  const r = readNumber(v, 0);
  return r && r[1] === v.length ? r[0] : null;
}

/** Lệnh vẽ và số; dấu phẩy chỉ được đứng giữa hai số. Không kiểm số đối số của từng lệnh: sai thì trình duyệt chỉ vẽ tới đó. */
function validPath(v: string): boolean {
  if (v.length === 0 || v.length > MAX_LIST_CHARS) return false;
  if (v[0] !== 'M' && v[0] !== 'm') return false;
  let i = 0;
  while (i < v.length) {
    if (isWs(v.charCodeAt(i))) {
      i++;
      continue;
    }
    if (PATH_COMMANDS.includes(v[i])) {
      i++;
      continue;
    }
    const r = readNumber(v, i);
    if (!r) return false;
    const [next, comma] = skipCommaWs(v, r[1]);
    if (comma && readNumber(v, next) === null) return false;
    i = next;
  }
  return true;
}

function validTransform(v: string): boolean {
  if (v.length === 0 || v.length > MAX_LIST_CHARS) return false;
  let i = 0;
  let count = 0;
  while (i < v.length) {
    if (count > 0) {
      const [next, comma] = skipCommaWs(v, i);
      if (comma && next >= v.length) return false;
      i = next;
    }
    const start = i;
    while (isAlpha(v.charCodeAt(i))) i++;
    const fn = v.slice(start, i);
    if (!Object.hasOwn(TRANSFORM_ARGS, fn)) return false;
    const allowed = TRANSFORM_ARGS[fn];
    while (isWs(v.charCodeAt(i))) i++;
    if (v[i] !== '(') return false;
    const close = v.indexOf(')', i);
    if (close < 0) return false;
    const args = numberList(v.slice(i + 1, close));
    if (!args || !allowed.includes(args.length)) return false;
    i = close + 1;
    count++;
  }
  return count > 0;
}

/** `rgb(12, 34, 56)` với ba số nguyên 0–255 thì đổi thành `#0c2238`; mọi dạng khác (phần trăm, số lẻ, rgba) là null. */
function rgbToHex(lower: string): string | null {
  if (!lower.startsWith('rgb(') || !lower.endsWith(')')) return null;
  const parts = lower.slice(4, -1).split(',');
  if (parts.length !== 3) return null;
  let out = '#';
  for (const part of parts) {
    const t = part.trim();
    if (t.length === 0 || t.length > 3) return null;
    for (let k = 0; k < t.length; k++) if (!isDigit(t.charCodeAt(k))) return null;
    const n = Number(t);
    if (n > 255) return null;
    out += n.toString(16).padStart(2, '0');
  }
  return out;
}

function color(v: string): string | null {
  const lower = v.toLowerCase();
  if (lower.startsWith('rgb(')) return rgbToHex(lower);
  if (lower === 'none') return lower;
  if (lower === 'currentcolor') return 'currentColor';
  if (COLOR_NAMES.has(lower)) return lower;
  if (v[0] === '#' && (v.length === 4 || v.length === 5 || v.length === 7 || v.length === 9)) {
    for (let k = 1; k < v.length; k++) {
      const c = v.charCodeAt(k);
      const hex = isDigit(c) || (c >= 0x41 && c <= 0x46) || (c >= 0x61 && c <= 0x66);
      if (!hex) return null;
    }
    return v;
  }
  return null;
}

const coord = (v: string) => (singleNumber(v) === null ? null : v);
const nonNegative = (v: string) => {
  const n = singleNumber(v);
  return n === null || n < 0 ? null : v;
};
const unit = (v: string) => {
  const n = singleNumber(v);
  return n === null || n < 0 || n > 1 ? null : v;
};
const oneOf = (set: Set<string>) => (v: string) => (set.has(v) ? v : null);

/** Bộ kiểm cho từng thuộc tính: trả giá trị dạng chuẩn, hoặc null nếu sai. */
const VALIDATORS: Record<string, (v: string) => string | null> = {
  xmlns: (v) => (v === SVG_NS ? v : null),
  viewBox: (v) => {
    const n = numberList(v);
    if (!n || n.length !== 4) return null;
    const [, , w, h] = n;
    return w > 0 && h > 0 && w <= MAX_VIEW_SIZE && h <= MAX_VIEW_SIZE ? v : null;
  },
  d: (v) => (validPath(v) ? v : null),
  points: (v) => {
    const n = numberList(v);
    return n && n.length >= 2 ? v : null;
  },
  transform: (v) => (validTransform(v) ? v : null),
  x: coord,
  y: coord,
  x1: coord,
  y1: coord,
  x2: coord,
  y2: coord,
  cx: coord,
  cy: coord,
  r: nonNegative,
  rx: nonNegative,
  ry: nonNegative,
  width: nonNegative,
  height: nonNegative,
  'stroke-width': nonNegative,
  fill: color,
  stroke: color,
  opacity: unit,
  'fill-opacity': unit,
  'stroke-opacity': unit,
  'fill-rule': oneOf(FILL_RULES),
  'stroke-linecap': oneOf(LINECAPS),
  'stroke-linejoin': oneOf(LINEJOINS),
  'stroke-dasharray': (v) => {
    if (v === 'none') return v;
    const n = numberList(v);
    return n && n.length > 0 && n.every((x) => x >= 0) && n.reduce((a, b) => a + b, 0) >= MIN_DASH_PERIOD ? v : null;
  },
};

/** Lớp chặn thứ hai: dù bộ kiểm có sơ hở, giá trị đi ra không bao giờ mang các mẩu này. */
function hasForbiddenFragment(v: string): boolean {
  const lower = v.toLowerCase();
  if (lower.includes('url(') || lower.includes('javascript:')) return true;
  for (let k = 0; k < v.length; k++) {
    const c = v.charCodeAt(k);
    if (c < 0x20 || c > 0x7e || c === 0x3c || c === 0x3e || c === 0x26 || c === 0x5c || c === 0x22 || c === 0x27) return true;
  }
  return false;
}

/** Gộp khoảng trắng: giá trị đi ra ở một dạng duy nhất, nên đọc lại đầu ra cho đúng chuỗi cũ. */
function collapseWs(v: string): string {
  let out = '';
  let pendingSpace = false;
  for (let k = 0; k < v.length; k++) {
    if (isWs(v.charCodeAt(k))) {
      pendingSpace = out.length > 0;
      continue;
    }
    if (pendingSpace) out += ' ';
    pendingSpace = false;
    out += v[k];
  }
  return out;
}

function isDropped(tag: string, name: string): boolean {
  if (DROPPED_ANY.has(name)) return true;
  if (tag === 'svg' && DROPPED_ON_SVG.has(name)) return true;
  if (name.startsWith('aria-') && name.length > 5) {
    for (let k = 5; k < name.length; k++) {
      const c = name.charCodeAt(k);
      if (!(c >= 0x61 && c <= 0x7a)) return false;
    }
    return true;
  }
  return false;
}

function checkAttrs(tag: string, raw: [string, string][]): [string, string][] {
  const allowed = ELEMENT_ATTRS[tag];
  const out: [string, string][] = [];
  for (const [name, value] of raw) {
    if (!allowed.includes(name) && !(PRESENTATION as readonly string[]).includes(name)) {
      if (isDropped(tag, name)) continue;
      fail(`có thuộc tính không được phép: ${shortName(name)}`);
    }
    let v = collapseWs(value);
    if (LENGTH_ATTRS.has(name) && v.endsWith('px') && v.length > 2) v = v.slice(0, -2);
    const canonical = VALIDATORS[name](v);
    if (canonical === null || hasForbiddenFragment(canonical)) fail(`giá trị không hợp lệ ở thuộc tính ${name}`);
    out.push([name, canonical]);
  }
  if (tag === 'svg') {
    if (!out.some(([n]) => n === 'viewBox')) fail('thiếu viewBox ở thẻ svg');
    if (!out.some(([n]) => n === 'xmlns')) out.push(['xmlns', SVG_NS]);
  }
  out.sort((a, b) => (ATTR_RANK.get(a[0]) ?? 0) - (ATTR_RANK.get(b[0]) ?? 0));
  return out;
}

// ---------- Cú pháp ----------

/** Chú thích bắt đầu ở `i` (`<!--`); trả vị trí sau `-->`. Từ chối các dạng mà trình duyệt HTML đọc khác XML. */
function skipComment(s: string, i: number): number {
  const end = s.indexOf('-->', i + 4);
  if (end < 0) fail('chú thích không đóng');
  const body = s.slice(i + 4, end);
  if (body.startsWith('>') || body.startsWith('->') || body.endsWith('-') || body.includes('--') || body.includes('<')) {
    fail('chú thích viết sai dạng');
  }
  return end + 3;
}

function skipWs(s: string, i: number): number {
  while (i < s.length && isWs(s.charCodeAt(i))) i++;
  return i;
}

/** Các dạng `<!...>` và `<?...>` đều bị từ chối, trừ chú thích và khai báo xml ở đầu. */
function rejectMarkup(s: string, i: number): never {
  if (s.startsWith('<!DOCTYPE', i) || s.startsWith('<!doctype', i)) fail('có khai báo DOCTYPE, không được phép');
  if (s.startsWith('<![CDATA[', i)) fail('có khối CDATA, không được phép');
  if (s.startsWith('<!ENTITY', i)) fail('có khai báo ENTITY, không được phép');
  if (s.startsWith('<?', i)) fail('có chỉ thị xử lý, không được phép');
  fail('có khai báo không được phép');
}

function scanName(s: string, i: number): number {
  while (i < s.length && isNameChar(s.charCodeAt(i))) i++;
  return i;
}

function checkCharacters(s: string): void {
  for (let k = 0; k < s.length; k++) {
    const c = s.charCodeAt(k);
    if (c === 0) fail('có ký tự rỗng (null)');
    if ((c < 0x20 && !isWs(c)) || (c >= 0x7f && c <= 0x9f)) fail('có ký tự điều khiển');
    // Không nhận thực thể nào (`&lt;`, `&#x3c;`): một `&` bất kỳ đã là từ chối.
    if (c === 0x26) fail('có ký tự &, không được phép');
  }
}

function parse(s: string): SvgNode {
  let i = s.charCodeAt(0) === 0xfeff ? 1 : 0;
  i = skipWs(s, i);
  if (s.startsWith('<?xml', i) && isWs(s.charCodeAt(i + 5))) {
    const end = s.indexOf('?>', i + 5);
    if (end < 0 || s.slice(i + 5, end).includes('<')) fail('khai báo xml viết sai dạng');
    i = end + 2;
  }
  for (;;) {
    i = skipWs(s, i);
    if (s.startsWith('<!--', i)) i = skipComment(s, i);
    else break;
  }
  if (i >= s.length) fail('không có thẻ svg');
  if (s[i] !== '<') fail('có chữ nằm ngoài thẻ');

  const stack: SvgNode[] = [];
  let root: SvgNode | null = null;
  let count = 0;

  while (!root || stack.length > 0) {
    const lt = s.indexOf('<', i);
    const textEnd = lt < 0 ? s.length : lt;
    for (let k = i; k < textEnd; k++) if (!isWs(s.charCodeAt(k))) fail('có chữ nằm ngoài thẻ');
    if (lt < 0) fail(stack.length ? `thẻ chưa đóng: ${stack[stack.length - 1].tag}` : 'không có thẻ svg');
    i = lt;

    if (s.startsWith('<!--', i)) {
      i = skipComment(s, i);
      continue;
    }
    if (s[i + 1] === '!' || s[i + 1] === '?') rejectMarkup(s, i);

    if (s[i + 1] === '/') {
      const nameEnd = scanName(s, i + 2);
      const name = s.slice(i + 2, nameEnd);
      const gt = skipWs(s, nameEnd);
      if (s[gt] !== '>') fail('thẻ đóng viết sai dạng');
      const top = stack.pop();
      if (!top || top.tag !== name) fail(`thẻ đóng không khớp: ${shortName(name)}`);
      i = gt + 1;
      continue;
    }

    // Thẻ mở.
    const nameEnd = scanName(s, i + 1);
    const tag = s.slice(i + 1, nameEnd);
    if (tag.length === 0) fail('có dấu < đứng lẻ');
    if (root && stack.length > 0 && SILENT_DROP_TAGS.has(tag)) {
      // `<title>chữ</title>` không thuộc tính, chữ không chứa `<` (thực thể `&` đã bị chặn từ checkCharacters): bỏ lặng lẽ.
      if (s[nameEnd] !== '>') fail(`có thẻ không được phép: ${shortName(tag)}`);
      const closeTag = `</${tag}>`;
      const end = s.indexOf(closeTag, nameEnd + 1);
      if (end < 0 || s.slice(nameEnd + 1, end).includes('<')) fail(`thẻ ${tag} viết sai dạng`);
      if (++count > MAX_ELEMENTS) fail(`quá nhiều hình con (hơn ${MAX_ELEMENTS})`);
      i = end + closeTag.length;
      continue;
    }
    if (!Object.hasOwn(ELEMENT_ATTRS, tag)) fail(`có thẻ không được phép: ${shortName(tag)}`);
    if (tag === 'svg' && root) fail('có thẻ svg lồng trong svg');
    if (tag !== 'svg' && !root) fail('thẻ ngoài cùng phải là svg');
    if (++count > MAX_ELEMENTS) fail(`quá nhiều hình con (hơn ${MAX_ELEMENTS})`);

    const raw: [string, string][] = [];
    const seen = new Set<string>();
    let selfClose = false;
    i = nameEnd;
    for (;;) {
      const afterWs = skipWs(s, i);
      const hadWs = afterWs > i;
      i = afterWs;
      if (s[i] === '/') {
        if (s[i + 1] !== '>') fail('thẻ viết sai dạng');
        selfClose = true;
        i += 2;
        break;
      }
      if (s[i] === '>') {
        i++;
        break;
      }
      if (i >= s.length) fail(`thẻ chưa đóng: ${tag}`);
      if (!hadWs) fail('thuộc tính phải cách nhau bằng khoảng trắng');
      const attrEnd = scanName(s, i);
      if (attrEnd === i) fail('thẻ viết sai dạng');
      const name = s.slice(i, attrEnd);
      i = skipWs(s, attrEnd);
      if (s[i] !== '=') fail(`thuộc tính thiếu giá trị: ${shortName(name)}`);
      i = skipWs(s, i + 1);
      const quote = s[i];
      if (quote !== '"' && quote !== "'") fail('giá trị thuộc tính phải nằm trong dấu nháy');
      const close = s.indexOf(quote, i + 1);
      if (close < 0) fail('giá trị thuộc tính không đóng dấu nháy');
      const value = s.slice(i + 1, close);
      if (value.includes('<')) fail(`giá trị không hợp lệ ở thuộc tính ${shortName(name)}`);
      if (seen.has(name)) fail(`thuộc tính lặp lại: ${shortName(name)}`);
      seen.add(name);
      raw.push([name, value]);
      i = close + 1;
    }

    const node: SvgNode = { tag, attrs: checkAttrs(tag, raw), children: [] };
    if (root) stack[stack.length - 1].children.push(node);
    else root = node;
    if (!selfClose) {
      stack.push(node);
      if (stack.length > MAX_DEPTH) fail(`lồng quá sâu (hơn ${MAX_DEPTH} tầng)`);
    }
  }

  if (!root) fail('không có thẻ svg');
  if (skipWs(s, i) < s.length) fail('có nội dung sau thẻ đóng svg');
  return root;
}

function serialize(node: SvgNode): string {
  let out = `<${node.tag}`;
  for (const [name, value] of node.attrs) out += ` ${name}="${value}"`;
  if (node.children.length === 0) return `${out}/>`;
  out += '>';
  for (const child of node.children) out += serialize(child);
  return `${out}</${node.tag}>`;
}

/** Đọc SVG không tin được theo tập con chặt; trả bản viết lại dạng chuẩn, hoặc lý do từ chối bằng lời dễ hiểu. */
export function sanitizeSvg(input: string): SanitizeResult {
  try {
    if (typeof input !== 'string') return { ok: false, reason: 'hình không phải chữ' };
    // Đo nhanh trước: số byte UTF-8 không bao giờ nhỏ hơn số đơn vị UTF-16.
    if (input.length > LIMITS.svgBytes || utf8Bytes(input) > LIMITS.svgBytes) {
      return { ok: false, reason: `hình quá lớn (hơn ${LIMITS.svgBytes} byte)` };
    }
    checkCharacters(input);
    return { ok: true, svg: serialize(parse(input)) };
  } catch (e) {
    if (e instanceof Rejected) return { ok: false, reason: e.reason };
    // Không được tới đây; nếu tới thì vẫn từ chối thay vì ném ra ngoài.
    return { ok: false, reason: 'không đọc được hình' };
  }
}

/** Đường dẫn data: cho `<img src>`. Chỉ truyền vào đầu ra của `sanitizeSvg` (toàn ASCII, nên không bao giờ ném). */
export function svgDataUrl(svg: string): string {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
