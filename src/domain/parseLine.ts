/** F-63 nhập 1 dòng: "trà sữa 45" → 45.000đ, danh mục đoán từ lịch sử rồi từ từ khóa. Luôn cần người dùng xác nhận. */
import { normalizeText } from './text';
import type { Category, Transaction } from './types';

export interface ParsedLine {
  amount: number;
  note: string;
  kind: 'expense' | 'income';
  categoryId: string | null;
  /** Số tiền có hai cách hiểu ("3.300" là 3.300 ₫ hay 3,3 triệu): đã chọn số đồng viết đủ, nên kiểm lại. */
  unsure?: boolean;
}

/**
 * Số viết có dấu chấm hoặc dấu phẩy nhóm nghìn ("45.000", "3.300", "45,000", "1,250,000"): là số đồng viết đủ, không
 * nhân thêm. Dấu phẩy kèm k/tr/nghìn/triệu thì vẫn là dấu thập phân ("1,500k" = 1.500 ₫).
 */
const GROUPED = /^\d{1,3}(?:(?:\.\d{3})+|(?:,\d{3})+)$/;

const UNIT_MULTIPLIER: Record<string, number> = {
  k: 1_000,
  nghin: 1_000,
  ngan: 1_000,
  tr: 1_000_000,
  trieu: 1_000_000,
  cu: 1_000_000,
  // Tiếng lóng và lỗi gõ: "50kk", "45 cành" là 50k, 45k; "2 xị", "2 lít" là 200k.
  kk: 1_000,
  canh: 1_000,
  xi: 100_000,
  lit: 100_000,
  d: 1,
  dong: 1,
  vnd: 1,
};

const UNIT_WORDS: Record<string, string> = { '₫': 'd', nghìn: 'nghin', ngàn: 'ngan', triệu: 'trieu', củ: 'cu', đồng: 'dong', đ: 'd', vnđ: 'vnd', cành: 'canh', xị: 'xi', lít: 'lit' };

/**
 * Tiếng lóng chỉ là đơn vị khi đứng cuối vế: "bún bò 45 cành", "nhậu 2 xị", "karaoke 1 lít". Có chữ hay số tiền theo sau thì
 * là danh từ, thể tích ("2 cành mai", "1 xị rượu", "sữa 1 lít 35k"). "canh", "xi" không dấu là chữ khác ("cơm 35 canh 10",
 * "10 xi măng"); "lit" không dấu chỉ có một nghĩa.
 */
const SLANG = new Set(['canh', 'xi', 'lit']);

/** Chữ đơn vị đứng rời sau số. Chữ có dấu phải đúng dấu: "2 đóng học phí" không phải 2 đồng, "áo cũ" không phải củ. */
export function unitWord(token: string | undefined): string | undefined {
  if (token === undefined) return undefined;
  const w = token.normalize('NFC').toLowerCase();
  if (w in UNIT_WORDS) return UNIT_WORDS[w];
  return w === normalizeText(w) && w in UNIT_MULTIPLIER && w !== 'canh' && w !== 'xi' ? w : undefined;
}

/** Chữ đứng sau một số thì số đó là số lượng, không phải số tiền: "2 vé", "3 ly", "1/2 kg", "1 xị rượu". */
export const COUNTED = new Set([
  'ly', 'coc', 'cai', 'chiec', 'to', 'bat', 'dia', 'lon', 'chai', 'hop', 'goi', 'bich', 'thung', 'kg', 'ky', 'can', 'lang', 'lit',
  'qua', 'trai', 'con', 'vien', 'que', 'mon', 'phan', 'suat', 've', 'nguoi', 'dem', 'ngay', 'thang', 'tuan', 'buoi', 'gio', 'doi',
  'bo', 'cuon', 'quyen', 'tang', 'phong', 'cay', 'bao', 'mieng', 'o', 'cap', 'lan', 'luot', 'chuyen',
  'g', 'gr', 'gram', 'ml', 'xi',
]);

/** Chữ ở vị trí i là từ đếm. "cành" có dấu là từ đếm ("2 cành mai"); "canh" không dấu là món canh. */
export function countedAt(tokens: string[], i: number): boolean {
  const t = tokens[i];
  if (t === undefined) return false;
  if (t.normalize('NFC').toLowerCase() === 'cành') return true;
  return COUNTED.has(normalizeText(t));
}

/** "tháng 11", "ngày 20" ở vị trí i: chỉ thời điểm, không phải số lượng. */
const dateWordAt = (tokens: string[], i: number) =>
  /^(?:thang|ngay)$/.test(normalizeText(tokens[i] ?? '')) && /^\d{1,2}$/.test(tokens[i + 1] ?? '');

/** Số + đơn vị dính liền ("45k", "1,5tr", "45.000đ") hoặc kiểu "1tr5", "2k5". */
const AMOUNT_TOKEN = /^(\d{1,3}(?:\.\d{3})+|\d{1,3}(?:,\d{3})+|\d+(?:[.,]\d+)?)(k|kk|nghin|ngan|tr|trieu|cu|d|dong|vnd)?$/;
const SPLIT_UNIT_TOKEN = /^(\d+)(k|tr)(\d{1,3})$/;

function toAmount(numberPart: string, unit: string | undefined): number {
  const commaDecimal = numberPart.includes(',') && unit !== undefined && UNIT_MULTIPLIER[unit] !== 1;
  const thousandsGrouped = GROUPED.test(numberPart) && !commaDecimal;
  const x = Number(thousandsGrouped ? numberPart.replace(/[.,]/g, '') : numberPart.replace(',', '.'));
  if (!Number.isFinite(x) || x <= 0) return 0;
  // Số trơn dưới 10.000 là nghìn đồng ("phở 45"); số đã có dấu chấm nhóm thì giữ nguyên ("gửi xe 4.000").
  const multiplier = unit ? UNIT_MULTIPLIER[unit]! : thousandsGrouped ? 1 : x < 10_000 ? 1_000 : 1;
  return Math.round(x * multiplier);
}

function parseAmountAt(tokens: string[], i: number): { amount: number; used: number } | null {
  const t = normalizeText(tokens[i]!).replace(/₫$/, 'd');
  const split = SPLIT_UNIT_TOKEN.exec(t);
  // "1tr200", "2k5": phần sau đơn vị là phần thập phân (1,2 triệu; 2,5 nghìn), không phải nhóm nghìn.
  if (split) return { amount: Math.round(Number(`${split[1]}.${split[3]}`) * UNIT_MULTIPLIER[split[2]!]!), used: 1 };
  const m = AMOUNT_TOKEN.exec(t);
  if (!m) return null;
  let unit = m[2];
  let used = 1;
  const next = tokens[i + 1] !== undefined ? normalizeText(tokens[i + 1]!) : undefined;
  const nextUnit = unitWord(tokens[i + 1]);
  if (!unit && nextUnit && !(SLANG.has(nextUnit) && tokens[i + 2] !== undefined)) {
    unit = nextUnit;
    used = 2;
  }
  // Số trơn đứng trước từ đếm là số lượng ("ăn 2 tô phở", "mua 10 xi măng"), không bao giờ là số tiền.
  // "điện 500 tháng 11": số đứng trước "tháng 11" vẫn là số tiền; còn "tháng 11", "lớp 10" thì số đó không phải số tiền.
  if (!unit && countedAt(tokens, i + 1) && !dateWordAt(tokens, i + 1)) return null;
  if (!unit && /^\d{1,2}$/.test(t) && Number(t) <= 12 && /^(?:thang|lop)$/.test(normalizeText(tokens[i - 1] ?? ''))) return null;
  // Kiểu nói "1 triệu 2", "1 củ 250" (= 1,2 triệu; 1,25 triệu), "1 triệu 200 nghìn".
  const tail = tokens[i + used] !== undefined ? normalizeText(tokens[i + used]!) : undefined;
  if (unit && UNIT_MULTIPLIER[unit] === 1_000_000 && /^\d+$/.test(m[1]!) && tail !== undefined && /^\d{1,3}$/.test(tail)) {
    const after = unitWord(tokens[i + used + 1]);
    if (after !== undefined && UNIT_MULTIPLIER[after] === 1_000) {
      return { amount: Number(m[1]) * 1_000_000 + Number(tail) * 1_000, used: used + 2 };
    }
    return { amount: Math.round(Number(`${m[1]}.${tail}`) * 1_000_000), used: used + 1 };
  }
  // Kiểu nói "1 trăm 2" (= 120 nghìn), "3 trăm rưỡi", "2 trăm 50": như "một trăm hai" của số nói bằng chữ (D-81).
  if (!unit && /^[1-9]$/.test(m[1]!) && next === 'tram') {
    let v = Number(m[1]) * 100;
    let n = 2;
    const t = tokens[i + n] !== undefined ? normalizeText(tokens[i + n]!) : undefined;
    if (t !== undefined && /^\d$/.test(t)) [v, n] = [v + Number(t) * 10, n + 1];
    else if (t !== undefined && /^\d{2}$/.test(t)) [v, n] = [v + Number(t), n + 1];
    else if (t === 'ruoi') [v, n] = [v + 50, n + 1];
    const u = unitWord(tokens[i + n]);
    if (u !== undefined && UNIT_MULTIPLIER[u] === 1_000) n++;
    return { amount: v * 1_000, used: n };
  }
  // "2 chục" (= 20 nghìn), "4 chục rưỡi" (= 45 nghìn). "1 chục trứng 35k" thì "1 chục" là số lượng (10 quả).
  if (!unit && /^[1-9]$/.test(m[1]!) && next === 'chuc') {
    const t = tokens[i + 2] !== undefined ? normalizeText(tokens[i + 2]!) : undefined;
    if (t === 'ruoi') return { amount: (Number(m[1]) * 10 + 5) * 1_000, used: 3 };
    const u = unitWord(tokens[i + 2]);
    if (u === undefined && dozenCounts(tokens, i)) return null;
    return { amount: Number(m[1]) * 10_000, used: u !== undefined && UNIT_MULTIPLIER[u] === 1_000 ? 3 : 2 };
  }
  // "1 triệu rưỡi", "2 củ rưỡi".
  if (unit && UNIT_MULTIPLIER[unit] === 1_000_000 && /^\d+$/.test(m[1]!) && tail === 'ruoi') {
    return { amount: Number(m[1]) * 1_000_000 + 500_000, used: used + 1 };
  }
  // "85 nghìn 500", "87k 500 đồng" (= 85.500 ₫, 87.500 ₫): ba chữ số lẻ đứng cuối vế hoặc trước "đồng".
  if (unit && UNIT_MULTIPLIER[unit] === 1_000 && unit !== 'kk' && /^\d+$/.test(m[1]!) && tail !== undefined && /^\d{3}$/.test(tail)) {
    const after = tokens[i + used + 1];
    const dong = after !== undefined && unitWord(after) !== undefined && UNIT_MULTIPLIER[unitWord(after)!] === 1;
    if (after === undefined || dong) return { amount: Number(m[1]) * 1_000 + Number(tail), used: used + (dong ? 2 : 1) };
  }
  const amount = toAmount(m[1]!, unit);
  return amount > 0 ? { amount, used } : null;
}

/** Động từ đứng trước số lượng: "mua 1 chục trứng", "lấy 2 chục cam". */
const COUNT_VERBS = new Set(['mua', 'lay', 'dat', 'an', 'uong', 'order', 'ban', 'nhap']);

/**
 * "N chục" ở vị trí i là số lượng (một chục = 10 cái), không phải số tiền: ngay sau là một số tiền ("trứng 1 chục 35k"),
 * hoặc ngay sau là món, trước là đầu vế hay động từ mua, và phía sau có số tiền viết bằng đơn vị khác ("1 chục trứng 35k",
 * "mua 1 chục bánh bao 60k"). "rau 2 chục thịt 5 chục", "mua 2 chục rau", "cắt tóc 8 chục" thì "chục" vẫn là số tiền.
 */
function dozenCounts(tokens: string[], i: number): boolean {
  const amountAfter = (j: number) => {
    const hit = j < tokens.length ? parseAmountAt(tokens, j) : null;
    return hit !== null && isExplicit(tokens[j]!, hit.used) && normalizeText(tokens[j + 1] ?? '') !== 'chuc';
  };
  if (amountAfter(i + 2)) return true;
  if (!/^\p{L}+$/u.test(tokens[i + 2] ?? '')) return false;
  const prev = i > 0 ? normalizeText(tokens[i - 1]!) : null;
  if (prev !== null && !COUNT_VERBS.has(prev)) return false;
  for (let j = i + 3; j < tokens.length; j++) if (amountAfter(j)) return true;
  return false;
}

/** Số tiền viết rõ: có đơn vị, hoặc có dấu chấm nhóm nghìn. Số trơn ("45") thì không. */
function isExplicit(token: string, used: number): boolean {
  return used >= 2 || !/^[\d.,]+$/.test(token) || GROUPED.test(token);
}

/** Vị trí các số tiền có đơn vị trong một dòng ("40 nghìn", "25k", "1 trăm 2"), để tách hai khoản viết liền nhau. */
export function unitAmountsIn(tokens: string[]): { i: number; used: number }[] {
  const out: { i: number; used: number }[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const hit = parseAmountAt(tokens, i);
    if (!hit) continue;
    if (isExplicit(tokens[i]!, hit.used)) {
      out.push({ i, used: hit.used });
      i += hit.used - 1;
    }
  }
  return out;
}

/**
 * Từ khóa mặc định → id danh mục mặc định (seed). Khớp theo cụm từ, cụm dài được ưu tiên. Từ khóa viết có dấu (của danh mục
 * thu) phải đúng dấu khi ghi chú gõ có dấu: "Lý Thường Kiệt", "năng lượng", "bố chở" không phải thưởng, lương, bố cho.
 */
const KEYWORDS: Record<string, string[]> = {
  'an-uong': [
    'com', 'pho', 'bun', 'mi', 'mien', 'chao', 'banh mi', 'banh cuon', 'an sang', 'an trua', 'an toi', 'an vat', 'an',
    'lau', 'nuong', 'buffet', 'xoi', 'do an', 'di cho', 'sieu thi', 'rau', 'thit', 'trai cay', 'hoa qua',
    'kfc', 'pizza', 'ga ran', 'grabfood', 'shopeefood', 'banh', 'hu tieu', 'oc', 'luong kho',
  ],
  'ca-phe': [
    'ca phe', 'cafe', 'coffee', 'cf', 'tra sua', 'tra chanh', 'tra', 'nuoc', 'sinh to', 'nuoc ep', 'bia', 'highlands',
    'starbucks', 'phuc long', 'cong', 'matcha', 'tra da',
  ],
  'di-lai': [
    'grab', 'be', 'xanh sm', 'taxi', 'xang', 'do xang', 'gui xe', 've xe', 'xe buyt', 'xe bus', 'bus', 'metro',
    'sua xe', 'rua xe', 've may bay', 'may bay', 'tau', 'phi cau duong', 'uber', 'xe om',
  ],
  'mua-sam': [
    'quan ao', 'ao', 'giay', 'dep', 'tui', 'shopee', 'lazada', 'tiki', 'tiktok shop', 'my pham', 'son',
    'do dung', 'mua', 'ship', 'phi ship', 'phi giao hang',
  ],
  'hoa-don': [
    'tien dien', 'dien', 'tien nuoc', 'tien nha', 'thue nha', 'nha', 'internet', 'wifi', 'mang', 'dien thoai',
    'cuoc dien thoai', 'gas', 'phi quan ly', 'rac', 'truyen hinh', 'nap dien thoai',
  ],
  'suc-khoe': ['thuoc', 'kham', 'benh vien', 'nha khoa', 'rang', 'vitamin', 'gym', 'yoga', 'xet nghiem'],
  'giai-tri': [
    'phim', 'xem phim', 'cgv', 'netflix', 'spotify', 'youtube', 'game', 'karaoke', 'du lich', 'choi', 'nhau', 'concert',
    'spa', 'massage',
  ],
  'hoc-tap': ['sach', 'hoc', 'khoa hoc', 'hoc phi', 'udemy', 'coursera', 'tieng anh', 'ielts'],
  'hieu-hi': ['dam cuoi', 'cuoi', 'dam gio', 'sinh nhat', 'qua', 'mung', 'phong bi', 'li xi', 'vieng', 'tang qua'],
  luong: ['lương', 'salary'],
  thuong: ['thưởng', 'bonus'],
  'thu-nhap-phu': ['freelance', 'bán hàng', 'thu nhập phụ', 'tiền lãi', 'cổ tức', 'hoa hồng', 'bán đồ', 'bán lại', 'thanh lý', 'bán được'],
  'duoc-cho': ['được cho', 'được tặng', 'mẹ cho', 'bố cho'],
};

/** [id danh mục, từ khóa như viết, từ khóa bỏ dấu], tính một lần. */
const KEYWORD_LIST = Object.entries(KEYWORDS).flatMap(([id, words]) => words.map((w) => [id, w, normalizeText(w)] as const));

function keywordCategory(note: string, active: Set<string>): string | null {
  const low = ` ${note.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim()} `;
  const padded = ` ${normalizeText(note)} `;
  const marked = low !== padded;
  let best: { id: string; len: number } | null = null;
  for (const [id, w, k] of KEYWORD_LIST) {
    if (!active.has(id)) continue;
    if ((marked && w !== k ? low.includes(` ${w} `) : padded.includes(` ${k} `)) && (!best || k.length > best.len)) best = { id, len: k.length };
  }
  return best?.id ?? null;
}

/** Danh mục hay dùng nhất cho đúng ghi chú này trong lịch sử. */
export function historyCategory(noteKey: string, txs: Transaction[], active: Set<string>): string | null {
  const counts = new Map<string, number>();
  for (const t of txs) {
    if (!t.categoryId || !active.has(t.categoryId) || normalizeText(t.note) !== noteKey) continue;
    counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
  }
  let best: string | null = null;
  let max = 0;
  for (const [id, n] of counts) {
    if (n > max) [best, max] = [id, n];
  }
  return best;
}

/**
 * Lịch sử tra sẵn theo ghi chú (NoteIndex, src/domain/noteIndex.ts): `historyCategory(noteKey, active)` trả đúng kết quả
 * của hàm `historyCategory` cùng tên trên cả bảng giao dịch, mà không duyệt từng giao dịch.
 */
export interface NoteHistory {
  historyCategory(noteKey: string, active: Set<string>): string | null;
}

/** Lịch sử để đoán danh mục: mảng giao dịch, hoặc chỉ mục tra sẵn. */
export type History = Transaction[] | NoteHistory;

function categoryFromHistory(noteKey: string, history: History, active: Set<string>): string | null {
  return Array.isArray(history) ? historyCategory(noteKey, history, active) : history.historyCategory(noteKey, active);
}

/** Đoán danh mục cho một ghi chú (không cần số tiền): lịch sử của đúng ghi chú đó trước, từ khóa sau. */
export function guessCategory(note: string, categories: Category[], history: History): string | null {
  const noteKey = normalizeText(note);
  if (!noteKey) return null;
  const active = new Set(categories.filter((c) => !c.archived).map((c) => c.id));
  return categoryFromHistory(noteKey, history, active) ?? keywordCategory(note, active);
}

/** "45k/tô", "25k/ly": số tiền kèm đơn vị tính viết liền, tách thành hai chữ ("45k", "/tô"). */
const PER_UNIT_TOKEN = /^(.*\d[\p{L}₫]*)\/(\p{L}+)$/u;

function splitPerUnit(tokens: string[]): string[] {
  return tokens.flatMap((t) => {
    const m = PER_UNIT_TOKEN.exec(t);
    const price = m ? normalizeText(m[1]!).replace(/₫$/, 'd') : '';
    return m && (AMOUNT_TOKEN.test(price) || SPLIT_UNIT_TOKEN.test(price)) ? [m[1]!, `/${m[2]!}`] : [t];
  });
}

export function parseLine(line: string, categories: Category[], history: History): ParsedLine | null {
  const tokens = splitPerUnit(line.trim().split(/\s+/).filter(Boolean));
  // Ưu tiên số có đơn vị ("45k", "1tr5"); nếu không có thì lấy số cuối cùng ("2 ly trà sữa 60" → 60).
  let chosen: { i: number; amount: number; used: number } | null = null;
  for (let i = 0; i < tokens.length; i++) {
    const hit = parseAmountAt(tokens, i);
    if (!hit) continue;
    const withUnit = isExplicit(tokens[i]!, hit.used);
    chosen = { i, ...hit };
    if (withUnit) break;
  }
  if (!chosen) return null;
  const end = chosen.i + chosen.used;
  // Phép nhân viết sau số tiền ("cafe 30k x 2") và đơn giá ("45k/tô", "10k 1 cái") được bỏ khỏi ghi chú khi đã dùng.
  const times = timesAfter(tokens, end);
  const per = times.used ? { qty: 1, used: 0, unsure: false, drop: false } : quantityAfter(tokens, chosen.i, end);
  const before = quantityBefore(tokens, chosen.i);
  chosen.amount *= before !== 1 ? before : times.used ? times.qty : per.qty;
  const tailAt = end + times.used + (per.drop ? per.used : 0);
  const note = [...tokens.slice(0, chosen.i), ...tokens.slice(tailAt)].join(' ');
  // Ngay sau số tiền còn một số trơn đứng cuối ("phở 45k 2") hay một số lượng ("vé 180k 2 vé", "khách sạn 1tr5 3 đêm"):
  // số tiền là tổng hay đơn giá thì chưa rõ, nên kiểm lại.
  const plainAfter = !times.used && !per.used && /^\d+(?:[.,]\d+)?$/.test(tokens[end] ?? '');
  const unclearTail = plainAfter && (end + 1 === tokens.length || (Number(tokens[end]) >= 2 && countedAt(tokens, end + 1)));
  const noteKey = normalizeText(note);
  const active = new Set(categories.filter((c) => !c.archived).map((c) => c.id));
  const fromHistory = noteKey ? categoryFromHistory(noteKey, history, active) : null;
  let categoryId = fromHistory ?? (noteKey ? keywordCategory(note, active) : null);
  let kind = categories.find((c) => c.id === categoryId)?.type ?? 'expense';
  // "tiền lãi vay": từ khóa "tiền lãi" là danh mục thu, nhưng lãi vay là tiền mình trả.
  // "được tặng voucher": từ khóa "duoc tang" là danh mục thu, nhưng câu nói về khoản mua có voucher.
  // "trả lương giúp việc", "thuốc bổ cho mẹ": mình đưa tiền cho người khác (givesOut). Danh mục chi đoán lại theo từ khóa.
  // "mua quà thưởng cho lớp": ghi chú bắt đầu bằng "mua" là khoản chi.
  if (!fromHistory && kind === 'income' && (notIncome(note) || givesOut(note) || /^mua /.test(noteKey))) {
    const spend = new Set(categories.filter((c) => !c.archived && c.type === 'expense').map((c) => c.id));
    // Động từ đưa tiền đứng đầu không nói gì về món ("trả" bỏ dấu trùng "trà").
    [categoryId, kind] = [keywordCategory(noteKey.replace(/^(?:tra|dong|nop|phat|chi|bieu|cho|gui|chuyen|dua)\s+/, ''), spend), 'expense'];
  }
  // Lịch sử của người dùng đã nói ghi chú này thuộc danh mục nào thì tin lịch sử, không áp dấu hiệu thu.
  const cue = kind === 'expense' && !fromHistory ? incomeCue(note) : null;
  // Dưới 1.000 ₫ thì gần như chắc là đọc nhầm ("45,000đ" đọc thành 45 ₫): không bao giờ lưu ngầm.
  const tiny = chosen.amount < 1_000;
  // "đổ xăng 2 lít": với chất lỏng, "lít" có thể là thể tích chứ không phải 100 nghìn.
  const litre = unitWord(tokens[chosen.i + 1]) === 'lit' && /(?:^| )(?:xang|dau|sua|nuoc|nhot|bia|ruou)(?: |$)/.test(noteKey);
  // Khoản chi ghi "ban …" không dấu ở đầu: bán, bàn hay bạn thì chưa rõ, có thể là khoản thu ("ban xe dap cu 1tr5").
  const ban = kind === 'expense' && !cue && /^ban /.test(note.toLowerCase());
  // Ghi chú có chuyện vay nợ: luôn kiểm lại (mentionsDebtWord).
  const unsure =
    tiny || unclearTail || per.unsure || litre || ban || (GROUPED.test(tokens[chosen.i]!) && chosen.used === 1 && chosen.amount < 10_000) || mentionsDebtWord(note)
      ? { unsure: true }
      : {};
  if (cue) return { amount: chosen.amount, note, kind: 'income', categoryId: cue !== 'khac' && active.has(cue) ? cue : null, ...unsure };
  return { amount: chosen.amount, note, kind, categoryId, ...unsure };
}

/**
 * Đơn giá nhân số lượng: "3 ly trà sữa mỗi ly 30k", "bánh bao 3 cái x 12k". Chỉ nhân khi câu nói rõ bằng "mỗi …" hoặc "x"
 * ngay trước số tiền; "2 ly trà sữa 60" thì 60 đã là tổng.
 * "mỗi X": số lượng phải đi cùng đúng danh từ X ("5 người mỗi người 50k"); "tháng 12 mỗi người 1tr5" không nhân.
 * "x": số lượng nằm trong 2 từ trước dấu nhân ("3 cái x 12k", "trứng 10 x 3k") hoặc đứng ngay trước từ đếm
 * ("3 hộp sữa tươi x 30k"); "lớp 10 học thêm x 200k" không nhân.
 */
/** "mỗi ly", "một ly", "1 ly": đơn giá cho một đơn vị. */
const PER = new Set(['moi', 'mot', '1']);

/** Số lượng N đứng ngay trước danh từ `noun` trong tokens[0..end). */
function quantityOf(tokens: string[], noun: string, end: number): number {
  for (let i = end - 1; i >= 1; i--) {
    if (normalizeText(tokens[i]!) === noun && /^\d{1,2}$/.test(tokens[i - 1]!)) return Number(tokens[i - 1]) || 1;
  }
  return 1;
}

/** Số đếm bằng chữ sau dấu nhân: "nhân hai". */
const COUNT_WORD: Record<string, number> = { hai: 2, ba: 3, bon: 4, tu: 4, nam: 5, sau: 6, bay: 7, tam: 8, chin: 9, muoi: 10 };

/** Phép nhân viết sau số tiền: "cafe 30k x 2", "trà sữa 45k x2", "30.000 nhân hai". `used`: số chữ của phép nhân (0 là không có). */
function timesAfter(tokens: string[], after: number): { qty: number; used: number } {
  const t = tokens[after] !== undefined ? normalizeText(tokens[after]!) : '';
  const glued = /^[x*](\d{1,2})$/.exec(t);
  if (glued) return { qty: Number(glued[1]) || 1, used: 1 };
  if (t !== 'x' && t !== '*' && t !== 'nhan') return { qty: 1, used: 0 };
  const n = tokens[after + 1] !== undefined ? normalizeText(tokens[after + 1]!) : '';
  const qty = /^\d{1,2}$/.test(n) ? Number(n) : COUNT_WORD[n];
  return qty ? { qty, used: 2 } : { qty: 1, used: 0 };
}

/** Số lượng "N <noun>" ở bất kỳ đâu trong dòng, trừ các vị trí `skip`. */
function countOf(tokens: string[], noun: string, skip: Set<number>): number | null {
  for (let i = 1; i < tokens.length; i++) {
    if (skip.has(i) || normalizeText(tokens[i]!) !== noun || !/^\d{1,2}$/.test(tokens[i - 1]!)) continue;
    return Number(tokens[i - 1]) || 1;
  }
  return null;
}

/** Số lượng gần nhất trước số tiền, với món bất kỳ ("mua 4 bánh"): dùng cho đơn giá theo từ đếm chung "1 cái", "mỗi chiếc". */
function anyCountBefore(tokens: string[], amountAt: number): number | null {
  for (let i = amountAt - 2; i >= 0; i--) {
    if (/^\d{1,2}$/.test(tokens[i]!) && /^\p{L}+$/u.test(tokens[i + 1]!) && unitWord(tokens[i + 1]) === undefined && !/^(?:thang|ngay|lop)$/.test(normalizeText(tokens[i - 1] ?? ''))) {
      return Number(tokens[i]) || 1;
    }
  }
  return null;
}

/** Từ đếm chung, dùng được cho mọi món: "mua 4 bánh 10k 1 cái". */
const ANY_PIECE = new Set(['cai', 'chiec']);

/**
 * Đơn giá nói sau số tiền: "10 quả trứng 3 nghìn một quả", "3 vé 90k mỗi vé", "phở 2 tô 45k/tô", "cafe 25k/ly 2 ly",
 * "nước 10k 1 chai mua 3 chai", "mua 4 bánh 10k 1 cái". Nhân khi tìm được số lượng của đúng đơn vị đó (hoặc của món bất kỳ
 * khi đơn vị là "cái", "chiếc"). Nói đơn giá ("mỗi ly", "/ly") mà không có số lượng thì chưa rõ tổng: gắn chưa chắc.
 * "1 ly", "một ly" mà không có số lượng là mua một: số tiền là tổng. `used`: số chữ của đơn giá; `drop`: bỏ khỏi ghi chú.
 */
function quantityAfter(tokens: string[], amountAt: number, after: number): { qty: number; used: number; unsure: boolean; drop: boolean } {
  const none = { qty: 1, used: 0, unsure: false, drop: false };
  const t = tokens[after];
  if (t !== undefined && t.startsWith('/')) {
    const qty = countOf(tokens, normalizeText(t.slice(1)), new Set([after]));
    return { qty: qty ?? 1, used: 1, unsure: qty === null, drop: true };
  }
  const per = t !== undefined ? normalizeText(t) : undefined;
  const noun = tokens[after + 1] !== undefined ? normalizeText(tokens[after + 1]!) : undefined;
  if (per === undefined || noun === undefined || !PER.has(per)) return none;
  const before = quantityOf(tokens, noun, amountAt);
  if (before !== 1) return { qty: before, used: 2, unsure: false, drop: false };
  const qty = countOf(tokens, noun, new Set([after + 1])) ?? (ANY_PIECE.has(noun) ? anyCountBefore(tokens, amountAt) : null);
  return { qty: qty ?? 1, used: 2, unsure: qty === null && per === 'moi', drop: false };
}

function quantityBefore(tokens: string[], amountAt: number): number {
  const before = tokens.slice(0, amountAt).map((t) => normalizeText(t));
  const last = before[before.length - 1];
  // Số lượng, kể cả viết liền từ đếm: "3", "3kg" ("táo 3kg x 60k").
  const qty = (i: number) => {
    const m = /^(\d{1,2})(\p{L}*)$/u.exec(before[i] ?? '');
    return m && (!m[2] || COUNTED.has(m[2])) ? Number(m[1]) || 1 : null;
  };
  if (last === 'x' || last === '*') {
    const end = before.length - 1;
    for (let i = end - 1; i >= Math.max(0, end - 2); i--) {
      const n = qty(i);
      if (n !== null) return n;
    }
    for (let i = end - 3; i >= 0; i--) {
      if (qty(i) !== null) return countedAt(tokens, i + 1) ? qty(i)! : 1;
    }
    return 1;
  }
  if (before.length >= 2 && PER.has(before[before.length - 2]!)) {
    const noun = last!;
    for (let i = before.length - 3; i >= 1; i--) {
      if (before[i] === noun && qty(i - 1) !== null) return qty(i - 1)!;
    }
    // "mua 2 áo thun mỗi cái 120k": "cái", "chiếc" dùng cho món bất kỳ, lấy số lượng gần nhất đứng trước.
    if (ANY_PIECE.has(noun)) return anyCountBefore(tokens, amountAt - 1) ?? 1;
  }
  return 1;
}

const KIN = 'mẹ|má|bố|ba|cha|ông|bà|ông bà|chị|chị gái|anh|anh trai|em|em gái|em trai|vợ|chồng|cô|chú|dì|cậu|bác|bạn|sếp|công ty';
/** Chữ người viết dùng để chỉ chính mình khi nhận tiền: "anh trai cho em", "mẹ cho con". */
const SELF = 'tôi|mình|tui|tớ|em|con|cháu';
/** "mẹ cho con", "bố gửi tiền", "ông bà gửi tiền cho con": người thân đưa tiền cho mình. */
const INCOME_GIFT = new RegExp(`(?:^|\\s)(?:${KIN})\\s+(?:cho|gửi|chuyển|biếu|tặng|mừng tuổi|lì xì)(?:\\s+tiền)?(?:\\s+cho)?(?:\\s+(?:${SELF}))?$`);

/** Dạng bỏ dấu của người thân, người cho (người đứng đầu ghi chú rồi tới "cho": người đó cho mình). */
const KIN_PLAIN = [...new Set(KIN.split('|').map(normalizeText))].join('|');
/** Người nhận đứng sau "cho" hay sau động từ đưa tiền: "cho mẹ", "biếu ông bà", "lì xì cháu". */
const RECIPIENT = `${KIN}|con|bé|cháu|người yêu|nhân viên|giúp việc|osin|ô sin|thợ|bảo mẫu|đồng nghiệp|thầy|mấy đứa|cả nhà|gia đình`;
/** Dạng bỏ dấu; bỏ "di" (dì hay đi). */
const RECIPIENT_PLAIN = [...new Set(RECIPIENT.split('|').map(normalizeText))].filter((w) => w !== 'di').join('|');
/** Người cho đứng đầu, chữ "cho" (hay động từ cho) ngay sau, cách tối đa một chữ (tên): "mẹ cho con", "chị Lan tặng". */
const GIVER_FIRST = new RegExp(`^(?:${KIN})(?:\\s+\\S+)?\\s+(?:cho|tặng|biếu|thưởng|lì xì|mừng tuổi|gửi|chuyển)(?:\\s|$)`);
const GIVER_FIRST_PLAIN = new RegExp(`^(?:${KIN_PLAIN})(?:\\s+\\S+)?\\s+(?:cho|tang|bieu|thuong|li xi|mung tuoi|gui|chuyen)(?:\\s|$)`);
/** Động từ đưa tiền đứng đầu ghi chú: "trả lương", "biếu mẹ", "thưởng cho con", "gửi tiền cho mẹ". */
const OUT_VERB = new RegExp(
  `^(?:trả|đóng|nộp|phát|chi|biếu|tặng|mừng|lì xì|cho|bao|khao|đãi|thưởng cho)(?:\\s|$)|^(?:gửi|chuyển|đưa)(?:\\s+(?:tiền|khoản))?(?:\\s+cho)?\\s+(?:${RECIPIENT})(?:\\s|$)`,
);
/** Câu không dấu: chỉ động từ không lẫn với chữ khác khi bỏ dấu ("chi" có thể là "chị", "cho" có thể là "chợ"). */
const OUT_VERB_PLAIN = new RegExp(
  `^(?:tra|nop|phat|bieu|li xi|thuong cho|dong tien|dong hoc)(?:\\s|$)|^(?:gui|chuyen)(?:\\s+tien)?(?:\\s+cho)?\\s+(?:${RECIPIENT_PLAIN})(?:\\s|$)`,
);
const GIVE_TO = new RegExp(`(?:^|\\s)cho\\s+(?:${RECIPIENT})(?:\\s|$)`);
/** Câu không dấu: "cho" sau "ra", "đi", "ở"… là "chợ" ("ra cho ban do"). */
const GIVE_TO_PLAIN = new RegExp(`(?<!(?:^|\\s)(?:ra|di|o|den|toi|qua|ve|tai|ngoai|trong|sieu))(?:^|\\s)cho\\s+(?:${RECIPIENT_PLAIN})(?:\\s|$)`);

/**
 * Ghi chú nói mình đưa tiền cho người khác (khoản chi), dù có chữ của danh mục thu ("lương", "thưởng", "bổ cho" giống
 * "bố cho"): động từ đưa tiền đứng đầu ("trả lương giúp việc", "biếu mẹ", "thưởng cho con"), hoặc "cho" + người nhận
 * ("thuốc bổ cho mẹ", "quà cho bố", "cho Lan"). Không phải khi ghi chú nói rõ mình nhận: "được …", "… được", có hoàn tiền,
 * hoặc người cho đứng đầu ("mẹ cho con", "anh trai cho em", "sếp thưởng").
 */
export function givesOut(note: string): boolean {
  const raw = note.normalize('NFC').replace(/\s+/g, ' ').trim();
  const s = raw.toLowerCase();
  const p = normalizeText(s);
  const plain = s === p;
  if (/^duoc\s|\sduoc$|(?:^|\s)(?:hoan|cashback)(?:\s|$)/.test(p)) return false;
  if (plain) return !GIVER_FIRST_PLAIN.test(p) && (OUT_VERB_PLAIN.test(p) || GIVE_TO_PLAIN.test(p));
  if (GIVER_FIRST.test(s) || KIN_PAYS.test(raw.replace(/^\p{Lu}/u, (c) => c.toLowerCase()))) return false;
  return OUT_VERB.test(s) || GIVE_TO.test(s) || /(?:^|\s)cho\s+\p{Lu}/u.test(raw);
}

/** Chữ vay nợ trong ghi chú (có dấu; câu gõ không dấu thì so bỏ dấu, D-26). */
const DEBT_NOTE = /(?:^|[^\p{L}\p{N}])(?:vay|mượn|nợ)(?=$|[^\p{L}\p{N}])/u;
const DEBT_NOTE_PLAIN = /(?:^|\s)(?:vay|muon|no)(?:\s|$)/;

/**
 * Ghi chú có chuyện vay nợ ("Tuấn trả nợ", "trả nợ thẻ"): Nhập nhanh không ghi vay nợ theo cách thường (D-48), nên khoản
 * đọc ra luôn gắn chưa chắc để người dùng chọn đúng loại.
 */
export function mentionsDebtWord(note: string): boolean {
  const s = note.normalize('NFC').toLowerCase();
  const p = normalizeText(s);
  return DEBT_NOTE.test(s) || (s === p && DEBT_NOTE_PLAIN.test(p));
}
/** Sau "nhận", "thu" phải là tiền thì mới là khoản thu: "nhận lương", "thu tiền nhà"; "nhận hàng shopee" là khoản chi. */
const MONEY_NOUN =
  'tiền|lương|thưởng|cọc|lãi|hoa hồng|học bổng|trợ cấp|phụ cấp|lì xì|mừng tuổi|chuyển khoản|ck|cổ tức|nợ|hoàn tiền|tip|boa';
const INCOME_WORK = new RegExp(
  `^(?:nhận|thu)(?: lại| về| được| hồi)? (?:${MONEY_NOUN})(?:\\s|$)|^bán\\s|(?:^|\\s)(?:lãi|hoàn tiền|hoàn thuế|cashback|phụ cấp)(?:\\s|$)` +
    // Tiền làm thêm giờ: "tiền làm thêm", "tiền tăng ca". Nơi bán hoàn tiền: "lazada hoàn", "shopee hoàn lại".
    `|^tiền (?:làm thêm|tăng ca|ngoài giờ)(?:\\s|$)|(?:^|\\s)(?:được )?hoàn(?: lại| về)?$|(?:^|\\s)hoàn (?:lại|về) tiền(?:\\s|$)`,
);
/** Người khác trả mình: "bạn trả tiền ăn hôm trước", "chị trả lại tiền". "mẹ trả hộ tiền điện" là trả thay, không phải thu. */
const KIN_PAYS = new RegExp(`^(?:${KIN})(?:\\s+\\p{Lu}\\p{Ll}*)?\\s+trả(?:\\s+lại)?(?!\\s+(?:hộ|giùm|giúp|thay))(?:\\s|$)`, 'u');
/** Trúng số, trúng thưởng: "trúng số 200k", "mua vé số trúng 500k". "trúng thực", "trúng gió" không phải. */
const WINNING = /(?:^|\s)trúng(?: (?:số|xổ số|vé số|giải|lô|đề|vietlott))?$|(?:^|\s)trúng (?:số|xổ số|vé số|giải|lô|đề|vietlott)(?:\s|$)/;
const PAYING = /^(?:trả|đóng|nộp|mất|phí)\s/;
/** Lãi mình trả (so trên chữ đã bỏ dấu, vì từ khóa "tien lai" cũng khớp chữ không dấu). "lãi cho vay" vẫn là thu. */
const INTEREST_PAID = /(?:^|\s)lai (?:vay|suat|the|tra gop|qua han|phat|no)(?:\s|$)/;
/** Câu chi trông giống thu: được giảm giá, khuyến mãi, voucher; tiền bán trú; thu âm; hoàn tiền cho khách. */
const NOT_INCOME =
  /(?:^|\s)(?:giảm|khuyến mãi|sale|voucher|mã giảm|ưu đãi|chiết khấu|freeship|free ship|miễn phí|bán trú|thu âm|hoàn tiền cho|hoàn lại cho|hoàn cho)(?:\s|$)/;
/** Khách trả tiền cho mình: "khách chuyển khoản tiền hàng", "khách trả". "mời khách ăn" không bắt đầu bằng "khách". */
const CUSTOMER_PAYS = /^(?:khách|khách hàng|người mua)\s(?:chuyển khoản|chuyển|ck|trả|gửi|thanh toán|đưa|cọc|đặt cọc)(?:\s|$)/;
const notIncome = (note: string) => NOT_INCOME.test(note.normalize('NFC').toLowerCase()) || INTEREST_PAID.test(normalizeText(note));

/**
 * Dấu hiệu khoản thu trong ghi chú mà từ khóa danh mục không bắt được: "mẹ cho", "bán xe đạp cũ", "chạy grab được",
 * "lãi tiết kiệm", "lazada hoàn", "bạn trả tiền ăn", "trúng số". Trả id danh mục thu nên dùng, `'khac'` khi là khoản thu
 * mà chưa biết danh mục (rơi vào Khác, có viền cam), hoặc null. Chỉ xét ghi chú gõ có dấu: bỏ dấu thì "bàn" thành "bán",
 * "thử" thành "thu", "đi chợ" thành "dì cho" (cùng lý do với D-26).
 */
export function incomeCue(note: string): 'duoc-cho' | 'thu-nhap-phu' | 'khac' | null {
  const raw = note.normalize('NFC').replace(/\s+/g, ' ').trim();
  const s = raw.toLowerCase();
  // Gõ không dấu: chỉ nhận người thân mà chữ vốn không có dấu ("anh trai cho"), để "di cho" (đi chợ) vẫn là khoản chi;
  // và "cashback" (chữ tiếng Anh, không có dấu để lẫn).
  if (s === normalizeText(s)) {
    if (/(?:^|\s)(?:anh|anh trai|em|em trai|em gai|ba|cha) cho(?: (?:em|con|chau|toi|minh|tui))?$/.test(s)) return 'duoc-cho';
    // "ban xe dap cu duoc": "bán … được" (không dấu nên chưa chắc: rơi vào Khác, có viền cam).
    if (/^ban\s.+\sduoc$/.test(s)) return 'khac';
    return /(?:^|\s)cashback(?:\s|$)/.test(s) ? 'thu-nhap-phu' : null;
  }
  if (notIncome(s) || givesOut(raw)) return null;
  if (CUSTOMER_PAYS.test(s)) return 'thu-nhap-phu';
  if (INCOME_GIFT.test(s) || /^được (?:cho|tặng|biếu|lì xì|mừng tuổi)/.test(s) || /(?:lì xì|mừng tuổi) được$/.test(s)) return 'duoc-cho';
  // Tên người viết hoa ngay sau danh xưng ("chị Lan trả") xét trên chữ gốc, nên dùng `raw` với cờ không phân biệt hoa thường
  // chỉ cho danh xưng.
  if (KIN_PAYS.test(raw.replace(/^\p{Lu}/u, (c) => c.toLowerCase()))) return 'khac';
  if (WINNING.test(s)) return 'khac';
  if (PAYING.test(s)) return null;
  if (/(?:^|\s)được$/.test(s) || /^được\s/.test(s) || INCOME_WORK.test(s)) return 'thu-nhap-phu';
  return null;
}
