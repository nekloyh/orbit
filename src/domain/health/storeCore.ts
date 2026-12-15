/**
 * Tracker Sức khỏe (D-120): lõi thuần của kho dữ liệu. Không đụng React, Dexie, DOM hay localStorage: mỗi hàm nhận dữ liệu
 * hiện có và trả bản mới (không sửa bản cũ), để kho trên localStorage (src/features/health/store.ts) và bản Dexie sau này
 * (máy chính) dùng chung một luật, và test chạy không cần trình duyệt.
 *
 * Luật của kho:
 * - Lịch đã nhập không bị sửa; nhập lịch mới thì lịch cũ vẫn giữ. Có lịch thì đúng một lịch đang dùng.
 * - Nhiều nhất một buổi "đang tập" (`current`), tách khỏi các buổi đã xong để lần ghi mỗi hiệp chỉ ghi lại một buổi.
 * - Cân nặng: mỗi ngày một số; ghi lại cùng ngày là thay số cũ.
 * - Mọi thứ đọc từ kho hay từ file nhập đều được dựng lại từ danh sách trường cho phép (như bộ đọc lịch, plan.ts).
 */
import { isISODate } from '../dates';
import { workLoad } from './engine';
import { resolveImages } from './plan';
import { sanitizeSvg } from './svg';
import {
  EQUIPMENTS,
  LIMITS,
  LOAD_UNITS,
  REGIONS,
  SESSION_KINDS,
  SET_KINDS,
  WORKOUT_FORMAT,
  WORKOUT_VERSION,
  type BodyMetric,
  type Effort,
  type ExerciseLog,
  type HealthData,
  type MachineSetup,
  type NextSession,
  type Plan,
  type RawBroken,
  type Readiness,
  type Region,
  type Session,
  type SetLog,
  type StoredPlan,
  type Target,
} from './types';

/** Kiểu dữ liệu đã lưu nằm ở types.ts (lược đồ Dexie dùng chung); xuất lại ở đây cho nơi gọi cũ. */
export type { HealthData, RawBroken, StoredPlan } from './types';

export const EMPTY_HEALTH: HealthData = { plans: [], sessions: [], current: null, metrics: [], setups: [] };

/** File xuất của cả kho: máy chính dùng để chuyển sang Dexie, test dùng để so. */
export const HEALTH_EXPORT_FORMAT = 'orbit.health';
export const HEALTH_EXPORT_VERSION = 1;
export interface HealthExport extends HealthData {
  format: typeof HEALTH_EXPORT_FORMAT;
  version: typeof HEALTH_EXPORT_VERSION;
  /**
   * Bản gốc của các khóa kho đọc không được (`orbit.health.<phần>.hong.<ms>`), chỉ có khi còn bản nào. Nhập lại không dùng
   * trường này; nó ở đây để lúc chuyển sang Dexie (M-32) hay lúc người dùng gửi file nhờ cứu thì không mất gì.
   */
  rawBroken?: RawBroken[];
}

/** Cân nặng nhận được (kg). Ngoài khoảng này gần như chắc là gõ nhầm. */
export const KG_MIN = 20;
export const KG_MAX = 300;
/** Trần độ dài một số chỉnh máy ("5", "3 lỗ") và ghi chú cuối buổi. */
const SETUP_VALUE_CHARS = 12;
/**
 * Khoảng nhận của các trường dành sẵn (types.ts). Số ngoài khoảng hay sai kiểu thì bỏ trường đó, giữ mục; chữ dài thì cắt.
 */
export const WAIST_CM_MIN = 30;
export const WAIST_CM_MAX = 250;
const REST_SEC_MAX = 3600;
const STEP_MAX = 100;

/**
 * Khoảng số của lịch, đúng như bộ đọc file lịch (plan.ts) nhận: lịch đã lưu chỉ vào kho qua bộ đọc đó, nên số ngoài khoảng là
 * dữ liệu hỏng (sửa tay, file sao lưu sửa tay). Không chặn thì `sets: 2**32` làm "Bắt đầu" hỏng (mảng quá dài).
 */
const isIntIn = (x: unknown, lo: number, hi: number): x is number => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi;
const REPS_MAX = 100;
const SEC_MIN = 5;
const SEC_MAX = 600;
const PLAN_REST_MAX = 600;

/** Lỗi do dữ liệu đưa vào sai (không phải do bộ nhớ): nơi gọi báo lại cho người dùng, không thử lại. */
export class HealthDataError extends Error {}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === 'string';
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const round2 = (n: number): number => Math.round(n * 100) / 100;
const isOneOf = <T extends string>(list: readonly T[], x: unknown): x is T => (list as readonly unknown[]).includes(x);
/** Chữ không rỗng, cắt ở `max` ký tự; không phải chữ hay rỗng thì undefined. */
const textOf = (x: unknown, max: number): string | undefined => (isStr(x) && x ? x.slice(0, max) : undefined);

// ───────────────────────── Lịch ─────────────────────────

/** Lịch đang dùng; không có lịch nào thì null. */
export function activePlanOf(d: HealthData): StoredPlan | null {
  return d.plans.find((p) => p.active) ?? null;
}

/** Lưu cùng một lịch lần nữa trong khoảng này (ms) là chạm hai lần, không phải nhập lại: trả lịch đã lưu, không thêm bản sao. */
export const DUPLICATE_PLAN_MS = 10_000;

/**
 * Lưu một lịch vừa nhập. Hình "same" lấy từ lịch đang dùng (resolveImages). `activate` hoặc chưa có lịch nào đang dùng thì
 * lịch mới thành lịch đang dùng; buổi đang tập dở của lịch cũ khi đó bị bỏ (một buổi dở không có nghĩa với lịch khác).
 * Lịch giống hệt một lịch vừa lưu trong DUPLICATE_PLAN_MS thì không lưu thêm (nút "Dùng lịch này" chạm hai lần).
 */
export function savePlan(d: HealthData, plan: Plan, opts: { activate: boolean }, id: string, now: number): { data: HealthData; stored: StoredPlan } {
  const previous = activePlanOf(d);
  const resolved = resolveImages(plan, previous?.plan ?? null);
  const text = JSON.stringify(resolved);
  const twin = d.plans.find((p) => now - p.importedAt >= 0 && now - p.importedAt < DUPLICATE_PLAN_MS && JSON.stringify(p.plan) === text);
  if (twin) {
    const data = opts.activate && !twin.active ? activatePlan(d, twin.id) : d;
    return { data, stored: data.plans.find((p) => p.id === twin.id) ?? twin };
  }
  const activate = opts.activate || previous === null;
  const stored: StoredPlan = { id, plan: resolved, importedAt: now, active: activate };
  const plans = [...d.plans.map((p) => (activate && p.active ? { ...p, active: false } : p)), stored];
  const current = activate && d.current && d.current.planId !== id ? null : d.current;
  return { data: { ...d, plans, current }, stored };
}

/** Dùng lại một lịch đã nhập. Id lạ thì không đổi gì. */
export function activatePlan(d: HealthData, id: string): HealthData {
  if (!d.plans.some((p) => p.id === id)) return d;
  const plans = d.plans.map((p) => (p.active === (p.id === id) ? p : { ...p, active: p.id === id }));
  const current = d.current && d.current.planId !== id ? null : d.current;
  return { ...d, plans, current };
}

/** Xóa lịch cùng mọi buổi của nó. Xóa lịch đang dùng thì lịch nhập gần nhất còn lại thành lịch đang dùng. */
export function deletePlan(d: HealthData, id: string): HealthData {
  const gone = d.plans.find((p) => p.id === id);
  if (!gone) return d;
  let plans = d.plans.filter((p) => p.id !== id);
  if (gone.active && plans.length > 0) {
    const next = plans.reduce((a, b) => (b.importedAt > a.importedAt ? b : a));
    plans = plans.map((p) => (p === next ? { ...p, active: true } : p));
  }
  return {
    ...d,
    plans,
    sessions: d.sessions.filter((s) => s.planId !== id),
    current: d.current?.planId === id ? null : d.current,
  };
}

// ───────────────────────── Buổi tập ─────────────────────────

/** Mọi buổi của một lịch, kể cả buổi đang tập, xếp theo thứ tự buổi rồi giờ bắt đầu. */
export function sessionsOf(d: HealthData, planId: string): Session[] {
  const out = d.sessions.filter((s) => s.planId === planId);
  if (d.current?.planId === planId) out.push(d.current);
  return out.sort((a, b) => a.index - b.index || a.startedAt - b.startedAt);
}

/**
 * Nhật ký điền sẵn của một bài lúc bắt đầu buổi: số lần lấy theo đúng hiệp đó của lần trước (người dùng thường lặp lại
 * số đã làm), chưa có thì lấy đáy khoảng lần (số dễ đạt, tránh khoe số chưa làm); bài giữ thì số giây. Mức tạ theo đề bài.
 * Mức hôm nay khác mức làm việc lần trước (lý do "tăng", hay mức cao hơn hoặc thấp hơn) thì mọi hiệp lấy đáy khoảng lần: số lần
 * của lần trước là ở mức khác. Mức giảm sau những buổi hụt mà vẫn điền số hụt cũ thì tích là ghi hụt lần nữa ở mức nhẹ hơn, và
 * luật lại giảm tiếp. Số điền sẵn là gợi ý (không có `entered`), màn hiện màu xám tới khi tích hoặc sửa.
 */
export function prefillLog(t: Target): ExerciseLog {
  const bottom = t.reps ? t.reps[0] : (t.sec ?? 0);
  const lastLoad = workLoad(t.previous);
  const changed = t.reasons.some((r) => r.kind === 'tăng') || (t.load !== null && lastLoad !== null && Math.abs(t.load - lastLoad) > 1e-9);
  const sets: SetLog[] = Array.from({ length: Math.max(1, t.sets) }, (_, i) => ({
    reps: changed ? bottom : (t.previous[i]?.reps ?? bottom),
    load: t.load,
    done: false,
  }));
  return { exercise: t.exercise, planned: t.planned, sets };
}

/** Nhật ký của cả buổi theo thứ tự dòng lịch: bài bị bỏ vì đau vẫn có một dòng `skipped`, để nhật ký chép cho Claude thấy. */
export function prefillLogs(next: NextSession): ExerciseLog[] {
  const out: ExerciseLog[] = [];
  let ti = 0;
  next.day.items.forEach((item, row) => {
    const t = next.targets[ti];
    // `row`: dòng của bài trong buổi theo lịch, để đề bài ghép đúng dòng khi một bài có hai dòng trong cùng buổi.
    if (t && t.planned === item.exercise) {
      out.push({ ...prefillLog(t), row });
      ti += 1;
    } else if (next.dropped.some((x) => x.planned === item.exercise)) {
      out.push({ exercise: item.exercise, planned: item.exercise, sets: [], skipped: 'đau', row });
    }
  });
  // Phòng hờ: đề bài không khớp dòng lịch nào (không xảy ra với nextSession) thì vẫn không mất.
  for (; ti < next.targets.length; ti += 1) out.push(prefillLog(next.targets[ti]));
  return out;
}

/**
 * Bắt đầu buổi tiếp theo của lịch. Đã có buổi đang tập của cùng lịch thì trả lại buổi đó (chạm hai lần không ra hai buổi);
 * buổi dở của lịch khác bị thay.
 */
export function startSession(
  d: HealthData,
  input: { planId: string; next: NextSession; readiness: Readiness; today: string },
  id: string,
  now: number,
): { data: HealthData; session: Session } {
  if (d.current && d.current.planId === input.planId) return { data: d, session: d.current };
  if (!d.plans.some((p) => p.id === input.planId)) throw new HealthDataError('Không có lịch này');
  if (input.next.finished) throw new HealthDataError('Chu kỳ đã đủ buổi');
  if (!isISODate(input.today)) throw new HealthDataError('Ngày không hợp lệ');
  const session: Session = {
    id,
    planId: input.planId,
    index: input.next.index,
    date: input.today,
    readiness: copyReadiness(input.readiness),
    exercises: prefillLogs(input.next),
    status: 'đang tập',
    startedAt: now,
  };
  return { data: { ...d, current: session }, session };
}

/** Ghi lại buổi đang tập (mỗi lần tích một hiệp). Chỉ đổi được bài, hiệp, sẵn sàng và ghi chú; id, lịch, thứ tự giữ nguyên. */
export function updateSession(d: HealthData, s: Session): HealthData {
  const cur = d.current;
  if (!cur || cur.id !== s.id) throw new HealthDataError('Buổi này không còn đang tập');
  const next: Session = { ...cur, exercises: s.exercises, readiness: s.readiness };
  if (s.note !== undefined) next.note = s.note;
  return { ...d, current: next };
}

/** Xong buổi: chuyển sang danh sách đã xong (thay bản cùng id nếu lần trước ghi dở). */
export function finishSession(d: HealthData, id: string, note: string | undefined, now: number): { data: HealthData; session: Session } {
  const cur = d.current;
  if (!cur || cur.id !== id) throw new HealthDataError('Buổi này không còn đang tập');
  const session: Session = { ...cur, status: 'xong', finishedAt: now };
  const text = note?.trim().slice(0, LIMITS.notesChars);
  if (text) session.note = text;
  else delete session.note;
  return { data: { ...d, sessions: [...d.sessions.filter((s) => s.id !== id), session], current: null }, session };
}

/** Bỏ buổi đang tập. Id khác thì không đổi gì. */
export function discardSession(d: HealthData, id: string): HealthData {
  return d.current?.id === id ? { ...d, current: null } : d;
}

/**
 * Xóa một buổi đã xong (tập nhầm, ghi nhầm). Các buổi khác giữ nguyên thứ tự của chúng: buổi sau tính tiếp từ buổi đã xong có
 * thứ tự lớn nhất, nên xóa buổi cuối là lùi tiến độ một buổi, xóa buổi giữa thì để lại một chỗ trống trong tuần đó. Id không phải
 * buổi đã xong (kể cả buổi đang tập) thì không đổi gì.
 */
export function deleteSession(d: HealthData, id: string): HealthData {
  return d.sessions.some((s) => s.id === id) ? { ...d, sessions: d.sessions.filter((s) => s.id !== id) } : d;
}

/**
 * Hoàn tác deleteSession: đưa lại đúng buổi đã xóa. Xóa không đánh số lại buổi nào, nên đưa lại chỉ là thêm buổi đó về, giữ
 * nguyên `index`; buổi được đặt lại trước buổi đầu tiên bắt đầu sau nó, nên xóa rồi đưa lại thì kho y như trước.
 * - Id đã có trong các buổi đã xong (chạm Hoàn tác hai lần): không đổi gì, `ok` true.
 * - Lịch của buổi không còn (đã xóa lịch): không đưa lại, `ok` false: buổi của một lịch đã xóa không có chỗ nào để hiện.
 * - Cùng lịch đã có một buổi khác ở đúng thứ tự đó (buổi lưu hay bắt đầu sau lúc xóa, vì xóa buổi cuối thì buổi kế tiếp lấy
 *   lại thứ tự ấy): không đưa lại, `ok` false. Buổi tập sau là việc người dùng làm sau cùng nên giữ nó; hai buổi cùng thứ tự
 *   thì luật chỉ tính buổi bắt đầu sau (engine.ts), buổi đưa lại thành bản ẩn không thấy ở Lịch, không xóa được.
 * Buổi khác thứ tự lưu sau lúc xóa không cản: các màn xếp theo thứ tự buổi rồi giờ bắt đầu, nên buổi đưa lại vẫn về đúng chỗ.
 */
export function restoreSession(d: HealthData, s: Session): { data: HealthData; ok: boolean } {
  const session = readSession(s);
  if (!session || session.status !== 'xong') throw new HealthDataError('Buổi này không đưa lại được');
  if (d.sessions.some((x) => x.id === session.id)) return { data: d, ok: true };
  if (!d.plans.some((p) => p.id === session.planId)) return { data: d, ok: false };
  // Buổi đang tập ở đúng thứ tự đó luôn cản. Buổi đã xong cùng thứ tự chỉ cản khi nó thắng buổi đưa lại (bắt đầu sau, hòa thì id
  // lớn hơn): buổi trùng thứ tự bắt đầu trước vốn đã là bản ẩn trước lúc xóa (dữ liệu cũ có thể có), không lấy chỗ của buổi đưa lại.
  const same = (x: Session) => x.planId === session.planId && x.index === session.index;
  const wins = (x: Session) => x.startedAt > session.startedAt || (x.startedAt === session.startedAt && x.id > session.id);
  const taken = (d.current !== null && same(d.current)) || d.sessions.some((x) => same(x) && wins(x));
  if (taken || d.current?.id === session.id) return { data: d, ok: false };
  const at = d.sessions.findIndex((x) => x.startedAt > session.startedAt);
  const sessions = at < 0 ? [...d.sessions, session] : [...d.sessions.slice(0, at), session, ...d.sessions.slice(at)];
  return { data: { ...d, sessions }, ok: true };
}

// ───────────────────────── Cân nặng, số chỉnh máy ─────────────────────────

/** Cân nặng mới nhất trước. */
export function sortedMetrics(d: HealthData): BodyMetric[] {
  return [...d.metrics].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

/** Ghi cân nặng một ngày; ngày đã có số thì thay số đó (giữ id). */
export function addMetric(d: HealthData, input: { date: string; kg: number }, id: string): { data: HealthData; metric: BodyMetric } {
  if (!isISODate(input.date)) throw new HealthDataError('Ngày không hợp lệ');
  if (!isNum(input.kg) || input.kg < KG_MIN || input.kg > KG_MAX) throw new HealthDataError(`Cân nặng từ ${KG_MIN} đến ${KG_MAX} kg`);
  const same = d.metrics.find((m) => m.date === input.date);
  const metric: BodyMetric = { id: same?.id ?? id, date: input.date, kg: round2(input.kg) };
  // Lệnh này chỉ thay số cân; vòng eo đã ghi cùng ngày (trường dành sẵn) giữ nguyên.
  if (same?.waistCm !== undefined) metric.waistCm = same.waistCm;
  return { data: { ...d, metrics: [...d.metrics.filter((m) => m !== same), metric] }, metric };
}

export function deleteMetric(d: HealthData, id: string): HealthData {
  return d.metrics.some((m) => m.id === id) ? { ...d, metrics: d.metrics.filter((m) => m.id !== id) } : d;
}

/**
 * Nhớ số chỉnh máy của một bài. Ô để trống bị bỏ; không còn ô nào (và bài không có trường dành sẵn nào) thì quên bài đó.
 * Lệnh này chỉ đổi số chỉnh máy: trường dành sẵn của bài (đơn vị, bước, nghỉ, ghi chú) giữ nguyên.
 */
export function saveSetup(d: HealthData, exercise: string, values: Record<string, string>): HealthData {
  const clean = cleanSetupValues(values);
  const old = d.setups.find((s) => s.exercise === exercise);
  const kept = old ? prefFields(old) : {};
  const rest = d.setups.filter((s) => s.exercise !== exercise);
  const keep = Object.keys(clean).length > 0 || Object.keys(kept).length > 0;
  return { ...d, setups: keep ? [...rest, { exercise, values: clean, ...kept }] : rest };
}

/** Trường dành sẵn của một dòng số chỉnh máy, đã kiểm kiểu và khoảng. */
function prefFields(y: object): Omit<MachineSetup, 'exercise' | 'values'> {
  const x = y as Record<string, unknown>;
  const out: Omit<MachineSetup, 'exercise' | 'values'> = {};
  if (isOneOf(LOAD_UNITS, x.unit)) out.unit = x.unit;
  if (isNum(x.step) && x.step >= 0 && x.step <= STEP_MAX) out.step = x.step;
  if (Number.isInteger(x.restSec) && (x.restSec as number) >= 0 && (x.restSec as number) <= REST_SEC_MAX) out.restSec = x.restSec as number;
  const note = textOf(x.note, LIMITS.notesChars);
  if (note) out.note = note;
  return out;
}

function cleanSetupValues(values: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!isObj(values)) return out;
  for (const [k, v] of Object.entries(values).slice(0, LIMITS.setup)) {
    const key = k.trim().slice(0, LIMITS.nameChars);
    const val = isStr(v) ? v.trim().slice(0, SETUP_VALUE_CHARS) : '';
    if (key && val) out[key] = val;
  }
  return out;
}

// ───────────────────────── Đọc lại từ kho / file ─────────────────────────

/** Kết quả đọc một danh sách: phần dùng được và số mục hỏng đã bỏ. */
export interface Read<T> {
  value: T;
  dropped: number;
}

function copyReadiness(r: Readiness): Readiness {
  if (r.kind === 'đau') return { kind: 'đau', regions: REGIONS.filter((x) => r.regions.includes(x)) };
  return { kind: r.kind };
}

function readReadiness(x: unknown): Readiness | null {
  if (!isObj(x)) return null;
  if (x.kind === 'khỏe' || x.kind === 'mệt') return { kind: x.kind };
  if (x.kind === 'đau' && Array.isArray(x.regions)) return { kind: 'đau', regions: REGIONS.filter((r) => (x.regions as unknown[]).includes(r)) };
  return null;
}

function readSetLog(x: unknown): SetLog | null {
  if (!isObj(x) || !isNum(x.reps) || typeof x.done !== 'boolean') return null;
  if (x.load !== null && !isNum(x.load)) return null;
  const out: SetLog = { reps: x.reps, load: x.load, done: x.done };
  if (x.entered === true) out.entered = true;
  if (isOneOf(SET_KINDS, x.kind)) out.kind = x.kind;
  if (typeof x.extra === 'boolean') out.extra = x.extra;
  return out;
}

function readExerciseLog(x: unknown): ExerciseLog | null {
  if (!isObj(x) || !isStr(x.exercise) || !isStr(x.planned) || !Array.isArray(x.sets)) return null;
  const sets = x.sets.map(readSetLog);
  if (sets.some((s) => s === null)) return null;
  const out: ExerciseLog = { exercise: x.exercise, planned: x.planned, sets: sets as SetLog[] };
  if (x.effort === 0 || x.effort === 1 || x.effort === 2) out.effort = x.effort as Effort;
  if (x.skipped === 'đau' || x.skipped === 'máy bận' || x.skipped === 'khác') out.skipped = x.skipped;
  if (Number.isInteger(x.row) && (x.row as number) >= 0) out.row = x.row as number;
  if (typeof x.extra === 'boolean') out.extra = x.extra;
  const group = textOf(x.group, LIMITS.nameChars);
  if (group) out.group = group;
  const note = textOf(x.note, LIMITS.notesChars);
  if (note) out.note = note;
  return out;
}

export function readSession(x: unknown): Session | null {
  if (!isObj(x) || !isStr(x.id) || !isStr(x.planId) || !Number.isInteger(x.index) || (x.index as number) < 0) return null;
  if (!isISODate(x.date) || (x.status !== 'đang tập' && x.status !== 'xong') || !isNum(x.startedAt) || !Array.isArray(x.exercises)) return null;
  const readiness = readReadiness(x.readiness);
  const exercises = x.exercises.map(readExerciseLog);
  if (!readiness || exercises.some((e) => e === null)) return null;
  const out: Session = {
    id: x.id,
    planId: x.planId,
    index: x.index as number,
    date: x.date,
    readiness,
    exercises: exercises as ExerciseLog[],
    status: x.status,
    startedAt: x.startedAt,
  };
  if (isNum(x.finishedAt)) out.finishedAt = x.finishedAt;
  if (isStr(x.note) && x.note) out.note = x.note.slice(0, LIMITS.notesChars);
  if (isOneOf(SESSION_KINDS, x.kind)) out.kind = x.kind;
  if (isNum(x.editedAt) && x.editedAt >= 0) out.editedAt = x.editedAt;
  return out;
}

/**
 * Lịch đã lưu: lịch do chính app ghi (đã qua bộ đọc lúc nhập), nên chỉ kiểm khung và dựng lại; hình SVG qua bộ lọc lần nữa
 * vì nó sẽ vào `<img>` (hình hỏng thì bỏ hình, không bỏ cả lịch). Một bài, một dòng hay một buổi hỏng thì chỉ bỏ phần đó và
 * đếm vào `dropped` (dòng trỏ tới bài đã bỏ cũng bỏ, bài thay thế trỏ tới bài đã bỏ thì quên); khung hỏng, hoặc bỏ xong không
 * còn buổi nào có bài, thì null (bản gốc vẫn giữ ở khóa `.hong` của kho).
 */
function readPlan(x: unknown): Read<Plan> | null {
  if (!isObj(x) || x.format !== WORKOUT_FORMAT || x.version !== WORKOUT_VERSION) return null;
  if (!isStr(x.title) || !isIntIn(x.weeks, 1, LIMITS.weeks) || !isStr(x.startDate) || !isObj(x.schedule) || !Array.isArray(x.exercises) || !Array.isArray(x.days)) return null;
  if (!isIntIn(x.schedule.daysPerWeek, 1, 7) || !Array.isArray(x.schedule.weekdays) || !Array.isArray(x.deloadWeeks)) return null;
  if (x.exercises.length > LIMITS.exercises || x.days.length > LIMITS.days) return null;
  let dropped = 0;
  const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isStr) : []);
  const exercises: Plan['exercises'] = [];
  for (const e of x.exercises) {
    // Bước tăng: lớn hơn 0, trừ bài tập bằng thân người (0).
    const stepOk = isObj(e) && isNum(e.step) && (e.unit === 'thân' ? e.step >= 0 : e.step > 0);
    if (!isObj(e) || !isStr(e.id) || !isStr(e.name) || !isOneOf(EQUIPMENTS, e.equipment) || !LOAD_UNITS.includes(e.unit as never) || !stepOk) {
      dropped += 1;
      continue;
    }
    const ex: Plan['exercises'][number] = {
      id: e.id,
      name: e.name,
      equipment: e.equipment,
      unit: e.unit as Plan['exercises'][number]['unit'],
      step: e.step as number,
      setup: strs(e.setup),
      regions: strs(e.regions).filter((r): r is Region => (REGIONS as readonly string[]).includes(r)),
      cues: strs(e.cues),
      alternatives: strs(e.alternatives),
    };
    if (isStr(e.next)) ex.next = e.next;
    const img = e.image;
    if (isObj(img) && img.kind === 'catalog' && isStr(img.id)) ex.image = { kind: 'catalog', id: img.id };
    else if (isObj(img) && img.kind === 'svg' && isStr(img.svg)) {
      const s = sanitizeSvg(img.svg);
      if (s.ok) ex.image = { kind: 'svg', svg: s.svg };
    }
    exercises.push(ex);
  }
  const ids = new Set(exercises.map((e) => e.id));
  if (dropped > 0) {
    for (const ex of exercises) {
      ex.alternatives = ex.alternatives.filter((a) => ids.has(a));
      if (ex.next !== undefined && !ids.has(ex.next)) delete ex.next;
    }
  }
  const days: Plan['days'] = [];
  for (const day of x.days) {
    if (!isObj(day) || !isStr(day.id) || !isStr(day.name) || !Array.isArray(day.items) || day.items.length > LIMITS.itemsPerDay) {
      dropped += 1;
      continue;
    }
    const items: Plan['days'][number]['items'] = [];
    for (const it of day.items) {
      const item = readPlanItem(it);
      if (item && ids.has(item.exercise)) items.push(item);
      else dropped += 1;
    }
    // Buổi mất hết bài vì hỏng thì bỏ cả buổi (đếm thêm một); buổi vốn không có bài thì giữ như cũ.
    if (items.length > 0 || day.items.length === 0) days.push({ id: day.id, name: day.name, items });
    else dropped += 1;
  }
  if (!days.some((day) => day.items.length > 0)) return null;
  const plan: Plan = {
    format: WORKOUT_FORMAT,
    version: WORKOUT_VERSION,
    title: x.title,
    weeks: x.weeks,
    startDate: x.startDate,
    schedule: { daysPerWeek: x.schedule.daysPerWeek, weekdays: x.schedule.weekdays.filter(isNum) },
    exercises,
    days,
    deloadWeeks: x.deloadWeeks.filter(isNum),
  };
  if (isStr(x.notes)) plan.notes = x.notes;
  return { value: plan, dropped };
}

function readPlanItem(it: unknown): Plan['days'][number]['items'][number] | null {
  if (!isObj(it) || !isStr(it.exercise) || !isIntIn(it.sets, 1, LIMITS.sets) || !isIntIn(it.restSec, 0, PLAN_REST_MAX)) return null;
  if (it.load !== null && !(isNum(it.load) && it.load >= 0)) return null;
  const item: Plan['days'][number]['items'][number] = { exercise: it.exercise, sets: it.sets, load: it.load, restSec: it.restSec };
  const reps = it.reps;
  if (Array.isArray(reps) && reps.length === 2 && isIntIn(reps[0], 1, REPS_MAX) && isIntIn(reps[1], reps[0], REPS_MAX)) item.reps = [reps[0], reps[1]];
  else if (isIntIn(it.sec, SEC_MIN, SEC_MAX)) item.sec = it.sec;
  else return null;
  return item;
}

/**
 * Đọc một danh sách. `keyOf`: mục trùng khóa thì mục đứng sau thắng (như bảng IndexedDB theo khóa chính, và như readLegacy),
 * mục bị thay đếm vào `dropped`: kho localStorage khi đó giữ bản gốc ở `.hong` như mọi phần đọc không trọn.
 */
function readList<T>(x: unknown, one: (y: unknown) => T | null, keyOf?: (v: T) => string): Read<T[]> {
  if (!Array.isArray(x)) return { value: [], dropped: x === undefined || x === null ? 0 : 1 };
  let value: T[] = [];
  let dropped = 0;
  for (const y of x) {
    const v = one(y);
    if (v === null) dropped += 1;
    else value.push(v);
  }
  if (keyOf) {
    const last = new Map<string, T>();
    for (const v of value) last.set(keyOf(v), v);
    if (last.size < value.length) {
      dropped += value.length - last.size;
      value = value.filter((v) => last.get(keyOf(v)) === v);
    }
  }
  return { value, dropped };
}

/**
 * Một lịch đã lưu (một dòng của bảng healthPlans). `dropped`: số bài, dòng, buổi hỏng đã bỏ bên trong lịch (lịch vẫn dùng được).
 * null: hỏng cả lịch. `active` đọc nguyên văn; luật "đúng một lịch đang dùng" là của cả danh sách (readPlans).
 */
export function readStoredPlan(x: unknown): Read<StoredPlan> | null {
  if (!isObj(x) || !isStr(x.id) || !isNum(x.importedAt)) return null;
  const plan = readPlan(x.plan);
  if (!plan) return null;
  return { value: { id: x.id, plan: plan.value, importedAt: x.importedAt, active: x.active === true }, dropped: plan.dropped };
}

/** Đúng một lịch đang dùng: thiếu thì lấy lịch nhập gần nhất, thừa thì giữ cái đầu. Không đổi gì thì trả lại đúng các đối tượng cũ. */
export function oneActive(plans: StoredPlan[]): StoredPlan[] {
  let seen = false;
  const value = plans.map((p) => {
    const active = p.active && !seen;
    if (active) seen = true;
    return active === p.active ? p : { ...p, active };
  });
  if (seen || value.length === 0) return value;
  const latest = value.reduce((a, b) => (b.importedAt > a.importedAt ? b : a));
  return value.map((p) => (p === latest ? { ...p, active: true } : p));
}

/** Lịch đã lưu. `dropped` đếm cả lịch bị bỏ lẫn bài, dòng, buổi hỏng bị bỏ bên trong một lịch còn dùng được. */
export function readPlans(x: unknown): Read<StoredPlan[]> {
  let inner = 0;
  const outer = readList(
    x,
    (y) => {
      const r = readStoredPlan(y);
      if (r) inner += r.dropped;
      return r?.value ?? null;
    },
    (p) => p.id,
  );
  return { value: oneActive(outer.value), dropped: outer.dropped + inner };
}

export function readSessions(x: unknown): Read<Session[]> {
  return readList(
    x,
    (y) => {
      const s = readSession(y);
      return s && s.status === 'xong' ? s : null;
    },
    (s) => s.id,
  );
}

export function readCurrent(x: unknown): Read<Session | null> {
  if (x === null || x === undefined) return { value: null, dropped: 0 };
  const s = readSession(x);
  return s && s.status === 'đang tập' ? { value: s, dropped: 0 } : { value: null, dropped: 1 };
}

/** Một lần cân (một dòng của bảng bodyMetrics). */
export function readMetric(y: unknown): BodyMetric | null {
  if (!isObj(y) || !isStr(y.id) || !isISODate(y.date) || !isNum(y.kg) || y.kg < KG_MIN || y.kg > KG_MAX) return null;
  const out: BodyMetric = { id: y.id, date: y.date, kg: y.kg };
  if (isNum(y.waistCm) && y.waistCm >= WAIST_CM_MIN && y.waistCm <= WAIST_CM_MAX) out.waistCm = y.waistCm;
  return out;
}

export function readMetrics(x: unknown): Read<BodyMetric[]> {
  return readList(x, readMetric, (m) => m.id);
}

/** Số chỉnh máy của một bài (một dòng của bảng exercisePrefs). */
export function readSetup(y: unknown): MachineSetup | null {
  if (!isObj(y) || !isStr(y.exercise) || !isObj(y.values)) return null;
  return { exercise: y.exercise, values: cleanSetupValues(y.values), ...prefFields(y) };
}

export function readSetups(x: unknown): Read<MachineSetup[]> {
  return readList(x, readSetup, (s) => s.exercise);
}

// ───────────────────────── Xuất, nhập cả kho ─────────────────────────

/** `rawBroken`: bản gốc của các khóa hỏng mà kho còn giữ; rỗng thì file không có trường này. */
export function exportAll(d: HealthData, rawBroken: readonly RawBroken[] = []): HealthExport {
  const out: HealthExport = { format: HEALTH_EXPORT_FORMAT, version: HEALTH_EXPORT_VERSION, ...d };
  if (rawBroken.length > 0) out.rawBroken = [...rawBroken];
  // Bản sao sâu: nơi nhận (máy chính, test) sửa thoải mái mà không chạm dữ liệu đang hiện.
  return JSON.parse(JSON.stringify(out)) as HealthExport;
}

/** Số đếm để hỏi lại trước khi nhập file (bảng xác nhận ở trang Sao lưu). */
export function healthCounts(d: HealthData): { plans: number; sessions: number; metrics: number; current: boolean } {
  return { plans: d.plans.length, sessions: d.sessions.length, metrics: d.metrics.length, current: d.current !== null };
}

/**
 * Số mục trùng mã trong một file xuất (đọc thô, trước bộ đọc): lịch, buổi đã xong, cân theo `id`; số chỉnh máy theo bài; buổi
 * đang tập có mã của một buổi đã xong cũng tính. Mục không có mã là chữ thì để bộ đọc báo hỏng.
 */
function duplicateKeys(x: Record<string, unknown>): number {
  const count = (list: unknown, field: 'id' | 'exercise', taken = new Set<string>()): number => {
    if (!Array.isArray(list)) return 0;
    let n = 0;
    for (const y of list) {
      const k = isObj(y) ? y[field] : undefined;
      if (!isStr(k)) continue;
      if (taken.has(k)) n += 1;
      taken.add(k);
    }
    return n;
  };
  const sessionIds = new Set<string>();
  let n = count(x.plans, 'id') + count(x.sessions, 'id', sessionIds) + count(x.metrics, 'id') + count(x.setups, 'exercise');
  if (isObj(x.current) && isStr(x.current.id) && sessionIds.has(x.current.id)) n += 1;
  return n;
}

/** Đọc file xuất của `exportAll` (đối tượng hoặc chuỗi JSON). Chặt: một mục hỏng là từ chối cả file, không nhập nửa vời. */
export function importAll(json: unknown): HealthData {
  let x = json;
  if (isStr(x)) {
    try {
      x = JSON.parse(x);
    } catch {
      throw new HealthDataError('File không phải JSON');
    }
  }
  if (!isObj(x) || x.format !== HEALTH_EXPORT_FORMAT) throw new HealthDataError('Không phải file dữ liệu Sức khỏe');
  // Như file sao lưu (checkBackup): thiếu số bản hay số bản không hợp lệ nói thẳng là thiếu, không in "bản undefined".
  const version = x.version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) throw new HealthDataError('File dữ liệu Sức khỏe thiếu số phiên bản');
  if (version > HEALTH_EXPORT_VERSION) throw new HealthDataError('File dữ liệu Sức khỏe được tạo từ bản Orbit mới hơn, hãy cập nhật app rồi thử lại');
  if (version !== HEALTH_EXPORT_VERSION) throw new HealthDataError(`File dữ liệu Sức khỏe bản ${version} chưa đọc được`);
  // Hai mục cùng mã: luật của kho tìm theo mã, nên xóa một buổi là mất cả hai và Hoàn tác chỉ đưa lại một. Từ chối cả file.
  const dups = duplicateKeys(x);
  if (dups > 0) throw new HealthDataError(`File có ${dups} mục trùng mã`);
  const plans = readPlans(x.plans);
  const sessions = readSessions(x.sessions);
  const current = readCurrent(x.current);
  const metrics = readMetrics(x.metrics);
  const setups = readSetups(x.setups);
  const dropped = plans.dropped + sessions.dropped + current.dropped + metrics.dropped + setups.dropped;
  if (dropped > 0) throw new HealthDataError(`File có ${dropped} mục hỏng`);
  return { plans: plans.value, sessions: sessions.value, current: current.value, metrics: metrics.value, setups: setups.value };
}

// ───────────────────────── Phong bì lưu trữ ─────────────────────────

/** Phiên bản phong bì của mỗi khóa trong kho (`{ v, data }`). Đổi cấu trúc thì tăng và thêm bước nâng cấp ở `openEnvelope`. */
export const ENVELOPE_VERSION = 1;

export function sealEnvelope(data: unknown): string {
  return JSON.stringify({ v: ENVELOPE_VERSION, data });
}

/** Mở phong bì: null (khóa chưa có) là rỗng, không hỏng; chữ không đọc được hay bản lạ là hỏng. */
export function openEnvelope(raw: string | null): { data: unknown; corrupt: boolean } {
  if (raw === null) return { data: undefined, corrupt: false };
  try {
    const x: unknown = JSON.parse(raw);
    if (isObj(x) && x.v === ENVELOPE_VERSION && 'data' in x) return { data: x.data, corrupt: false };
  } catch {
    /* chữ hỏng: báo hỏng bên dưới */
  }
  return { data: undefined, corrupt: true };
}

/**
 * JSON với khóa của mọi đối tượng xếp theo thứ tự chữ: hai bản cùng dữ liệu cho cùng một chuỗi dù thứ tự trường khác nhau
 * (bộ đọc dựng lại đối tượng theo thứ tự riêng). Dùng để so dữ liệu trước và sau khi đọc, trước và sau khi chép (M-32).
 */
export function stableJson(x: unknown): string {
  const text = JSON.stringify(x, (_k, v: unknown) => (isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));
  return text ?? 'undefined';
}

/** Hai giá trị cùng dữ liệu. Không so được (lồng quá sâu) thì coi là khác: phía gọi giữ bản gốc, không mất gì. */
function sameJson(a: unknown, b: unknown): boolean {
  try {
    return stableJson(a) === stableJson(b);
  } catch {
    return false;
  }
}

// ───────────────────────── Dữ liệu cũ trên localStorage (M-32) ─────────────────────────

/**
 * Tiền tố khóa của kho Sức khỏe trên localStorage (v0.17.0 – v0.17.4, src/features/health/store.ts): mỗi phần một khóa
 * `orbit.health.<phần>` chứa phong bì; bản gốc của phần hỏng ở `orbit.health.<phần>.hong` hay `.hong.<ms>`.
 */
export const LEGACY_PREFIX = 'orbit.health.';
const LEGACY_PARTS = ['plans', 'sessions', 'current', 'metrics', 'setups'] as const satisfies readonly (keyof HealthData)[];
type LegacyPart = (typeof LEGACY_PARTS)[number];

export interface LegacyRead {
  /** `none`: không có khóa nào dưới LEGACY_PREFIX (máy chưa dùng Sức khỏe, hay đã xóa dữ liệu): không có gì để chép. */
  state: 'none' | 'found';
  data: HealthData;
  /**
   * Chuỗi gốc của mọi thứ không vào `data` nguyên vẹn, để không mất gì:
   * - `orbit.health.<phần>`: cả chuỗi của một phần hỏng phong bì, có mục bị bỏ hay bị thay (trùng id), hay bị bộ đọc sửa
   *   (trường lạ, chữ bị cắt, lịch có bài hỏng), kể cả buổi đang tập bị bỏ vì đã có trong các buổi đã xong;
   * - `orbit.health.<phần>#<vị trí>`: thêm từng mục bị bỏ hay bị mục cùng id đứng sau thay, viết lại thành JSON;
   * - các khóa `.hong` và khóa lạ dưới tiền tố, nguyên văn.
   * Khóa trùng (không xảy ra với dữ liệu thật) thì thêm `~2`, `~3`.
   */
  broken: RawBroken[];
}

/**
 * Đọc dữ liệu cũ của kho localStorage để chép sang IndexedDB (M-32). Thuần và không bao giờ ném: nhận mọi khóa dưới
 * LEGACY_PREFIX cùng chuỗi gốc (khóa khác bị bỏ qua; chuỗi null coi như không có khóa).
 * Mở từng phong bì bằng đúng bộ đọc của kho; bỏ mục trùng id (mục đứng sau thắng, như bảng IndexedDB theo khóa chính; số
 * chỉnh máy trùng theo bài); bỏ buổi đang tập nếu id của nó đã là một buổi đã xong. `data` giữ luật của kho: buổi đã xong đều
 * 'xong', buổi đang tập là 'đang tập', có lịch thì đúng một lịch đang dùng, không có hai dòng cùng khóa chính trong một bảng.
 * Mọi thứ bị bỏ hay bị sửa có chuỗi gốc trong `broken`.
 */
export function readLegacy(entries: readonly { key: string; raw: string | null }[]): LegacyRead {
  const broken: RawBroken[] = [];
  const keep = (key: string, raw: string): void => {
    if (broken.some((b) => b.key === key && b.raw === raw)) return;
    let k = key;
    for (let n = 2; broken.some((b) => b.key === k); n += 1) k = `${key}~${n}`;
    broken.push({ key: k, raw });
  };
  // Một mục bị bỏ: viết lại thành JSON. Không viết được (lồng quá sâu) thì thôi: cả chuỗi của phần đó vẫn được giữ.
  const keepItem = (key: string, item: unknown): void => {
    try {
      const raw = JSON.stringify(item);
      if (typeof raw === 'string') keep(key, raw);
    } catch {
      /* cả chuỗi của phần đã được giữ */
    }
  };

  const raws = new Map<LegacyPart, string>();
  const others: RawBroken[] = [];
  for (const e of entries) {
    if (!isObj(e) || !isStr(e.key) || !isStr(e.raw) || !e.key.startsWith(LEGACY_PREFIX)) continue;
    const p = LEGACY_PARTS.find((x) => e.key === LEGACY_PREFIX + x);
    const prev = p === undefined ? undefined : raws.get(p);
    if (prev !== undefined) others.push({ key: e.key, raw: prev });
    if (p === undefined) others.push({ key: e.key, raw: e.raw });
    else raws.set(p, e.raw);
  }

  const data: HealthData = { plans: [], sessions: [], current: null, metrics: [], setups: [] };
  const part = <P extends LegacyPart>(p: P, read: (x: unknown, key: string) => { value: HealthData[P]; lost: boolean }): void => {
    const raw = raws.get(p);
    if (raw === undefined) return;
    const key = LEGACY_PREFIX + p;
    try {
      const env = openEnvelope(raw);
      if (env.corrupt) return keep(key, raw);
      const r = read(env.data, key);
      data[p] = r.value;
      if (r.lost || !sameJson(r.value, env.data)) keep(key, raw);
    } catch {
      // Không tới đây (bộ đọc không ném); nếu tới thì phần này rỗng và chuỗi gốc được giữ.
      keep(key, raw);
    }
  };
  const list = <T>(x: unknown, key: string, one: (y: unknown) => T | null, idOf: (v: T) => string): { value: T[]; lost: boolean } => {
    if (x === undefined || x === null) return { value: [], lost: false };
    if (!Array.isArray(x)) return { value: [], lost: true };
    const read = x.map((y) => one(y));
    const last = new Map<string, number>();
    read.forEach((v, i) => {
      if (v !== null) last.set(idOf(v), i);
    });
    const value: T[] = [];
    let lost = false;
    read.forEach((v, i) => {
      if (v !== null && last.get(idOf(v)) === i) value.push(v);
      else {
        lost = true;
        keepItem(`${key}#${i}`, x[i]);
      }
    });
    return { value, lost };
  };

  part('plans', (x, key) => {
    let inner = false;
    const r = list(
      x,
      key,
      (y) => {
        const p = readStoredPlan(y);
        if (p && p.dropped > 0) inner = true;
        return p?.value ?? null;
      },
      (p) => p.id,
    );
    return { value: oneActive(r.value), lost: r.lost || inner };
  });
  part('sessions', (x, key) =>
    list(
      x,
      key,
      (y) => {
        const s = readSession(y);
        return s && s.status === 'xong' ? s : null;
      },
      (s) => s.id,
    ),
  );
  part('current', (x) => {
    const r = readCurrent(x);
    return { value: r.value, lost: r.dropped > 0 };
  });
  part('metrics', (x, key) => list(x, key, readMetric, (m) => m.id));
  part('setups', (x, key) => list(x, key, readSetup, (s) => s.exercise));

  const cur = data.current;
  if (cur && data.sessions.some((s) => s.id === cur.id)) {
    keep(`${LEGACY_PREFIX}current`, raws.get('current') ?? '');
    data.current = null;
  }
  for (const o of others) keep(o.key, o.raw);
  return { state: raws.size === 0 && others.length === 0 ? 'none' : 'found', data, broken };
}
