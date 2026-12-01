/**
 * A-03 nhập bằng câu, phần chạy trên máy: "sáng phở 45, grab 60, tối siêu thị 320" → 3 khoản.
 * Tách theo dấu phẩy, chấm phẩy, xuống dòng, chữ "và"/"rồi", rồi đọc từng phần như nhập một dòng (F-63).
 * Phần không có số mà nối bằng "và"/"rồi" thì ghép vào phần sau ("cơm và canh 50" là một khoản).
 * "hôm qua", "hôm kia", "tối qua" đổi ngày cho phần đó và các phần sau; "sáng/trưa/chiều/tối" ở đầu được bỏ khỏi ghi chú.
 */
import { addDays } from './dates';
import { parseLine } from './parseLine';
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
  const inside = DAY_INSIDE.exec(rest);
  if (inside) {
    dayOffset = DAY_OFFSET[inside[1]!.toLowerCase()]!;
    rest = `${rest.slice(0, inside.index)} ${rest.slice(inside.index + inside[0].length)}`.replace(/\s+/g, ' ').trim();
  }
  return { rest, dayOffset };
}

export function parseSentence(text: string, categories: Category[], history: Transaction[], today: string): SentenceResult {
  const items: SentenceItem[] = [];
  const skipped: string[] = [];
  let offset = 0;
  let carry = '';
  for (const part of splitSentence(text)) {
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
