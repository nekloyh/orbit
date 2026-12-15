/**
 * Tracker Sức khỏe (D-120): năm luật tự chỉnh buổi tập. Buổi sau là hàm thuần của (lịch, nhật ký, sẵn sàng, hôm nay):
 * cùng đầu vào luôn ra cùng kết quả, không sửa lịch hay nhật ký, và mỗi thay đổi kèm một lý do đọc được
 * (lời chê số một của app tự chỉnh là "đổi tạ mà không nói vì sao").
 *
 * Năm luật: TĂNG (đủ đỉnh khoảng lần), GIẢM (hụt đáy nhiều buổi liền), SẴN SÀNG (mệt bớt hiệp, đau đổi bài),
 * TUẦN NHẸ (bớt hiệp), NGHỈ DÀI (giảm tạ một lần, ở lần đầu mỗi bài được tập lại sau kỳ nghỉ). Hai luật chạm nhau thì chọn phía
 * an toàn: tạ thấp hơn, ít hiệp hơn.
 */
import { diffDays } from '../dates';
import { CATALOG_SPECS } from './catalog';
import { matchExercise } from './plan';
import {
  REGIONS,
  RULES,
  type Exercise,
  type ExerciseLog,
  type LoadUnit,
  type NextSession,
  type PainAlert,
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
export interface Goal {
  sets: number;
  reps?: [number, number];
  sec?: number;
}

function goalOf(item: PlanItem): Goal {
  const sets = Number.isFinite(item.sets) ? Math.max(1, Math.floor(item.sets)) : 1;
  return { sets, reps: item.reps && [item.reps[0], item.reps[1]], sec: item.sec };
}

const isTimedGoal = (g: Pick<Goal, 'reps' | 'sec'>): boolean => !g.reps && g.sec !== undefined;

/** Bài thay thế giữ tư thế mà không có dòng nào trong lịch: mỗi hiệp bấy nhiêu giây. */
export const SUBSTITUTE_SEC = 30;
/** Bài thay thế có lần mà không có dòng nào trong lịch, thay cho một dòng giữ tư thế. */
export const SUBSTITUTE_REPS: [number, number] = [8, 12];

/**
 * Bài `ex` tính bằng giây hay bằng lần: dòng đầu tiên của chính bài đó trong lịch (theo thứ tự buổi, thứ tự bài), không có thì
 * hình trong kho (một tư thế là bài giữ), không biết thì null. Không phụ thuộc buổi nào, để đề bài lúc đổi bài và lúc đọc lại
 * nhật ký luôn ra cùng một mục tiêu.
 */
function ownGoal(plan: Plan, exId: string): { timed: boolean; item?: PlanItem } | null {
  for (const d of plan.days) {
    const it = d.items.find((x) => x.exercise === exId);
    if (it) return { timed: isTimedGoal(it), item: it };
  }
  // Bài của lịch: theo hình kho nó ghi. Bài không có trong lịch (bài lấy từ kho, mã là mã kho): theo hình kho cùng mã, để
  // nhật ký đọc bằng lịch đã lưu (chưa ghép bài kho) vẫn ra cùng mục tiêu như lúc tập.
  const known = plan.exercises.find((e) => e.id === exId);
  const img = known?.image;
  const specId = img?.kind === 'catalog' ? img.id : known ? undefined : exId;
  const spec = specId === undefined ? undefined : CATALOG_SPECS.get(specId);
  return spec ? { timed: spec.poses.length === 1 } : null;
}

/**
 * Mục tiêu khi tập dòng lịch `item` bằng bài `exId`. Bài của lịch, hay bài thay thế cùng kiểu (cùng giữ hoặc cùng có lần):
 * đúng dòng lịch. Bài thay thế khác kiểu: số hiệp của dòng lịch, còn số giây (hay khoảng lần) lấy từ dòng của chính bài đó,
 * không có dòng thì `SUBSTITUTE_SEC` giây hoặc `SUBSTITUTE_REPS` lần; Plank thay cho Đạp đùi không bao giờ thành "Lần 12".
 */
export function goalFor(plan: Plan, item: PlanItem, exId: string): Goal {
  const g = goalOf(item);
  if (exId === item.exercise) return g;
  const own = ownGoal(plan, exId);
  if (!own || own.timed === isTimedGoal(g)) return g;
  if (own.timed) {
    const sec = own.item?.sec;
    return { sets: g.sets, sec: isLoad(sec) && sec > 0 ? sec : SUBSTITUTE_SEC };
  }
  const r = own.item?.reps;
  return { sets: g.sets, reps: r ? [r[0], r[1]] : [SUBSTITUTE_REPS[0], SUBSTITUTE_REPS[1]] };
}

/** Cùng khoảng lần (hoặc cùng số giây): chỉ những lần như vậy mới so được mức tạ với nhau. */
function sameRange(a: Pick<Goal, 'reps' | 'sec'>, b: Pick<Goal, 'reps' | 'sec'>): boolean {
  if (a.reps) return !!b.reps && a.reps[0] === b.reps[0] && a.reps[1] === b.reps[1];
  return !b.reps && a.sec === b.sec;
}

/**
 * Hiệp luật được chấm: đã tích, không phải hiệp thêm (`extra`), loại thường (không có `kind`, hoặc `thường`). Hiệp thêm, hiệp
 * khởi động, drop… vẫn nằm trong nhật ký và lịch sử, nhưng không bao giờ đổi đề bài buổi sau: không đếm vào đủ hiệp để TĂNG,
 * không kéo mức xuống khi GIẢM, không vào "Lần trước". Dữ liệu cũ không có hai trường này thì như trước: mọi hiệp đã tích.
 */
export function ruleSets(log: Pick<ExerciseLog, 'sets'>): SetLog[] {
  if (!Array.isArray(log?.sets)) return [];
  return log.sets.filter((s) => s?.done === true && s.extra !== true && (s.kind === undefined || s.kind === 'thường'));
}

/**
 * Bỏ các hiệp thêm chưa tích và chưa sửa số (người dùng chạm "+ Thêm hiệp" rồi không làm): lúc lưu buổi, chúng không phải dữ liệu.
 * Hiệp thêm đã tích hoặc đã sửa số, và mọi hiệp của đề bài, giữ nguyên. Không có gì để bỏ thì trả lại đúng nhật ký đưa vào.
 * Nằm ở đây (không ở sessionView.ts) để storeCore.ts dùng được mà không nhập vòng; sessionView.ts xuất lại.
 */
export function dropUntouchedExtras(log: ExerciseLog): ExerciseLog {
  if (!Array.isArray(log?.sets)) return log;
  const sets = log.sets.filter((s) => !(s?.extra === true && s.done !== true && s.entered !== true));
  return sets.length === log.sets.length ? log : { ...log, sets };
}

/** Một "lần tập" của một bài: buổi đã xong có nhật ký bài đó, không bỏ, có ít nhất một hiệp được chấm (`ruleSets`), cùng khoảng lần. */
interface Time {
  session: Session;
  log: ExerciseLog;
  done: SetLog[];
  /** Số hiệp lịch ghi cho dòng này ở buổi đó. */
  sets: number;
}

const startOf = (s: Session): number => (Number.isFinite(s.startedAt) ? s.startedAt : -Infinity);

/** Buổi đã xong, mỗi thứ tự một buổi (trùng thì buổi bắt đầu sau thắng, rồi id lớn hơn), xếp theo thứ tự. Thứ tự hỏng bị bỏ. */
function finishedSessions(history: readonly Session[]): Session[] {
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
const dayIndexOf = (plan: Plan, k: number): number => (plan.days.length ? k % plan.days.length : 0);

/**
 * Chỉ số dòng lịch (trong `items` của buổi) của nhật ký thứ `logIdx`, -1 khi không có. Nhật ký có `row` hợp lệ (đúng bài theo
 * lịch ở dòng đó) thì theo `row`, vì "làm sau" đổi thứ tự nhật ký. Dữ liệu cũ không có `row`: nhật ký thứ j có `planned` = X
 * ứng với dòng thứ j có X.
 */
export function rowOf(plan: Plan, session: Session, logIdx: number): number {
  const items = dayAt(plan, session.index).items;
  const log = session.exercises[logIdx];
  if (!log) return -1;
  const r = log.row;
  if (typeof r === 'number' && Number.isInteger(r) && r >= 0 && r < items.length && items[r].exercise === log.planned) return r;
  let j = 0;
  for (let i = 0; i < logIdx; i++) if (session.exercises[i].planned === log.planned) j++;
  for (let k = 0; k < items.length; k++) {
    if (items[k].exercise !== log.planned) continue;
    if (j === 0) return k;
    j--;
  }
  return -1;
}

/**
 * Mục tiêu đã dùng cho một nhật ký đã lưu. Nhật ký từ v0.17.1 có `row` và được ghi theo mục tiêu riêng của bài thay thế;
 * nhật ký v0.17.0 (không có `row`) luôn ghi theo mục tiêu của dòng lịch, kể cả khi đổi sang bài giữ như Plank (số lần).
 */
function storedGoal(plan: Plan, item: PlanItem, log: ExerciseLog): Goal {
  return log.row === undefined ? goalOf(item) : goalFor(plan, item, log.exercise);
}

/** Mục tiêu thật của nhật ký thứ `logIdx` (dòng lịch của nó, tập bằng bài đã tập thật); không tìm được dòng thì undefined. */
export function logGoal(plan: Plan, session: Session, logIdx: number): Goal | undefined {
  const r = rowOf(plan, session, logIdx);
  const log = session.exercises[logIdx];
  return r < 0 || !log ? undefined : storedGoal(plan, dayAt(plan, session.index).items[r], log);
}

/** Dòng lịch hôm nay mà đề bài đang tính, để buổi cùng loại (cùng buổi A) lấy đúng nhật ký của dòng đó khi bài có hai dòng. */
interface RowRef {
  day: number;
  row: number;
}

/**
 * Các lần tập của một bài, chỉ lấy lần có cùng khoảng lần với `goal` theo dòng lịch của chính buổi đó
 * (một bài ở buổi nặng 6–8 và buổi nhẹ 12–15 là hai mạch tạ riêng). Lần làm thay (máy bận, đau) tính cho bài đã tập thật,
 * không tính cho bài theo lịch. Ở buổi cùng loại với hôm nay, nhật ký của đúng dòng `prefer` thắng (dòng nặng và dòng nhẹ
 * cùng khoảng lần không lấy nhầm của nhau); dòng đó không có thì lấy nhật ký hợp cuối cùng như trước.
 */
function timesOf(plan: Plan, finished: Session[], exerciseId: string, goal: Goal, prefer?: RowRef): Time[] {
  const out: Time[] = [];
  for (const session of finished) {
    const items = dayAt(plan, session.index).items;
    const sameDay = prefer !== undefined && dayIndexOf(plan, session.index) === prefer.day;
    let found: Time | null = null;
    let own = false;
    session.exercises.forEach((log, i) => {
      if (own || log.exercise !== exerciseId || log.skipped) return;
      const r = rowOf(plan, session, i);
      if (r < 0) return;
      const g = storedGoal(plan, items[r], log);
      if (!sameRange(g, goal)) return;
      const done = ruleSets(log);
      if (sameDay && r === prefer.row) {
        own = true;
        found = done.length > 0 ? { session, log, done, sets: g.sets } : null;
      } else if (done.length > 0) found = { session, log, done, sets: g.sets };
    });
    if (found) out.push(found);
  }
  return out;
}

/**
 * Mức làm việc của một lần tập: mức mà nhiều hiệp xong nhất đã tập (bằng phiếu thì mức cao hơn; hiệp không ghi mức bỏ qua).
 * 40, 40, 30 là 40 chứ không phải 30 (hiệp cuối hạ tạ vì mỏi); người dùng đổi hẳn mức (cả buổi 45) thì lần sau đi từ 45.
 */
export function workLoad(done: readonly SetLog[]): number | null {
  const count = new Map<number, number>();
  for (const s of done) if (isLoad(s.load)) count.set(round2(s.load), (count.get(round2(s.load)) ?? 0) + 1);
  let best: number | null = null;
  let n = 0;
  for (const [load, c] of count) if (c > n || (c === n && best !== null && load > best)) [best, n] = [load, c];
  return best;
}

const daysPerWeek = (plan: Plan): number => Math.max(1, Math.floor(plan.schedule.daysPerWeek) || 1);
const weekOf = (plan: Plan, index: number): number => Math.floor(index / daysPerWeek(plan)) + 1;
const cycleWeeks = (plan: Plan): number => (Number.isFinite(plan.weeks) ? Math.max(0, Math.floor(plan.weeks)) : 0);
const cycleTotal = (plan: Plan): number => cycleWeeks(plan) * daysPerWeek(plan);
const nextIndex = (finished: Session[]): number => (finished.length ? finished[finished.length - 1].index + 1 : 0);

const top = (g: Goal): number | null => (g.reps ? g.reps[1] : isLoad(g.sec) ? g.sec : null);
const bottom = (g: Goal): number | null => (g.reps ? g.reps[0] : isLoad(g.sec) ? g.sec : null);

/**
 * Bước lớn: một bước tăng là phần lớn của mức hiện tại (5 kg trên 40 kg là 12,5%, trên `RULES.bigStepRatio`). Máy chồng tạ
 * bước 5 kg ở mức nhẹ, hay máy đánh số nấc ở nấc thấp, đều là bước lớn.
 */
export function isBigStep(step: number, load: number): boolean {
  return isLoad(step) && step > 0 && isLoad(load) && load > 0 && step / load > RULES.bigStepRatio;
}

/**
 * Luật TĂNG: `n` lần gần nhất đều là buổi thường (khỏe, không phải tuần nhẹ), còn sức, đủ số hiệp (lấy số lớn hơn giữa lịch hôm nay
 * và lịch buổi đó), mọi hiệp chạm đỉnh và (bài có tạ) mọi hiệp có ghi mức từ `base` trở lên.
 * Trả về số hiệp đã đủ để viết lý do, hoặc null.
 */
function hitTop(plan: Plan, times: Time[], goal: Goal, base: number | null, n: number = RULES.confirmSessions): number | null {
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

/**
 * Luật GIẢM: N lần gần nhất đều có hiệp hụt đáy, cùng một mức tạ. Buổi mệt hay tuần nhẹ vẫn tính: phía an toàn.
 * Ân hạn (`graced`): lần đầu trong N lần là lần đầu ở mức mới ngay sau một bước tăng lớn (so với lần ngay trước nó), khoảng lần
 * tính bằng lần, và không hiệp nào hụt quá `RULES.bigStepGrace` lần dưới đáy: lần đó chưa tính là hụt, nên chưa giảm.
 */
function missedBottom(times: Time[], goal: Goal): 'drop' | 'graced' | null {
  const n = RULES.dropAfterMisses;
  const b = bottom(goal);
  if (b === null || times.length < n) return null;
  const recent = times.slice(-n);
  const load = workLoad(recent[0].done);
  if (load === null || !recent.every(({ done }) => workLoad(done) === load && done.some((s) => s.reps < b))) return null;
  const before = times.length > n ? workLoad(times[times.length - n - 1].done) : null;
  const firstAfterBigStep = before !== null && load > before && isBigStep(round2(load - before), before);
  if (goal.reps && firstAfterBigStep && recent[0].done.every((s) => s.reps >= b - RULES.bigStepGrace)) return 'graced';
  return 'drop';
}

/**
 * Mức tạ sau khi nghỉ dài: `longBreakLoadFactor` (90%) làm tròn tới bước gần nhất (bước 0 thì số nguyên gần nhất).
 * Số đó không thấp hơn mức thì giữ mức; thấp hơn `longBreakMinFactor` (85%) thì cũng giữ mức (một bước của máy quá thô so
 * với mức: 15 kg bước 5 mà giảm là mất 33%), người dùng tập nhẹ tay; dưới một bước thì giữ. Không bao giờ cao hơn mức đang có.
 */
export function afterBreak(load: number, step: number): number {
  const unit = step > 0 ? step : 1;
  const near = round2(Math.round((load * RULES.longBreakLoadFactor) / unit) * unit);
  if (near >= load || near < unit || near < load * RULES.longBreakMinFactor - 1e-9) return load;
  return near;
}

interface Progress {
  load: number | null;
  previous: SetLog[];
  reasons: Reason[];
  /** Kỳ nghỉ dài (số ngày) mà bài chưa được tập lại kể từ đó (`longBreakOf`); không có thì null. */
  breakDays: number | null;
}

/** Hai khoảng lần khác nhau cách nhau bao nhiêu lần (chồng lên nhau là 0); khác kiểu (lần với giây) hay khác số giây là vô cùng. */
function rangeGap(a: Pick<Goal, 'reps' | 'sec'>, b: Pick<Goal, 'reps' | 'sec'>): number {
  if (!a.reps || !b.reps) return Infinity;
  return Math.max(0, b.reps[0] - a.reps[1], a.reps[0] - b.reps[1]);
}

/**
 * Mức làm việc gần nhất của bài `ex` ở buổi đã xong của lịch khác, cùng đơn vị (đơn vị tra trong lịch của buổi đó; không biết
 * lịch thì bỏ buổi đó), cho dòng có mục tiêu `goal`. Buổi mới nhất trước: ngày lớn hơn, rồi bắt đầu sau.
 * Ưu tiên lần tập có cùng khoảng lần (theo dòng lịch của chính buổi đó, `logGoal`): một bài có dòng 12–15 lần 50 kg và dòng 6–8
 * lần 80 kg không được mang 80 kg sang dòng 12–15. Không có thì lấy khoảng gần nhất (bằng nhau thì lần mới hơn), chỉ khi cách
 * không quá `RULES.carryRepsGap` lần, kèm khoảng đó để lý do nói thật; bài giữ chỉ nhận đúng số giây. Không có thì null.
 */
function carriedLoad(t: Today, ex: Exercise, goal: Goal): { load: number; from?: Goal } | null {
  if (ex.unit === 'thân') return null;
  const sorted = [...t.others].sort((a, b) => (a.date === b.date ? startOf(b) - startOf(a) : a.date < b.date ? 1 : -1));
  // Mã của bài này trong từng lịch cũ: cùng mã, hoặc cùng tên khi chắc chắn (`matchExercise`); tính một lần cho mỗi lịch.
  const idIn = new Map<string, string | null>();
  let near: { load: number; from: Goal; gap: number } | null = null;
  for (const s of sorted) {
    if (!idIn.has(s.planId)) {
      const other = t.plans.get(s.planId);
      const o = other ? matchExercise(ex, t.plan, other) : undefined;
      idIn.set(s.planId, o && o.unit === ex.unit ? o.id : null);
    }
    const id = idIn.get(s.planId);
    const other = t.plans.get(s.planId);
    if (!id || !other) continue;
    for (let i = s.exercises.length - 1; i >= 0; i--) {
      const log = s.exercises[i];
      if (log.exercise !== id || log.skipped) continue;
      const load = workLoad(ruleSets(log));
      if (load === null) continue;
      const g = logGoal(other, s, i);
      if (!g) continue;
      if (sameRange(g, goal)) return { load };
      const gap = rangeGap(g, goal);
      if (gap <= RULES.carryRepsGap && (!near || gap < near.gap)) near = { load, from: g, gap };
    }
  }
  return near ? { load: near.load, from: near.from } : null;
}

/**
 * TĂNG, GIẢM và gợi ý biến thể cho một bài, từ lịch sử cùng khoảng lần của chính bài đó. Mức gốc: mức làm việc của lần gần
 * nhất có ghi mức; chưa có thì `fallback` (mức của lịch); lịch cũng trống thì mức mang sang từ lịch khác (`carriedLoad`).
 * Bài chưa được tập lại sau một kỳ nghỉ dài (`breakDays`) thì không TĂNG, không gợi ý biến thể; `buildTarget` giảm mức.
 */
function progress(t: Today, ex: Exercise, goal: Goal, fallback: number | null, allowUp: boolean, prefer: RowRef): Progress {
  const { plan, finished } = t;
  const times = timesOf(plan, finished, ex.id, goal, prefer);
  const last = times.at(-1);
  // Lần tập gần nhất của bài: lần gần nhất cùng khoảng lần ở lịch này (mức gốc lấy từ đó), hay lần ở lịch khác nếu mới hơn.
  const breakDays = longBreakOf(t, laterDate(last?.session.date ?? null, lastElsewhere(t, ex)));
  const up = allowUp && breakDays === null;
  // "Lần trước" chỉ gồm hiệp được chấm (`ruleSets`, qua `timesOf`): hiệp thêm của lần trước không thành hàng gợi ý hôm nay.
  const previous = last ? last.done.map((s) => ({ reps: s.reps, load: s.load, done: s.done })) : [];
  const reasons: Reason[] = [];
  const when = RULES.confirmSessions === 1 ? 'buổi trước' : `${countWord(RULES.confirmSessions)} buổi liền`;
  const verified = (sets: number) => `${sets} × ${formatGoal(goal.reps && [goal.reps[1], goal.reps[1]], goal.sec)}`;

  if (ex.unit === 'thân') {
    // Bài thân người không có mức tạ; chạm đỉnh thì gợi ý biến thể khó hơn, không tự đổi bài.
    const next = ex.next ? plan.exercises.find((e) => e.id === ex.next) : undefined;
    const sets = up && goal.reps && next ? hitTop(plan, times, goal, null) : null;
    if (next && sets !== null) reasons.push({ kind: 'biến thể', text: `Thử "${next.name}": ${when} đủ ${verified(sets)}` });
    return { load: null, previous, reasons, breakDays };
  }

  let base: number | null = null;
  for (let i = times.length - 1; i >= 0 && base === null; i--) base = workLoad(times[i].done);
  if (base === null && isLoad(fallback)) base = fallback;
  if (base === null) {
    const carried = carriedLoad(t, ex, goal);
    if (carried) {
      base = carried.load;
      const from = carried.from ? ` (khi tập ${formatGoal(carried.from.reps, carried.from.sec)}${carried.from.reps ? ' lần' : ''})` : '';
      reasons.push({ kind: 'mức cũ', text: `Mức từ chu kỳ trước${from}` });
    }
  }
  if (base === null) return { load: null, previous, reasons, breakDays };
  const step = isLoad(ex.step) ? ex.step : 0;
  let load = base;
  const missed = step > 0 ? missedBottom(times, goal) : null;
  if (missed === 'drop') {
    if (base > step) {
      load = round2(Math.max(base - step, step));
      const what = goal.reps ? `${formatNum(goal.reps[0])} lần` : `${formatNum(goal.sec ?? 0)} giây`;
      reasons.push({ kind: 'giảm', text: `Giảm ${formatStep(base - load, ex.unit)}: ${countWord(RULES.dropAfterMisses)} buổi liền chưa đủ ${what}` });
    }
  } else if (missed === 'graced') {
    // Không có ân hạn thì đã giảm: nói lý do giữ mức (giảm được thì mới nói). Nghỉ dài có lý do giảm riêng, nên không nói "Giữ".
    if (base > step && breakDays === null) reasons.push({ kind: 'bước lớn', text: `Giữ ${formatLoad(base, ex.unit)}: buổi đầu sau khi tăng bước lớn được hụt tới ${RULES.bigStepGrace} lần` });
  } else if (step > 0 && up) {
    // Bước lớn (5 kg trên 40 kg): cần đủ đỉnh nhiều lần liền hơn mới tăng.
    const big = isBigStep(step, base);
    const need = big ? RULES.bigStepConfirm : RULES.confirmSessions;
    const sets = hitTop(plan, times, goal, base, need);
    if (sets !== null) {
      load = round2(base + step);
      const span = need === 1 ? 'buổi trước' : `${countWord(need)} buổi liền`;
      reasons.push({ kind: 'tăng', text: `Tăng ${formatStep(step, ex.unit)}: ${span} đủ ${verified(sets)}${big ? ' (bước lớn)' : ''}` });
    } else if (big && hitTop(plan, times, goal, base, 1) !== null) {
      reasons.push({ kind: 'bước lớn', text: `Giữ ${formatLoad(base, ex.unit)}: bước ${formatStep(step, ex.unit)} là bước lớn, cần đủ đỉnh ${countWord(need)} buổi liền` });
    }
  }
  return { load, previous, reasons, breakDays };
}

/** Bài không có trong danh sách bài (bộ đọc đã chặn; phòng hờ): không tăng giảm, không vùng đau. */
function unknownExercise(id: string): Exercise {
  return { id, name: id, equipment: 'máy', unit: 'kg', step: 0, setup: [], regions: [], cues: [], alternatives: [] };
}

/**
 * Phạm vi của lịch sử đưa vào. Có `planId`: lịch sử được phép chứa buổi của mọi lịch; chỉ buổi của lịch này dùng cho tiến độ
 * và luật tăng giảm, buổi của mọi lịch dùng cho ngày tập gần nhất (luật nghỉ dài) và cho mức mang sang. Không có `planId`:
 * mọi buổi coi là của lịch này (như v0.17.0). `plans`: các lịch đã lưu (`StoredPlan` dùng thẳng được), để biết đơn vị của bài
 * ở buổi thuộc lịch khác; thiếu thì không mang mức từ lịch đó.
 */
export interface HistoryScope {
  planId?: string;
  plans?: readonly { id: string; plan: Plan }[];
}

/** Buổi của lịch này và buổi đã xong của các lịch khác. */
function splitHistory(history: readonly Session[], scope: HistoryScope | undefined): { mine: Session[]; others: Session[] } {
  const id = scope?.planId;
  if (id === undefined) return { mine: [...history], others: [] };
  return { mine: history.filter((s) => s.planId === id), others: history.filter((s) => s.planId !== id && s.status === 'xong') };
}

/** Bối cảnh hôm nay, dùng chung cho `nextSession` và `swapTarget`: mọi thứ tính từ dữ liệu, không đọc lại chữ của lý do. */
interface Today {
  plan: Plan;
  finished: Session[];
  /** Buổi đã xong của lịch khác (chỉ khi có `HistoryScope.planId`). */
  others: Session[];
  plans: Map<string, Plan>;
  total: number;
  index: number;
  deload: boolean;
  tired: boolean;
  pain: Region[];
  today: string;
  /** Ngày của các buổi đã xong trên mọi lịch (buổi của lịch này và `others`), mỗi ngày một lần, cũ trước: để tìm kỳ nghỉ. */
  dates: string[];
  /** Ngày tập gần nhất của từng bài ở lịch khác (`lastElsewhere`), tính một lần. */
  elsewhere: Map<string, string | null>;
  byId: Map<string, Exercise>;
}

function todayOf(plan: Plan, history: readonly Session[], readiness: Readiness, today: string, scope?: HistoryScope): Today {
  const { mine, others } = splitHistory(history, scope);
  const finished = finishedSessions(mine);
  const index = nextIndex(finished);
  // Kỳ nghỉ tính theo ngày của buổi trên mọi lịch, không theo thứ tự buổi (`longBreakOf`).
  const dates = [...new Set([...finished, ...others].map((s) => s.date))].sort();
  const plans = new Map<string, Plan>();
  for (const p of scope?.plans ?? []) if (!plans.has(p.id)) plans.set(p.id, p.plan);
  const byId = new Map<string, Exercise>();
  for (const e of plan.exercises) if (!byId.has(e.id)) byId.set(e.id, e);
  return {
    plan,
    finished,
    others,
    plans,
    total: cycleTotal(plan),
    index,
    deload: plan.deloadWeeks.includes(weekOf(plan, index)),
    tired: readiness.kind === 'mệt',
    pain: readiness.kind === 'đau' ? readiness.regions : [],
    today,
    dates,
    elsewhere: new Map(),
    byId,
  };
}

const laterDate = (a: string | null, b: string | null): string | null => (a === null ? b : b === null || a >= b ? a : b);

/**
 * Luật NGHỈ DÀI của một bài: quãng dài nhất không có buổi nào (buổi đã xong của mọi lịch, D-121) giữa `since`, lần tập gần nhất
 * của bài, và hôm nay; quãng đó quá `RULES.longBreakDays` ngày thì trả số ngày của nó, không thì null. Bài chưa tập lần nào
 * (`since` null) tính từ buổi gần nhất, tức chỉ buổi quay lại.
 * Nhờ vậy mỗi bài giảm đúng một lần sau kỳ nghỉ, ở lần đầu nó được tập lại, kể cả khi đó là buổi B hay C của tuần quay lại: tập
 * rồi thì quãng tính từ lần đó, không còn kỳ nghỉ nào ở giữa. Ngưỡng vẫn là ngưỡng của một kỳ nghỉ: nghỉ 10 ngày thì không giảm
 * dù bài đã 17 ngày chưa tập, và bài của lịch xoay vòng thưa (một bài ba tuần mới tới lượt) không bị giảm mãi khi người tập không nghỉ.
 */
function longBreakOf(t: Today, since: string | null): number | null {
  const from = since ?? t.dates.at(-1);
  if (from === undefined || !(from < t.today)) return null;
  let prev = from;
  let gap = 0;
  for (const d of t.dates) {
    if (d <= from) continue;
    if (d > t.today) break;
    gap = Math.max(gap, diffDays(d, prev));
    prev = d;
  }
  gap = Math.max(gap, diffDays(t.today, prev));
  return gap > RULES.longBreakDays ? gap : null;
}

/**
 * Ngày gần nhất bài `ex` được tập (không bỏ, ít nhất một hiệp xong, khoảng lần nào cũng được, kể cả hiệp thêm: đã tập là đã
 * tập) ở buổi đã xong của lịch khác.
 * Mã của bài trong lịch đó theo `matchExercise`; lịch không có trong `plans` thì theo đúng mã. Không có thì null.
 */
function lastElsewhere(t: Today, ex: Exercise): string | null {
  const known = t.elsewhere.get(ex.id);
  if (known !== undefined) return known;
  const idIn = new Map<string, string | null>();
  let last: string | null = null;
  for (const s of t.others) {
    if (last !== null && s.date <= last) continue;
    if (!idIn.has(s.planId)) {
      const other = t.plans.get(s.planId);
      idIn.set(s.planId, other ? (matchExercise(ex, t.plan, other)?.id ?? null) : ex.id);
    }
    const id = idIn.get(s.planId);
    if (id && s.exercises.some((l) => l.exercise === id && !l.skipped && l.sets.some((x) => x.done))) last = s.date;
  }
  t.elsewhere.set(ex.id, last);
  return last;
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
 * Đề bài của dòng lịch thứ `row` hôm nay, tập bằng bài `ex` (bài theo lịch hoặc bài thay thế). `first`: lý do đổi bài nếu có.
 * Bài thay thế dùng số hiệp của dòng lịch, khoảng lần (hay số giây) theo `goalFor`, mức tạ và lần trước của chính nó, và
 * không bao giờ TĂNG. Nghỉ dài tính riêng cho bài đang tập (`longBreakOf`), lý do ghi số ngày của kỳ nghỉ đó.
 */
function buildTarget(t: Today, row: number, planned: Exercise, ex: Exercise, first: Reason[]): Target {
  const item = dayAt(t.plan, t.index).items[row];
  const goal = goalFor(t.plan, item, ex.id);
  const substitute = ex.id !== planned.id;
  const allowUp = !t.tired && !t.deload && !substitute && !hurts(t, planned);
  const p = progress(t, ex, goal, substitute ? null : item.load, allowUp, { day: dayIndexOf(t.plan, t.index), row });
  const reasons: Reason[] = [...first, ...p.reasons];

  let load = p.load;
  if (p.breakDays !== null && load !== null && ex.unit !== 'thân') {
    const before = load;
    load = afterBreak(load, isLoad(ex.step) ? ex.step : 0);
    const what = formatLoad(load, ex.unit);
    reasons.push({ kind: 'nghỉ dài', text: `${load < before ? `Giảm còn ${what}` : `Giữ ${what}, tập nhẹ tay`}: nghỉ ${p.breakDays} ngày` });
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

  const out: Target = { exercise: ex.id, planned: planned.id, row, sets, load: ex.unit === 'thân' ? null : load, unit: ex.unit, restSec: item.restSec, previous: p.previous, reasons };
  if (goal.reps) out.reps = [goal.reps[0], goal.reps[1]];
  if (goal.sec !== undefined) out.sec = goal.sec;
  return out;
}

/**
 * Đề bài của buổi tập kế tiếp. `history` có thể chứa buổi của mọi lịch khi đưa `scope.planId` (xem `HistoryScope`).
 * Mỗi đề bài mang `row`: chỉ số dòng trong `day.items`; nhật ký tạo từ đề bài nên ghi lại số này (`ExerciseLog.row`).
 */
export function nextSession(plan: Plan, history: readonly Session[], readiness: Readiness, today: string, scope?: HistoryScope): NextSession {
  const t = todayOf(plan, history, readiness, today, scope);
  const { index, total, deload } = t;
  const alert = painAlertOf(history, scope);
  const withAlert = (n: NextSession): NextSession => (alert ? { ...n, painAlert: alert } : n);

  if (index >= total) {
    // Chu kỳ đã đủ: trả buổi cuối của chu kỳ để màn hình còn tên buổi mà hiện.
    const day = dayAt(plan, Math.max(0, total - 1));
    return withAlert({ finished: true, index: total, total, week: Math.max(1, cycleWeeks(plan)), deload: false, day, targets: [], dropped: [] });
  }

  const day = dayAt(plan, index);
  // Bài không bị đau giữ nguyên chỗ; bài thay thế không được trùng với chúng hay với nhau.
  const used = new Set(day.items.map((it) => exerciseOf(t, it.exercise)).filter((e) => !hurts(t, e)).map((e) => e.id));
  const targets: Target[] = [];
  const dropped: NextSession['dropped'] = [];

  day.items.forEach((item, row) => {
    const planned = exerciseOf(t, item.exercise);
    if (!hurts(t, planned)) {
      targets.push(buildTarget(t, row, planned, planned, []));
      return;
    }
    const alt = planned.alternatives
      .map((id) => t.byId.get(id))
      .find((a): a is Exercise => a !== undefined && a.id !== planned.id && !hurts(t, a) && !used.has(a.id));
    if (!alt) {
      dropped.push({ planned: planned.id, row, reason: { kind: 'đau', text: `Bỏ "${planned.name}": ${painText(planned, t.pain)}, không có bài thay thế hợp` } });
      return;
    }
    used.add(alt.id);
    targets.push(buildTarget(t, row, planned, alt, [painReason(planned, t.pain)]));
  });

  return withAlert({ finished: false, index, total, week: weekOf(plan, index), deload, day, targets, dropped });
}

/** Dòng lịch hôm nay của đề bài: theo `row` nếu đúng bài theo lịch; không thì dòng cùng bài, cùng mục tiêu và giờ nghỉ, rồi dòng đầu. */
function rowOfTarget(plan: Plan, index: number, target: Target): number {
  const items = dayAt(plan, index).items;
  const r = target.row;
  if (typeof r === 'number' && Number.isInteger(r) && r >= 0 && r < items.length && items[r].exercise === target.planned) return r;
  const rows = items.flatMap((it, k) => (it.exercise === target.planned ? [k] : []));
  return rows.find((k) => sameRange(goalFor(plan, items[k], target.exercise), target) && items[k].restSec === target.restSec) ?? rows[0] ?? -1;
}

/**
 * Đổi bài giữa buổi (máy bận, hoặc đau phát ra lúc tập): đề bài tính lại như `nextSession` cho cùng dòng lịch hôm nay,
 * tập bằng bài `toExercise`, không bao giờ TĂNG; bài giữ tư thế thay cho bài có lần thì tính bằng giây (`goalFor`).
 * Đổi về đúng bài của lịch thì ra lại đúng đề bài của `nextSession`. `scope` như `nextSession`.
 * Bài lạ, đổi sang chính bài đang tập, hoặc không tìm được dòng lịch của đề bài: trả bản sao đề bài cũ.
 */
export function swapTarget(
  plan: Plan,
  history: readonly Session[],
  target: Target,
  toExercise: string,
  ctx: { readiness: Readiness; today: string; why: 'máy bận' | 'đau' },
  scope?: HistoryScope,
): Target {
  const t = todayOf(plan, history, ctx.readiness, ctx.today, scope);
  const ex = t.byId.get(toExercise);
  const row = rowOfTarget(plan, t.index, target);
  if (!ex || ex.id === target.exercise || row < 0) {
    return { ...target, reps: target.reps && [target.reps[0], target.reps[1]], previous: target.previous.map((s) => ({ ...s })), reasons: target.reasons.map((r) => ({ ...r })) };
  }
  const planned = exerciseOf(t, target.planned);
  const first: Reason[] = [];
  if (ex.id !== planned.id) {
    // Bài theo lịch đang đau thì lý do thật vẫn là đau, dù lần đổi này vì máy của bài thay thế bận.
    if (hurts(t, planned) || ctx.why === 'đau') first.push(painReason(planned, t.pain));
    else first.push({ kind: 'máy bận', text: `Đổi từ "${planned.name}": máy bận` });
  }
  return buildTarget(t, row, planned, ex, first);
}

/** Tiến độ chu kỳ cho giao diện: số buổi đã xong (mỗi thứ tự tính một lần), tuần của buổi sắp tới (không quá số tuần), số buổi còn. */
export function cycleProgress(
  plan: Plan,
  history: readonly Session[],
  scope?: HistoryScope,
): { done: number; total: number; week: number; weeks: number; remaining: number } {
  const finished = finishedSessions(splitHistory(history, scope).mine);
  const total = cycleTotal(plan);
  const weeks = cycleWeeks(plan);
  const next = nextIndex(finished);
  return { done: finished.length, total, week: Math.max(1, Math.min(weekOf(plan, next), weeks)), weeks, remaining: Math.max(0, total - next) };
}

// ───────────────────────── Đau lặp lại ─────────────────────────

/**
 * Buổi đã xong dùng để xét đau, cũ trước theo ngày (rồi giờ bắt đầu, rồi id). Đau là chuyện của cơ thể, không của lịch: có
 * `scope.planId` thì gồm buổi của lịch này (mỗi thứ tự một buổi) và buổi đã xong của mọi lịch khác; không có thì như `nextSession`.
 */
function painOrder(history: readonly Session[], scope: HistoryScope | undefined): Session[] {
  const { mine, others } = splitHistory(history, scope);
  // Buổi của lịch khác cũng mỗi (lịch, thứ tự) một buổi: hai bản đã xong của cùng một buổi không thành hai buổi liền.
  const byPlan = new Map<string, Session[]>();
  for (const s of others) byPlan.set(s.planId, [...(byPlan.get(s.planId) ?? []), s]);
  return [...finishedSessions(mine), ...[...byPlan.values()].flatMap(finishedSessions)].sort(
    (a, b) => (a.date === b.date ? (startOf(a) === startOf(b) ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : startOf(a) - startOf(b)) : a.date < b.date ? -1 : 1),
  );
}

const reportsPain = (s: Session, region: Region): boolean => s.readiness.kind === 'đau' && s.readiness.regions.includes(region);

/** Số buổi đã xong liền nhau gần nhất (tính từ buổi mới nhất lùi lại) có báo đau `region`. Câu trả lời của hôm nay không tính. */
export function painStreak(history: readonly Session[], region: Region, scope?: HistoryScope): number {
  const list = painOrder(history, scope);
  let n = 0;
  for (let i = list.length - 1; i >= 0 && reportsPain(list[i], region); i--) n++;
  return n;
}

/**
 * Vùng bị báo đau ở từ `RULES.painAlertSessions` buổi đã xong liền nhau gần nhất: vùng có chuỗi dài nhất (bằng nhau thì theo thứ tự
 * REGIONS), kèm số buổi và ngày các buổi đó. Không có thì null. Giao diện dùng để khuyên đi khám và mời nhờ Claude sửa lịch.
 */
export function painAlertOf(history: readonly Session[], scope?: HistoryScope): PainAlert | null {
  const list = painOrder(history, scope);
  let best: PainAlert | null = null;
  for (const region of REGIONS) {
    let n = 0;
    for (let i = list.length - 1; i >= 0 && reportsPain(list[i], region); i--) n++;
    if (n >= RULES.painAlertSessions && (!best || n > best.sessions)) best = { region, sessions: n, dates: list.slice(list.length - n).map((s) => s.date) };
  }
  return best;
}

// ───────────────────────── Khởi động ─────────────────────────

/**
 * Bài nào là bài đầu tiên chạm tới một vùng trong buổi (theo thứ tự đưa vào, tức thứ tự tập): có ít nhất một vùng chưa bài nào
 * trước nó chạm tới. Bài không ghi vùng thì chỉ tính là đầu tiên khi đứng đầu buổi.
 */
export function firstOfRegion(exercises: readonly Pick<Exercise, 'regions'>[]): boolean[] {
  const seen = new Set<Region>();
  return exercises.map((e, i) => {
    const fresh = e.regions.length === 0 ? i === 0 : e.regions.some((r) => !seen.has(r));
    for (const r of e.regions) seen.add(r);
    return fresh;
  });
}

/**
 * Gợi ý một hiệp khởi động: "Khởi động: 1 hiệp 30 kg × 10" (mức × `RULES.warmupFactor`, làm tròn tới bước của máy, ít nhất một
 * bước). Chỉ cho bài đầu tiên của một vùng (`isFirstOfRegion`), bài có tạ đã biết mức, khoảng lần tính bằng lần. Mức khởi động
 * không nhẹ hơn mức làm việc thì null. Không ghi vào nhật ký, không ảnh hưởng luật.
 */
export function warmupHint(
  target: Pick<Target, 'load' | 'unit' | 'reps'>,
  exercise: Pick<Exercise, 'step'>,
  isFirstOfRegion: boolean,
): string | null {
  const load = target.load;
  if (!isFirstOfRegion || target.unit === 'thân' || !target.reps || !isLoad(load) || load <= 0) return null;
  const step = isLoad(exercise.step) && exercise.step > 0 ? exercise.step : 1;
  const warm = round2(Math.max(step, Math.round((load * RULES.warmupFactor) / step) * step));
  if (warm >= load - 1e-9) return null;
  return `Khởi động: 1 hiệp ${formatLoad(warm, target.unit)} × ${RULES.warmupReps}`;
}

/** Gợi ý khởi động cho từng đề bài của buổi, theo thứ tự đưa vào (thứ tự tập). Bài lạ không có vùng, bước 0. */
export function warmupHints(plan: Plan, targets: readonly Target[]): (string | null)[] {
  const exs = targets.map((t) => plan.exercises.find((e) => e.id === t.exercise) ?? unknownExercise(t.exercise));
  const first = firstOfRegion(exs);
  return targets.map((t, i) => warmupHint(t, exs[i], first[i]));
}
