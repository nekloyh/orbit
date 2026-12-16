/**
 * Tracker Sức khỏe (D-120): phép tính cho hai tab Lịch và Tiến bộ. Thuần, không React, không DOM, không sửa dữ liệu vào.
 * Mọi thứ tính từ (lịch, nhật ký các buổi, cân nặng, hôm nay); chữ hiện ra cũng dựng ở đây để test được.
 *
 * Tiến độ tính theo số buổi, không theo ngày: buổi thứ k (đếm từ 0) thuộc tuần `floor(k / daysPerWeek) + 1`.
 * Buổi "đã tập" là buổi `status === 'xong'`; mỗi thứ tự một buổi (trùng thì buổi bắt đầu sau thắng, như engine.ts).
 */
import { addDays, diffDays, formatDMShort, weekStart, weekday } from '../dates';
import { cycleProgress, logGoal, ruleSets, type Goal } from './engine';
import { RULES, type BodyMetric, type Effort, type Exercise, type ExerciseLog, type LoadUnit, type Plan, type PlanDay, type Readiness, type Session, type SetLog } from './types';
import { regionList } from './view';

const round2 = (n: number): number => Math.round(n * 100) / 100;
/** Số hiện ra với dấu phẩy thập phân: 7,5 chứ không phải 7.5. */
const num = (n: number): string => String(round2(n)).replace('.', ',');
const hasLoad = (x: number | null | undefined): x is number => typeof x === 'number' && Number.isFinite(x) && x > 0;

// ───────────────────────── Ngày ─────────────────────────

/** 1 = thứ Hai … 7 = Chủ nhật (như `schedule.weekdays`): "T2" … "T7", "CN". */
export function weekdayLabel(wd: number): string {
  return wd === 7 || wd === 0 ? 'CN' : `T${wd + 1}`;
}

/** "T2 14/12": thứ viết tắt và ngày/tháng (khác năm với `today` thì thêm năm). */
export function dateLabel(date: string, today?: string): string {
  return `${weekdayLabel(weekday(date))} ${formatDMShort(date, today)}`;
}

// ───────────────────────── Buổi đã tập ─────────────────────────

const startOf = (s: Session): number => (Number.isFinite(s.startedAt) ? s.startedAt : -Infinity);

/** Buổi đã xong, mỗi thứ tự một buổi (trùng thì buổi bắt đầu sau thắng, rồi id lớn hơn), xếp theo thứ tự. Buổi đang tập, thứ tự hỏng bị bỏ. */
export function finishedSessions(history: readonly Session[]): Session[] {
  const byIndex = new Map<number, Session>();
  for (const s of history) {
    if (s.status !== 'xong' || !Number.isInteger(s.index) || s.index < 0) continue;
    const cur = byIndex.get(s.index);
    if (!cur || startOf(s) > startOf(cur) || (startOf(s) === startOf(cur) && s.id > cur.id)) byIndex.set(s.index, s);
  }
  return [...byIndex.values()].sort((a, b) => a.index - b.index);
}

const daysPerWeek = (plan: Plan): number => Math.max(1, Math.floor(plan.schedule.daysPerWeek) || 1);
const cycleWeeks = (plan: Plan): number => (Number.isFinite(plan.weeks) ? Math.max(0, Math.floor(plan.weeks)) : 0);
const dayAt = (plan: Plan, k: number): PlanDay | undefined => (plan.days.length ? plan.days[k % plan.days.length] : undefined);

/**
 * Mục tiêu thật của nhật ký thứ `logIdx` của buổi, như engine.ts (`logGoal`): dòng lịch theo `row` (dữ liệu cũ thì theo vị trí),
 * tập bằng bài đã tập thật; bài giữ làm thay cho bài có lần thì tính bằng giây.
 */
const goalOf = (plan: Plan, session: Session, logIdx: number): Goal | undefined => logGoal(plan, session, logIdx);

const isTimed = (g: Goal | undefined): boolean => !!g && g.sec !== undefined && !g.reps;

function exerciseById(plan: Plan, id: string): Exercise {
  return plan.exercises.find((e) => e.id === id) ?? { id, name: id, equipment: 'máy', unit: 'kg', step: 0, setup: [], regions: [], cues: [], alternatives: [] };
}

/** Bài đã tập thật (không bỏ, có ít nhất một hiệp xong). */
const performed = (log: ExerciseLog): boolean => !log.skipped && log.sets.some((s) => s.done);

// ───────────────────────── Tóm tắt một buổi ─────────────────────────

export interface SessionStats {
  /** Số bài đã tập (không tính bài bỏ, bài không xong hiệp nào). */
  exercises: number;
  /** Hiệp của đề bài đã tích, của các bài không bỏ. Hiệp thêm không vào tử số lẫn mẫu số, như màn Đang tập (sessionView.ts). */
  setsDone: number;
  /** Số hiệp của đề bài của các bài không bỏ. */
  setsTotal: number;
  /** Số phút từ lúc bắt đầu tới lúc xong; null khi không có hoặc vô lý (quên bấm xong, dài hơn 5 giờ). */
  minutes: number | null;
}

export function sessionStats(session: Session): SessionStats {
  let exercises = 0;
  let setsDone = 0;
  let setsTotal = 0;
  for (const log of session.exercises) {
    if (log.skipped) continue;
    if (log.sets.some((s) => s.done)) exercises++;
    const planned = log.sets.filter((s) => s.extra !== true);
    setsDone += planned.filter((s) => s.done).length;
    setsTotal += planned.length;
  }
  let minutes: number | null = null;
  if (typeof session.finishedAt === 'number' && Number.isFinite(session.finishedAt) && Number.isFinite(session.startedAt)) {
    const m = Math.round((session.finishedAt - session.startedAt) / 60_000);
    if (m >= 1 && m <= 300) minutes = m;
  }
  return { exercises, setsDone, setsTotal, minutes };
}

/** "5 bài · 14/15 hiệp · 42 phút" (không có số phút thì bỏ đoạn cuối). */
export function sessionStatsText(session: Session): string {
  const s = sessionStats(session);
  const parts = [`${s.exercises} bài`, `${s.setsDone}/${s.setsTotal} hiệp`];
  if (s.minutes !== null) parts.push(`${s.minutes} phút`);
  return parts.join(' · ');
}

/** Nhãn sẵn sàng của buổi; khỏe thì null (không cần nói). */
export function readinessLabel(r: Readiness): string | null {
  if (r.kind === 'khỏe') return null;
  if (r.kind === 'mệt') return 'Hơi mệt';
  return r.regions.length > 0 ? `Đau ${regionList(r.regions)}` : 'Đau';
}

export function effortLabel(e: Effort): string {
  return e === 0 ? 'hết sức' : e === 1 ? 'còn 1–2 lần' : 'còn từ 3 lần';
}

const SKIP_TEXT = { đau: 'Bỏ vì đau', 'máy bận': 'Bỏ vì máy bận', khác: 'Bỏ qua' } as const;

// ───────────────────────── Chữ của các hiệp ─────────────────────────

/**
 * Các hiệp đã xong thành một dòng, gom các hiệp liền nhau cùng mức tạ:
 * kg "65 kg × 12, 12, 11" · nấc "nấc 7 × 10, 9" · thân người "12, 11, 10 lần" · giữ tư thế "40 giây × 3" (hoặc "40, 35, 30 giây").
 * Hiệp chưa xong không hiện. Không hiệp nào xong thì "".
 */
export function formatSets(sets: readonly SetLog[], unit: LoadUnit, timed: boolean): string {
  const done = sets.filter((s) => s.done);
  if (done.length === 0) return '';
  if (timed) {
    const secs = done.map((s) => s.reps);
    return secs.every((x) => x === secs[0]) ? `${num(secs[0])} giây × ${secs.length}` : `${secs.map(num).join(', ')} giây`;
  }
  // Mỗi đợt: mức tạ (null khi thân người hay chưa ghi mức) và số lần của các hiệp liền nhau cùng mức.
  const runs: { load: number | null; reps: number[] }[] = [];
  for (const s of done) {
    const load = unit !== 'thân' && hasLoad(s.load) ? s.load : null;
    const last = runs.at(-1);
    if (last && last.load === load) last.reps.push(s.reps);
    else runs.push({ load, reps: [s.reps] });
  }
  return runs
    .map(({ load, reps }) => {
      const list = reps.map(num).join(', ');
      if (load === null) return `${list} lần`;
      return `${unit === 'nấc' ? `nấc ${num(load)}` : `${num(load)} kg`} × ${list}`;
    })
    .join(' · ');
}

export interface LogLine {
  exercise: string;
  name: string;
  /** Tên bài theo lịch khi đã tập bài khác (máy bận, đau). */
  replaced?: string;
  /** "65 kg × 12, 12, 11"; bài bỏ thì các hiệp đã tích trước khi bỏ ("" khi không có hiệp nào). */
  sets: string;
  effort?: string;
  /** "Bỏ vì đau"… */
  skipped?: string;
}

/**
 * Từng bài của một buổi thành dòng để hiện, theo thứ tự nhật ký. Bài bỏ giữa chừng vẫn hiện các hiệp đã tích trước khi bỏ (đã
 * tập là vào lịch sử; luật vẫn coi bài là bỏ), không có câu còn sức.
 */
export function sessionLines(plan: Plan, session: Session): LogLine[] {
  return session.exercises.map((log, i) => {
    const ex = exerciseById(plan, log.exercise);
    const line: LogLine = { exercise: ex.id, name: ex.name, sets: '' };
    if (log.planned !== log.exercise) line.replaced = exerciseById(plan, log.planned).name;
    const sets = log.sets.some((s) => s.done) ? formatSets(log.sets, ex.unit, isTimed(goalOf(plan, session, i))) : '';
    line.sets = sets;
    if (log.skipped) {
      line.skipped = SKIP_TEXT[log.skipped];
      return line;
    }
    if (log.effort !== undefined && line.sets) line.effort = effortLabel(log.effort);
    return line;
  });
}

/**
 * Lời hỏi trước khi xóa một buổi đã tập (Nhật ký buổi → Xóa buổi này): nói đúng việc sẽ xảy ra với tiến độ. Xóa buổi cuối thì buổi
 * kế tiếp lùi lại; xóa buổi giữa thì buổi đó thành chưa tập, các buổi sau giữ nguyên (buổi kế tiếp tính từ buổi cuối, engine.ts).
 */
export function deleteSessionText(plan: Plan, history: readonly Session[], session: Session): string {
  const finished = finishedSessions(history);
  const parts = ['Các hiệp đã ghi của buổi này sẽ mất.'];
  if (finished.at(-1)?.id === session.id) {
    const prev = finished.at(-2);
    const next = prev ? prev.index + 1 : 0;
    // Tên buổi đã mở đầu bằng "Buổi" ("Buổi A") thì không lặp chữ: "lùi về Buổi A (số 4)"; tên khác: "lùi về Thân trên (buổi 4)".
    const name = dayAt(plan, next)?.name.trim() || `Buổi ${next + 1}`;
    const tag = /^buổi(?![\p{L}\p{N}])/iu.test(name.normalize('NFC')) ? 'số' : 'buổi';
    parts.push(`Buổi kế tiếp lùi về ${name} (${tag} ${next + 1}).`);
  } else {
    parts.push('Buổi này thành chưa tập; các buổi sau giữ nguyên.');
  }
  // Xóa xong có Hoàn tác trên thông báo (M-34), nên lời hỏi không còn câu "Không hoàn tác được".
  return parts.join(' ');
}

// ───────────────────────── Lịch theo tuần ─────────────────────────

export interface WeekSlot {
  /** Thứ tự buổi trong chu kỳ, đếm từ 0. */
  index: number;
  dayName: string;
  state: 'done' | 'next' | 'later';
  session?: Session;
  /** Thứ gợi ý theo `schedule.weekdays` (1 = thứ Hai … 7 = Chủ nhật). */
  weekday?: number;
}

export interface WeekBlock {
  /** Đếm từ 1. */
  week: number;
  deload: boolean;
  /** Tuần của buổi kế tiếp. */
  current: boolean;
  done: number;
  total: number;
  slots: WeekSlot[];
}

/** Mọi tuần của chu kỳ, mỗi tuần một ô cho mỗi buổi. Buổi ngoài chu kỳ (thứ tự ≥ tổng số buổi) không hiện. */
export function buildWeeks(plan: Plan, history: readonly Session[]): WeekBlock[] {
  const per = daysPerWeek(plan);
  const weeks = cycleWeeks(plan);
  const finished = finishedSessions(history);
  const byIndex = new Map(finished.map((s) => [s.index, s]));
  const next = finished.length ? finished[finished.length - 1].index + 1 : 0;
  const blocks: WeekBlock[] = [];
  for (let w = 1; w <= weeks; w++) {
    const slots: WeekSlot[] = [];
    for (let j = 0; j < per; j++) {
      const index = (w - 1) * per + j;
      const session = byIndex.get(index);
      const wd = plan.schedule.weekdays[j];
      slots.push({
        index,
        dayName: dayAt(plan, index)?.name ?? `Buổi ${index + 1}`,
        state: session ? 'done' : index === next ? 'next' : 'later',
        session,
        weekday: typeof wd === 'number' ? wd : undefined,
      });
    }
    blocks.push({ week: w, deload: plan.deloadWeeks.includes(w), current: Math.floor(next / per) + 1 === w, done: slots.filter((s) => s.state === 'done').length, total: per, slots });
  }
  return blocks;
}

export interface CycleHero {
  done: number;
  total: number;
  week: number;
  weeks: number;
  /** Hết chu kỳ: không còn buổi kế tiếp. */
  finished: boolean;
  /** Buổi kế tiếp rơi vào tuần nhẹ. */
  deload: boolean;
}

export function cycleHero(plan: Plan, history: readonly Session[]): CycleHero {
  const p = cycleProgress(plan, [...history]);
  const finished = p.remaining === 0;
  return { done: p.done, total: p.total, week: p.week, weeks: p.weeks, finished, deload: !finished && plan.deloadWeeks.includes(p.week) };
}

/** "Tuần 3/6" (+ " · tuần nhẹ"); hết chu kỳ thì "Hết chu kỳ". */
export function weekLine(h: CycleHero): string {
  if (h.finished) return 'Hết chu kỳ';
  return `Tuần ${h.week}/${h.weeks}${h.deload ? ' · tuần nhẹ' : ''}`;
}

/**
 * Dòng nghỉ dài: buổi gần nhất cách `today` quá `RULES.longBreakDays` ngày thì báo luật nghỉ dài sẽ chạy; còn lại null.
 * `history` nên gồm buổi của mọi lịch (như engine.ts: ngày tập gần nhất tính trên mọi lịch). Không nêu con số: luật giảm
 * về bước gần nhất nên mỗi bài giảm khác nhau, có bài giữ mức (bước máy quá thô); số thật nằm ở lý do của từng bài.
 */
export function breakLine(history: readonly Session[], today: string): string | null {
  const finished = finishedSessions(history);
  if (finished.length === 0) return null;
  // Như engine.ts: nghỉ tính từ ngày tập lớn nhất, không theo thứ tự buổi.
  const last = finished.reduce((m, s) => (s.date > m ? s.date : m), finished[0].date);
  const days = diffDays(today, last);
  if (days <= RULES.longBreakDays) return null;
  return `Đã nghỉ ${days} ngày: buổi tới tập nhẹ hơn, mức tạ ghi ở từng bài`;
}

// ───────────────────────── Mức tạ từng bài ─────────────────────────

export interface ExercisePoint {
  /** Thứ tự buổi. */
  index: number;
  date: string;
  /** Các hiệp đã xong. */
  sets: SetLog[];
  setsText: string;
  effort?: string;
  /** Mức tạ cao nhất của buổi (kg hoặc nấc); null khi tập thân người hay không ghi mức. */
  load: number | null;
  /** Số lần (hoặc giây) cao nhất. */
  best: number;
  timed: boolean;
  /** Đáy khoảng lần của dòng lịch hôm đó (số giây với bài giữ); null khi không biết. */
  bottom: number | null;
  /** Các dòng khác của cùng bài trong buổi đó (một bài hai dòng): không hiện, nhưng `bestSet` vẫn xét hiệp của chúng. */
  others?: Pick<ExercisePoint, 'sets' | 'bottom'>[];
  /** Tên bài theo lịch khi buổi đó tập thay. */
  replaced?: string;
  /** Có hiệp hụt đáy khoảng lần. */
  missed: boolean;
}

export type Metric = 'load' | 'reps' | 'sec';

export interface ExerciseProgress {
  exercise: Exercise;
  metric: Metric;
  /** Theo thứ tự buổi, cũ trước. */
  points: ExercisePoint[];
  /** Giá trị theo từng buổi (mức tạ, số lần hay số giây tùy `metric`). */
  values: number[];
  first: number;
  latest: number;
  /** "50 → 65 kg", "nấc 5 → 7", "10 → 14 lần", "30 → 45 giây"; chỉ một giá trị thì "65 kg". */
  trend: string;
  /** Giá trị mới nhất cao hơn lần đầu. */
  up: boolean;
  /** Hai buổi gần nhất đều có hiệp hụt đáy khoảng lần. */
  stalled: boolean;
}

function pointOf(plan: Plan, session: Session, logIdx: number, ex: Exercise): ExercisePoint | null {
  const log = session.exercises[logIdx];
  if (!performed(log)) return null;
  const goal = goalOf(plan, session, logIdx);
  const timed = isTimed(goal);
  const sets = log.sets.filter((s) => s.done).map((s) => ({ ...s }));
  const loads = sets.map((s) => s.load).filter(hasLoad);
  const bottom = goal ? (timed ? (goal.sec ?? null) : (goal.reps?.[0] ?? null)) : null;
  const p: ExercisePoint = {
    index: session.index,
    date: session.date,
    sets,
    setsText: formatSets(sets, ex.unit, timed),
    load: ex.unit !== 'thân' && loads.length ? Math.max(...loads) : null,
    best: Math.max(...sets.map((s) => s.reps)),
    timed,
    bottom,
    // Hụt đáy chỉ xét hiệp luật chấm (engine.ts `ruleSets`): hiệp thêm ít lần hơn không làm bài thành "đứng mức".
    missed: bottom !== null && ruleSets(log).some((s) => s.reps < bottom),
  };
  if (log.effort !== undefined) p.effort = effortLabel(log.effort);
  if (log.planned !== log.exercise) p.replaced = exerciseById(plan, log.planned).name;
  return p;
}

/** Điểm `a` nặng hơn `b` (cùng buổi): mức cao hơn (không ghi mức là thấp nhất), cùng mức thì số lần (hay giây) cao hơn. */
function heavier(a: ExercisePoint, b: ExercisePoint): boolean {
  const la = a.load ?? -Infinity;
  const lb = b.load ?? -Infinity;
  return la > lb || (la === lb && a.best > b.best);
}

function valueText(metric: Metric, unit: LoadUnit, v: number): string {
  if (metric === 'sec') return `${num(v)} giây`;
  if (metric === 'reps') return `${num(v)} lần`;
  return unit === 'nấc' ? `nấc ${num(v)}` : `${num(v)} kg`;
}

export function trendText(metric: Metric, unit: LoadUnit, first: number, latest: number): string {
  if (first === latest) return valueText(metric, unit, latest);
  if (metric === 'sec') return `${num(first)} → ${num(latest)} giây`;
  if (metric === 'reps') return `${num(first)} → ${num(latest)} lần`;
  return unit === 'nấc' ? `nấc ${num(first)} → ${num(latest)}` : `${num(first)} → ${num(latest)} kg`;
}

/**
 * Mỗi bài có ít nhất một lần tập xong, theo thứ tự bài trong lịch (bài lạ xếp cuối theo thứ tự gặp). Lần tập thay (máy bận, đau)
 * tính cho bài đã tập thật. Bài giữ tư thế đo bằng giây; bài thân người hay không ghi mức đo bằng số lần tốt nhất; còn lại đo bằng mức tạ.
 */
export function exerciseProgress(plan: Plan, history: readonly Session[]): ExerciseProgress[] {
  const finished = finishedSessions(history);
  const points = new Map<string, ExercisePoint[]>();
  for (const s of finished) {
    s.exercises.forEach((log, i) => {
      const p = pointOf(plan, s, i, exerciseById(plan, log.exercise));
      if (!p) return;
      const list = points.get(log.exercise) ?? [];
      // Một bài hai dòng trong một buổi (6–8 lần 80 kg và 12–15 lần 50 kg): mỗi buổi một điểm, là dòng nặng hơn (cùng mức thì
      // dòng nhiều lần hơn). Không theo thứ tự nhật ký: "làm sau" dời dòng nặng xuống cuối thì điểm vẫn vậy.
      const cur = list.at(-1);
      if (cur?.index !== p.index) list.push(p);
      else {
        const [top, under] = heavier(p, cur) ? [p, cur] : [cur, p];
        // Dòng đo bằng giây không so với dòng đo bằng lần.
        const others = [...(cur.others ?? []), ...(under.timed === top.timed ? [{ sets: under.sets, bottom: under.bottom }] : [])];
        list[list.length - 1] = { ...top, ...(others.length ? { others } : {}) };
      }
      points.set(log.exercise, list);
    });
  }
  const order = plan.exercises.map((e) => e.id);
  const ids = [...points.keys()].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    return (ia < 0 ? Infinity : ia) - (ib < 0 ? Infinity : ib);
  });
  return ids.map((id) => {
    const ex = exerciseById(plan, id);
    const all = points.get(id) ?? [];
    // Không so số lần với số giây: bài đo bằng giây (lần gần nhất đo bằng giây) chỉ lấy các lần đo bằng giây, và ngược lại.
    const timed = all.at(-1)?.timed ?? false;
    const pts = all.filter((p) => p.timed === timed);
    const metric: Metric = timed ? 'sec' : ex.unit === 'thân' || pts.every((p) => p.load === null) ? 'reps' : 'load';
    const values = pts.map((p) => (metric === 'load' ? (p.load ?? 0) : p.best));
    const first = values[0];
    const latest = values[values.length - 1];
    const last2 = pts.slice(-2);
    return {
      exercise: ex,
      metric,
      points: pts,
      values,
      first,
      latest,
      trend: trendText(metric, ex.unit, first, latest),
      up: latest > first,
      stalled: last2.length === 2 && last2.every((p) => p.missed),
    };
  });
}

export interface RecordLine {
  exercise: string;
  name: string;
  /** "55 kg × 12". */
  text: string;
  date: string;
}

/** Hiệp tốt nhất của một bài. */
export interface BestSet {
  /** null khi bài đo bằng số lần hay số giây. */
  load: number | null;
  reps: number;
  date: string;
}

/**
 * Hiệp tốt nhất trong các buổi `points` (cũ trước): đo bằng mức tạ thì là hiệp nặng nhất mà số lần vẫn đủ đáy khoảng lần của buổi
 * đó (cùng mức thì nhiều lần hơn); đo bằng lần hay giây thì là số lớn nhất. Bằng nhau thì lấy lần gần đây hơn. Không có thì null.
 */
export function bestSet(points: readonly ExercisePoint[], metric: Metric): BestSet | null {
  let best: BestSet | null = null;
  for (const { date, sets, bottom, others = [] } of points) {
    for (const row of [{ sets, bottom }, ...others]) {
      for (const s of row.sets) {
        if (metric !== 'load') {
          if (!best || s.reps >= best.reps) best = { load: null, reps: s.reps, date };
          continue;
        }
        if (!hasLoad(s.load) || (row.bottom !== null && s.reps < row.bottom)) continue;
        const top: number = best?.load ?? -Infinity;
        if (!best || s.load > top || (s.load === top && s.reps >= best.reps)) best = { load: s.load, reps: s.reps, date };
      }
    }
  }
  return best;
}

/** "55 kg × 12", "nấc 7 × 10", "14 lần", "45 giây". */
export function recordText(best: BestSet, metric: Metric, unit: LoadUnit): string {
  return best.load === null ? valueText(metric, unit, best.reps) : `${valueText('load', unit, best.load)} × ${num(best.reps)}`;
}

/**
 * Kỷ lục của chu kỳ: mỗi bài có mức tạ, hiệp tốt nhất (`bestSet`). Chỉ tính bài đã tập từ hai buổi (một buổi thì chưa có gì để
 * phá). Mới nhất trước, tối đa `limit` dòng.
 */
export function cycleRecords(list: readonly ExerciseProgress[], limit = 3): RecordLine[] {
  const out: (RecordLine & { order: number })[] = [];
  list.forEach((p, order) => {
    if (p.metric !== 'load' || p.points.length < 2) return;
    const best = bestSet(p.points, 'load');
    if (best) out.push({ exercise: p.exercise.id, name: p.exercise.name, text: recordText(best, 'load', p.exercise.unit), date: best.date, order });
  });
  out.sort((a, b) => b.date.localeCompare(a.date) || a.order - b.order);
  return out.slice(0, limit).map(({ order: _o, ...r }) => r);
}

// ───────────────────────── Đều đặn ─────────────────────────

export interface Consistency {
  text: string;
  /** Mọi tuần được xét đều đủ số buổi theo lịch. */
  steady: boolean;
  /** Số buổi từng tuần dương lịch (thứ Hai đầu tuần) được xét, cũ trước. */
  weeks: { start: string; count: number }[];
}

/**
 * Đều đặn theo tuần dương lịch (thứ Hai đến Chủ nhật) so với `daysPerWeek`. Xét tối đa hai tuần đã qua gần nhất, không kể tuần
 * trước ngày buổi đầu tiên và không kể tuần này (chưa hết). Dưới 2 buổi thì "Chưa đủ dữ liệu"; chưa có tuần nào qua thì nói tuần này.
 */
export function consistency(history: readonly Session[], perWeek: number, today: string): Consistency {
  const finished = finishedSessions(history);
  const per = Math.max(1, Math.floor(perWeek) || 1);
  if (finished.length < 2) return { text: 'Chưa đủ dữ liệu', steady: false, weeks: [] };
  const counts = new Map<string, number>();
  for (const s of finished) counts.set(weekStart(s.date), (counts.get(weekStart(s.date)) ?? 0) + 1);
  const thisWeek = weekStart(today);
  const firstWeek = finished.reduce((m, s) => (s.date < m ? s.date : m), finished[0].date);
  const from = weekStart(firstWeek);
  const weeks: { start: string; count: number }[] = [];
  for (let w = addDays(thisWeek, -14); w < thisWeek; w = addDays(w, 7)) if (w >= from) weeks.push({ start: w, count: counts.get(w) ?? 0 });
  if (weeks.length === 0) return { text: `Tuần này: ${counts.get(thisWeek) ?? 0}/${per} buổi`, steady: false, weeks };
  const steady = weeks.every((w) => w.count >= per);
  let text: string;
  if (weeks.length === 1) text = steady ? `Đều: ${per}/${per} buổi tuần trước` : `Tuần trước: ${weeks[0].count}/${per} buổi`;
  else text = steady ? `Đều: ${per}/${per} buổi mỗi tuần trong 2 tuần gần đây` : `2 tuần gần đây: ${weeks.map((w) => `${w.count}/${per}`).join(' và ')} buổi`;
  return { text, steady, weeks };
}

/**
 * Chuỗi tuần đủ buổi: số tuần dương lịch (thứ Hai đến Chủ nhật, theo ngày đã lưu) liền nhau, tính lùi từ tuần này, mà số buổi đã
 * xong đạt số buổi mỗi tuần của lịch. Tuần này chỉ được tính khi đã đủ; chưa đủ thì không làm đứt chuỗi (tuần chưa hết).
 * Buổi tính theo ngày tập, không theo thứ gợi ý của lịch: tập bù muộn hơn trong cùng tuần vẫn tính cho tuần đó.
 * `sessions` có thể gồm buổi của mọi lịch; mỗi (lịch, thứ tự) tính một buổi (trùng thì buổi bắt đầu sau thắng). Buổi sau hôm nay bị bỏ.
 * Mỗi tuần xét theo `daysPerWeek` của lịch có buổi sau cùng trong tuần đó (tra trong `plans`); không đưa `plans`, hay lịch không có
 * trong đó, thì theo `plan`.
 */
export function weekStreak(plan: Plan, sessions: readonly Session[], today: string, plans?: readonly { id: string; plan: Plan }[]): number {
  const byId = new Map((plans ?? []).map((p) => [p.id, p.plan]));
  const byKey = new Map<string, Session>();
  for (const s of sessions) {
    if (s.status !== 'xong' || typeof s.date !== 'string' || s.date > today) continue;
    const key = `${s.planId}|${s.index}`;
    const cur = byKey.get(key);
    if (!cur || startOf(s) > startOf(cur) || (startOf(s) === startOf(cur) && s.id > cur.id)) byKey.set(key, s);
  }
  const later = (a: Session, b: Session): boolean => a.date > b.date || (a.date === b.date && (startOf(a) > startOf(b) || (startOf(a) === startOf(b) && a.id > b.id)));
  const weeks = new Map<string, { count: number; last: Session }>();
  for (const s of byKey.values()) {
    const w = weeks.get(weekStart(s.date));
    if (!w) weeks.set(weekStart(s.date), { count: 1, last: s });
    else {
      w.count++;
      if (later(s, w.last)) w.last = s;
    }
  }
  const met = (start: string): boolean => {
    const w = weeks.get(start);
    return !!w && w.count >= daysPerWeek(byId.get(w.last.planId) ?? plan);
  };
  const thisWeek = weekStart(today);
  let streak = met(thisWeek) ? 1 : 0;
  for (let w = addDays(thisWeek, -7); met(w); w = addDays(w, -7)) streak++;
  return streak;
}

/** "3 tuần liền đủ buổi"; dưới 2 tuần thì null (một tuần chưa phải chuỗi). */
export function weekStreakLine(streak: number): string | null {
  return streak >= 2 ? `${streak} tuần liền đủ buổi` : null;
}

// ───────────────────────── Cân nặng ─────────────────────────

/** Ngày bắt đầu chu kỳ để so cân: sớm hơn của `startDate` trong lịch và ngày buổi đầu đã tập. */
export function cycleStartDate(plan: Plan, history: readonly Session[]): string {
  const dates = finishedSessions(history).map((s) => s.date);
  return dates.reduce((m, d) => (d < m ? d : m), plan.startDate);
}

export interface WeightTrend {
  /** Cũ trước. Từ ngày bắt đầu chu kỳ; chưa đủ hai lần cân trong chu kỳ thì lấy tối đa 12 lần cân gần nhất. */
  series: BodyMetric[];
  latest: BodyMetric | null;
  /** latest − first của `series`; null khi chưa đủ hai lần cân. */
  change: number | null;
  /** "−0,6 kg từ 14/12", "+0,4 kg từ …", "Không đổi từ …"; null khi không có `change`. */
  changeText: string | null;
}

/** `metrics` theo thứ tự nào cũng được. Mỗi ngày một số (kho đã bảo đảm); trùng ngày thì lấy số sau cùng theo id. */
export function weightTrend(metrics: readonly BodyMetric[], cycleStart: string, today?: string): WeightTrend {
  const all = [...metrics].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  if (all.length === 0) return { series: [], latest: null, change: null, changeText: null };
  let series = all.filter((m) => m.date >= cycleStart);
  if (series.length < 2) series = all.slice(-12);
  const latest = all[all.length - 1];
  if (series.length < 2) return { series, latest, change: null, changeText: null };
  const first = series[0];
  const change = round2(series[series.length - 1].kg - first.kg);
  const rounded = Math.round(change * 10) / 10;
  const since = `từ ${formatDMShort(first.date, today)}`;
  const text = rounded === 0 ? `Không đổi ${since}` : `${rounded < 0 ? '−' : '+'}${num(Math.abs(rounded))} kg ${since}`;
  return { series, latest, change, changeText: text };
}

// ───────────────────────── Vòng eo ─────────────────────────

export interface WaistTrend {
  /** Lần đo gần nhất. */
  latest: { date: string; cm: number };
  /** "−2 cm từ 1/12 · 3 lần đo"; mới đo một lần thì null. */
  changeText: string | null;
}

/** Vòng eo, cùng cách chọn khoảng với `weightTrend`: từ đầu chu kỳ, chưa đủ hai lần đo thì tối đa 12 lần gần nhất. Chưa đo thì null. */
export function waistTrend(metrics: readonly BodyMetric[], cycleStart: string, today?: string): WaistTrend | null {
  const all = metrics.flatMap((m) => (m.waistCm === undefined ? [] : [{ date: m.date, cm: m.waistCm }])).sort((a, b) => a.date.localeCompare(b.date));
  if (all.length === 0) return null;
  let series = all.filter((m) => m.date >= cycleStart);
  if (series.length < 2) series = all.slice(-12);
  const latest = all[all.length - 1];
  if (series.length < 2) return { latest, changeText: null };
  const change = Math.round((latest.cm - series[0].cm) * 10) / 10;
  const since = `từ ${formatDMShort(series[0].date, today)}`;
  const text = change === 0 ? `Không đổi ${since}` : `${change < 0 ? '−' : '+'}${num(Math.abs(change))} cm ${since}`;
  return { latest, changeText: `${text} · ${series.length} lần đo` };
}
