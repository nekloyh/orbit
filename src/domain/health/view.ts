/**
 * Tracker Sức khỏe (D-120): các phép tính nhỏ cho giao diện (chữ hiện ra, ước lượng thời gian, cân nặng gõ tay, hình của bài).
 * Thuần, không React, không DOM; màn hình chỉ ghép kết quả.
 */
import { WEEKDAYS_VI, addDays, diffDays, formatDM, formatDMShort, formatDMY, toISODate, weekStart, weekday } from '../dates';
import { catalogEntry } from './catalog';
import { formatLoad, logGoal, nextSession, type HistoryScope } from './engine';
import type { SessionStats } from './progress';
import { KG_MAX, KG_MIN, WAIST_CM_MAX, WAIST_CM_MIN } from './storeCore';
import {
  REGIONS,
  RULES,
  type BodyMetric,
  type Exercise,
  type MachineSetup,
  type NextSession,
  type PainAlert,
  type Plan,
  type PlanDay,
  type Readiness,
  type Reason,
  type Region,
  type Session,
  type Target,
} from './types';

/** Thời gian ước cho một hiệp, chưa kể nghỉ (giây). Chỉ để nói "khoảng 45 phút", không cần đúng từng phút. */
export const SET_SECONDS = 40;

/** Phút ước của cả buổi: Σ hiệp × (40 giây + nghỉ), làm tròn tới 5 phút, ít nhất 5 phút khi có bài. */
export function estimateMinutes(targets: readonly Pick<Target, 'sets' | 'restSec'>[]): number {
  const sec = targets.reduce((s, t) => s + Math.max(0, t.sets) * (SET_SECONDS + Math.max(0, t.restSec)), 0);
  if (sec <= 0) return 0;
  return Math.max(5, Math.round(sec / 300) * 5);
}

/** "5 bài · khoảng 45 phút". */
export function sessionSummary(targets: readonly Pick<Target, 'sets' | 'restSec'>[]): string {
  if (targets.length === 0) return 'Không còn bài nào hôm nay';
  return `${targets.length} bài · khoảng ${estimateMinutes(targets)} phút`;
}

/** Các vùng đau theo thứ tự cố định của REGIONS: "gối, vai" đọc giống nhau dù chọn theo thứ tự nào. */
export function regionList(regions: readonly Region[]): string {
  return REGIONS.filter((r) => regions.includes(r)).join(', ');
}

/** Chữ trên chip "Đau…": chưa chọn vùng thì "Đau…", đã chọn thì "Đau gối, vai". */
export function painChipLabel(r: Readiness): string {
  return r.kind === 'đau' && r.regions.length > 0 ? `Đau ${regionList(r.regions)}` : 'Đau…';
}

/** "Còn 2 buổi là hết chu kỳ" khi còn từ 1 đến 2 buổi (kể cả buổi hôm nay); còn nhiều hơn thì không nói. */
export function cycleEndLine(index: number, total: number): string | null {
  const left = total - index;
  return left >= 1 && left <= 2 ? `Còn ${left} buổi là hết chu kỳ` : null;
}

/**
 * Số cân gõ tay: nhận dấu phẩy hoặc dấu chấm thập phân ("72,5", "72.5"), bỏ khoảng trắng hai đầu. Không phải số thì null.
 * Không nhận dấu tách nghìn: cân nặng không bao giờ tới 1.000.
 */
export function parseKg(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Lỗi của ô cân nặng, hoặc null khi dùng được. */
export function kgError(text: string): string | null {
  if (!text.trim()) return 'Nhập cân nặng.';
  const n = parseKg(text);
  if (n === null) return 'Chỉ gõ số, ví dụ 72,5.';
  if (n < KG_MIN || n > KG_MAX) return `Cân nặng từ ${KG_MIN} đến ${KG_MAX} kg.`;
  return null;
}

/** Lỗi của ô vòng eo (không bắt buộc: để trống thì không lỗi), hoặc null khi dùng được. */
export function waistError(text: string): string | null {
  if (!text.trim()) return null;
  const n = parseKg(text);
  if (n === null) return 'Chỉ gõ số, ví dụ 84.';
  if (n < WAIST_CM_MIN || n > WAIST_CM_MAX) return `Vòng eo từ ${WAIST_CM_MIN} đến ${WAIST_CM_MAX} cm.`;
  return null;
}

/** "72,4 kg", có vòng eo thì "72,4 kg · 84 cm". */
export function formatMetric(m: Pick<BodyMetric, 'kg' | 'waistCm'>): string {
  return m.waistCm === undefined ? formatKg(m.kg) : `${formatKg(m.kg)} · ${formatCm(m.waistCm)}`;
}

/** "84 cm", "83,5 cm": đúng số đã lưu (hai chữ số lẻ như cân nặng). */
export function formatCm(cm: number): string {
  return `${String(Math.round(cm * 100) / 100).replace('.', ',')} cm`;
}

/** "72,5 kg". */
export function formatKg(kg: number): string {
  return `${String(Math.round(kg * 100) / 100).replace('.', ',')} kg`;
}

/** Số chỉnh máy đã nhớ của một bài, theo thứ tự chỗ chỉnh trong lịch: "ghế 5, tựa lưng 3". Chưa có số nào thì null. */
export function setupText(exercise: Pick<Exercise, 'id' | 'setup'>, setups: readonly MachineSetup[]): string | null {
  const values = setups.find((s) => s.exercise === exercise.id)?.values;
  if (!values) return null;
  const parts = exercise.setup.filter((name) => values[name]).map((name) => `${name} ${values[name]}`);
  return parts.length ? parts.join(', ') : null;
}

/** Bài theo id trong lịch; bài lạ (không xảy ra với lịch đã qua bộ đọc) thì một bài tối thiểu mang tên là id. */
export function exerciseIn(plan: Plan, id: string): Exercise {
  return plan.exercises.find((e) => e.id === id) ?? { id, name: id, equipment: 'máy', unit: 'kg', step: 0, setup: [], regions: [], cues: [], alternatives: [] };
}

/**
 * SVG để vẽ hình của bài, hoặc null. Hình trong kho theo `image.id`; SVG riêng của lịch (đã qua bộ lọc lúc nhập);
 * bài không ghi hình mà mã bài trùng một bài trong kho thì lấy hình kho. "same" chưa được thay (lịch cũ đã mất) thì không có hình.
 */
export function exerciseSvg(exercise: Pick<Exercise, 'id' | 'image'>): string | null {
  const img = exercise.image;
  if (img?.kind === 'svg') return img.svg;
  if (img?.kind === 'catalog') return catalogEntry(img.id)?.svg ?? null;
  if (!img) return catalogEntry(exercise.id)?.svg ?? null;
  return null;
}

/** Tên buổi tới chừng này ký tự thì hiện nguyên bằng số chính 64 ở khối đầu của Hôm nay. */
export const BIG_DAY_NAME_CHARS = 12;

/** Một thứ trong tuần đứng đầu tên buổi: "Thứ Hai", "thứ 2", "Chủ nhật", "T2", "CN". */
const WEEKDAY_HEAD = String.raw`(?:thứ\s+(?:hai|ba|tư|năm|sáu|bảy)|thứ\s*[2-7]|chủ\s+nhật|t[2-7]|cn)`;
const WEEKDAY_ONLY = new RegExp(`^${WEEKDAY_HEAD}$`, 'iu');
const WEEKDAY_PREFIX = new RegExp(`^${WEEKDAY_HEAD}(?=$|[\\s:,.–—-])\\s*[:,.–—-]?\\s*`, 'iu');
/** Chỗ tách phần đầu của tên buổi: dấu hai chấm, hay gạch có khoảng trắng hai bên ("Đẩy – ngực, vai"). */
const HEAD_SPLIT = /\s*:\s*|\s+[–—-]\s+/u;

const chars = (s: string): number => [...s.normalize('NFC')].length;

export interface DayHero {
  /** Chữ lớn (cỡ 64): tên ngắn, phần đầu ngắn của tên, hay "Buổi B". */
  big: string;
  /** Dòng dưới chữ lớn (kiểu dòng phụ, trước "6 bài · khoảng 35 phút"), null khi tên ngắn hiện nguyên. */
  line: string | null;
}

/**
 * Tên buổi trên khối đầu của Hôm nay, không thêm cỡ chữ mới (thang 6 cỡ, src/ui/typeScale.test.ts):
 * - Tên tới 12 ký tự hiện nguyên: "Buổi B", "Thân trên A".
 * - Tên mở đầu bằng một thứ ("Thứ Năm: thân dưới") thì bỏ thứ đó trước (tiến độ đếm theo số buổi nên buổi có thể rơi vào thứ
 *   khác, như `dayTitle`); phần còn lại tới 12 ký tự thì thành chữ lớn ("Thân dưới").
 * - Có phần đầu ngắn trước ":" hay " – " (tới 12 ký tự, không phải một thứ): phần đầu là chữ lớn, phần sau là dòng dưới, giữ
 *   nguyên chữ ("Thân trên: ngực, lưng" → "Thân trên" / "ngực, lưng").
 * - Không thì chữ lớn là "Buổi" và chữ cái theo vị trí buổi trong lịch (`position` đếm từ 0: A, B, C…, như mẫu lịch và tên
 *   buổi Claude hay đặt; không dùng số để khỏi lẫn với "buổi 7/18" ngay trên), dòng dưới là cả tên, viết hoa chữ đầu
 *   ("Thứ Hai: ngực, vai giữa, tay sau" → "Buổi A" / "Ngực, vai giữa, tay sau").
 * Tiêu đề cho trình đọc màn hình vẫn là tên đầy đủ (HomNayScreen).
 */
export function dayHero(name: string, position: number): DayHero {
  // NFC: tên dán từ nơi khác có thể ở dạng tách dấu, khi đó "Thứ Hai" không khớp mẫu thứ.
  const full = name.normalize('NFC').trim();
  if (chars(full) <= BIG_DAY_NAME_CHARS) return { big: full, line: null };
  const rest = full.replace(WEEKDAY_PREFIX, '').trim() || full;
  if (chars(rest) <= BIG_DAY_NAME_CHARS) return { big: upperFirst(rest), line: null };
  const m = HEAD_SPLIT.exec(rest);
  if (m && m.index > 0) {
    const head = rest.slice(0, m.index).trim();
    const tail = rest.slice(m.index + m[0].length).trim();
    if (tail && chars(head) <= BIG_DAY_NAME_CHARS && !WEEKDAY_ONLY.test(head)) return { big: head, line: tail };
  }
  const n = Number.isInteger(position) && position >= 0 ? position : 0;
  const label = n < 26 ? String.fromCharCode(65 + n) : String(n + 1);
  return { big: `Buổi ${label}`, line: upperFirst(rest) };
}

/**
 * Dòng tên buổi và số buổi ở bảng Nhật ký buổi, không lặp chữ "buổi": tên dài rút như chữ lớn của Hôm nay (`dayHero`); tên mở đầu
 * bằng "Buổi" thì chỉ thêm số ("Buổi A · 4/18"), tên khác thì thêm "buổi" ("Thân trên · buổi 4/18"). `n` đếm từ 1.
 */
export function sessionDayLine(name: string, position: number, n: number, total: number): string {
  const big = dayHero(name, position).big;
  if (!big) return `Buổi ${n}/${total}`;
  return /^buổi(?=\s|$)/iu.test(big) ? `${big} · ${n}/${total}` : `${big} · buổi ${n}/${total}`;
}

/** Chữ cái đầu của tên bài, viết hoa, cho ô hình khi bài không có hình. */
export function initialOf(name: string): string {
  const first = [...name.trim()][0];
  return first ? first.toLocaleUpperCase('vi') : '?';
}

/**
 * "Hôm nay", "Hôm qua", "Thứ Hai, 30/11" (thêm năm nếu khác năm): ngày của một lần cân. Nằm ở đây chứ không ở dates.ts vì
 * chỉ Sức khỏe dùng: dates.ts thuộc gói chính, hàm nào ở đó có nơi dùng là vào gói chính.
 */
export function formatDayLabel(date: string, today: string): string {
  const diff = diffDays(today, date);
  if (diff === 0) return 'Hôm nay';
  if (diff === 1) return 'Hôm qua';
  const dm = date.slice(0, 4) === today.slice(0, 4) ? formatDM(date) : formatDMY(date);
  return `${WEEKDAYS_VI[weekday(date)]}, ${dm}`;
}

// ───────────────────────── Hôm nay: ngày tập, ngày nghỉ, đã xong (v0.17.2) ─────────────────────────

const upperFirst = (s: string): string => (s ? s[0].toLocaleUpperCase('vi') + s.slice(1) : s);

/** "thứ Năm", "Chủ nhật": tên thứ đứng giữa câu. */
function weekdayInline(date: string): string {
  const name = WEEKDAYS_VI[weekday(date)];
  return name.startsWith('Thứ') ? name.replace('Thứ', 'thứ') : name;
}

/** "thứ Năm 24/12", "Chủ nhật 27/12" (khác năm với `today` thì thêm năm), "hôm nay": ngày của buổi tới. */
export function dayDate(date: string, today: string): string {
  if (date === today) return 'hôm nay';
  return `${weekdayInline(date)} ${formatDMShort(date, today)}`;
}

/** 1 = thứ Hai … 7 = Chủ nhật, như `schedule.weekdays`. */
export function isoWeekday(date: string): number {
  return weekday(date) || 7;
}

/** Các thứ tập hợp lệ của lịch (1 … 7). Rỗng: lịch không ghi thứ, ngày nào cũng có thể tập. */
export function trainingWeekdays(plan: Pick<Plan, 'schedule'>): Set<number> {
  return new Set((plan.schedule.weekdays ?? []).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7));
}

/** Thứ tập đầu tiên sau `date` (không kể `date`), có thể sang tuần sau. Lịch không ghi thứ thì null. */
export function nextTrainingDate(plan: Pick<Plan, 'schedule'>, date: string): string | null {
  const days = trainingWeekdays(plan);
  if (days.size === 0) return null;
  for (let i = 1; i <= 7; i++) {
    const d = addDays(date, i);
    if (days.has(isoWeekday(d))) return d;
  }
  return null;
}

/** Buổi theo thứ tự trong chu kỳ: `days[index % số buổi]`. */
export function planDayAt(plan: Pick<Plan, 'days'>, index: number): PlanDay | undefined {
  const n = plan.days.length;
  return n ? plan.days[((index % n) + n) % n] : undefined;
}

export type TodayKind = 'start' | 'done' | 'rest';

export interface TodayState {
  /** `start`: hôm nay tập (hoặc đang tập dở). `done`: đã lưu xong một buổi hôm nay. `rest`: hôm nay không phải thứ tập. */
  kind: TodayKind;
  /**
   * Ngày của buổi tới. `start`: hôm nay. `rest`: thứ tập đầu tiên sau hôm nay. `done`: hôm nay nếu hôm nay là thứ tập mà chưa có
   * buổi nào tính cho hôm nay (`trainedDates`: buổi vừa xong là buổi hôm qua lưu sau nửa đêm), không thì thứ tập đầu tiên sau hôm
   * nay. Tiến độ đếm theo số buổi nên chỉ cần thứ tập kế tiếp, không cần biết buổi trước tập vào thứ nào. Lịch không ghi thứ
   * (`done`): null.
   */
  nextDate: string | null;
  /** Buổi đã xong hôm nay (buổi xong sau cùng nếu có nhiều), khi `done`. */
  session: Session | null;
}

const finishedAt = (s: Session): number => (typeof s.finishedAt === 'number' && Number.isFinite(s.finishedAt) ? s.finishedAt : Number.isFinite(s.startedAt) ? s.startedAt : -Infinity);

/**
 * Ngày đã tập: ngày của mỗi buổi đã xong (`date`, ngày bắt đầu buổi), kể cả buổi lưu sau nửa đêm. Dải 7 ngày và buổi tới của
 * Hôm nay cùng dùng luật này, nên buổi thứ Hai lưu lúc 00:40 thứ Ba là buổi thứ Hai ở cả hai nơi: thứ Ba (nếu là thứ tập) vẫn còn
 * buổi của nó, không bị giấu sau "Tập sớm" trong khi dải vẫn ghi thứ Ba chưa tập.
 */
export function trainedDates(sessions: readonly Session[]): Set<string> {
  return new Set(sessions.filter((s) => s.status === 'xong').map((s) => s.date));
}

/**
 * Trạng thái của màn Hôm nay từ lịch, các buổi của lịch đang dùng (kể cả buổi đang tập) và hôm nay. Buổi đang tập dở thì luôn
 * `start` (để Tiếp tục buổi); đã lưu xong một buổi hôm nay (kể cả buổi lưu sau nửa đêm, D-123) thì `done`; hôm nay không thuộc
 * `schedule.weekdays` thì `rest`; còn lại `start`. Lịch không ghi thứ thì không bao giờ `rest`. "Tập sớm" là lựa chọn của màn
 * hình, không nằm ở đây.
 */
export function todayState(plan: Pick<Plan, 'schedule'>, sessions: readonly Session[], today: string): TodayState {
  if (sessions.some((s) => s.status === 'đang tập')) return { kind: 'start', nextDate: today, session: null };
  // Buổi bắt đầu trước nửa đêm và lưu sau nửa đêm mang ngày hôm qua, nhưng là buổi vừa tập: ngày lưu (giờ máy) cũng làm hôm nay
  // thành Đã xong, để không mời tập tiếp ngay sau buổi vừa lưu. Buổi đó vẫn tính cho ngày của nó (`trainedDates`), nên hôm nay là
  // thứ tập thì buổi tới là hôm nay.
  const doneToday = (s: Session) => s.date === today || (typeof s.finishedAt === 'number' && Number.isFinite(s.finishedAt) && toISODate(new Date(s.finishedAt)) === today);
  const done = sessions.filter((s) => s.status === 'xong' && doneToday(s)).reduce<Session | null>((m, s) => (m === null || finishedAt(s) >= finishedAt(m) ? s : m), null);
  if (done) {
    const due = trainingWeekdays(plan).has(isoWeekday(today)) && !trainedDates(sessions).has(today);
    return { kind: 'done', nextDate: due ? today : nextTrainingDate(plan, today), session: done };
  }
  const days = trainingWeekdays(plan);
  if (days.size > 0 && !days.has(isoWeekday(today))) return { kind: 'rest', nextDate: nextTrainingDate(plan, today), session: null };
  return { kind: 'start', nextDate: today, session: null };
}

/**
 * "Thứ Năm: thân trên": thứ của ngày tập rồi tên buổi viết thường chữ đầu (trừ tên viết tắt như "PPL"). Tên buổi đã mở đầu bằng một
 * thứ ("Thứ Hai: ngực, vai") thì bỏ thứ đó, vì tiến độ đếm theo số buổi nên buổi ấy có thể rơi vào thứ khác.
 */
export function dayTitle(date: string, dayName: string): string {
  const head = WEEKDAYS_VI[weekday(date)];
  const rest = dayName.normalize('NFC').trim().replace(WEEKDAY_PREFIX, '').trim();
  if (!rest) return head;
  const lower = rest.length > 1 && rest[1] === rest[1].toLocaleUpperCase('vi') && rest[1] !== rest[1].toLocaleLowerCase('vi') ? rest : rest[0].toLocaleLowerCase('vi') + rest.slice(1);
  return `${head}: ${lower}`;
}

/**
 * Lời lưu ý của Claude trên Hôm nay (v0.17.4): ghi chú của lịch đang dùng (đã gồm lời lưu ý Claude viết quanh khối lịch, plan.ts
 * `withLead`), chỉ trong buổi đầu của chu kỳ, tức là khi lịch chưa có buổi nào xong (buổi đang tập dở vẫn tính là buổi đầu). Tập
 * xong một buổi thì ẩn. Lịch không có ghi chú: null. `sessions` là các buổi của lịch đang dùng.
 */
export function cycleNote(plan: Pick<Plan, 'notes'>, sessions: readonly Pick<Session, 'status'>[]): string | null {
  const notes = typeof plan.notes === 'string' ? plan.notes.replace(/\s+/g, ' ').trim() : '';
  if (!notes || sessions.some((s) => s.status === 'xong')) return null;
  return notes;
}

/**
 * "Thứ Ba: thân dưới · 4 bài · 41 phút · 2 kỷ lục" (không có số phút thì bỏ đoạn phút; `records` là số kỷ lục của buổi,
 * records.ts `sessionRecords(...).length`, 0 thì không nói).
 */
export function doneSummary(title: string, stats: Pick<SessionStats, 'exercises' | 'minutes'>, records = 0): string {
  const rec = Number.isInteger(records) && records > 0 ? `${records} kỷ lục` : null;
  return [title, `${stats.exercises} bài`, stats.minutes !== null ? `${stats.minutes} phút` : null, rec].filter(Boolean).join(' · ');
}

export type StripMark = 'done' | 'next' | 'planned' | 'off';

export interface StripDay {
  date: string;
  /** "T2" … "T7", "CN". */
  label: string;
  /** `done`: đã tập · `next`: ngày của buổi tới · `planned`: thứ tập khác · `off`: không phải ngày tập. */
  mark: StripMark;
  today: boolean;
  /** Một câu cho trình đọc màn hình: "thứ Ba, đã tập, hôm nay". */
  a11y: string;
}

const STRIP_TEXT: Record<StripMark, string> = { done: 'đã tập', next: 'buổi tới', planned: 'ngày tập', off: 'nghỉ' };

/**
 * Dải 7 ngày của tuần này (thứ Hai đến Chủ nhật). Đã tập: có buổi đã xong tính cho ngày đó (`trainedDates`, buổi của mọi lịch).
 * Buổi tới: `nextDate`. Thứ tập khác của lịch: vòng xám. Còn lại: chấm nhỏ.
 */
export function weekStrip(plan: Pick<Plan, 'schedule'>, history: readonly Session[], today: string, nextDate: string | null): StripDay[] {
  const trained = trainedDates(history);
  const days = trainingWeekdays(plan);
  const monday = weekStart(today);
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    const wd = isoWeekday(date);
    const mark: StripMark = trained.has(date) ? 'done' : date === nextDate ? 'next' : days.has(wd) ? 'planned' : 'off';
    const isToday = date === today;
    return { date, label: wd === 7 ? 'CN' : `T${wd + 1}`, mark, today: isToday, a11y: `${weekdayInline(date)}, ${STRIP_TEXT[mark]}${isToday ? ', hôm nay' : ''}` };
  });
}

export interface Raised {
  exercise: string;
  /** "Đạp đùi máy lên nấc 6". */
  text: string;
}

const goalKey = (g: { reps?: [number, number]; sec?: number }): string => (g.reps ? `r${g.reps[0]}-${g.reps[1]}` : `s${g.sec ?? 0}`);

/** Khóa của một bài ở một khoảng lần (hay số giây): "da-dui|r10-12", "plank|s40". Hai dòng cùng bài, cùng khoảng lần chung một khóa. */
export function targetKey(t: { exercise: string; reps?: [number, number]; sec?: number }): string {
  return `${t.exercise}|${goalKey(t)}`;
}

/**
 * Đề bài lần tập tới của từng bài (theo `targetKey`), từ lịch sử đưa vào. Lần tập tới có thể ở vài buổi sau (lịch A/B/C): đi tiếp
 * các buổi bằng buổi giả không có bài nào (không đổi lịch sử của bài nào, chỉ đẩy thứ tự buổi), tối đa một vòng các buổi của lịch,
 * ngày giả là hôm nay để không thành nghỉ dài. Sẵn sàng giả định là Khỏe. Mỗi khóa lấy đề bài gặp đầu tiên, theo thứ tự gặp.
 * `want`: chỉ cần những khóa này (đủ thì dừng sớm).
 */
export function upcomingTargets(plan: Plan, history: readonly Session[], today: string, scope?: HistoryScope, want?: ReadonlySet<string>): Map<string, Target> {
  const found = new Map<string, Target>();
  const planId = scope?.planId ?? '~gia';
  let sim: Session[] = [...history];
  for (let k = 0; k < Math.max(1, plan.days.length); k++) {
    if (want && [...want].every((key) => found.has(key))) break;
    const n = nextSession(plan, sim, { kind: 'khỏe' }, today, scope);
    if (n.finished) break;
    for (const t of n.targets) {
      const key = targetKey(t);
      if ((!want || want.has(key)) && !found.has(key)) found.set(key, t);
    }
    sim = [...sim, { id: `~gia-${k}`, planId, index: n.index, date: today, readiness: { kind: 'khỏe' }, exercises: [], status: 'xong', startedAt: Number.MAX_SAFE_INTEGER - 100 + k }];
  }
  return found;
}

/**
 * Bài nào của buổi `session` (đã xong, có trong `history`) sẽ lên mức ở lần tập tới của chính bài đó, cùng khoảng lần: đề bài lần
 * đó (`upcomingTargets`) có lý do TĂNG. Theo thứ tự trong buổi; mỗi bài (cùng khoảng lần) một lần.
 */
export function raisedNext(plan: Plan, history: readonly Session[], session: Session, today: string, scope?: HistoryScope): Raised[] {
  const want = new Map<string, number>();
  session.exercises.forEach((log, i) => {
    if (log.skipped || !log.sets.some((s) => s.done)) return;
    const g = logGoal(plan, session, i);
    const key = g ? targetKey({ exercise: log.exercise, ...g }) : null;
    if (key && !want.has(key)) want.set(key, i);
  });
  const found = upcomingTargets(plan, history, today, scope, new Set(want.keys()));
  return [...want.entries()]
    .sort((a, b) => a[1] - b[1])
    .flatMap(([key]) => {
      const t = found.get(key);
      if (!t || t.load === null || !t.reasons.some((r) => r.kind === 'tăng')) return [];
      return [{ exercise: t.exercise, text: `${exerciseIn(plan, t.exercise).name} lên ${formatLoad(t.load, t.unit)}` }];
    });
}

/** Một thay đổi của buổi sau do bản sửa một buổi đã lưu gây ra (khối "Buổi sau đổi theo bản sửa"). */
export interface EditEffect {
  exercise: string;
  name: string;
  /** Cả dòng, mở đầu bằng tên bài: "Đá đùi máy lên 35 kg", "Đá đùi máy giữ 30 kg", "Hít đất: thử bài khó hơn". */
  text: string;
  /**
   * Lý do, dùng đúng chữ của luật ở đề bài sau bản sửa: "Tăng 5 kg: buổi trước đủ 3 × 15". Đề bài sau bản sửa không có lý do
   * thì nói lý do đã mất của đề bài trước bản sửa ('Không còn "Tăng 5 kg: buổi trước đủ 3 × 12"'); cả hai không có (chỉ mức làm
   * việc đổi theo số đã sửa) thì "Theo số đã sửa".
   */
  why: string;
  /** Mũi tên: lên, xuống, hay giữ mức (bản sửa bỏ một lần tăng). */
  dir: 'lên' | 'xuống' | 'giữ';
}

/** Lý do đổi mức (hay đổi bài khó hơn) của một đề bài; lý do chung của buổi (mệt, tuần nhẹ) và lý do đổi bài không tính. */
const LOAD_KINDS: readonly Reason['kind'][] = ['tăng', 'giảm', 'bước lớn', 'nghỉ dài', 'mức cũ', 'biến thể'];
const loadReason = (t: Target): Reason | undefined => t.reasons.find((r) => LOAD_KINDS.includes(r.kind));
const hasKind = (t: Target, kind: Reason['kind']): boolean => t.reasons.some((r) => r.kind === kind);

/**
 * Buổi sau đổi gì khi buổi đã lưu `before` được sửa thành `after` (D-120: đổi mức thì phải nói vì sao). So đề bài lần tập tới của
 * mọi bài (`upcomingTargets`, sẵn sàng Khỏe, ngày `today`) giữa lịch sử có bản cũ và lịch sử có bản sửa, mỗi bài (cùng khoảng
 * lần) đổi mức thì một dòng, theo thứ tự lần tập tới. `history`: các buổi đã xong (có hay không có `before` đều được, bản cùng id
 * bị thay). Không đổi gì: mảng rỗng ("Buổi sau không đổi").
 */
export function editEffects(plan: Plan, history: readonly Session[], before: Session, after: Session, today: string, scope?: HistoryScope): EditEffect[] {
  const rest = history.filter((s) => s.id !== before.id && s.id !== after.id);
  const old = upcomingTargets(plan, [...rest, before], today, scope);
  const now = upcomingTargets(plan, [...rest, after], today, scope);
  const out: EditEffect[] = [];
  for (const [key, a] of now) {
    const b = old.get(key);
    if (!b) continue;
    const name = exerciseIn(plan, a.exercise).name;
    const aWhy = loadReason(a);
    const bWhy = loadReason(b);
    const why = aWhy ? aWhy.text : bWhy ? `Không còn "${bWhy.text}"` : 'Theo số đã sửa';
    if (a.unit === 'thân' || (a.load === null && b.load === null)) {
      // Bài không có mức: chỉ có gợi ý thử bài khó hơn là đổi được.
      const up = hasKind(a, 'biến thể');
      if (up === hasKind(b, 'biến thể')) continue;
      out.push({ exercise: a.exercise, name, text: up ? `${name}: thử bài khó hơn` : `${name}: chưa thử bài khó hơn`, why, dir: up ? 'lên' : 'giữ' });
      continue;
    }
    const same = a.load !== null && b.load !== null ? Math.abs(a.load - b.load) < 1e-9 : a.load === b.load;
    if (same) continue;
    if (a.load === null) {
      out.push({ exercise: a.exercise, name, text: `${name}: chưa có mức`, why, dir: 'giữ' });
      continue;
    }
    // Lên, xuống theo luật của đề bài sau bản sửa. Không luật nào đổi mức mà đề bài trước bản sửa có (bản sửa bỏ một lần tăng
    // hay giảm, hoặc luật giữ mức vì bước lớn): giữ mức làm việc. Cả hai không có lý do: mức làm việc đổi theo số đã sửa.
    const lower = b.load !== null && a.load < b.load;
    let dir: EditEffect['dir'];
    if (hasKind(a, 'tăng')) dir = 'lên';
    else if (hasKind(a, 'giảm') || (hasKind(a, 'nghỉ dài') && lower)) dir = 'xuống';
    else if (aWhy || bWhy) dir = 'giữ';
    else dir = lower ? 'xuống' : 'lên';
    out.push({ exercise: a.exercise, name, text: `${name} ${dir} ${formatLoad(a.load, a.unit)}`, why, dir });
  }
  return out;
}

/**
 * "Đạp đùi máy lên nấc 6", "Đạp đùi máy lên nấc 6, thêm 2 bài"; không bài nào lên thì null (không nói gì). "Thêm N bài" đếm bài
 * khác nhau: hai dòng của cùng một bài (6–8 lần và 12–15 lần) cùng lên mức không thành "thêm 1 bài".
 */
export function raisedLine(list: readonly Raised[]): string | null {
  if (list.length === 0) return null;
  const more = new Set(list.map((r) => r.exercise).filter((id) => id !== list[0].exercise)).size;
  return more === 0 ? list[0].text : `${list[0].text}, thêm ${more} bài`;
}

/**
 * Một dòng chung dưới câu hỏi sẵn sàng, thay cho lý do lặp lại ở từng bài. Hơi mệt: "Bớt 1 hiệp mỗi bài: hôm nay hơi mệt" (tuần nhẹ
 * thì không bớt chồng). Đau: số bài đổi, bỏ và vùng đau. Khỏe: null.
 */
export function readinessLine(next: Pick<NextSession, 'deload' | 'targets' | 'dropped'>, r: Readiness): string | null {
  if (r.kind === 'mệt') return next.deload ? 'Tuần nhẹ đã bớt hiệp, không bớt thêm' : `Bớt ${RULES.tiredSetCut} hiệp mỗi bài: hôm nay hơi mệt`;
  if (r.kind !== 'đau' || r.regions.length === 0) return null;
  const where = regionList(r.regions);
  const swapped = next.targets.filter((t) => t.planned !== t.exercise && t.reasons.some((x) => x.kind === 'đau')).length;
  const dropped = next.dropped.length;
  if (swapped === 0 && dropped === 0) return `Không bài nào chạm ${where}`;
  const parts = [swapped ? `đổi ${swapped} bài` : '', dropped ? `bỏ ${dropped} bài` : ''].filter(Boolean);
  return `${upperFirst(parts.join(', '))}: đang đau ${where}`;
}

/**
 * Lời riêng của một bài trong danh sách Hôm nay. Lý do chung của cả buổi (mệt, tuần nhẹ) đã nằm ở dòng chung nên bỏ; bài đổi vì
 * đau chỉ nói đổi cho bài nào ("Thay cho Đá đùi máy"); lý do riêng của bài (tăng, giảm, giữ bước lớn, nghỉ dài…) giữ nguyên.
 */
export function targetNotes(plan: Plan, t: Pick<Target, 'exercise' | 'planned' | 'reasons'>): string[] {
  return t.reasons.flatMap((r) => {
    if (r.kind === 'mệt' || r.kind === 'tuần nhẹ') return [];
    if (r.kind === 'đau') return t.planned !== t.exercise ? [`Thay cho ${exerciseIn(plan, t.planned).name}`] : [];
    return [r.text];
  });
}

/** Bài bị bỏ vì đau: "Bỏ Đá đùi máy: không có bài thay thế hợp" (vùng đau đã ở dòng chung). */
export function droppedNote(plan: Plan, d: Pick<NextSession['dropped'][number], 'planned'>): string {
  return `Bỏ ${exerciseIn(plan, d.planned).name}: không có bài thay thế hợp`;
}

/** "Gối đau 2 buổi liền. Nên đi khám trước khi tập nặng." */
export function painAlertText(alert: Pick<PainAlert, 'region' | 'sessions'>): string {
  return `${upperFirst(alert.region)} đau ${alert.sessions} buổi liền. Nên đi khám trước khi tập nặng.`;
}
