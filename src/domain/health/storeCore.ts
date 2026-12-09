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
import { resolveImages } from './plan';
import { sanitizeSvg } from './svg';
import {
  LIMITS,
  LOAD_UNITS,
  REGIONS,
  WORKOUT_FORMAT,
  WORKOUT_VERSION,
  type BodyMetric,
  type Effort,
  type ExerciseLog,
  type MachineSetup,
  type NextSession,
  type Plan,
  type Readiness,
  type Region,
  type Session,
  type SetLog,
  type Target,
} from './types';

export interface StoredPlan {
  id: string;
  plan: Plan;
  /** Lúc nhập (ms). */
  importedAt: number;
  active: boolean;
}

export interface HealthData {
  plans: StoredPlan[];
  /** Buổi đã xong (status 'xong'), mọi lịch. */
  sessions: Session[];
  /** Buổi đang tập dở, nếu có (status 'đang tập'). */
  current: Session | null;
  metrics: BodyMetric[];
  setups: MachineSetup[];
}

export const EMPTY_HEALTH: HealthData = { plans: [], sessions: [], current: null, metrics: [], setups: [] };

/** File xuất của cả kho: máy chính dùng để chuyển sang Dexie, test dùng để so. */
export const HEALTH_EXPORT_FORMAT = 'orbit.health';
export const HEALTH_EXPORT_VERSION = 1;
export interface HealthExport extends HealthData {
  format: typeof HEALTH_EXPORT_FORMAT;
  version: typeof HEALTH_EXPORT_VERSION;
}

/** Cân nặng nhận được (kg). Ngoài khoảng này gần như chắc là gõ nhầm. */
export const KG_MIN = 20;
export const KG_MAX = 300;
/** Trần độ dài một số chỉnh máy ("5", "3 lỗ") và ghi chú cuối buổi. */
const SETUP_VALUE_CHARS = 12;

/** Lỗi do dữ liệu đưa vào sai (không phải do bộ nhớ): nơi gọi báo lại cho người dùng, không thử lại. */
export class HealthDataError extends Error {}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === 'string';
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const round2 = (n: number): number => Math.round(n * 100) / 100;

// ───────────────────────── Lịch ─────────────────────────

/** Lịch đang dùng; không có lịch nào thì null. */
export function activePlanOf(d: HealthData): StoredPlan | null {
  return d.plans.find((p) => p.active) ?? null;
}

/**
 * Lưu một lịch vừa nhập. Hình "same" lấy từ lịch đang dùng (resolveImages). `activate` hoặc chưa có lịch nào đang dùng thì
 * lịch mới thành lịch đang dùng; buổi đang tập dở của lịch cũ khi đó bị bỏ (một buổi dở không có nghĩa với lịch khác).
 */
export function savePlan(d: HealthData, plan: Plan, opts: { activate: boolean }, id: string, now: number): { data: HealthData; stored: StoredPlan } {
  const previous = activePlanOf(d);
  const activate = opts.activate || previous === null;
  const stored: StoredPlan = { id, plan: resolveImages(plan, previous?.plan ?? null), importedAt: now, active: activate };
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
 */
export function prefillLog(t: Target): ExerciseLog {
  const fallback = t.reps ? t.reps[0] : (t.sec ?? 0);
  const sets: SetLog[] = Array.from({ length: Math.max(1, t.sets) }, (_, i) => ({
    reps: t.previous[i]?.reps ?? fallback,
    load: t.load,
    done: false,
  }));
  return { exercise: t.exercise, planned: t.planned, sets };
}

/** Nhật ký của cả buổi theo thứ tự dòng lịch: bài bị bỏ vì đau vẫn có một dòng `skipped`, để nhật ký chép cho Claude thấy. */
export function prefillLogs(next: NextSession): ExerciseLog[] {
  const out: ExerciseLog[] = [];
  let ti = 0;
  for (const item of next.day.items) {
    const t = next.targets[ti];
    if (t && t.planned === item.exercise) {
      out.push(prefillLog(t));
      ti += 1;
    } else if (next.dropped.some((x) => x.planned === item.exercise)) {
      out.push({ exercise: item.exercise, planned: item.exercise, sets: [], skipped: 'đau' });
    }
  }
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
  return { data: { ...d, metrics: [...d.metrics.filter((m) => m !== same), metric] }, metric };
}

export function deleteMetric(d: HealthData, id: string): HealthData {
  return d.metrics.some((m) => m.id === id) ? { ...d, metrics: d.metrics.filter((m) => m.id !== id) } : d;
}

/** Nhớ số chỉnh máy của một bài. Ô để trống bị bỏ; không còn ô nào thì quên bài đó. */
export function saveSetup(d: HealthData, exercise: string, values: Record<string, string>): HealthData {
  const clean = cleanSetupValues(values);
  const rest = d.setups.filter((s) => s.exercise !== exercise);
  return { ...d, setups: Object.keys(clean).length ? [...rest, { exercise, values: clean }] : rest };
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
  return { reps: x.reps, load: x.load, done: x.done };
}

function readExerciseLog(x: unknown): ExerciseLog | null {
  if (!isObj(x) || !isStr(x.exercise) || !isStr(x.planned) || !Array.isArray(x.sets)) return null;
  const sets = x.sets.map(readSetLog);
  if (sets.some((s) => s === null)) return null;
  const out: ExerciseLog = { exercise: x.exercise, planned: x.planned, sets: sets as SetLog[] };
  if (x.effort === 0 || x.effort === 1 || x.effort === 2) out.effort = x.effort as Effort;
  if (x.skipped === 'đau' || x.skipped === 'máy bận' || x.skipped === 'khác') out.skipped = x.skipped;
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
  return out;
}

/**
 * Lịch đã lưu: lịch do chính app ghi (đã qua bộ đọc lúc nhập), nên chỉ kiểm khung và dựng lại; hình SVG qua bộ lọc lần nữa
 * vì nó sẽ vào `<img>` (hình hỏng thì bỏ hình, không bỏ cả lịch).
 */
function readPlan(x: unknown): Plan | null {
  if (!isObj(x) || x.format !== WORKOUT_FORMAT || x.version !== WORKOUT_VERSION) return null;
  if (!isStr(x.title) || !isNum(x.weeks) || !isStr(x.startDate) || !isObj(x.schedule) || !Array.isArray(x.exercises) || !Array.isArray(x.days)) return null;
  if (!isNum(x.schedule.daysPerWeek) || !Array.isArray(x.schedule.weekdays) || !Array.isArray(x.deloadWeeks)) return null;
  const exercises: Plan['exercises'] = [];
  for (const e of x.exercises) {
    if (!isObj(e) || !isStr(e.id) || !isStr(e.name) || !isStr(e.equipment) || !LOAD_UNITS.includes(e.unit as never) || !isNum(e.step)) return null;
    const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isStr) : []);
    const ex: Plan['exercises'][number] = {
      id: e.id,
      name: e.name,
      equipment: e.equipment as Plan['exercises'][number]['equipment'],
      unit: e.unit as Plan['exercises'][number]['unit'],
      step: e.step,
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
  const days: Plan['days'] = [];
  for (const day of x.days) {
    if (!isObj(day) || !isStr(day.id) || !isStr(day.name) || !Array.isArray(day.items)) return null;
    const items: Plan['days'][number]['items'] = [];
    for (const it of day.items) {
      if (!isObj(it) || !isStr(it.exercise) || !isNum(it.sets) || !isNum(it.restSec) || (it.load !== null && !isNum(it.load))) return null;
      const item: Plan['days'][number]['items'][number] = { exercise: it.exercise, sets: it.sets, load: it.load, restSec: it.restSec };
      if (Array.isArray(it.reps) && it.reps.length === 2 && isNum(it.reps[0]) && isNum(it.reps[1])) item.reps = [it.reps[0], it.reps[1]];
      else if (isNum(it.sec)) item.sec = it.sec;
      else return null;
      items.push(item);
    }
    days.push({ id: day.id, name: day.name, items });
  }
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
  return plan;
}

function readList<T>(x: unknown, one: (y: unknown) => T | null): Read<T[]> {
  if (!Array.isArray(x)) return { value: [], dropped: x === undefined || x === null ? 0 : 1 };
  const value: T[] = [];
  let dropped = 0;
  for (const y of x) {
    const v = one(y);
    if (v === null) dropped += 1;
    else value.push(v);
  }
  return { value, dropped };
}

export function readPlans(x: unknown): Read<StoredPlan[]> {
  const r = readList(x, (y): StoredPlan | null => {
    if (!isObj(y) || !isStr(y.id) || !isNum(y.importedAt)) return null;
    const plan = readPlan(y.plan);
    return plan ? { id: y.id, plan, importedAt: y.importedAt, active: y.active === true } : null;
  });
  // Đúng một lịch đang dùng: thiếu thì lấy lịch nhập gần nhất, thừa thì giữ cái đầu.
  let seen = false;
  const value = r.value.map((p) => {
    const active = p.active && !seen;
    if (active) seen = true;
    return active === p.active ? p : { ...p, active };
  });
  if (!seen && value.length > 0) {
    const latest = value.reduce((a, b) => (b.importedAt > a.importedAt ? b : a));
    return { value: value.map((p) => (p === latest ? { ...p, active: true } : p)), dropped: r.dropped };
  }
  return { value, dropped: r.dropped };
}

export function readSessions(x: unknown): Read<Session[]> {
  return readList(x, (y) => {
    const s = readSession(y);
    return s && s.status === 'xong' ? s : null;
  });
}

export function readCurrent(x: unknown): Read<Session | null> {
  if (x === null || x === undefined) return { value: null, dropped: 0 };
  const s = readSession(x);
  return s && s.status === 'đang tập' ? { value: s, dropped: 0 } : { value: null, dropped: 1 };
}

export function readMetrics(x: unknown): Read<BodyMetric[]> {
  return readList(x, (y) =>
    isObj(y) && isStr(y.id) && isISODate(y.date) && isNum(y.kg) && y.kg >= KG_MIN && y.kg <= KG_MAX ? { id: y.id, date: y.date, kg: y.kg } : null,
  );
}

export function readSetups(x: unknown): Read<MachineSetup[]> {
  return readList(x, (y) => (isObj(y) && isStr(y.exercise) && isObj(y.values) ? { exercise: y.exercise, values: cleanSetupValues(y.values) } : null));
}

// ───────────────────────── Xuất, nhập cả kho ─────────────────────────

export function exportAll(d: HealthData): HealthExport {
  // Bản sao sâu: nơi nhận (máy chính, test) sửa thoải mái mà không chạm dữ liệu đang hiện.
  return JSON.parse(JSON.stringify({ format: HEALTH_EXPORT_FORMAT, version: HEALTH_EXPORT_VERSION, ...d })) as HealthExport;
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
  if (x.version !== HEALTH_EXPORT_VERSION) throw new HealthDataError(`File dữ liệu Sức khỏe bản ${String(x.version)} chưa đọc được`);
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
