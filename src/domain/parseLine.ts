/** F-63 nhập 1 dòng: "trà sữa 45" → 45.000đ, danh mục đoán từ lịch sử rồi từ từ khóa. Luôn cần người dùng xác nhận. */
import { normalizeText } from './text';
import type { Category, Transaction } from './types';

export interface ParsedLine {
  amount: number;
  note: string;
  kind: 'expense' | 'income';
  categoryId: string | null;
}

const UNIT_MULTIPLIER: Record<string, number> = {
  k: 1_000,
  nghin: 1_000,
  ngan: 1_000,
  tr: 1_000_000,
  trieu: 1_000_000,
  cu: 1_000_000,
  d: 1,
  dong: 1,
  vnd: 1,
};

/** Số + đơn vị dính liền ("45k", "1,5tr", "45.000đ") hoặc kiểu "1tr5", "2k5". */
const AMOUNT_TOKEN = /^(\d{1,3}(?:\.\d{3})+|\d+(?:[.,]\d+)?)(k|nghin|ngan|tr|trieu|cu|d|dong|vnd)?$/;
const SPLIT_UNIT_TOKEN = /^(\d+)(k|tr)(\d{1,3})$/;

function toAmount(numberPart: string, unit: string | undefined): number {
  const thousandsGrouped = /^\d{1,3}(\.\d{3})+$/.test(numberPart);
  const x = Number(thousandsGrouped ? numberPart.replace(/\./g, '') : numberPart.replace(',', '.'));
  if (!Number.isFinite(x) || x <= 0) return 0;
  const multiplier = unit ? UNIT_MULTIPLIER[unit]! : x < 10_000 ? 1_000 : 1;
  return Math.round(x * multiplier);
}

function parseAmountAt(tokens: string[], i: number): { amount: number; used: number } | null {
  const t = normalizeText(tokens[i]!);
  const split = SPLIT_UNIT_TOKEN.exec(t);
  // "1tr200", "2k5": phần sau đơn vị là phần thập phân (1,2 triệu; 2,5 nghìn), không phải nhóm nghìn.
  if (split) return { amount: Math.round(Number(`${split[1]}.${split[3]}`) * UNIT_MULTIPLIER[split[2]!]!), used: 1 };
  const m = AMOUNT_TOKEN.exec(t);
  if (!m) return null;
  let unit = m[2];
  let used = 1;
  const next = tokens[i + 1] !== undefined ? normalizeText(tokens[i + 1]!) : undefined;
  if (!unit && next !== undefined && next in UNIT_MULTIPLIER) {
    unit = next;
    used = 2;
  }
  // Kiểu nói "1 triệu 2", "1 củ 250" (= 1,2 triệu; 1,25 triệu), "1 triệu 200 nghìn".
  const tail = tokens[i + used] !== undefined ? normalizeText(tokens[i + used]!) : undefined;
  if (unit && UNIT_MULTIPLIER[unit] === 1_000_000 && /^\d+$/.test(m[1]!) && tail !== undefined && /^\d{1,3}$/.test(tail)) {
    const after = tokens[i + used + 1] !== undefined ? normalizeText(tokens[i + used + 1]!) : undefined;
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
    const u = tokens[i + n] !== undefined ? normalizeText(tokens[i + n]!) : undefined;
    if (u !== undefined && UNIT_MULTIPLIER[u] === 1_000) n++;
    return { amount: v * 1_000, used: n };
  }
  const amount = toAmount(m[1]!, unit);
  return amount > 0 ? { amount, used } : null;
}

/** Vị trí các số tiền có đơn vị trong một dòng ("40 nghìn", "25k", "1 trăm 2"), để tách hai khoản viết liền nhau. */
export function unitAmountsIn(tokens: string[]): { i: number; used: number }[] {
  const out: { i: number; used: number }[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const hit = parseAmountAt(tokens, i);
    if (!hit) continue;
    if (hit.used >= 2 || !/^[\d.,]+$/.test(tokens[i]!)) {
      out.push({ i, used: hit.used });
      i += hit.used - 1;
    }
  }
  return out;
}

/** Từ khóa mặc định → id danh mục mặc định (seed). Khớp theo cụm từ, cụm dài được ưu tiên. */
const KEYWORDS: Record<string, string[]> = {
  'an-uong': [
    'com', 'pho', 'bun', 'mi', 'mien', 'chao', 'banh mi', 'banh cuon', 'an sang', 'an trua', 'an toi', 'an vat', 'an',
    'lau', 'nuong', 'buffet', 'xoi', 'do an', 'di cho', 'sieu thi', 'rau', 'thit', 'trai cay', 'hoa qua',
    'kfc', 'pizza', 'ga ran', 'grabfood', 'shopeefood', 'banh', 'hu tieu', 'oc',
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
  luong: ['luong', 'salary'],
  thuong: ['thuong', 'bonus'],
  'thu-nhap-phu': ['freelance', 'ban hang', 'thu nhap phu', 'tien lai', 'co tuc', 'hoa hong', 'ban do', 'ban lai', 'thanh ly', 'ban duoc'],
  'duoc-cho': ['duoc cho', 'duoc tang', 'me cho', 'bo cho'],
};

function keywordCategory(noteKey: string, active: Set<string>): string | null {
  const padded = ` ${noteKey} `;
  let best: { id: string; len: number } | null = null;
  for (const [id, words] of Object.entries(KEYWORDS)) {
    if (!active.has(id)) continue;
    for (const w of words) {
      if (padded.includes(` ${w} `) && (!best || w.length > best.len)) best = { id, len: w.length };
    }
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

/** Đoán danh mục cho một ghi chú (không cần số tiền): lịch sử của đúng ghi chú đó trước, từ khóa sau. */
export function guessCategory(note: string, categories: Category[], history: Transaction[]): string | null {
  const noteKey = normalizeText(note);
  if (!noteKey) return null;
  const active = new Set(categories.filter((c) => !c.archived).map((c) => c.id));
  return historyCategory(noteKey, history, active) ?? keywordCategory(noteKey, active);
}

export function parseLine(line: string, categories: Category[], history: Transaction[]): ParsedLine | null {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  // Ưu tiên số có đơn vị ("45k", "1tr5"); nếu không có thì lấy số cuối cùng ("2 ly trà sữa 60" → 60).
  let chosen: { i: number; amount: number; used: number } | null = null;
  for (let i = 0; i < tokens.length; i++) {
    const hit = parseAmountAt(tokens, i);
    if (!hit) continue;
    const withUnit = hit.used >= 2 || !/^[\d.,]+$/.test(tokens[i]!);
    chosen = { i, ...hit };
    if (withUnit) break;
  }
  if (!chosen) return null;
  const note = [...tokens.slice(0, chosen.i), ...tokens.slice(chosen.i + chosen.used)].join(' ');
  const noteKey = normalizeText(note);
  const active = new Set(categories.filter((c) => !c.archived).map((c) => c.id));
  const categoryId = noteKey ? (historyCategory(noteKey, history, active) ?? keywordCategory(noteKey, active)) : null;
  const kind = categories.find((c) => c.id === categoryId)?.type ?? 'expense';
  return { amount: chosen.amount, note, kind, categoryId };
}
