/**
 * Tracker Sức khỏe (D-120): năm luật tự chỉnh buổi tập. Buổi sau là hàm thuần của (lịch, nhật ký, sẵn sàng, hôm nay):
 * cùng đầu vào luôn ra cùng kết quả, không sửa lịch hay nhật ký, và mỗi thay đổi kèm một lý do đọc được
 * (lời chê số một của app tự chỉnh là "đổi tạ mà không nói vì sao").
 *
 * Năm luật: TĂNG (đủ đỉnh khoảng lần), GIẢM (hụt đáy nhiều buổi liền), SẴN SÀNG (mệt bớt hiệp, đau đổi bài),
 * TUẦN NHẸ (bớt hiệp), NGHỈ DÀI (giảm tạ buổi quay lại). Hai luật chạm nhau thì chọn phía an toàn: tạ thấp hơn, ít hiệp hơn.
 */
import { diffDays } from '../dates';
import {
  REGIONS,
  RULES,
  type Exercise,
  type ExerciseLog,
  type LoadUnit,
  type NextSession,
  type Plan,
  type PlanDay,
  type PlanItem,
  type Reason,
  type Readiness,
  type Region,
  type Session,
  type SetLog,
  type Target,
} from './types';

/** Làm tròn 2 chữ số: tránh 0,1 + 0,2 = 0,30000000000000004 hiện ra màn hình. */
const round2 = (n: number): number => Math.round(n * 100) / 100;

const isLoad = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;

function formatNum(n: number): string {
  return String(round2(n)).replace('.', ',');
}

/** "65 kg", "nấc 7", "thân người"; chưa có mức thì nói rõ để người dùng điền. */
export function formatLoad(load: number | null, unit: LoadUnit): string {
  if (unit === 'thân') return 'thân người';
  if (!isLoad(load)) return 'chưa có mức';
  return unit === 'nấc' ? `nấc ${formatNum(load)}` : `${formatNum(load)} kg`;
}

/** Một bước tăng giảm: "5 kg", "1 nấc" (khác `formatLoad` vì "Tăng nấc 1" đọc sai nghĩa). */
function formatStep(step: number, unit: LoadUnit): string {
  return unit === 'nấc' ? `${formatNum(step)} nấc` : `${formatNum(step)} kg`;
}

function formatGoal(reps: [number, number] | undefined, sec: number | undefined): string {
  if (reps) return reps[0] === reps[1] ? formatNum(reps[1]) : `${formatNum(reps[0])}–${formatNum(reps[1])}`;
  return `${formatNum(sec ?? 0)} giây`;
}

/** "3 × 10–12 · 65 kg", "3 × 12 · nấc 7", "3 × 40 giây · thân người". */
export function formatTarget(t: Target): string {
  return `${t.sets} × ${formatGoal(t.reps, t.sec)} · ${formatLoad(t.load, t.unit)}`;
}

const countWord = (n: number): string => (n === 2 ? 'hai' : String(n));

/** Phần của một bài dùng cho luật: số hiệp, khoảng lần hoặc số giây. */
interface Goal {
  sets: number;
  reps?: [number, number];
  sec?: number;
}

function goalOf(item: PlanItem): Goal {
  const sets = Number.isFinite(item.sets) ? Math.max(1, Math.floor(item.sets)) : 1;
  return { sets, reps: item.reps && [item.reps[0], item.reps[1]], sec: item.sec };
}

/** Cùng khoảng lần (hoặc cùng số giây): chỉ những lần như vậy mới so được mức tạ với nhau. */
function sameRange(a: Pick<Goal, 'reps' | 'sec'>, b: Pick<Goal, 'reps' | 'sec'>): boolean {
  if (a.reps) return !!b.reps && a.reps[0] === b.reps[0] && a.reps[1] === b.reps[1];
  return !b.reps && a.sec === b.sec;
}

/** Một "lần tập" của một bài: buổi đã xong có nhật ký bài đó, không bỏ, có ít nhất một hiệp xong, cùng khoảng lần. */
interface Time {
  session: Session;
  log: ExerciseLog;
  done: SetLog[];
  /** Số hiệp lịch ghi cho dòng này ở buổi đó. */
  sets: number;
}

const startOf = (s: Session): number => (Number.isFinite(s.startedAt) ? s.startedAt : -Infinity);

/** Buổi đã xong, mỗi thứ tự một buổi (trùng thì buổi bắt đầu sau thắng, rồi id lớn hơn), xếp theo thứ tự. Thứ tự hỏng bị bỏ. */
function finishedSessions(history: Session[]): Session[] {
  const byIndex = new Map<number, Session>();
  for (const s of history) {
    if (s.status !== 'xong' || !Number.isInteger(s.index) || s.index < 0) continue;
    const cur = byIndex.get(s.index);
    if (!cur || startOf(s) > startOf(cur) || (startOf(s) === startOf(cur) && s.id > cur.id)) byIndex.set(s.index, s);
  }
  return [...byIndex.values()].sort((a, b) => a.index - b.index);
}

const EMPTY_DAY: PlanDay = { id: '', name: '', items: [] };
const dayAt = (plan: Plan, k: number): PlanDay => (plan.days.length ? plan.days[k % plan.days.length] : EMPTY_DAY);

/**
 * Các lần tập của một bài, chỉ lấy lần có cùng khoảng lần với `goal` theo dòng lịch của chính buổi đó
 * (một bài ở buổi nặng 6–8 và buổi nhẹ 12–15 là hai mạch tạ riêng). Nhật ký thứ j có `planned` = X ứng với dòng thứ j có X.
 * Lần làm thay (máy bận, đau) tính cho bài đã tập thật, không tính cho bài theo lịch.
 */
function timesOf(plan: Plan, finished: Session[], exerciseId: string, goal: Goal): Time[] {
  const out: Time[] = [];
  for (const session of finished) {
    const items = dayAt(plan, session.index).items;
    const seen = new Map<string, number>();
    let found: Time | null = null;
    for (const log of session.exercises) {
      const j = seen.get(log.planned) ?? 0;
      seen.set(log.planned, j + 1);
      if (log.exercise !== exerciseId || log.skipped) continue;
      const item = items.filter((it) => it.exercise === log.planned)[j];
      if (!item) continue;
      const g = goalOf(item);
      if (!sameRange(g, goal)) continue;
      const done = log.sets.filter((s) => s.done);
      if (done.length > 0) found = { session, log, done, sets: g.sets };
    }
    if (found) out.push(found);
  }
  return out;
}

/** Mức của hiệp cuối có ghi mức: người dùng sửa tay thì lần sau đi tiếp từ số đã tập thật. */
function lastLoad(done: SetLog[]): number | null {
  for (let i = done.length - 1; i >= 0; i--) if (isLoad(done[i].load)) return done[i].load;
  return null;
}

const daysPerWeek = (plan: Plan): number => Math.max(1, Math.floor(plan.schedule.daysPerWeek) || 1);
const weekOf = (plan: Plan, index: number): number => Math.floor(index / daysPerWeek(plan)) + 1;
const cycleWeeks = (plan: Plan): number => (Number.isFinite(plan.weeks) ? Math.max(0, Math.floor(plan.weeks)) : 0);
const cycleTotal = (plan: Plan): number => cycleWeeks(plan) * daysPerWeek(plan);
const nextIndex = (finished: Session[]): number => (finished.length ? finished[finished.length - 1].index + 1 : 0);

const top = (g: Goal): number | null => (g.reps ? g.reps[1] : isLoad(g.sec) ? g.sec : null);
const bottom = (g: Goal): number | null => (g.reps ? g.reps[0] : isLoad(g.sec) ? g.sec : null);

/**
 * Luật TĂNG: N lần gần nhất đều là buổi thường (khỏe, không phải tuần nhẹ), còn sức, đủ số hiệp (lấy số lớn hơn giữa lịch hôm nay
 * và lịch buổi đó), mọi hiệp chạm đỉnh và (bài có tạ) mọi hiệp có ghi mức từ `base` trở lên.
 * Trả về số hiệp đã đủ để viết lý do, hoặc null.
 */
function hitTop(plan: Plan, times: Time[], goal: Goal, base: number | null): number | null {
  const n = RULES.confirmSessions;
  const t = top(goal);
  if (t === null || times.length < n) return null;
  const recent = times.slice(-n);
  const need = Math.max(goal.sets, ...recent.map((x) => x.sets));
  const ok = recent.every(
    ({ session, log, done }) =>
      done.length >= need &&
      done.every((s) => s.reps >= t && (base === null || (isLoad(s.load) && s.load >= base - 1e-9))) &&
      log.effort !== 0 &&
      session.readiness.kind === 'khỏe' &&
      !plan.deloadWeeks.includes(weekOf(plan, session.index)),
  );
  return ok ? need : null;
}

/** Luật GIẢM: N lần gần nhất đều có hiệp hụt đáy, cùng một mức tạ. Buổi mệt hay tuần nhẹ vẫn tính: phía an toàn. */
function missedBottom(times: Time[], goal: Goal): boolean {
  const n = RULES.dropAfterMisses;
  const b = bottom(goal);
  if (b === null || times.length < n) return false;
  const recent = times.slice(-n);
  const load = lastLoad(recent[0].done);
  return load !== null && recent.every(({ done }) => lastLoad(done) === load && done.some((s) => s.reps < b));
}

/**
 * Mức tạ sau khi nghỉ dài: 90% làm tròn xuống theo bước (bước 0 thì theo số nguyên), tối thiểu một bước
 * nhưng không bao giờ cao hơn mức đang có.
 */
function afterBreak(load: number, step: number): number {
  const unit = step > 0 ? step : 1;
  const cut = Math.max(unit, Math.floor((load * RULES.longBreakLoadFactor) / unit + 1e-9) * unit);
  return round2(Math.min(load, cut));
}

interface Progress {
  load: number | null;
  previous: SetLog[];
  reasons: Reason[];
}

/** TĂNG, GIẢM và gợi ý biến thể cho một bài, từ lịch sử cùng khoảng lần của chính bài đó. `fallback`: mức của lịch khi chưa tập. */
function progress(plan: Plan, finished: Session[], ex: Exercise, goal: Goal, fallback: number | null, allowUp: boolean): Progress {
  const times = timesOf(plan, finished, ex.id, goal);
  const last = times.at(-1);
  const previous = last ? last.done.map((s) => ({ reps: s.reps, load: s.load, done: s.done })) : [];
  const reasons: Reason[] = [];
  const when = RULES.confirmSessions === 1 ? 'buổi trước' : `${countWord(RULES.confirmSessions)} buổi liền`;
  const verified = (sets: number) => `${sets} × ${formatGoal(goal.reps && [goal.reps[1], goal.reps[1]], goal.sec)}`;

  if (ex.unit === 'thân') {
    // Bài thân người không có mức tạ; chạm đỉnh thì gợi ý biến thể khó hơn, không tự đổi bài.
    const next = ex.next ? plan.exercises.find((e) => e.id === ex.next) : undefined;
    const sets = allowUp && goal.reps && next ? hitTop(plan, times, goal, null) : null;
    if (next && sets !== null) reasons.push({ kind: 'biến thể', text: `Thử "${next.name}": ${when} đủ ${verified(sets)}` });
    return { load: null, previous, reasons };
  }

  const base = (last ? lastLoad(last.done) : null) ?? (isLoad(fallback) ? fallback : null);
  if (base === null) return { load: null, previous, reasons };
  const step = isLoad(ex.step) ? ex.step : 0;
  let load = base;
  if (step > 0 && missedBottom(times, goal)) {
    if (base > step) {
      load = round2(Math.max(base - step, step));
      const what = goal.reps ? `${formatNum(goal.reps[0])} lần` : `${formatNum(goal.sec ?? 0)} giây`;
      reasons.push({ kind: 'giảm', text: `Giảm ${formatStep(base - load, ex.unit)}: ${countWord(RULES.dropAfterMisses)} buổi liền chưa đủ ${what}` });
    }
  } else if (step > 0 && allowUp) {
    const sets = hitTop(plan, times, goal, base);
    if (sets !== null) {
      load = round2(base + step);
      reasons.push({ kind: 'tăng', text: `Tăng ${formatStep(step, ex.unit)}: ${when} đủ ${verified(sets)}` });
    }
  }
  return { load, previous, reasons };
}

/** Bài không có trong danh sách bài (bộ đọc đã chặn; phòng hờ): không tăng giảm, không vùng đau. */
function unknownExercise(id: string): Exercise {
  return { id, name: id, equipment: 'máy', unit: 'kg', step: 0, setup: [], regions: [], cues: [], alternatives: [] };
}

/** Bối cảnh hôm nay, dùng chung cho `nextSession` và `swapTarget`: mọi thứ tính từ dữ liệu, không đọc lại chữ của lý do. */
interface Today {
  plan: Plan;
  finished: Session[];
  total: number;
  index: number;
  deload: boolean;
  tired: boolean;
  pain: Region[];
  longBreak: boolean;
  breakDays: number;
  byId: Map<string, Exercise>;
}

function todayOf(plan: Plan, history: Session[], readiness: Readiness, today: string): Today {
  const finished = finishedSessions(history);
  const index = nextIndex(finished);
  // Nghỉ tính từ ngày tập gần nhất (ngày lớn nhất), không theo thứ tự buổi. Hôm nay sớm hơn ngày đó thì không phải nghỉ dài.
  const lastDate = finished.reduce<string | null>((m, s) => (m === null || s.date > m ? s.date : m), null);
  const breakDays = lastDate === null ? 0 : diffDays(today, lastDate);
  const byId = new Map<string, Exercise>();
  for (const e of plan.exercises) if (!byId.has(e.id)) byId.set(e.id, e);
  return {
    plan,
    finished,
    total: cycleTotal(plan),
    index,
    deload: plan.deloadWeeks.includes(weekOf(plan, index)),
    tired: readiness.kind === 'mệt',
    pain: readiness.kind === 'đau' ? readiness.regions : [],
    longBreak: lastDate !== null && breakDays > RULES.longBreakDays,
    breakDays,
    byId,
  };
}

const exerciseOf = (t: Today, id: string): Exercise => t.byId.get(id) ?? unknownExercise(id);
const hurts = (t: Today, e: Exercise): boolean => e.regions.some((r) => t.pain.includes(r));

/** "đang đau hông, gối" theo thứ tự vùng cố định; không biết vùng thì "đang đau". */
function painText(planned: Exercise, pain: Region[]): string {
  const where = REGIONS.filter((r) => planned.regions.includes(r) && pain.includes(r)).join(', ');
  return where ? `đang đau ${where}` : 'đang đau';
}

const painReason = (planned: Exercise, pain: Region[]): Reason => ({ kind: 'đau', text: `Đổi từ "${planned.name}": ${painText(planned, pain)}` });

function setsReason(kind: 'tuần nhẹ' | 'mệt', sets: number, planSets: number): Reason {
  const why = kind === 'tuần nhẹ' ? 'tuần nhẹ' : 'hôm nay hơi mệt';
  return { kind, text: sets < planSets ? `Bớt ${planSets - sets} hiệp: ${why}` : `Giữ ${sets} hiệp: ${why}` };
}

/**
 * Đề bài của một dòng lịch hôm nay, tập bằng bài `ex` (bài theo lịch hoặc bài thay thế). `first`: lý do đổi bài nếu có.
 * Bài thay thế dùng khoảng lần, số hiệp của dòng lịch nhưng mức tạ và lần trước của chính nó, và không bao giờ TĂNG.
 */
function buildTarget(t: Today, item: PlanItem, planned: Exercise, ex: Exercise, first: Reason[]): Target {
  const goal = goalOf(item);
  const substitute = ex.id !== planned.id;
  const allowUp = !t.tired && !t.deload && !t.longBreak && !substitute && !hurts(t, planned);
  const p = progress(t.plan, t.finished, ex, goal, substitute ? null : item.load, allowUp);
  const reasons: Reason[] = [...first, ...p.reasons];

  let load = p.load;
  if (t.longBreak && load !== null) {
    const before = load;
    load = afterBreak(load, isLoad(ex.step) ? ex.step : 0);
    reasons.push({ kind: 'nghỉ dài', text: `${load < before ? 'Giảm còn' : 'Giữ'} ${formatLoad(load, ex.unit)}: nghỉ ${t.breakDays} ngày` });
  }

  let sets = goal.sets;
  if (t.deload) {
    // Tuần nhẹ đã bớt hiệp; mệt nữa thì không bớt chồng lên.
    sets = Math.max(1, Math.round(goal.sets * RULES.deloadSetFactor));
    reasons.push(setsReason('tuần nhẹ', sets, goal.sets));
  } else if (t.tired) {
    sets = Math.max(1, goal.sets - RULES.tiredSetCut);
    reasons.push(setsReason('mệt', sets, goal.sets));
  }

  const out: Target = { exercise: ex.id, planned: planned.id, sets, load: ex.unit === 'thân' ? null : load, unit: ex.unit, restSec: item.restSec, previous: p.previous, reasons };
  if (goal.reps) out.reps = [goal.reps[0], goal.reps[1]];
  if (goal.sec !== undefined) out.sec = goal.sec;
  return out;
}

export function nextSession(plan: Plan, history: Session[], readiness: Readiness, today: string): NextSession {
  const t = todayOf(plan, history, readiness, today);
  const { index, total, deload } = t;

  if (index >= total) {
    // Chu kỳ đã đủ: trả buổi cuối của chu kỳ để màn hình còn tên buổi mà hiện.
    const day = dayAt(plan, Math.max(0, total - 1));
    return { finished: true, index: total, total, week: Math.max(1, cycleWeeks(plan)), deload: false, day, targets: [], dropped: [] };
  }

  const day = dayAt(plan, index);
  // Bài không bị đau giữ nguyên chỗ; bài thay thế không được trùng với chúng hay với nhau.
  const used = new Set(day.items.map((it) => exerciseOf(t, it.exercise)).filter((e) => !hurts(t, e)).map((e) => e.id));
  const targets: Target[] = [];
  const dropped: NextSession['dropped'] = [];

  for (const item of day.items) {
    const planned = exerciseOf(t, item.exercise);
    if (!hurts(t, planned)) {
      targets.push(buildTarget(t, item, planned, planned, []));
      continue;
    }
    const alt = planned.alternatives
      .map((id) => t.byId.get(id))
      .find((a): a is Exercise => a !== undefined && a.id !== planned.id && !hurts(t, a) && !used.has(a.id));
    if (!alt) {
      dropped.push({ planned: planned.id, reason: { kind: 'đau', text: `Bỏ "${planned.name}": ${painText(planned, t.pain)}, không có bài thay thế hợp` } });
      continue;
    }
    used.add(alt.id);
    targets.push(buildTarget(t, item, planned, alt, [painReason(planned, t.pain)]));
  }

  return { finished: false, index, total, week: weekOf(plan, index), deload, day, targets, dropped };
}

/**
 * Đổi bài giữa buổi (máy bận, hoặc đau phát ra lúc tập): đề bài tính lại như `nextSession` cho cùng dòng lịch hôm nay,
 * tập bằng bài `toExercise`, không bao giờ TĂNG. Đổi về đúng bài của lịch thì ra lại đúng đề bài của `nextSession`.
 * Bài lạ, đổi sang chính bài đang tập, hoặc không tìm được dòng lịch của đề bài: trả bản sao đề bài cũ.
 */
export function swapTarget(
  plan: Plan,
  history: Session[],
  target: Target,
  toExercise: string,
  ctx: { readiness: Readiness; today: string; why: 'máy bận' | 'đau' },
): Target {
  const t = todayOf(plan, history, ctx.readiness, ctx.today);
  const ex = t.byId.get(toExercise);
  // Dòng lịch của đề bài: cùng bài theo lịch, ưu tiên dòng cùng khoảng lần và thời gian nghỉ (một bài có thể có hai dòng).
  const items = dayAt(plan, t.index).items.filter((it) => it.exercise === target.planned);
  const item = items.find((it) => sameRange(goalOf(it), target) && it.restSec === target.restSec) ?? items[0];
  if (!ex || ex.id === target.exercise || !item) {
    return { ...target, reps: target.reps && [target.reps[0], target.reps[1]], previous: target.previous.map((s) => ({ ...s })), reasons: target.reasons.map((r) => ({ ...r })) };
  }
  const planned = exerciseOf(t, target.planned);
  const first: Reason[] = [];
  if (ex.id !== planned.id) {
    // Bài theo lịch đang đau thì lý do thật vẫn là đau, dù lần đổi này vì máy của bài thay thế bận.
    if (hurts(t, planned) || ctx.why === 'đau') first.push(painReason(planned, t.pain));
    else first.push({ kind: 'máy bận', text: `Đổi từ "${planned.name}": máy bận` });
  }
  return buildTarget(t, item, planned, ex, first);
}

/** Tiến độ chu kỳ cho giao diện: số buổi đã xong (mỗi thứ tự tính một lần), tuần của buổi sắp tới (không quá số tuần), số buổi còn. */
export function cycleProgress(plan: Plan, history: Session[]): { done: number; total: number; week: number; weeks: number; remaining: number } {
  const finished = finishedSessions(history);
  const total = cycleTotal(plan);
  const weeks = cycleWeeks(plan);
  const next = nextIndex(finished);
  return { done: finished.length, total, week: Math.max(1, Math.min(weekOf(plan, next), weeks)), weeks, remaining: Math.max(0, total - next) };
}
