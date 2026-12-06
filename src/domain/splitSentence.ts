/**
 * G-10: tách câu chia tiền trên máy (không gửi lên AI vì câu thường có tên người, D-48).
 * "trà sữa 120 chia 3", "grab 90 chia với Minh", "Lan trả cơm 150 chia 3", "hôm qua lẩu 600 chia đôi".
 */
import { parseLine } from './parseLine';
import { splitSentence, stripLead } from './parseSentence';
import { isMe, samePerson } from './split';
import { normalizeText } from './text';

export interface SplitSentence {
  total: number;
  note: string;
  /** Tổng số người kể cả mình; null nếu câu không nói ("chia đều"). */
  count: number | null;
  /** Người được nêu tên (không gồm mình), người trả đứng đầu. */
  people: string[];
  /** null: mình trả. */
  payer: string | null;
  /** Độ lệch ngày ("hôm qua" = -1). */
  dayOffset: number;
  /** Số tiền đọc chưa chắc ("1.200" có thể là 1,2 triệu), như cờ của bộ tách câu (D-100): bảng Chia hiện viền cam. */
  unsure?: true;
}

const NUMBER_WORDS: Record<string, number> = { đôi: 2, hai: 2, ba: 3, bốn: 4, tư: 4, năm: 5, sáu: 6, bảy: 7, tám: 8, chín: 9, mười: 10 };
const PLAIN_NUMBER_WORDS: Record<string, number> = { doi: 2, hai: 2, ba: 3, bon: 4 };

/** Sau chữ "chia": [đều] [cho|làm|thành] [số [người]] [với|cùng|cho tên, tên và tên]. */
const SPEC =
  /^(?:(?:đều|deu)(?:\s+|$))?(?:(?:cho|làm|lam|thành|thanh)\s+)?(?:(\d{1,2}|\p{L}+)(?:\s+(?:người|nguoi|ng|đứa|dua|phần|phan|suất|suat))?(?=\s|$))?\s*(?:(?:với|voi|cùng|cung|cho)\s+(.+))?$/iu;

/** "trà" không dấu viết như "trả": "tra sua", "hong tra", "tra 45" là đồ uống, không phải ai đó trả. */
const DRINK_AFTER_TRA = new Set(['sua', 'da', 'chanh', 'tac', 'xanh', 'dao', 'gung', 'atiso', 'olong', 'oolong', 'vai', 'quat', 'mat', 'nong']);
const DRINK_BEFORE_TRA = new Set(['hong', 'luc', 'den', 'xanh', 'hoa', 'sen', 'nhai', 'bo', 'ly', 'coc', 'chai']);

/** Danh xưng đứng trước tên ("chị Lan", "anh Tú"). */
const HONORIFICS = new Set(['anh', 'chị', 'em', 'cô', 'chú', 'bác', 'bạn', 'ông', 'bà', 'dì', 'cậu', 'bé', 'sếp', 'thầy']);

const hasMarks = (s: string) => /[̀-ͯ]/.test(s.normalize('NFD')) || /đ/i.test(s);

export interface SplitParseOptions {
  /** Tên người đã biết (sổ vay nợ, các lần chia, nhóm): nhận là tên dù gõ chữ thường. */
  known?: string[];
}

/**
 * Chữ có phải tên người không: tên đã biết; hoặc mọi chữ viết hoa chữ đầu ("Lan", "Minh Anh"),
 * có thể có danh xưng phía trước ("chị Lan"). Chữ thường ("về", "cà phê", "tiền nhà") không phải tên.
 */
function nameLike(words: string[], known: string[]): boolean {
  if (words.length === 0 || words.length > 4 || words.some((w) => /\d/.test(w))) return false;
  if (known.some((k) => samePerson(k, words.join(' ')))) return true;
  const rest = HONORIFICS.has(words[0]!.toLocaleLowerCase('vi')) ? words.slice(1) : words;
  return rest.length > 0 && rest.every((w) => /^\p{Lu}/u.test(w));
}

/**
 * Đuôi của `words` là tên người hoặc chữ chỉ mình; trả về số chữ của đuôi đó (0 nếu không có).
 * Lấy đuôi ngắn nhất ("Lẩu Minh trả": iOS viết hoa chữ đầu câu, người trả là Minh), trừ khi đuôi dài hơn là tên đã biết
 * hoặc bắt đầu bằng danh xưng ("chị Lan").
 */
function personTail(words: string[], known: string[]): number {
  let best = 0;
  for (let n = 1; n <= words.length; n++) {
    const tail = words.slice(words.length - n);
    if (n === 1 && isMe(tail[0]!)) return 1;
    if (!nameLike(tail, known)) continue;
    if (best === 0) best = n;
    else if (known.some((k) => samePerson(k, tail.join(' '))) || HONORIFICS.has(tail[0]!.toLocaleLowerCase('vi'))) best = n;
  }
  return best;
}

function titleCase(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w[0]!.toLocaleUpperCase('vi') + w.slice(1) : w))
    .join(' ');
}

function countWord(word: string | undefined): number | null | undefined {
  if (word === undefined) return undefined;
  if (/^\d+$/.test(word)) return Number(word);
  const w = word.toLocaleLowerCase('vi');
  return NUMBER_WORDS[w] ?? PLAIN_NUMBER_WORDS[w] ?? null;
}

/** Chữ "trả" ở vị trí i; "tra" không dấu chỉ khi cả câu không dấu và không phải tên đồ uống. */
function isPayVerb(tokens: string[], i: number, plain: boolean): boolean {
  const t = tokens[i]!.toLocaleLowerCase('vi');
  if (t === 'trả') return true;
  if (!plain || t !== 'tra') return false;
  const next = tokens[i + 1];
  if (next !== undefined && (DRINK_AFTER_TRA.has(normalizeText(next)) || /^\d/.test(next))) return false;
  const prev = tokens[i - 1];
  return prev === undefined || !DRINK_BEFORE_TRA.has(normalizeText(prev));
}

/** Tìm "X trả [trước]" trước chữ "chia": X là tên người (hoặc chữ chỉ mình) đứng liền trước "trả". */
function findPayer(tokens: string[], known: string[]): { payer: string | null; start: number; end: number } | null {
  const plain = !hasMarks(tokens.join(' '));
  for (let i = 1; i < tokens.length; i++) {
    if (!isPayVerb(tokens, i, plain)) continue;
    let j = i;
    while (j > 0 && !/\d/.test(tokens[j - 1]!) && i - j < 4) j--;
    const n = personTail(tokens.slice(j, i), known);
    if (n === 0) continue;
    const who = tokens.slice(i - n, i).join(' ');
    const end = tokens[i + 1] && normalizeText(tokens[i + 1]!) === 'truoc' ? i + 2 : i + 1;
    return { payer: isMe(who) ? null : titleCase(who), start: i - n, end };
  }
  return null;
}

/** "…, Lan trả [trước]" ở cuối phần sau chữ "chia". */
function trailingPayer(spec: string, known: string[]): { payer: string | null; rest: string } | null {
  const tokens = spec.split(/\s+/).filter(Boolean);
  let i = tokens.length - 1;
  if (i >= 0 && normalizeText(tokens[i]!) === 'truoc') i--;
  if (i < 1 || !isPayVerb(tokens, i, !hasMarks(spec))) return null;
  // Tên nằm sau dấu phẩy cuối cùng (hoặc sau số, sau "với").
  let j = i;
  while (j > 0 && !/[,;]$/.test(tokens[j - 1]!) && !/\d/.test(tokens[j - 1]!) && i - j < 4) j--;
  const words = tokens.slice(j, i).map((w) => w.replace(/^[,;]+|[,;]+$/g, '')).filter(Boolean);
  const n = personTail(words, known);
  if (n === 0) return null;
  const who = words.slice(words.length - n).join(' ');
  const rest = tokens.slice(0, i - n).join(' ').replace(/[,;\s]+$/, '');
  return { payer: isMe(who) ? null : titleCase(who), rest };
}

/** Đọc một câu chia tiền; null nếu không phải ("chia" không có, không có số tiền, chữ sau "chia" không phải số người hay tên). */
export function parseSplitSentence(text: string, opts: SplitParseOptions = {}): SplitSentence | null {
  const { rest, dayOffset } = stripLead(text.normalize('NFC').trim().replace(/[.!?]+$/, ''));
  const tokens = rest.split(/\s+/).filter(Boolean);
  // "Tiệc chia tay 2tr chia 5": thử từng chữ "chia", lấy chỗ đầu tiên đọc được thành câu chia tiền.
  for (let i = 0; i < tokens.length; i++) {
    if (normalizeText(tokens[i]!.replace(/[,;:]+$/, '')) !== 'chia') continue;
    const r = parseAt(tokens, i, opts.known ?? []);
    if (r) return { ...r, dayOffset: dayOffset ?? 0 };
  }
  return null;
}

function parseAt(all: string[], chiaAt: number, known: string[]): Omit<SplitSentence, 'dayOffset'> | null {
  let tokens = all;
  let spec = tokens.slice(chiaAt + 1).join(' ');
  tokens = tokens.slice(0, chiaAt);
  let payer: string | null = null;
  let payerFound = false;
  const found = findPayer(tokens, known);
  if (found) {
    payer = found.payer;
    payerFound = true;
    tokens = [...tokens.slice(0, found.start), ...tokens.slice(found.end)];
  }
  const line = parseLine(tokens.join(' ').replace(/,\s*$/, ''), [], []);
  if (!line) return null;

  spec = spec.replace(/^,\s*/, '').trim();
  const tail = trailingPayer(spec, known);
  if (tail) {
    spec = tail.rest;
    if (!payerFound) payer = tail.payer;
  }
  if (!spec && !tail) return null; // "150 bộ chia": chữ "chia" ở cuối, không phải câu chia tiền
  let count: number | null = null;
  let names: string[] = [];
  if (spec) {
    const m = SPEC.exec(spec);
    const n = m ? countWord(m[1]) : null;
    if (m && n !== null) {
      if (n !== undefined) count = n;
      if (m[2]) names = splitNames(m[2]);
    } else {
      // Không có "với": "chia Minh và Lan" vẫn hiểu là tên, nhưng chỉ khi đúng là tên ("chia tay" thì không).
      if (m?.[2]) return null;
      const list = spec.replace(/^(?:(?:đều|deu)(?:\s+|$))?(?:(?:cho|làm|lam|thành|thanh)\s+)?/iu, '');
      const raw = list.split(NAME_SEPARATOR).map((x) => x.trim()).filter(Boolean);
      if (raw.length === 0 || !raw.every((x) => isMe(x) || nameLike(x.split(/\s+/), known))) return null;
      names = splitNames(list);
    }
  }
  const people = [...(payer ? [payer] : []), ...names.filter((x) => !payer || !samePerson(x, payer))];
  const least = people.length + 1;
  if (count !== null && (count < 2 || count > 30)) count = null;
  // "ăn trưa 4 người 480k chia đều": sau "chia" không có số người thì lấy "N người" ở trước, và bỏ cụm đó khỏi ghi chú.
  let note = line.note.trim();
  const heads = count === null ? headcount(note) : null;
  if (heads) [count, note] = [heads.n, heads.rest];
  if (count !== null || names.length || payer) count = count === null && !names.length ? null : Math.max(count ?? 0, least);
  return { total: line.amount, note, count, people, payer, ...(line.unsure ? { unsure: true as const } : {}) };
}

/** "N người" (2–30) trong ghi chú: số người cùng chia; trả ghi chú đã bỏ cụm đó. "2 vé", "3 ly" không phải số người. */
function headcount(note: string): { n: number; rest: string } | null {
  const words = note.split(/\s+/).filter(Boolean);
  for (let i = 0; i + 1 < words.length; i++) {
    const n = countWord(words[i]);
    if (!n || n < 2 || n > 30 || !/^(?:người|nguoi|ng|đứa|dua)$/iu.test(words[i + 1]!)) continue;
    return { n, rest: [...words.slice(0, i), ...words.slice(i + 2)].join(' ') };
  }
  return null;
}

const NAME_SEPARATOR = /\s*(?:,|;|\+|&|\s(?:và|va)\s)\s*/iu;

function splitNames(text: string): string[] {
  return text
    .split(NAME_SEPARATOR)
    .map((x) => x.trim().replace(/\s+(?:nữa|nua)$/iu, ''))
    .filter((x) => x && !/\d/.test(x) && !isMe(x))
    .map(titleCase);
}

const DAY_WORD: Record<number, string> = { 0: 'hôm nay', [-1]: 'hôm qua', [-2]: 'hôm kia' };
const CHIA_WORD = /(?:^|\s)chia(?=\s|$)/iu;

/**
 * Câu nhiều khoản có lẫn câu chia tiền: tách phần chia tiền ra, phần còn lại để Nhập bằng câu đọc như cũ.
 * "phở 45, grab 90 chia với Minh, Lan" → chia: "grab 90 chia với Minh, Lan"; còn lại: "phở 45".
 * Chỉ phần đọc được thành câu chia tiền mới tách ra; "tiệc chia tay 500", "bộ chia 150" vẫn là khoản chi thường.
 * Phần không có số ngay sau câu chia tiền được ghép vào nếu là tên người ("…chia với Minh, Lan") hoặc người trả ("…, Lan trả");
 * "…, chia 3" ghép với phần có số ngay trước nó.
 * `dayOffset` của câu chia tiền tính cả chữ chỉ ngày ở phần trước; chữ chỉ ngày nằm trong câu chia tiền vẫn áp dụng cho các phần sau.
 */
export function extractSplits(
  text: string,
  opts: SplitParseOptions = {},
): { rest: string; clauses: { text: string; dayOffset: number }[]; skipped: string[] } {
  const known = opts.known ?? [];
  // Không tách ở "với", "còn": "chia 3 với Minh" đọc như trước v0.14; phần còn lại để parseSentence tự tách.
  const parts = splitSentence(text, { withWords: false });
  const parses = (t: string) => CHIA_WORD.test(t) && parseSplitSentence(t, opts) !== null;
  // dayWord: phần này tự có chữ chỉ ngày (hoặc được thêm vào), nên phần sau nó theo ngày đó.
  const kept: { text: string; joinNext: string | null; offset: number; dayWord: boolean }[] = [];
  const clauses: { text: string; dayOffset: number }[] = [];
  const skipped: string[] = [];
  let open = false; // câu chia tiền vừa rồi còn nhận thêm tên / người trả
  let carry: { text: string; dayWord: boolean } | null = null;
  let offset = 0;
  let pendingDay: number | null = null; // ngày do phần đã tách vào câu chia tiền đặt, cần chuyển sang phần giữ lại kế tiếp
  for (const [i, part] of parts.entries()) {
    const lead = stripLead(part.text).dayOffset;
    if (lead !== null) offset = lead;
    const textNow = carry ? `${carry.text} ${part.text}` : part.text;
    if (parses(textNow)) {
      clauses.push({ text: textNow, dayOffset: offset });
      if (lead !== null || carry?.dayWord) pendingDay = offset;
      carry = null;
      open = true;
      continue;
    }
    carry = null;
    const last = clauses[clauses.length - 1];
    if (open && last && !/\d/.test(part.text)) {
      const joined = `${last.text}, ${part.text}`;
      const before = parseSplitSentence(last.text, opts)!;
      const after = parseSplitSentence(joined, opts);
      // Ghép khi phần này là tên người hoặc "X trả": câu sau khi ghép thêm người hoặc có người trả.
      const words = part.text.split(NAME_SEPARATOR).map((x) => x.trim()).filter(Boolean);
      const namesOnly = words.length > 0 && words.every((w) => nameLike(w.split(/\s+/), known));
      if (after && (namesOnly || (after.payer !== before.payer && /(?:trả|tra)(?:\s+(?:trước|truoc))?$/iu.test(part.text)))) {
        last.text = joined;
        continue;
      }
    }
    open = false;
    // "Lan trả cơm 150, chia 3": "chia 3" không có số tiền, đi với phần có số ngay trước.
    const startsWithChia = /^chia(?=\s|$)/iu.test(part.text.trim());
    const prev = kept[kept.length - 1];
    if (startsWithChia && prev && !prev.joinNext && parses(`${prev.text} ${part.text}`)) {
      kept.pop();
      const dayOffset = lead !== null ? offset : prev.offset;
      clauses.push({ text: `${prev.text} ${part.text}`, dayOffset });
      if (lead !== null || prev.dayWord) pendingDay = dayOffset;
      open = true;
      continue;
    }
    if (startsWithChia && !/\d/.test(part.text.replace(/^chia\s+(\d{1,2})(?:\s+\S+)?$/iu, ''))) {
      // "chia 3" không ghép được với khoản nào: không lưu thành khoản chi "chia" 3.000 ₫.
      skipped.push(part.text);
      continue;
    }
    // "cơm và canh 50 chia 2": phần không số nối bằng "và" đi cùng câu chia tiền ngay sau.
    const next = parts[i + 1];
    if (!/\d/.test(part.text) && part.joinNext && next && parses(`${part.text} ${part.joinNext} ${next.text}`)) {
      carry = { text: `${part.text} ${part.joinNext}`, dayWord: lead !== null };
      continue;
    }
    if (pendingDay !== null && lead === null) {
      kept.push({ ...part, text: `${DAY_WORD[pendingDay]} ${part.text}`, offset, dayWord: true });
    } else kept.push({ ...part, offset, dayWord: lead !== null });
    pendingDay = null;
  }
  let rest = '';
  let sep = '';
  for (const k of kept) {
    rest += (rest ? sep : '') + k.text;
    sep = k.joinNext ? ` ${k.joinNext} ` : ', ';
  }
  return { rest, clauses, skipped };
}

/** Chữ "chia" đứng riêng (kể cả sát dấu câu): câu có thể là chia tiền, có tên người, nên không gửi lên AI (D-48). */
export function mentionsSplitWord(text: string): boolean {
  return /(?:^|[^\p{L}])chia(?![\p{L}])/iu.test(text.normalize('NFC'));
}
