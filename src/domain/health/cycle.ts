/**
 * Vòng chu kỳ tập (chặng 3 "Vòng", D-131): một vòng là cả chu kỳ, cung là số buổi đã tập. Phép tính cho chữ dưới vòng ở tab Lịch
 * và cho khoảnh khắc "Hết vòng chu kỳ". Thuần: không React, không DOM.
 *
 * Nhịp ("Đúng quỹ đạo / Lệch quỹ đạo", lần đầu lên màn): tiến độ của app tính theo số buổi (progress.ts), nên nhịp là thứ duy
 * nhất tính theo ngày. Mỗi tuần trọn đã qua kể từ ngày bắt đầu chu kỳ đòi đủ số buổi mỗi tuần của lịch; tuần đang chạy chưa đòi
 * (chưa hết tuần thì chưa thể thiếu). Đã tập ít nhất bằng số đó là đúng quỹ đạo.
 */
import { diffDays } from '../dates';
import { cycleHero, cycleStartDate, exerciseProgress, type CycleHero, type ExerciseProgress } from './progress';
import type { Plan, Session } from './types';

export interface CyclePace {
  /** Đúng quỹ đạo. */
  on: boolean;
  /** Số buổi các tuần trọn đã qua đòi (không quá tổng buổi của chu kỳ). */
  required: number;
  done: number;
  /** Số buổi còn thiếu so với `required` (0 khi đúng quỹ đạo). */
  short: number;
  /** Số tuần trọn đã qua kể từ ngày bắt đầu chu kỳ. */
  weeks: number;
}

const perWeek = (plan: Plan): number => Math.max(1, Math.floor(plan.schedule.daysPerWeek) || 1);

/**
 * `sessions`: buổi của lịch này (buổi đang tập bị bỏ qua). Ngày bắt đầu là ngày sớm hơn của `startDate` trong lịch và ngày buổi
 * đầu đã tập (`cycleStartDate`, như phần cân nặng của Tiến bộ): tập trước ngày ghi trong lịch thì tính từ buổi đầu.
 */
export function cyclePace(plan: Plan, sessions: readonly Session[], today: string): CyclePace {
  const hero = cycleHero(plan, sessions);
  const weeks = Math.max(0, Math.floor(diffDays(today, cycleStartDate(plan, sessions)) / 7));
  const required = Math.min(hero.total, weeks * perWeek(plan));
  const short = Math.max(0, required - hero.done);
  return { on: short === 0, required, done: hero.done, short, weeks };
}

export function paceTitle(p: CyclePace): 'Đúng quỹ đạo' | 'Lệch quỹ đạo' {
  return p.on ? 'Đúng quỹ đạo' : 'Lệch quỹ đạo';
}

export interface CycleLine {
  /** "Tuần 2/6", hay "Hết chu kỳ". */
  week: string;
  /** "Đúng quỹ đạo", "Lệch quỹ đạo · thiếu 2 buổi"; null khi hết chu kỳ. */
  pace: string | null;
  /** "tuần nhẹ" (tuần này), "tuần 6 tập nhẹ" (tuần nhẹ kế tiếp); null khi không còn tuần nhẹ phía trước. */
  light: string | null;
  /** Cả dòng, các phần cách nhau bằng " · ". */
  text: string;
}

/** Dòng chữ dưới vòng chu kỳ ở tab Lịch: tuần, nhịp, tuần nhẹ. */
export function cycleLine(plan: Plan, hero: CycleHero, pace: CyclePace): CycleLine {
  if (hero.finished) return { week: 'Hết chu kỳ', pace: null, light: null, text: 'Hết chu kỳ' };
  const week = `Tuần ${hero.week}/${hero.weeks}`;
  const paceText = pace.on ? 'Đúng quỹ đạo' : `Lệch quỹ đạo · thiếu ${pace.short} buổi`;
  const ahead = [...plan.deloadWeeks].filter((w) => w > hero.week && w <= hero.weeks).sort((a, b) => a - b)[0];
  const light = hero.deload ? 'tuần nhẹ' : ahead ? `tuần ${ahead} tập nhẹ` : null;
  return { week, pace: paceText, light, text: [week, paceText, light].filter(Boolean).join(' · ') };
}

/** Dòng nhỏ dưới vòng của "Hết vòng chu kỳ": "6 tuần · tuần 6 tập nhẹ". */
export function cycleSpanLine(plan: Plan): string {
  const weeks = `${Math.max(0, Math.floor(plan.weeks) || 0)} tuần`;
  const light = [...new Set(plan.deloadWeeks)].filter((w) => w >= 1 && w <= plan.weeks).sort((a, b) => a - b);
  return light.length ? `${weeks} · tuần ${light.join(', ')} tập nhẹ` : weeks;
}

export interface CycleGain {
  /** Tên bài tăng nhiều nhất; null khi không bài nào tăng. */
  name: string | null;
  /** "50 → 65 kg", "nấc 3 → 5", "8 → 15 lần"; null khi không bài nào tăng. */
  change: string | null;
  /** Cả câu: "Đạp đùi máy 50 → 65 kg, mức tăng nhiều nhất". */
  text: string;
}

/** Thứ tự xét: bài đo bằng kg (tăng nhiều kg nhất), rồi bằng nấc, rồi số lần hay giây (tăng nhiều phần trăm nhất). */
function rank(p: ExerciseProgress): [number, number] {
  const gain = p.latest - p.first;
  if (p.metric === 'load') return [p.exercise.unit === 'nấc' ? 1 : 2, gain];
  return [0, p.first > 0 ? gain / p.first : gain];
}

/**
 * Câu có số của "Hết vòng chu kỳ": bài tăng mức nhiều nhất từ buổi đầu tới buổi cuối của chu kỳ (`sessions` là buổi của lịch
 * này). Bằng nhau thì bài đứng trước trong lịch. Không bài nào tăng thì nói số bài đã giữ mức; không có số đo nào thì nói vậy.
 */
export function cycleGain(plan: Plan, sessions: readonly Session[]): CycleGain {
  const list = exerciseProgress(plan, sessions);
  let best: ExerciseProgress | null = null;
  for (const p of list) {
    if (!(p.latest > p.first)) continue;
    if (!best) {
      best = p;
      continue;
    }
    const [k, g] = rank(p);
    const [bk, bg] = rank(best);
    if (k > bk || (k === bk && g > bg)) best = p;
  }
  if (best) {
    const change = best.trend;
    return { name: best.exercise.name, change, text: `${best.exercise.name} ${change}, mức tăng nhiều nhất` };
  }
  if (list.length > 0) return { name: null, change: null, text: `${list.length} bài giữ nguyên mức cả chu kỳ` };
  return { name: null, change: null, text: 'Chu kỳ này chưa có số đo của bài nào' };
}

/** Câu trình đọc màn hình đọc làm mô tả của "Hết vòng chu kỳ". */
export function cycleEndSentence(plan: Plan, sessions: readonly Session[]): string {
  const hero = cycleHero(plan, sessions);
  return `Hết vòng chu kỳ ${plan.title}: đã tập ${hero.done} trên ${hero.total} buổi trong ${hero.weeks} tuần. ${cycleGain(plan, sessions).text}.`;
}
