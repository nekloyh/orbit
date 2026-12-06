/**
 * A-03 nhập bằng câu, phần chạy trên máy: "sáng phở 45, grab 60, tối siêu thị 320" → 3 khoản.
 * Tách theo dấu phẩy, chấm phẩy, xuống dòng, chữ "và"/"rồi", rồi đọc từng phần như nhập một dòng (F-63).
 * Phần không có số mà nối bằng "và"/"rồi" thì ghép vào phần sau ("cơm và canh 50" là một khoản).
 * "hôm qua", "hôm kia", "tối qua" đổi ngày cho phần đó và các phần sau; "sáng/trưa/chiều/tối" ở đầu được bỏ khỏi ghi chú.
 */
import { addDays, addMonths, dateInMonth, dayOf, daysInMonth, diffDays, monthOf, weekStart, weekday } from './dates';
import { type History, countedAt, parseLine, unitAmountsIn, unitWord } from './parseLine';
import { normalizeText } from './text';
import type { Category } from './types';

export interface SentenceItem {
  amount: number;
  note: string;
  kind: 'expense' | 'income';
  categoryId: string | null;
  date: string;
  /** Bộ tách phải đoán chỗ cắt (hai khoản viết liền bằng số trơn): nên kiểm lại. */
  unsure?: boolean;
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
  /** Phần cắt ra ở một số trơn, không chắc bằng cắt ở dấu câu hay ở số có đơn vị. */
  guess?: boolean;
}

// Dấu phẩy nằm giữa hai chữ số là dấu thập phân ("2,5tr", "1,2 triệu"), không phải chỗ tách.
// "chia với Minh" là câu chia tiền (D-48), không tách ở chữ "với" đó.
const SEPARATOR = /((?:[;\n]|,(?!\d)|(?<!\d),)+|\s+(?:và|rồi|(?<!chia\s+)với|còn|\+)\s+|\.\s+)/i;

const CHIA = /(?:^|\s)chia(?=\s|$)/i;
/** Chữ có dấu tiếng Việt (kể cả đ). */
const hasMarks = (s: string) => /[\u0300-\u036f]/.test(s.normalize('NFD')) || /đ/i.test(s);

/**
 * Tách câu thành các phần. Không tách ở dấu chấm liền số vì "45.000" dùng dấu chấm phân nghìn,
 * và không tách ở dấu phẩy giữa hai chữ số vì "2,5tr" dùng dấu phẩy thập phân.
 * "với", "còn" không phải chỗ tách khi phần đang có chữ "chia" đứng trước ("lẩu 600 chia 3 với Minh"), và không bao giờ
 * là chỗ tách khi `withWords` tắt (câu chia tiền, G-10, đọc như trước v0.14).
 */
export function splitSentence(text: string, opts: { withWords?: boolean } = {}): Part[] {
  const withWords = opts.withWords ?? true;
  const pieces = text.split(SEPARATOR);
  const parts: Part[] = [];
  let glue = ''; // phần đang dở vì chữ "với"/"còn" ngay sau không phải chỗ tách
  for (let i = 0; i < pieces.length; i += 2) {
    const own = pieces[i]!.trim().replace(/\.$/, '').trim();
    const t = glue ? `${glue} ${own}`.trim() : own;
    glue = '';
    const sep = pieces[i + 1];
    const word = sep && /^\s+(và|rồi|với|còn|\+)\s+$/i.test(sep) ? sep.trim() : null;
    if (word && /^(?:với|còn)$/i.test(word) && i + 2 < pieces.length && (!withWords || CHIA.test(t))) {
      glue = `${t} ${word}`;
      continue;
    }
    if (t) parts.push({ text: t, joinNext: word });
    else if (parts.length && word) parts[parts.length - 1]!.joinNext = word;
  }
  if (glue) parts.push({ text: glue, joinNext: null });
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
  [/^nay(?=\s|$)/i, 0],
];
/** Buổi ở đầu phần, có thể kèm "qua"/"nay": "tối qua" là tối hôm qua, "sáng nay" là hôm nay. */
const TIME_WORDS = /^(?:buổi\s+)?(?:sáng|trưa|chiều|tối|đêm|khuya)(?:\s+(qua|nay))?(?=\s|$)\s*/i;
/**
 * Câu gõ không dấu: buổi chỉ nhận khi có "qua"/"nay" đi kèm ("toi qua", "sang nay"), vì "sang", "toi" một mình là chữ
 * khác (sang, tôi). "toi qua nha ban" (tôi qua nhà bạn) không phải tối qua.
 */
const PLAIN_TIME_WORDS = /^(?:buoi\s+)?(?:sang|trua|chieu|toi|dem|khuya)\s+(qua|nay)(?!\s+(?:nha|cho|ben|do|day|kia|lay|choi|don|tham)(?:\s|$))(?=\s|$)\s*/i;
/** "hôm qua", "hôm nay", "hôm kia" nằm giữa phần ("phở hôm qua 45"). */
const DAY_INSIDE = /(?:^|\s)(?:hôm|hom)\s+(qua|nay|kia|kìa)(?=\s|$)/i;
const DAY_OFFSET: Record<string, number> = { qua: -1, nay: 0, kia: -2, kìa: -2 };

const WEEKDAY: Record<string, number> = { '2': 1, hai: 1, '3': 2, ba: 2, '4': 3, tu: 3, '5': 4, nam: 4, '6': 5, sau: 5, '7': 6, bay: 6 };
const LEAD_WEEKDAY = /^(?:(tuan truoc|tuan nay) )?(?:thu (2|3|4|5|6|7|hai|ba|tu|nam|sau|bay)|(chu nhat))(?: (tuan truoc|tuan nay))?(?= |$)/;
/** "3/12", "ngày 3/12", "ngày 3 tháng 12". */
const LEAD_DAY_MONTH = /^(?:ngay )?(\d{1,2})\/(\d{1,2})(?= |$)|^ngay (\d{1,2}) thang (\d{1,2})(?= |$)/;
/** "ngày 20", "ngày 3 tháng trước", "ngày 1 tháng này". */
const LEAD_DAY = /^ngay (\d{1,2})(?: thang (truoc|nay))?(?= |$)/;

interface Lead {
  rest: string;
  dayOffset: number | null;
  /** Ngày nói ra rơi vào tương lai ("thứ 6 tuần này" khi mới thứ Tư), hay chỉ nói một khoảng ("tuần trước"): nên kiểm lại. */
  unsureDate?: boolean;
  /** Ngày đọc từ chữ chỉ một khoảng: tuần ("tuần trước", "cuối tuần"), tháng ("đầu tháng"), "hôm trước". */
  span?: 'tuan' | 'thang' | 'hom';
}

/** "tuần trước", "tháng trước nữa", "đầu tháng", "cuối tuần này", "giữa tháng trước", "hôm trước" (chữ đã bỏ dấu). */
const LEAD_SPAN = /^(?:(dau|cuoi|giua) )?(tuan|thang)(?: (truoc nua|truoc|nay))?(?= |$)|^hom truoc(?: nua)?(?= |$)/;
/** Chữ có dấu đúng của các chữ trong LEAD_SPAN: câu gõ có dấu thì "tuấn", "thắng", "dầu" không phải chữ chỉ thời gian. */
const SPAN_MARKED: Record<string, string> = {
  dau: 'đầu', cuoi: 'cuối', giua: 'giữa', tuan: 'tuần', thang: 'tháng', truoc: 'trước', nua: 'nữa', nay: 'này', hom: 'hôm',
};

/**
 * Ngày của chữ chỉ một khoảng ở đầu vế. Không có ngày cụ thể nên lấy một ngày theo quy ước và luôn gắn chưa chắc (người dùng
 * thấy viền cam và sửa ngày nếu cần), thay vì lặng lẽ ghi hôm nay:
 * - "tuần trước" là cùng thứ tuần trước (lùi 7 ngày), "tuần trước nữa" lùi 14 ngày; "tuần này", "tháng này" là hôm nay;
 * - "tháng trước" là cùng ngày tháng trước (tháng ngắn hơn thì ngày cuối tháng);
 * - "đầu tuần" là thứ Hai, "đầu tháng" là mùng 1, "giữa tháng" là ngày 15, "giữa tuần" là thứ Tư;
 * - "cuối tuần" là thứ Bảy hay Chủ nhật gần nhất đã qua (hôm nay nếu là cuối tuần); "cuối tuần trước" là Chủ nhật tuần trước;
 * - "cuối tháng trước" là ngày cuối tháng trước; "cuối tháng" là hôm nay từ ngày 21, trước đó là ngày cuối tháng trước;
 * - "hôm trước" là một ngày đã qua không rõ: dùng hôm nay.
 * Ngày rơi vào tương lai ("giữa tháng này" khi mới mùng 5) thì dùng hôm nay.
 */
function spanDate(m: RegExpExecArray, today: string): { date: string; span: 'tuan' | 'thang' | 'hom' } {
  if (m[2] === undefined) return { date: today, span: 'hom' };
  const [pos, unit, which] = [m[1], m[2], m[3]];
  const back = which === 'truoc nua' ? 2 : which === 'truoc' ? 1 : 0;
  let date: string;
  if (unit === 'tuan') {
    const monday = addDays(weekStart(today), -7 * back);
    const wd = weekday(today);
    if (pos === 'dau') date = monday;
    else if (pos === 'giua') date = addDays(monday, 2);
    else if (pos === 'cuoi') date = back > 0 ? addDays(monday, 6) : wd === 6 || wd === 0 ? today : which === 'nay' ? today : addDays(monday, -1);
    else date = addDays(today, -7 * back);
  } else {
    const ym = addMonths(monthOf(today), -back);
    if (pos === 'dau') date = dateInMonth(ym, 1);
    else if (pos === 'giua') date = dateInMonth(back === 0 && which !== 'nay' && dayOf(today) < 15 ? addMonths(ym, -1) : ym, 15);
    else if (pos === 'cuoi') {
      date = back > 0 ? dateInMonth(ym, 31) : which === 'nay' || dayOf(today) >= 21 ? today : dateInMonth(addMonths(ym, -1), 31);
    } else date = back > 0 ? dateInMonth(ym, dayOf(today)) : today;
  }
  return { date: date > today ? today : date, span: unit === 'tuan' ? 'tuan' : 'thang' };
}

/**
 * Ngày theo thứ và ngày viết số ở đầu phần: "thứ 7 tuần trước", "chủ nhật", "3/12", "ngày 2". Ngày không nói rõ tuần,
 * tháng hay năm thì lấy lần gần nhất đã qua (kể cả hôm nay), vì khoản ghi là khoản đã tiêu.
 * `plain`: cả câu gõ không dấu. Câu có dấu thì "thu 2 triệu" không phải "thứ 2"; câu không dấu thì "thu N" là thứ
 * trừ khi sau số là đơn vị tiền.
 */
function leadDate(rest: string, today: string, plain: boolean): Lead | null {
  const key = normalizeText(rest);
  const words = rest.split(/\s+/);
  const drop = (matched: string) => words.slice(matched.split(' ').length).join(' ');
  let m = LEAD_WEEKDAY.exec(key);
  if (m && m[2] !== undefined) {
    const at = key.split(' ').indexOf('thu');
    const raw = words[at]!.normalize('NFC').toLowerCase();
    if (raw !== 'thứ' && (!plain || unitWord(words[at + 2]) !== undefined)) m = null;
  }
  if (m) {
    // Thứ Hai = 1 … Chủ nhật = 7.
    const target = m[3] ? 7 : WEEKDAY[m[2]!]!;
    let off = target - (weekday(today) || 7);
    const which = m[1] ?? m[4];
    if (which === 'tuan truoc') off -= 7;
    else if (which !== 'tuan nay' && off > 0) off -= 7;
    // App không nhận ngày tương lai: "thứ 6 tuần này" khi mới thứ Tư thì dùng hôm nay và gắn chưa chắc.
    if (off > 0) return { rest: drop(m[0]), dayOffset: 0, unsureDate: true };
    return { rest: drop(m[0]), dayOffset: off };
  }
  m = LEAD_DAY_MONTH.exec(key);
  // "1/2 kg thịt bò": "d/m" theo sau là đơn vị đo hoặc từ đếm là phân số, không phải ngày.
  if (m && !m[0].startsWith('ngay') && countedAt(words, 1)) m = null;
  if (m) {
    const [day, month] = [Number(m[1] ?? m[3]), Number(m[2] ?? m[4])];
    if (month < 1 || month > 12) return null;
    let ym = `${today.slice(0, 4)}-${String(month).padStart(2, '0')}`;
    if (day < 1 || day > daysInMonth(ym)) return null;
    if (dateInMonth(ym, day) > today) ym = addMonths(ym, -12);
    return { rest: drop(m[0]), dayOffset: diffDays(dateInMonth(ym, day), today) };
  }
  m = LEAD_DAY.exec(key);
  if (m) {
    const day = Number(m[1]);
    if (day < 1 || day > 31) return null;
    // Lùi từng tháng tới tháng có ngày đó và không sau hôm nay ("ngày 31" vào 05/12 là 31/10).
    if (m[2]) {
      const ym = m[2] === 'truoc' ? addMonths(monthOf(today), -1) : monthOf(today);
      if (day > daysInMonth(ym)) return null;
      const off = diffDays(dateInMonth(ym, day), today);
      return off > 0 ? { rest: drop(m[0]), dayOffset: 0, unsureDate: true } : { rest: drop(m[0]), dayOffset: off };
    }
    let ym = monthOf(today);
    for (let k = 0; k < 12 && (day > daysInMonth(ym) || dateInMonth(ym, day) > today); k++) ym = addMonths(ym, -1);
    if (day > daysInMonth(ym) || dateInMonth(ym, day) > today) return null;
    return { rest: drop(m[0]), dayOffset: diffDays(dateInMonth(ym, day), today) };
  }
  m = LEAD_SPAN.exec(key);
  if (m && !plain && !m[0].split(' ').every((w, n) => words[n]!.normalize('NFC').toLowerCase() === SPAN_MARKED[w])) m = null;
  // "tuần", "tháng" phải có chữ đi kèm ("tuần trước", "đầu tháng"); "tháng 11", "tuần 2" không phải.
  if (m && m[2] !== undefined && m[1] === undefined && m[3] === undefined) m = null;
  if (m) {
    const { date, span } = spanDate(m, today);
    return { rest: drop(m[0]), dayOffset: diffDays(date, today), unsureDate: true, span };
  }
  return null;
}

/** Chữ dẫn trước ngày nằm giữa hoặc cuối vế: "hôm 25/11", "vào thứ 7", "tối chủ nhật". */
const DATE_INTRO = new Set(['hom', 'vao', 'hoi']);
const TIME_INTRO = new Set(['buoi', 'sang', 'trua', 'chieu', 'toi', 'dem', 'khuya']);

/**
 * Ngày nằm giữa hoặc cuối vế ("ăn lẩu 520k tối chủ nhật", "đóng tiền nước hôm 25/11 hết 102k", "trả góp ngày 20 2tr",
 * "mua giày tuần trước 900k", "đi chơi cuối tuần 1tr").
 * Chặt hơn ngày ở đầu vế vì giữa câu có nhiều chữ trông giống ngày:
 * - "thứ N" phải có buổi, "hôm" hoặc "vào" ngay trước, hoặc "tuần trước/tuần này" đi kèm ("con thứ 2" không phải ngày);
 * - "d/m" phải có "hôm", "vào", "hồi" hoặc "ngày" ngay trước ("giảm 1/2 giá" không phải ngày);
 * - "ngày N" không được theo sau bởi đơn vị tiền hay từ đếm, và không đứng sau một số ("2 ngày 1 đêm").
 * "chủ nhật" và "tuần trước thứ N" là ngày ở mọi chỗ.
 */
function insideDate(rest: string, today: string, plain: boolean): Lead | null {
  const words = rest.split(/\s+/);
  const keys = words.map((w) => normalizeText(w));
  for (let j = 1; j < words.length; j++) {
    const k = keys[j]!;
    if (!['thu', 'chu', 'tuan', 'ngay', 'dau', 'cuoi', 'giua', 'hom'].includes(k) && !/^\d{1,2}\/\d{1,2}$/.test(k)) continue;
    const lead = leadDate(words.slice(j).join(' '), today, plain);
    if (!lead) continue;
    const used = words.length - j - (lead.rest ? lead.rest.split(/\s+/).length : 0);
    let from = j;
    while (from > 0 && j - from < 2 && (DATE_INTRO.has(keys[from - 1]!) || TIME_INTRO.has(keys[from - 1]!))) from--;
    const intro = keys.slice(from, j);
    let ok: boolean;
    if (k === 'ngay') {
      const n = words[j + 1] ?? '';
      ok = !/^\d/.test(keys[j - 1]!) && (/\//.test(n) || used > 2 || (unitWord(words[j + 2]) === undefined && !countedAt(words, j + 2)));
    } else if (k === 'chu' || k === 'tuan') ok = true;
    // Giữa vế chỉ nhận khoảng theo tuần và "hôm trước": "tiền điện tháng trước", "tiền nhà đầu tháng" thường là tên
    // kỳ của hóa đơn, trả vào hôm nay.
    else if (k === 'dau' || k === 'cuoi' || k === 'giua') ok = lead.span === 'tuan';
    // "hai hôm trước" là số ngày lùi (DAYS_AGO), không phải "hôm trước".
    else if (k === 'hom') ok = lead.span === 'hom' && !/^(?:\d{1,2}|mot|hai|ba|bon|tu|nam|sau|bay|tam|chin|muoi)$/.test(keys[j - 1]!);
    else if (k === 'thu') ok = intro.length > 0 || used > 2;
    else ok = intro.some((w) => DATE_INTRO.has(w));
    if (!ok) continue;
    return { ...lead, rest: [...words.slice(0, from), ...(lead.rest ? [lead.rest] : [])].join(' ') };
  }
  return null;
}

/**
 * Bỏ chữ chỉ ngày/buổi khỏi phần; trả về độ lệch ngày nếu có. Có `today` thì đọc cả ngày theo thứ và ngày viết số,
 * cả khi đứng sau "sáng/trưa/chiều/tối" ("tối chủ nhật nhậu 300k"). `plain`: cả câu gõ không dấu (mặc định: xét phần này).
 */
export function stripLead(part: string, today?: string, plain?: boolean): Lead {
  let rest = part.trim();
  let dayOffset: number | null = null;
  let unsureDate = false;
  let dated = false;
  const isPlain = plain ?? !hasMarks(rest);
  for (let guard = 0; guard < 5; guard++) {
    const lead = today && !dated ? leadDate(rest, today, isPlain) : null;
    if (lead) {
      ({ rest, dayOffset } = lead);
      unsureDate = lead.unsureDate === true;
      dated = true;
      continue;
    }
    const day = DAY_WORDS.find(([re]) => re.test(rest));
    if (day) {
      dayOffset = day[1];
      unsureDate = false;
      rest = rest.replace(day[0], '').trim();
      continue;
    }
    const time = TIME_WORDS.exec(rest) ?? (isPlain ? PLAIN_TIME_WORDS.exec(rest) : null);
    if (time) {
      if (time[1]) [dayOffset, unsureDate] = [DAY_OFFSET[time[1].toLowerCase()]!, false];
      rest = rest.slice(time[0].length).trim();
      continue;
    }
    break;
  }
  const inner = today && dayOffset === null ? insideDate(rest, today, isPlain) : null;
  if (inner) ({ rest, dayOffset, unsureDate = false } = inner);
  const ago = DAYS_AGO.exec(rest);
  const n = ago ? daysAgo(ago[1]!) : null;
  if (ago && n !== null) {
    [dayOffset, unsureDate] = [n, false];
    rest = `${rest.slice(0, ago.index)} ${rest.slice(ago.index + ago[0].length)}`.replace(/\s+/g, ' ').trim();
    const again = TIME_WORDS.exec(rest);
    if (again && !again[1]) rest = rest.slice(again[0].length).trim();
  }
  const inside = DAY_INSIDE.exec(rest);
  if (inside) {
    [dayOffset, unsureDate] = [DAY_OFFSET[inside[1]!.toLowerCase()]!, false];
    rest = `${rest.slice(0, inside.index)} ${rest.slice(inside.index + inside[0].length)}`.replace(/\s+/g, ' ').trim();
  }
  return unsureDate ? { rest, dayOffset, unsureDate } : { rest, dayOffset };
}

/**
 * Hai khoản viết liền không có dấu ngắt ("ăn trưa 40 nghìn cà phê 25 nghìn", D-81): cắt ngay sau mỗi số tiền có đơn vị
 * khi phía sau còn chữ và một số tiền có đơn vị khác. Số trơn ("2 vé 180 nghìn") không phải chỗ cắt.
 */
function splitAtAmounts(part: Part): Part[] {
  const tokens = part.text.split(/\s+/).filter(Boolean);
  const hits = unitAmountsIn(tokens);
  if (hits.length === 0) return splitAtBareNumbers(part, tokens);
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

/**
 * Câu chỉ có số trơn và không có dấu ngắt: "phở 40 cf 20", "sáng phở 45 trưa cơm 40". Cắt sau mỗi số từ 10 trở lên có chữ
 * ở trước và chữ không phải đơn vị đếm ở sau, khi câu kết thúc bằng một số trơn. Kết quả là đoán nên gắn `guess`.
 */
const NO_CUT_AFTER = new Set(['moi', 'x', 'mua']);

function splitAtBareNumbers(part: Part, tokens: string[]): Part[] {
  const bare = (t: string | undefined) => t !== undefined && /^\d{1,4}$/.test(t);
  if (!bare(tokens[tokens.length - 1])) return [part];
  const cuts: number[] = [];
  for (let i = 1; i < tokens.length - 2; i++) {
    if (!bare(tokens[i]) || Number(tokens[i]) < 10) continue;
    const prev = normalizeText(tokens[i - 1]!);
    const next = normalizeText(tokens[i + 1]!);
    // "mua 10 trứng 35": số ngay sau "mua" là số lượng; "30 x 3" là phép nhân.
    if (/^\p{L}+$/u.test(prev) && !NO_CUT_AFTER.has(prev) && /^\p{L}+$/u.test(next) && next !== 'x' && !countedAt(tokens, i + 1)) cuts.push(i + 1);
  }
  if (cuts.length === 0) return [part];
  const out: Part[] = [];
  let from = 0;
  for (const end of cuts) {
    out.push({ text: tokens.slice(from, end).join(' '), joinNext: null, guess: true });
    from = end;
  }
  out.push({ text: tokens.slice(from).join(' '), joinNext: part.joinNext, guess: true });
  return out;
}

export function parseSentence(text: string, categories: Category[], history: History, today: string): SentenceResult {
  const items: SentenceItem[] = [];
  const skipped: string[] = [];
  let offset = 0;
  let offsetUnsure = false; // ngày đang áp là ngày tương lai đã đổi về hôm nay
  let carry = '';
  const plain = !hasMarks(text);
  const parts = splitSentence(text).flatMap(splitAtAmounts);
  for (const [n, part] of parts.entries()) {
    const { rest, dayOffset, unsureDate } = stripLead(part.text, today, plain);
    if (dayOffset !== null) [offset, offsetUnsure] = [dayOffset, unsureDate === true];
    const line = carry ? `${carry} ${rest}`.trim() : rest;
    carry = '';
    const parsed = line ? parseLine(line, categories, history) : null;
    if (parsed) {
      items.push({ ...parsed, date: addDays(today, offset), ...(part.guess || parsed.unsure || offsetUnsure ? { unsure: true } : {}) });
      continue;
    }
    if (!normalizeText(line)) continue;
    if (part.joinNext) carry = `${line} ${part.joinNext}`;
    // "mua 5 cái bánh bao, mỗi cái 12k": vế "mỗi …" ngay sau là đơn giá của vế không có số tiền này.
    else if (/^m[ỗo]i\s/i.test(parts[n + 1]?.text ?? '')) carry = line;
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
