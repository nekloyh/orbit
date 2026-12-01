/**
 * Prompt, JSON Schema và bước kiểm tra kết quả của từng tính năng AI v0.2 (A-03, A-04, A-05).
 * Thuần: không gọi mạng. Màn hình ghép với askAI() trong client.ts.
 * Tối thiểu dữ liệu: chỉ gửi câu người dùng gõ, ghi chú, tên danh mục, hoặc dòng số tổng hợp.
 */
import { formatNumber, formatPercent } from '../domain/money';
import { otherCategoryId, type SentenceItem } from '../domain/parseSentence';
import { addDays } from '../domain/dates';
import { parseLine } from '../domain/parseLine';
import { normalizeText } from '../domain/text';
import type { Category } from '../domain/types';

/** FNV-1a 32 bit: khóa lưu đệm ngắn cho một chuỗi. */
export function hashText(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function activeNames(categories: Category[], kind: 'expense' | 'income'): string[] {
  return categories
    .filter((c) => c.type === kind && !c.archived)
    .sort((a, b) => a.order - b.order)
    .map((c) => c.name);
}

function categoryByName(categories: Category[], kind: 'expense' | 'income', name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const key = normalizeText(name);
  return categories.find((c) => c.type === kind && !c.archived && normalizeText(c.name) === key)?.id ?? null;
}

// ---------- A-03 nhập bằng câu ----------

const DEBT_WORDS = /(?:^|[^\p{L}\p{N}])(?:vay|mượn|nợ)(?=$|[^\p{L}\p{N}])/u;
const DEBT_WORDS_PLAIN = / (?:vay|muon|no) /;

/** Chỉ còn chữ và số, cách nhau một khoảng trắng, có khoảng trắng hai đầu (để so khớp nguyên từ). */
function plainWords(s: string): string {
  return ` ${normalizeText(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
}

/**
 * Câu có chuyện vay nợ thì không gửi lên AI (D-23: không gửi tên người trong vay nợ), chỉ xử lý trên máy.
 * Khớp từ có dấu ("vay", "mượn", "nợ"), dấu câu cũng là ranh giới từ. Câu gõ không dấu mới so theo chữ bỏ dấu,
 * để "váy", "muốn", "nó" không bị nhầm. Có tên người trong sổ vay nợ (people) cũng coi là có chuyện vay nợ.
 */
export function mentionsDebt(text: string, people: string[] = []): boolean {
  const lower = text.normalize('NFC').toLowerCase();
  if (DEBT_WORDS.test(lower)) return true;
  const plain = plainWords(text);
  const typedWithoutMarks = !/[\u0300-\u036f]/.test(lower.normalize('NFD')) && !lower.includes('đ');
  if (typedWithoutMarks && DEBT_WORDS_PLAIN.test(plain)) return true;
  return people.some((p) => {
    const name = plainWords(p).trim();
    return name.length >= 2 && plain.includes(` ${name} `);
  });
}

const PARSE_SYSTEM = [
  'Bạn tách một câu ghi chép thu chi tiếng Việt thành từng khoản tiền.',
  'Số tiền là đồng Việt Nam, số nguyên. Số dưới 10000 không kèm đơn vị nghĩa là nghìn đồng ("45" = 45000). "45k" = 45000, "1tr2" = 1200000, "1,5tr" = 1500000, "45.000" = 45000.',
  'note: phần chữ mô tả khoản đó, giữ nguyên cách viết của người dùng, không chứa số tiền, không chứa chữ chỉ buổi hay ngày (sáng, trưa, tối, hôm qua).',
  'kind: "expense" nếu là chi, "income" nếu là thu.',
  'category: đúng một tên trong danh sách danh mục của loại đó; không chắc thì "Khác".',
  'dayOffset: 0 là hôm nay, -1 là hôm qua, -2 là hôm kia; câu không nói ngày thì giữ ngày của khoản đứng trước, mặc định 0.',
  'Chỉ trả các khoản có số tiền trong câu, không bịa thêm.',
].join('\n');

export function parseRequest(text: string, categories: Category[], today: string) {
  const expense = activeNames(categories, 'expense');
  const income = activeNames(categories, 'income');
  const names = [...new Set([...expense, ...income])];
  return {
    system: PARSE_SYSTEM,
    user: `Hôm nay: ${today}\nDanh mục chi: ${expense.join('; ')}\nDanh mục thu: ${income.join('; ')}\nCâu: ${text.trim()}`,
    schemaName: 'tach_cau',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['items'],
      properties: {
        items: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['note', 'amount', 'kind', 'category', 'dayOffset'],
            properties: {
              note: { type: 'string' },
              amount: { type: 'integer' },
              kind: { type: 'string', enum: ['expense', 'income'] },
              category: { type: 'string', enum: names },
              dayOffset: { type: 'integer' },
            },
          },
        },
      },
    },
  };
}

/**
 * Bỏ số tiền còn sót trong ghi chú AI trả về ("phở 45k" → "phở", "nhà 1tr2" → "nhà"), chỉ khi số đó đúng bằng
 * số tiền của khoản; số lượng ("2 ly trà sữa") giữ nguyên.
 */
function cleanNote(note: string, amount: number): string {
  const p = parseLine(note, [], []);
  return (p && p.amount === amount ? p.note : note).replace(/\s+/g, ' ').trim();
}

/** Kiểm tra kết quả tách câu của AI; sai dạng thì null để dùng kết quả trên máy. */
export function acceptParse(data: unknown, categories: Category[], today: string): SentenceItem[] | null {
  const items = (data as { items?: unknown })?.items;
  if (!Array.isArray(items) || items.length === 0 || items.length > 30) return null;
  const out: SentenceItem[] = [];
  for (const raw of items) {
    const it = raw as Record<string, unknown>;
    const kind = it.kind === 'income' ? 'income' : it.kind === 'expense' ? 'expense' : null;
    const amount = typeof it.amount === 'number' && Number.isInteger(it.amount) ? it.amount : NaN;
    if (!kind || !(amount > 0 && amount < 100_000_000_000)) return null;
    const offset = typeof it.dayOffset === 'number' && Number.isInteger(it.dayOffset) && it.dayOffset <= 0 && it.dayOffset >= -31 ? it.dayOffset : 0;
    out.push({
      amount,
      kind,
      note: cleanNote(typeof it.note === 'string' ? it.note : '', amount),
      categoryId: categoryByName(categories, kind, it.category) ?? otherCategoryId(categories, kind),
      date: addDays(today, offset),
    });
  }
  return out;
}

// ---------- A-04 đoán danh mục ----------

export function categorizeRequest(note: string, kind: 'expense' | 'income', categories: Category[]) {
  const names = activeNames(categories, kind);
  return {
    system: 'Chọn một danh mục phù hợp nhất cho ghi chú thu chi tiếng Việt. Trả đúng một tên trong danh sách; không chắc thì "Khác".',
    user: `Loại: ${kind === 'income' ? 'thu' : 'chi'}\nDanh mục: ${names.join('; ')}\nGhi chú: ${note.trim()}`,
    schemaName: 'doan_danh_muc',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['category'],
      properties: { category: { type: 'string', enum: [...new Set([...names, 'Khác'])] } },
    },
    /** Danh mục đổi (thêm, đổi tên) thì khóa đổi theo, không dùng kết quả cũ. */
    cacheKey: `cat:${kind}:${hashText(names.join('|'))}:${normalizeText(note)}`,
  };
}

/** "Khác" coi như không đoán được, để không đè lên lựa chọn mặc định. */
export function acceptCategory(data: unknown, kind: 'expense' | 'income', categories: Category[]): string | null {
  const name = (data as { category?: unknown })?.category;
  if (typeof name !== 'string' || normalizeText(name) === 'khac') return null;
  return categoryByName(categories, kind, name);
}

// ---------- A-05 nhận xét tổng kết ----------

export interface ReviewLine {
  label: string;
  value: string;
}

export interface MonthReviewInput {
  label: string; // "Tháng 11/2026"
  finished: boolean;
  income: number;
  expense: number;
  prevExpense: number;
  byCategory: { name: string; amount: number; prev: number }[];
  plan: { expectedIncome: number; flexMonth: number; flexSpent: number } | null;
}

export interface WeekReviewInput {
  label: string; // "Tuần 23/11–29/11"
  expense: number;
  prevExpense: number;
  topIncrease: { name: string; delta: number } | null;
  daysLogged: number;
  planWeekly: number | null;
}

const vnd = (n: number) => `${formatNumber(n)} ₫`;

/** Dòng số tổng hợp gửi cho AI, cũng là thứ "Vì sao?" hiện lại. Không có ghi chú, không có tên người. */
export function monthReviewLines(m: MonthReviewInput): ReviewLine[] {
  const lines: ReviewLine[] = [
    { label: 'Kỳ', value: `${m.label}${m.finished ? '' : ' (chưa hết tháng)'}` },
    { label: 'Tổng thu', value: vnd(m.income) },
    { label: 'Tổng chi', value: vnd(m.expense) },
    { label: 'Chi tháng trước', value: vnd(m.prevExpense) },
  ];
  if (m.prevExpense > 0) lines.push({ label: 'Thay đổi chi', value: `${m.expense >= m.prevExpense ? '+' : '−'}${formatPercent(Math.abs(m.expense - m.prevExpense) / m.prevExpense)}` });
  for (const c of m.byCategory.slice(0, 6)) lines.push({ label: `Chi ${c.name}`, value: `${vnd(c.amount)} (tháng trước ${vnd(c.prev)})` });
  if (m.plan) {
    lines.push({ label: 'Thu dự kiến', value: vnd(m.plan.expectedIncome) });
    lines.push({ label: 'Tiền để tiêu theo kế hoạch', value: vnd(m.plan.flexMonth) });
    lines.push({ label: 'Đã chi linh hoạt', value: vnd(m.plan.flexSpent) });
  }
  return lines;
}

export function weekReviewLines(w: WeekReviewInput): ReviewLine[] {
  const lines: ReviewLine[] = [
    { label: 'Kỳ', value: w.label },
    { label: 'Tổng chi', value: vnd(w.expense) },
    { label: 'Chi tuần trước', value: vnd(w.prevExpense) },
    { label: 'Số ngày đã ghi', value: `${w.daysLogged}/7` },
  ];
  if (w.topIncrease) lines.push({ label: 'Tăng mạnh nhất', value: `${w.topIncrease.name} +${vnd(w.topIncrease.delta)}` });
  if (w.planWeekly) lines.push({ label: 'Kế hoạch cho 7 ngày', value: vnd(w.planWeekly) });
  return lines;
}

export interface Review {
  title: string;
  points: string[];
  suggestion: string;
}

export function reviewRequest(kind: 'month' | 'week', lines: ReviewLine[]) {
  const text = lines.map((l) => `${l.label}: ${l.value}`).join('\n');
  return {
    system: [
      'Bạn là trợ lý tài chính cá nhân, viết nhận xét ngắn bằng tiếng Việt cho một người ở Việt Nam.',
      `Đây là số liệu ${kind === 'month' ? 'một tháng' : 'một tuần'} chi tiêu. Chỉ dựa vào số liệu được cho, không bịa số, không suy đoán điều không có.`,
      'Viết số tiền kiểu 1.250.000 ₫ hoặc 1,25 triệu. Giọng thân thiện, thẳng, không rao giảng.',
      'title: một câu tóm tắt dưới 60 ký tự. points: 1 đến 3 ý, mỗi ý dưới 140 ký tự. suggestion: một việc cụ thể nên làm ở kỳ tới, dưới 160 ký tự.',
    ].join('\n'),
    user: text,
    schemaName: 'nhan_xet',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['title', 'points', 'suggestion'],
      properties: {
        title: { type: 'string' },
        points: { type: 'array', items: { type: 'string' } },
        suggestion: { type: 'string' },
      },
    },
    cacheKey: `review:${kind}:${hashText(text)}`,
  };
}

export function acceptReview(data: unknown): Review | null {
  const d = data as Partial<Record<keyof Review, unknown>>;
  const clip = (s: unknown, n: number) => (typeof s === 'string' ? s.trim().slice(0, n) : '');
  const title = clip(d?.title, 90);
  const points = Array.isArray(d?.points) ? d.points.map((p) => clip(p, 220)).filter(Boolean).slice(0, 3) : [];
  const suggestion = clip(d?.suggestion, 240);
  if (!title || points.length === 0) return null;
  return { title, points, suggestion };
}
