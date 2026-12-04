/**
 * A-03 nhập bằng câu, phần chạy trên máy: "sáng phở 45, grab 60, tối siêu thị 320" → 3 khoản.
 * Tách theo dấu phẩy, chấm phẩy, xuống dòng, chữ "và"/"rồi", rồi đọc từng phần như nhập một dòng (F-63).
 * Phần không có số mà nối bằng "và"/"rồi" thì ghép vào phần sau ("cơm và canh 50" là một khoản).
 * "hôm qua", "hôm kia", "tối qua" đổi ngày cho phần đó và các phần sau; "sáng/trưa/chiều/tối" ở đầu được bỏ khỏi ghi chú.
 */
import { addDays } from './dates';
import { parseLine, unitAmountsIn } from './parseLine';
import { normalizeText } from './text';
import type { Category, Transaction } from './types';

export interface SentenceItem {
  amount: number;
  note: string;
  kind: 'expense' | 'income';
  categoryId: string | null;
  date: string;
}

export interface SentenceResult {
  items: SentenceItem[];
  /** Phần không đọc được số tiền, để báo cho người dùng. */
  skipped: string[];
}

interface Part {
  text: string;
  /** Phần này nối với phần sau bằng chữ ("và", "rồi", "+"), không phải dấu câu. */
  joinNext: string | null;
}

// Dấu phẩy nằm giữa hai chữ số là dấu thập phân ("2,5tr", "1,2 triệu"), không phải chỗ tách.
const SEPARATOR = /((?:[;\n]|,(?!\d)|(?<!\d),)+|\s+(?:và|rồi|\+)\s+|\.\s+)/i;

/**
 * Tách câu thành các phần. Không tách ở dấu chấm liền số vì "45.000" dùng dấu chấm phân nghìn,
 * và không tách ở dấu phẩy giữa hai chữ số vì "2,5tr" dùng dấu phẩy thập phân.
 */
export function splitSentence(text: string): Part[] {
  const pieces = text.split(SEPARATOR);
  const parts: Part[] = [];
  for (let i = 0; i < pieces.length; i += 2) {
    const t = pieces[i]!.trim().replace(/\.$/, '').trim();
    const sep = pieces[i + 1];
    const word = sep && /^\s+(và|rồi|\+)\s+$/i.test(sep) ? sep.trim() : null;
    if (t) parts.push({ text: t, joinNext: word });
    else if (parts.length && word) parts[parts.length - 1]!.joinNext = word;
  }
  return parts;
}

// \b của JS chỉ hiểu chữ ASCII ("tối" kết thúc bằng "ố"), nên dùng (?=\s|$).
/** "hai hôm trước", "3 ngày trước" (D-81): số ngày lùi, chữ hoặc số. */
const COUNT: Record<string, number> = { một: 1, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, sáu: 6, bảy: 7, tám: 8, chín: 9, mười: 10 };
const DAYS_AGO = /(?:^|\s)(\d{1,2}|một|hai|ba|bốn|tư|năm|sáu|bảy|tám|chín|mười)\s+(?:hôm|hom|ngày|ngay)\s+(?:trước|truoc)(?=\s|$)/i;
const daysAgo = (w: string): number | null => {
  const n = /^\d+$/.test(w) ? Number(w) : COUNT[w.toLowerCase()];
  return n !== undefined && n >= 1 && n <= 31 ? -n : null;
};

const DAY_WORDS: [RegExp, number][] = [
  [/^(?:hôm|hom)\s+(?:kia|kìa)(?=\s|$)/i, -2],
  [/^(?:hôm|hom)\s+qua(?=\s|$)/i, -1],
  [/^(?:hôm|hom)\s+nay(?=\s|$)/i, 0],
];
/** Buổi ở đầu phần, có thể kèm "qua"/"nay": "tối qua" là tối hôm qua, "sáng nay" là hôm nay. */
const TIME_WORDS = /^(?:buổi\s+)?(?:sáng|trưa|chiều|tối|đêm|khuya)(?:\s+(qua|nay))?(?=\s|$)\s*/i;
/** "hôm qua", "hôm nay", "hôm kia" nằm giữa phần ("phở hôm qua 45"). */
const DAY_INSIDE = /(?:^|\s)(?:hôm|hom)\s+(qua|nay|kia|kìa)(?=\s|$)/i;
const DAY_OFFSET: Record<string, number> = { qua: -1, nay: 0, kia: -2, kìa: -2 };

/** Bỏ chữ chỉ ngày/buổi khỏi phần; trả về độ lệch ngày nếu có. */
export function stripLead(part: string): { rest: string; dayOffset: number | null } {
  let rest = part.trim();
  let dayOffset: number | null = null;
  for (let guard = 0; guard < 4; guard++) {
    const day = DAY_WORDS.find(([re]) => re.test(rest));
    if (day) {
      dayOffset = day[1];
      rest = rest.replace(day[0], '').trim();
      continue;
    }
    const time = TIME_WORDS.exec(rest);
    if (time) {
      if (time[1]) dayOffset = DAY_OFFSET[time[1].toLowerCase()]!;
      rest = rest.slice(time[0].length).trim();
      continue;
    }
    break;
  }
  const ago = DAYS_AGO.exec(rest);
  const n = ago ? daysAgo(ago[1]!) : null;
  if (ago && n !== null) {
    dayOffset = n;
    rest = `${rest.slice(0, ago.index)} ${rest.slice(ago.index + ago[0].length)}`.replace(/\s+/g, ' ').trim();
    const again = TIME_WORDS.exec(rest);
    if (again && !again[1]) rest = rest.slice(again[0].length).trim();
  }
  const inside = DAY_INSIDE.exec(rest);
  if (inside) {
    dayOffset = DAY_OFFSET[inside[1]!.toLowerCase()]!;
    rest = `${rest.slice(0, inside.index)} ${rest.slice(inside.index + inside[0].length)}`.replace(/\s+/g, ' ').trim();
  }
  return { rest, dayOffset };
}

/**
 * Hai khoản viết liền không có dấu ngắt ("ăn trưa 40 nghìn cà phê 25 nghìn", D-81): cắt ngay sau mỗi số tiền có đơn vị
 * khi phía sau còn chữ và một số tiền có đơn vị khác. Số trơn ("2 vé 180 nghìn") không phải chỗ cắt.
 */
function splitAtAmounts(part: Part): Part[] {
  const tokens = part.text.split(/\s+/).filter(Boolean);
  const hits = unitAmountsIn(tokens);
  if (hits.length < 2) return [part];
  const out: Part[] = [];
  let from = 0;
  for (let h = 0; h < hits.length - 1; h++) {
    const end = hits[h]!.i + hits[h]!.used;
    // Phải có chữ giữa số này và số sau, nếu không là một số tiền viết rời.
    if (!tokens.slice(end, hits[h + 1]!.i).some((t) => /\p{L}/u.test(t))) continue;
    out.push({ text: tokens.slice(from, end).join(' '), joinNext: null });
    from = end;
  }
  out.push({ text: tokens.slice(from).join(' '), joinNext: part.joinNext });
  return out;
}

export function parseSentence(text: string, categories: Category[], history: Transaction[], today: string): SentenceResult {
  const items: SentenceItem[] = [];
  const skipped: string[] = [];
  let offset = 0;
  let carry = '';
  for (const part of splitSentence(text).flatMap(splitAtAmounts)) {
    const { rest, dayOffset } = stripLead(part.text);
    if (dayOffset !== null) offset = dayOffset;
    const line = carry ? `${carry} ${rest}`.trim() : rest;
    carry = '';
    const parsed = line ? parseLine(line, categories, history) : null;
    if (parsed) {
      items.push({ ...parsed, date: addDays(today, offset) });
      continue;
    }
    if (!normalizeText(line)) continue;
    if (part.joinNext) carry = `${line} ${part.joinNext}`;
    else skipped.push(part.text);
  }
  if (carry) skipped.push(carry.replace(/\s+\S+$/, ''));
  return { items, skipped };
}

/** Danh mục "Khác" của một loại (dùng khi không đoán được hoặc AI trả tên danh mục lạ). */
export function otherCategoryId(categories: Category[], kind: 'expense' | 'income'): string | null {
  const active = categories.filter((c) => c.type === kind && !c.archived).sort((a, b) => a.order - b.order);
  return active.find((c) => normalizeText(c.name) === 'khac')?.id ?? active[active.length - 1]?.id ?? null;
}
