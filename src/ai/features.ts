/**
 * Prompt, JSON Schema và bước kiểm tra kết quả của từng tính năng AI: v0.2 (A-03, A-04, A-05), v0.3 (Q-04, H-07).
 * Thuần: không gọi mạng. Màn hình ghép với askAI() trong client.ts.
 * Tối thiểu dữ liệu: chỉ gửi câu người dùng gõ, ghi chú, tên danh mục, hoặc dòng số tổng hợp.
 */
import { formatNumber, formatPercent } from '../domain/money';
import { otherCategoryId, type SentenceItem } from '../domain/parseSentence';
import { addDays } from '../domain/dates';
import { incomeCue, parseLine } from '../domain/parseLine';
import type { HabitWeekRow } from '../domain/habits';
import { PERIODS, type PeriodKey, type Query, type QueryAnswer, QUERY_FN_INFO, QUERY_FNS, type QueryFn } from '../domain/query';
import { mentionsSplitWord } from '../domain/splitSentence';
import { normalizeText } from '../domain/text';
import type { AiTone, Category } from '../domain/types';
import { tonePrompt } from './openai';
import { WALLETS } from '../domain/wallets';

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

function categoryByName(categories: Category[], kind: 'expense' | 'income', name: unknown, withArchived = false): string | null {
  if (typeof name !== 'string') return null;
  const key = normalizeText(name);
  const match = (c: Category) => c.type === kind && normalizeText(c.name) === key;
  return (categories.find((c) => match(c) && !c.archived) ?? (withArchived ? categories.find(match) : undefined))?.id ?? null;
}

/** Tên danh mục cho hỏi đáp: đang dùng trước, đã ẩn sau (giao dịch cũ vẫn mang danh mục đã ẩn). */
function askNames(categories: Category[], kind: 'expense' | 'income'): string[] {
  const archived = categories
    .filter((c) => c.type === kind && c.archived)
    .sort((a, b) => a.order - b.order)
    .map((c) => c.name);
  return [...new Set([...activeNames(categories, kind), ...archived])];
}

// ---------- A-03 nhập bằng câu ----------

const DEBT_WORDS = /(?:^|[^\p{L}\p{N}])(?:vay|mượn|nợ)(?=$|[^\p{L}\p{N}])/u;
const DEBT_WORDS_PLAIN = / (?:vay|muon|no) /;

/** Chỉ còn chữ và số, cách nhau một khoảng trắng, có khoảng trắng hai đầu (để so khớp nguyên từ). */
function plainWords(s: string): string {
  return ` ${normalizeText(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
}

/** Danh xưng đứng trước tên ("Chị Lan", "anh Hùng"): bỏ đi khi lấy tên gọi. */
const HONORIFICS = new Set(['anh', 'chị', 'em', 'cô', 'chú', 'bác', 'ông', 'bà', 'cậu', 'dì', 'mợ', 'thím', 'bạn', 'sếp', 'thầy', 'cháu']);
const wordsOf = (s: string) => s.normalize('NFC').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/**
 * Câu có chuyện vay nợ thì không gửi lên AI (D-23: không gửi tên người trong vay nợ), chỉ xử lý trên máy.
 * Khớp từ có dấu ("vay", "mượn", "nợ"), dấu câu cũng là ranh giới từ. Câu gõ không dấu mới so theo chữ bỏ dấu,
 * để "váy", "muốn", "nó" không bị nhầm. Có tên người trong sổ vay nợ (people) cũng coi là có chuyện vay nợ:
 * cả tên đầy đủ, hoặc tên gọi (chữ cuối, bỏ danh xưng) như "Lan" của "Chị Lan", "Hùng" của "Nguyễn Văn Hùng".
 */
/** G-10, D-48: câu có chữ "chia" (chia tiền, thường kèm tên người) chỉ xử lý trên máy. */
export const mentionsSplit = mentionsSplitWord;

export function mentionsDebt(text: string, people: string[] = []): boolean {
  const lower = text.normalize('NFC').toLowerCase();
  if (DEBT_WORDS.test(lower)) return true;
  const typedWithoutMarks = !/[\u0300-\u036f]/.test(lower.normalize('NFD')) && !lower.includes('đ');
  if (typedWithoutMarks && DEBT_WORDS_PLAIN.test(plainWords(text))) return true;
  return mentionsPerson(text, people);
}

/** Câu có tên người trong sổ (vay nợ, chia tiền, nhóm): tên đầy đủ hoặc tên gọi, như mentionsDebt. */
export function mentionsPerson(text: string, people: string[]): boolean {
  const lower = text.normalize('NFC').toLowerCase();
  const plain = plainWords(text);
  const typedWithoutMarks = !/[\u0300-\u036f]/.test(lower.normalize('NFD')) && !lower.includes('đ');
  const words = new Set(wordsOf(text));
  return people.some((p) => {
    const name = plainWords(p).trim();
    if (name.length >= 2 && plain.includes(` ${name} `)) return true;
    // So tên gọi giữ dấu, để "Chị" không thành "chi" (tiêu), "Minh" không khớp "mình"; câu không dấu thì so bỏ dấu.
    const given = wordsOf(p).filter((w) => !HONORIFICS.has(w)).pop();
    if (!given || given.length < 2) return false;
    return words.has(given) || (typedWithoutMarks && plain.includes(` ${normalizeText(given)} `));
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
    // Ngày AI đọc ra ngoài 31 ngày qua, ngày tới hay sai dạng ("hôm 2/11…" đọc thành −40): dùng hôm nay và gắn chưa chắc,
    // không lặng lẽ đổi thành hôm nay.
    const offsetOk = typeof it.dayOffset === 'number' && Number.isInteger(it.dayOffset) && it.dayOffset <= 0 && it.dayOffset >= -31;
    out.push({
      amount,
      kind,
      note: cleanNote(typeof it.note === 'string' ? it.note : '', amount),
      categoryId: categoryByName(categories, kind, it.category) ?? otherCategoryId(categories, kind),
      date: addDays(today, offsetOk ? (it.dayOffset as number) : 0),
      ...(offsetOk ? {} : { unsure: true }),
    });
  }
  return out;
}

// ---------- D-77 đọc ảnh hóa đơn, ảnh chuyển khoản ----------

const PHOTO_SYSTEM = [
  'Bạn đọc một ảnh hóa đơn hoặc ảnh chụp màn hình giao dịch chuyển tiền và trả về đúng một khoản tiền.',
  'type: "receipt" nếu là hóa đơn mua hàng, "transfer" nếu là giao dịch chuyển hoặc nhận tiền, "other" nếu không phải hai loại trên.',
  'amount: số tiền đồng Việt Nam, số nguyên. Hóa đơn nhiều dòng thì lấy tổng phải trả cuối cùng, không cộng lại từng dòng, không lấy tiền khách đưa hay tiền thối. Không đọc được thì 0.',
  'kind: "expense" nếu tiền ra khỏi ví người dùng, "income" nếu tiền vào.',
  'date: ngày của giao dịch dạng YYYY-MM-DD nếu có trên ảnh, không có thì chuỗi rỗng.',
  'note: mô tả ngắn tiếng Việt có dấu, tối đa 6 chữ. Chuyển tiền thì dựa vào nội dung chuyển khoản. Hóa đơn thì nói loại cửa hàng hoặc món chính.',
  'Tuyệt đối không đưa vào note tên người, số tài khoản, số điện thoại, mã giao dịch.',
  'category: đúng một tên trong danh sách danh mục của loại đó; không chắc thì "Khác".',
].join('\n');

/** Ảnh đi kèm qua `image` của askAI; phần chữ chỉ có ngày hôm nay và tên danh mục. Không lưu đệm. */
export function photoRequest(categories: Category[], today: string) {
  const expense = activeNames(categories, 'expense');
  const income = activeNames(categories, 'income');
  return {
    system: PHOTO_SYSTEM,
    user: `Hôm nay: ${today}\nDanh mục chi: ${expense.join('; ')}\nDanh mục thu: ${income.join('; ')}`,
    schemaName: 'doc_anh',
    maxTokens: 400,
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['type', 'amount', 'kind', 'date', 'note', 'category'],
      properties: {
        type: { type: 'string', enum: ['receipt', 'transfer', 'other'] },
        amount: { type: 'integer' },
        kind: { type: 'string', enum: ['expense', 'income'] },
        date: { type: 'string' },
        note: { type: 'string' },
        category: { type: 'string', enum: [...new Set([...expense, ...income])] },
      },
    },
  };
}

export type PhotoRead = { kind: 'item'; item: SentenceItem } | { kind: 'unreadable' };

/**
 * Kiểm kết quả đọc ảnh. Ảnh không phải hóa đơn hay chuyển khoản, hoặc không có số tiền: "unreadable".
 * Ngày lạ (sai dạng, ngày tới, cũ hơn 60 ngày) thì về hôm nay. Ghi chú bỏ mọi dãy từ 6 chữ số trở lên
 * (số tài khoản, mã giao dịch), phòng khi model không theo lời nhắc. Sai dạng: null.
 */
export function acceptPhoto(data: unknown, categories: Category[], today: string): PhotoRead | null {
  const it = data as Record<string, unknown> | null;
  if (!it || typeof it !== 'object') return null;
  const kind = it.kind === 'income' ? 'income' : it.kind === 'expense' ? 'expense' : null;
  const amount = typeof it.amount === 'number' && Number.isInteger(it.amount) ? it.amount : NaN;
  if (!kind || Number.isNaN(amount) || amount < 0 || amount >= 100_000_000_000) return null;
  if (it.type === 'other' || amount === 0) return { kind: 'unreadable' };
  const raw = typeof it.date === 'string' ? it.date : '';
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw) && raw <= today && raw >= addDays(today, -60) ? raw : today;
  const note = (typeof it.note === 'string' ? it.note : '').replace(/\d[\d\s.-]{4,}\d/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const item: SentenceItem = { amount, kind, note, date, categoryId: categoryByName(categories, kind, it.category) ?? otherCategoryId(categories, kind) };
  return { kind: 'item', item: photoKindDoubt(it.type, kind, note) ? { ...item, unsure: true } : item };
}

/** Chữ của khoản tiền ra: bắt đầu bằng thanh toán, mua, trả, chuyển cho ("bạn trả tiền" là thu); có chữ hóa đơn. */
const PAYING_NOTE = /^(?:thanh toán|mua|trả|nộp|đóng|chuyển(?: tiền)? (?:cho|đến|tới))(?:\s|$)|(?:^|\s)(?:hóa đơn|hoá đơn)(?:\s|$)/;

/**
 * Loại thu/chi model trả về lệch với chữ đọc được trên ảnh: hóa đơn mua hàng mà là khoản thu; khoản chi mà ghi chú là dấu hiệu
 * thu ("nhận lương", "hoàn tiền"); khoản thu mà ghi chú là trả tiền ("thanh toán điện"). Không đổi loại, chỉ gắn chưa chắc.
 */
function photoKindDoubt(type: unknown, kind: 'expense' | 'income', note: string): boolean {
  const low = note.normalize('NFC').toLowerCase();
  if (type === 'receipt' && kind === 'income') return true;
  if (kind === 'expense') return incomeCue(low) !== null;
  return PAYING_NOTE.test(low);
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
  /** Chi linh hoạt của tuần (cùng loại với planWeekly); chỉ ghi khi khác tổng chi. */
  flexExpense?: number;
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
  if (w.planWeekly && w.flexExpense !== undefined && w.flexExpense !== w.expense) lines.push({ label: 'Chi linh hoạt', value: vnd(w.flexExpense) });
  if (w.planWeekly) lines.push({ label: 'Kế hoạch cho 7 ngày', value: vnd(w.planWeekly) });
  return lines;
}

export interface Review {
  title: string;
  points: string[];
  suggestion: string;
}

export function reviewRequest(kind: 'month' | 'week', lines: ReviewLine[], tone: AiTone = 'diu') {
  const text = lines.map((l) => `${l.label}: ${l.value}`).join('\n');
  return {
    system: [
      'Bạn là trợ lý tài chính cá nhân, viết nhận xét ngắn bằng tiếng Việt cho một người ở Việt Nam.',
      `Đây là số liệu ${kind === 'month' ? 'một tháng' : 'một tuần'} chi tiêu. Chỉ dựa vào số liệu được cho, không bịa số, không suy đoán điều không có.`,
      'Viết số tiền kiểu 1.250.000 ₫ hoặc 1,25 triệu. Chỉ dùng số có trong số liệu, không đưa ra số mới (kể cả số tiền gợi ý). Không dùng emoji.',
      tonePrompt(tone),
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
    // Giọng Dịu giữ khóa cũ (D-78): máy đang dùng không phải gọi lại AI cho kỳ đã nhận xét.
    cacheKey: `review:${kind}:${hashText(text)}${tone === 'diu' ? '' : `:${tone}`}`,
    /** Kiểm dạng và kiểm số theo đúng các dòng đã gửi. */
    accept: (data: unknown) => acceptReview(data, lines),
  };
}

/** Một số trong lời AI: giá trị, sai số cho phép khi viết gọn ("1,25 triệu" đã làm tròn), và có phải số của lời khuyên không. */
interface SaidNumber {
  value: number;
  tolerance: number;
  advice: boolean;
}

/** Chữ đơn vị đứng sau số của một lời khuyên, không phải số liệu: "đọc 5 trang", "đi bộ 10 phút", "bớt 1 ly". */
const ADVICE_UNITS = new Set(['phút', 'giờ', 'tiếng', 'trang', 'ly', 'cốc', 'bước', 'km', 'lít', 'chén', 'bài', 'cuốn', 'quyển']);

/** Mọi số trong một câu theo giá trị: "1.250.000 ₫" → 1250000, "1,25 triệu" → 1250000 (± 5.000), "15%" → 15, "8/12" → 8 và 12. */
function saidNumbers(text: string): SaidNumber[] {
  const out: SaidNumber[] = [];
  for (const m of text.normalize('NFC').matchAll(/(\d+(?:[.,]\d+)*)(?:\s*(triệu|tr|tỷ|tỉ|nghìn|ngàn|k)(?!\p{L}))?(?:\s*(\p{L}+))?/giu)) {
    const raw = m[1]!;
    const grouped = /^\d{1,3}(?:\.\d{3})+$/.test(raw) || /^\d{1,3}(?:,\d{3})+$/.test(raw);
    const n = grouped ? Number(raw.replace(/[.,]/g, '')) : Number(raw.replace(',', '.'));
    if (!Number.isFinite(n)) continue;
    const unit = m[2]?.toLowerCase();
    const mult = !unit ? 1 : unit === 'tr' || unit === 'triệu' ? 1e6 : unit === 'tỷ' || unit === 'tỉ' ? 1e9 : 1e3;
    const decimals = grouped ? 0 : (raw.split(/[.,]/)[1]?.length ?? 0);
    out.push({
      value: Math.round(n * mult),
      tolerance: unit ? (mult / 10 ** decimals) / 2 : 0,
      advice: !unit && ADVICE_UNITS.has((m[3] ?? '').toLowerCase()),
    });
  }
  return out;
}

/**
 * Mọi số trong lời AI đều có trong số liệu đã gửi (D-105: AI bịa số thì không hiện). Số tiền viết gọn được làm tròn đúng
 * chữ số cuối ("1,3 triệu" cho 1.253.000 ₫). Số của lời khuyên ("đọc 5 trang", "10 phút") không phải số liệu nên bỏ qua.
 */
export function numbersBacked(text: string, source: string): boolean {
  const allowed = saidNumbers(source).map((x) => x.value);
  return saidNumbers(text).every((x) => x.advice || allowed.some((a) => Math.abs(a - x.value) <= x.tolerance));
}

export function acceptReview(data: unknown, lines?: ReviewLine[]): Review | null {
  const d = data as Partial<Record<keyof Review, unknown>>;
  const clip = (s: unknown, n: number) => (typeof s === 'string' ? s.trim().slice(0, n) : '');
  const title = clip(d?.title, 90);
  const points = Array.isArray(d?.points) ? d.points.map((p) => clip(p, 220)).filter(Boolean).slice(0, 3) : [];
  const suggestion = clip(d?.suggestion, 240);
  if (!title || points.length === 0) return null;
  // Có số liệu đã gửi thì mọi số trong nhận xét phải lấy từ đó; sai thì dùng nhận xét trên máy.
  const source = lines?.map((l) => `${l.label}: ${l.value}`).join('\n');
  if (source !== undefined && ![title, ...points, suggestion].every((t) => numbersBacked(t, source))) return null;
  return { title, points, suggestion };
}

// ---------- Q-04 hỏi đáp chi tiêu (v0.3) ----------

const NO_CATEGORY = '(không)';
const WALLET_CHOICES = ['(không)', 'Tiền mặt', 'Ngân hàng', 'Ví điện tử', 'Tất cả ví'] as const;

/** Bước 1: model nhỏ chọn hàm và tham số. Chỉ gửi câu hỏi, ngày hôm nay, tên danh mục, tên các hàm. */
export function askRouteRequest(question: string, categories: Category[], today: string) {
  const expense = askNames(categories, 'expense');
  const income = askNames(categories, 'income');
  const fns = QUERY_FNS.map((f) => `${f}: ${QUERY_FN_INFO[f]}`).join('\n');
  return {
    system: [
      'Bạn chọn hàm truy vấn sổ thu chi phù hợp với câu hỏi tiếng Việt. Không trả lời câu hỏi, chỉ chọn hàm và tham số.',
      'Các hàm:',
      fns,
      'Nếu câu hỏi không thuộc các hàm trên thì fn = "unknown".',
      'period: today, yesterday, this_week, last_week (tuần trước), this_month, last_month (tháng trước), month (tháng số N, điền month), this_year. Câu không nói kỳ thì this_month.',
      'month: số tháng 1–12 khi period = month, còn lại 0.',
      `category: tên danh mục đúng như danh sách nếu câu hỏi nói về một danh mục, còn lại "${NO_CATEGORY}". top_category và wallet_balance luôn "${NO_CATEGORY}".`,
      'wallet: chỉ dùng cho wallet_balance.',
      'Câu "so với tháng trước" là compare với period = this_month. compare chỉ so một kỳ với kỳ liền trước nó.',
      'top_category, largest_expense, daily_average, compare chỉ tính khoản chi: câu hỏi xếp hạng, trung bình hay so sánh khoản thu thì fn = "unknown".',
      'Câu hỏi về vay nợ, tiết kiệm, chuyển tiền giữa các ví, hoặc kỳ không có trong danh sách (năm ngoái, năm cụ thể, hôm kia, quý) thì fn = "unknown".',
    ].join('\n'),
    user: `Hôm nay: ${today}\nDanh mục chi: ${expense.join('; ')}\nDanh mục thu: ${income.join('; ')}\nCâu hỏi: ${question.trim()}`,
    schemaName: 'chon_ham',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['fn', 'period', 'month', 'category', 'wallet'],
      properties: {
        fn: { type: 'string', enum: [...QUERY_FNS, 'unknown'] },
        period: { type: 'string', enum: [...PERIODS] },
        month: { type: 'integer' },
        category: { type: 'string', enum: [...new Set([NO_CATEGORY, ...expense, ...income])] },
        wallet: { type: 'string', enum: [...WALLET_CHOICES] },
      },
    },
    cacheKey: `ask:${hashText([...expense, ...income].join('|'))}:${today}:${normalizeText(question)}`,
  };
}

/** Kiểm tra lựa chọn của AI; "unknown" hoặc sai dạng thì null (dùng cách hiểu trên máy). */
export function acceptRoute(data: unknown, categories: Category[]): Query | 'unknown' | null {
  const d = data as Record<string, unknown>;
  if (d?.fn === 'unknown') return 'unknown';
  if (!QUERY_FNS.includes(d?.fn as QueryFn) || !PERIODS.includes(d?.period as PeriodKey)) return null;
  const fn = d.fn as QueryFn;
  const period = d.period as PeriodKey;
  const q: Query = { fn, period };
  if (period === 'month') {
    if (typeof d.month !== 'number' || !Number.isInteger(d.month) || d.month < 1 || d.month > 12) return null;
    q.month = d.month;
  }
  if (fn === 'wallet_balance') {
    q.period = 'today';
    const w = WALLETS.find((x) => x.name === d.wallet);
    if (w) q.walletId = w.id;
    return q;
  }
  // Danh mục chỉ giữ cho hàm có lọc theo danh mục; top_category xếp hạng mọi danh mục nên bỏ.
  if (CATEGORY_FNS.includes(fn) && typeof d.category === 'string' && d.category !== NO_CATEGORY) {
    const kind = fn === 'total_income' ? 'income' : 'expense';
    const id = categoryByName(categories, kind, d.category, true);
    if (id) q.categoryId = id;
  }
  return q;
}

const CATEGORY_FNS: readonly QueryFn[] = ['total_expense', 'total_income', 'largest_expense', 'daily_average', 'compare'];

/** Bước 2: model nhỏ diễn đạt câu trả lời từ số app đã tính. Không gửi ghi chú, không gửi giao dịch lẻ. */
/** Số chính của câu trả lời, viết như trong số liệu (số âm có dấu −). */
function mainNumber(answer: QueryAnswer): string | null {
  return answer.big === null ? null : `${answer.big < 0 ? '−' : ''}${formatNumber(Math.abs(answer.big))} ₫`;
}

export function askAnswerRequest(question: string, answer: QueryAnswer, tone: AiTone = 'diu') {
  const facts = answer.facts.map((f) => `${f.label}: ${f.value}`).join('\n');
  const main = mainNumber(answer);
  return {
    system: [
      'Bạn trả lời câu hỏi về chi tiêu bằng một hoặc hai câu tiếng Việt ngắn, đi thẳng vào số.',
      tonePrompt(tone),
      'Chỉ dùng số liệu được cho. Chép số y nguyên như trong số liệu (ví dụ 1.405.000 ₫, 71%), không làm tròn, không đổi sang "triệu", không tự tính thêm số mới.',
      'Câu trả lời phải nêu số chính, giữ dấu − nếu có. Không nhắc tới hàm, dữ liệu hay AI. Không dùng emoji.',
    ].join('\n'),
    user: `Câu hỏi: ${question.trim()}\nKỳ: ${answer.period.label} (${answer.period.from} đến ${answer.period.to})\nSố liệu:\n${facts || '(không có số liệu)'}${main ? `\nSố chính: ${main}` : ''}`,
    schemaName: 'tra_loi',
    schema: { type: 'object', additionalProperties: false, required: ['answer'], properties: { answer: { type: 'string' } } },
    cacheKey: `answer:${hashText(question.trim() + facts + answer.period.from + answer.period.to)}${tone === 'diu' ? '' : `:${tone}`}`,
  };
}

/** Mọi số trong một câu, bỏ dấu chấm phân nghìn: "1.405.000 ₫, 71%, 8/12" → 1405000, 71, 8, 12. */
export function numbersIn(text: string): string[] {
  return (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => (/^\d{1,3}(\.\d{3})+$/.test(n) ? n.replace(/\./g, '') : n.replace(',', '.')));
}

/** Chữ đếm đứng sau một số: số đó là số đếm của dữ liệu ("12 khoản"), phải lấy từ số liệu, không từ ngày của kỳ. */
const COUNT_WORDS = /^\s*(?:khoản|lần|giao dịch|món|bữa|ngày|tuần|tháng|ly|người)(?!\p{L})/iu;

/**
 * Q-04: câu của AI chỉ được chứa số có trong số liệu đã gửi (hoặc tên kỳ, ngày đầu/cuối kỳ), phải nêu đúng số chính
 * kèm dấu, không đổi đơn vị ("2 triệu", "30k"), nói đúng chiều so sánh, và nêu đúng danh mục của số chính. Số lấy từ ngày
 * của kỳ chỉ dùng làm ngày, không dùng làm số đếm ("12 khoản" khi kỳ là tháng 12). Sai thì null (dùng câu trên máy).
 */
export function acceptAnswer(data: unknown, question: string, answer: QueryAnswer, categories: Category[] = []): string | null {
  void question; // số trong câu hỏi ("2 triệu chưa?") không phải số app tính, nên không được dùng
  const text = typeof (data as { answer?: unknown })?.answer === 'string' ? (data as { answer: string }).answer.trim() : '';
  if (!text || text.length > 400) return null;
  if (/\d\s*(?:triệu|tr|nghìn|ngàn|k|tỷ|tỉ)(?!\p{L})/iu.test(text)) return null;
  const facts = new Set(numbersIn(answer.facts.map((f) => `${f.label} ${f.value}`).join(' ')));
  const period = new Set([
    ...numbersIn(answer.period.label),
    // Ngày đầu/cuối kỳ đã gửi ("2026-12-01 đến 2026-12-31"): năm, tháng, ngày, có và không có số 0 đầu.
    ...[answer.period.from, answer.period.to].flatMap((d) => d.split('-').flatMap((p) => [p, String(Number(p))])),
  ]);
  for (const m of text.matchAll(/\d+(?:[.,]\d+)*/g)) {
    const n = numbersIn(m[0])[0]!;
    if (facts.has(n)) continue;
    if (period.has(n) && !COUNT_WORDS.test(text.slice(m.index + m[0].length))) continue;
    return null;
  }
  if (answer.big !== null) {
    const abs = formatNumber(Math.abs(answer.big)).replace(/\./g, '\\.');
    const sign = answer.big < 0 ? '(?:[−-]\\s?|âm\\s)' : '(?<![−-]\\s?)';
    if (!new RegExp(`(?<![\\d.,])${sign}${abs}(?!\\d|[.,]\\d)`, 'u').test(text)) return null;
  }
  const said = normalizeText(text);
  // Danh mục đi kèm số chính phải đúng: câu theo danh mục nêu tên danh mục đó; câu "chi nhiều nhất" nêu danh mục đứng đầu.
  const mainCategory =
    answer.query.fn === 'top_category' ? answer.rows[0]?.label : categories.find((c) => c.id === answer.query.categoryId)?.name;
  if (mainCategory) {
    const names = [mainCategory, ...mainCategory.split(/\s*[/&,]\s*/)].map(normalizeText).filter((n) => n.length >= 3);
    if (!names.some((n) => said.includes(n))) return null;
  }
  const diff = answer.facts.find((f) => f.label === 'Chênh lệch')?.value;
  if (diff?.startsWith('+') && diff !== '+0%' && /\b(?:it hon|giam|thap hon|bot|do ton|tiet kiem hon|tiet kiem duoc)\b/.test(said)) return null;
  if (diff?.startsWith('−') && /\b(?:nhieu hon|tang|cao hon|vuot|ton hon|toi hon)\b/.test(said)) return null;
  return text;
}

// ---------- H-07 gợi ý thói quen hằng tuần (v0.3) ----------

/** Dòng gửi cho AI và hiện ở "Vì sao?": tên thói quen, mục tiêu, số ngày đạt 7 ngày qua và 7 ngày trước, chuỗi. */
export function habitTipLines(rows: HabitWeekRow[]): ReviewLine[] {
  return rows.map((r) => ({
    label: r.name,
    value: [
      r.perWeek >= 7 ? 'mục tiêu mỗi ngày' : `mục tiêu ${r.perWeek} ngày/tuần`,
      `7 ngày qua ${r.last7} lần`,
      r.prev7 === null ? '7 ngày trước đó chưa bắt đầu' : `7 ngày trước đó ${r.prev7} lần`,
      `chuỗi hiện tại ${r.streak.value} ${r.streak.unit}`,
    ].join(', '),
  }));
}

/**
 * H-07: gửi số liệu tuần cho model lớn. Lưu đệm theo tuần và danh sách thói quen (tên, mục tiêu): check-in hay sang
 * ngày mới trong tuần vẫn dùng gợi ý đã có; thêm, đổi tên, đổi mục tiêu thói quen hoặc sang tuần mới thì gợi ý lại.
 */
export function habitTipsRequest(rows: HabitWeekRow[], weekOf: string) {
  const lines = habitTipLines(rows);
  const text = lines.map((l) => `${l.label}: ${l.value}`).join('\n');
  return {
    lines,
    system: [
      'Bạn là người kèm thói quen, viết gợi ý ngắn bằng tiếng Việt cho tuần tới.',
      'Chỉ dựa vào số liệu được cho, không bịa. Ưu tiên thói quen tụt nhiều nhất và thói quen sắp mất chuỗi.',
      'tips: 1 đến 3 gợi ý, mỗi gợi ý một câu dưới 140 ký tự, cụ thể, làm được ngay, giọng thân thiện, không rao giảng.',
      'Số lần, số ngày, chuỗi chỉ được dùng đúng như số liệu; không nêu số lần hay số ngày không có trong số liệu.',
    ].join('\n'),
    user: text,
    schemaName: 'goi_y_thoi_quen',
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['tips'],
      properties: { tips: { type: 'array', items: { type: 'string' } } },
    },
    cacheKey: `habits:${weekOf}:${hashText(rows.map((r) => `${r.name}|${r.perWeek}`).join('\n'))}`,
    /** Kiểm dạng và kiểm số theo đúng các dòng đã gửi. */
    accept: (data: unknown) => acceptTips(data, lines),
  };
}

/** Dòng "Tên: số liệu" đã gửi (lưu cùng lưu đệm) tách lại để hiện ở "Vì sao?". */
export function sentLines(user: string): ReviewLine[] {
  return user
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const i = l.lastIndexOf(': mục tiêu');
      return i > 0 ? { label: l.slice(0, i), value: l.slice(i + 2) } : { label: l, value: '' };
    });
}

export function acceptTips(data: unknown, lines?: ReviewLine[]): string[] | null {
  const tips = (data as { tips?: unknown })?.tips;
  if (!Array.isArray(tips)) return null;
  const out = tips.filter((t): t is string => typeof t === 'string').map((t) => t.trim().slice(0, 200)).filter(Boolean).slice(0, 3);
  if (!out.length) return null;
  // Số lần, số ngày, chuỗi trong gợi ý phải đúng số liệu đã gửi (tên thói quen cũng nằm trong đó).
  const source = lines?.map((l) => `${l.label}: ${l.value}`).join('\n');
  return source === undefined || out.every((t) => numbersBacked(t, source)) ? out : null;
}
