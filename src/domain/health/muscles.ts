/**
 * Tracker Sức khỏe, chặng 2 mục 11: số hiệp theo nhóm cơ của một tuần dương lịch (thứ Hai đến Chủ nhật). Thuần, không React,
 * Dexie hay DOM; không cần trường dữ liệu mới.
 *
 * - Đã tập: mỗi hiệp đã tích, kể cả hiệp thêm, tính 1 cho nhóm cơ chính của bài đã tập thật; hiệp khởi động không tính. Không
 *   chia phần cho nhóm phụ. Bài Claude tự vẽ (không có trong kho) vào nhóm "Khác".
 * - Theo lịch: hiệp của đề bài ở các buổi đã tập trong tuần, cộng hiệp của các buổi lịch còn thiếu để đủ số buổi mỗi tuần (tuần
 *   nhẹ thì đã bớt); lịch bắt đầu từ tuần sau mà chưa tập buổi nào thì tuần này chưa đòi buổi nào. Tính cho nhóm của bài theo lịch: đổi sang bài nhóm khác, hay bỏ bài, thì nhóm cũ vẫn hiện phần còn thiếu.
 */
import { addDays, weekStart } from '../dates';
import { muscleOf, muscleTitle } from './library';
import { latestCopies } from './records';
import { isEngineDropped } from './sessionView';
import { MUSCLES, RULES, type ExerciseLog, type Muscle, type Plan, type PlanDay, type PlanItem, type Session } from './types';

export interface MuscleRow {
  /** null: bài không có trong kho, không biết nhóm ("Khác"). */
  muscle: Muscle | null;
  title: string;
  /** Hiệp đã tích trong tuần. Có thể hơn `planned` (hiệp thêm, bài đổi sang). */
  done: number;
  /** Hiệp theo lịch của cả tuần. */
  planned: number;
}

export interface MuscleWeek {
  /** Theo thứ tự MUSCLES, "Khác" ở cuối; chỉ các nhóm có hiệp đã tập hay có trong lịch tuần này. */
  rows: MuscleRow[];
  /** Nhóm mà không buổi nào của lịch có bài chính, và tuần này cũng chưa tập. Lịch có bài không rõ nhóm thì rỗng: không dám nói. */
  missing: Muscle[];
}

const perWeek = (plan: Plan): number => Math.max(1, Math.floor(plan.schedule.daysPerWeek) || 1);
const dayOf = (plan: Plan, k: number): PlanDay | undefined => (plan.days.length ? plan.days[k % plan.days.length] : undefined);
const isDeload = (plan: Plan, k: number): boolean => plan.deloadWeeks.includes(Math.floor(k / perWeek(plan)) + 1);
/** Số hiệp của một dòng lịch ở buổi `k`, như luật tuần nhẹ của engine.ts. */
const setsAt = (plan: Plan, k: number, item: PlanItem): number => (isDeload(plan, k) ? Math.max(1, Math.round(item.sets * RULES.deloadSetFactor)) : item.sets);

/** Nhóm của bài `id` trong lịch; lịch không có (bài kho, dữ liệu lạ) thì tra thẳng trong kho. */
const groupIn = (plan: Plan | undefined, id: string): Muscle | null => muscleOf(plan?.exercises.find((e) => e.id === id) ?? { id });

/** Hiệp theo đề bài của một dòng nhật ký. Bài bị bỏ lúc bắt đầu vì đau không có hiệp nào trong nhật ký: lấy số hiệp của lịch. */
function plannedSets(plan: Plan | undefined, session: Session, log: ExerciseLog): number {
  if (!isEngineDropped(log)) return log.sets.filter((s) => s.extra !== true).length;
  const items = plan ? (dayOf(plan, session.index)?.items ?? []) : [];
  const item = (log.row !== undefined ? items[log.row] : undefined) ?? items.find((i) => i.exercise === log.planned);
  return plan && item ? setsAt(plan, session.index, item) : 0;
}

/**
 * Số hiệp theo nhóm cơ của tuần chứa ngày `date`. `plans`: mọi lịch (bản kèm bài kho, `useHealth().liveScope.plans`);
 * `history`: buổi đã xong của mọi lịch. Phần còn thiếu lấy theo lịch `activeId` nếu là tuần này (`today` nằm trong tuần), còn tuần
 * đã qua thì theo lịch của buổi sau cùng trong tuần đó. Trả null khi tuần đó không có gì để nói: tuần đã qua, không buổi nào, và
 * lịch đang dùng lúc đó chưa bắt đầu.
 */
export function muscleWeek(plans: readonly { id: string; plan: Plan }[], activeId: string, history: readonly Session[], date: string, today: string): MuscleWeek | null {
  const start = weekStart(date);
  const end = addDays(start, 6);
  const thisWeek = start === weekStart(today);
  const byId = new Map(plans.map((p) => [p.id, p.plan]));
  const all = latestCopies(history);
  const inWeek = all.filter((s) => s.date >= start && s.date <= end);

  const last = inWeek.reduce<Session | null>((m, s) => (!m || s.date > m.date || (s.date === m.date && s.startedAt > m.startedAt) ? s : m), null);
  const planId = thisWeek || !last ? activeId : last.planId;
  const plan = byId.get(planId);
  const before = all.filter((s) => s.planId === planId && s.date <= end);
  if (!thisWeek && inWeek.length === 0 && before.length === 0) return null;

  const count = new Map<Muscle | null, { done: number; planned: number }>();
  const add = (m: Muscle | null, key: 'done' | 'planned', n: number) => {
    if (n <= 0) return;
    const cur = count.get(m) ?? { done: 0, planned: 0 };
    cur[key] += n;
    count.set(m, cur);
  };
  for (const s of inWeek) {
    const own = byId.get(s.planId);
    for (const log of s.exercises) {
      add(groupIn(own, log.exercise), 'done', log.sets.filter((x) => x.done && x.kind !== 'khởi động').length);
      add(groupIn(own, log.planned), 'planned', plannedSets(own, s, log));
    }
  }
  if (plan && (before.length > 0 || plan.startDate <= end)) {
    const total = Math.max(0, Math.floor(plan.weeks) || 0) * perWeek(plan);
    const next = before.reduce((m, s) => Math.max(m, s.index + 1), 0);
    for (let k = next; k < Math.min(total, next + perWeek(plan) - inWeek.length); k++) {
      for (const item of dayOf(plan, k)?.items ?? []) add(groupIn(plan, item.exercise), 'planned', setsAt(plan, k, item));
    }
  }

  const rows: MuscleRow[] = [];
  for (const m of [...MUSCLES, null]) {
    const c = count.get(m);
    if (c) rows.push({ muscle: m, title: m ? muscleTitle(m) : 'Khác', ...c });
  }
  const groups = new Set((plan?.days ?? []).flatMap((d) => d.items.map((i) => groupIn(plan, i.exercise))));
  const missing = !plan || groups.has(null) ? [] : MUSCLES.filter((m) => !groups.has(m) && !count.get(m)?.done);
  return { rows, missing };
}
