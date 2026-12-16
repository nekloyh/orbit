/**
 * Tracker Sức khỏe, chặng 2 mục 11: lịch sử của một bài qua mọi chu kỳ (mọi lịch đã nhập). Thuần, không React, Dexie hay DOM.
 *
 * Mỗi lịch là một khúc, khúc mới nhất trước. Hai lịch có thể đổi đơn vị của cùng một bài (kg sang nấc): mức, đường nhỏ và kỷ lục
 * chỉ nối các khúc cùng đơn vị và cùng kiểu đo với khúc của lịch đang dùng (chưa tập ở lịch đó thì khúc mới nhất), còn danh sách
 * buổi thì hiện đủ, mỗi buổi theo đơn vị của nó.
 * Khúc gọi bằng tên lịch, không đánh số "Chu kỳ 2": nhờ Claude sửa lịch giữa chừng cũng sinh ra một lịch mới, đánh số thì sai.
 */
import { formatDMShort } from '../dates';
import { matchExercise } from './plan';
import { bestSet, exerciseProgress, finishedSessions, recordText, trendText, type ExercisePoint, type ExerciseProgress } from './progress';
import type { Exercise, Plan, Session } from './types';

export interface HistorySegment {
  planId: string;
  /** "Chu kỳ này · từ 1/12", "Toàn thân 3 buổi · 20/10 – 29/11". */
  title: string;
  /** Các buổi có bài này, cũ trước. */
  points: ExercisePoint[];
}

export interface ExerciseHistory extends ExerciseProgress {
  /** Khúc mới nhất trước. */
  segments: HistorySegment[];
  /** Số buổi có bài này ở mọi khúc, kể cả khúc khác đơn vị (`points` chỉ có các buổi so được với nhau). */
  sessions: number;
  /** Vị trí trong `values` mà một khúc khác bắt đầu: chỗ vẽ vạch ngăn. */
  breaks: number[];
  /** Lần tốt nhất qua mọi chu kỳ; null khi mới có một buổi so được (chưa có gì để phá). */
  record: { text: string; date: string } | null;
}

/** Khúc nào so được với nhau: cùng kiểu đo, và cùng đơn vị khi đo bằng mức tạ. */
const scaleOf = (p: ExerciseProgress): string => (p.metric === 'load' ? `load:${p.exercise.unit}` : p.metric);

interface Part {
  planId: string;
  title: string;
  order: number;
  progress: ExerciseProgress;
}

/** Một bài qua các lịch. `exercise`, `plan`: bài và lịch đứng tên (lịch đang dùng nếu có bài đó, không thì lịch mới nhất có nó). */
interface Group {
  exercise: Exercise;
  plan: Plan;
  parts: Part[];
}

/**
 * Mọi bài đã tập, tách hai nhóm: `current` là bài có trong buổi của lịch `activeId` hoặc đã tập ở lịch đó (theo thứ tự bài của
 * lịch, kể cả bài mới chỉ tập ở lịch trước), `past` là bài chỉ có ở lịch khác (mới tập gần đây trước). Bài của hai lịch là một
 * khi `matchExercise` nói vậy (cùng mã, hoặc cùng tên khi chắc chắn), đúng luật engine dùng để mang mức sang chu kỳ mới.
 * `plans`: mọi lịch theo thứ tự nhập, bản kèm bài kho; `history`: buổi đã xong của mọi lịch.
 */
export function exerciseHistories(plans: readonly { id: string; plan: Plan }[], activeId: string | null, history: readonly Session[], today: string): { current: ExerciseHistory[]; past: ExerciseHistory[] } {
  const active = plans.find((p) => p.id === activeId)?.plan;
  const groups: Group[] = [];
  for (const exercise of active?.exercises ?? []) if (active && !groups.some((g) => g.exercise.id === exercise.id)) groups.push({ exercise, plan: active, parts: [] });

  // Lịch đang dùng trước, rồi các lịch khác từ mới tới cũ: lịch đi trước đứng tên bài.
  const ordered = plans.map((p, order) => ({ ...p, order })).sort((a, b) => Number(b.id === activeId) - Number(a.id === activeId) || b.order - a.order);
  for (const { id, plan, order } of ordered) {
    const mine = finishedSessions(history.filter((s) => s.planId === id));
    if (mine.length === 0) continue;
    const dates = mine.map((s) => s.date).sort();
    const from = formatDMShort(dates[0], today);
    const to = formatDMShort(dates[dates.length - 1], today);
    const title = id === activeId ? `Chu kỳ này · từ ${from}` : `${plan.title} · ${from === to ? from : `${from} – ${to}`}`;
    for (const progress of exerciseProgress(plan, mine)) {
      const ex = progress.exercise.id;
      const isSame = (g: Group) => !g.parts.some((p) => p.planId === id) && (g.exercise.id === ex || matchExercise(g.exercise, g.plan, plan)?.id === ex);
      let group = groups.find(isSame);
      if (!group) groups.push((group = { exercise: progress.exercise, plan, parts: [] }));
      group.parts.push({ planId: id, title, order, progress });
    }
  }

  const lastDate = (p: ExerciseProgress | ExerciseHistory) => p.points[p.points.length - 1].date;
  const build = ({ exercise, parts }: Group): ExerciseHistory => {
    const newest = [...parts].sort((a, b) => lastDate(b.progress).localeCompare(lastDate(a.progress)) || b.order - a.order);
    // Đơn vị và kiểu đo theo lịch đang dùng khi đã tập ở lịch đó (quay lại lịch cũ thì buổi ở lịch kia không đổi kg thành nấc).
    const top = (newest.find((p) => p.planId === activeId) ?? newest[0]).progress;
    // Nối theo ngày tập; cùng ngày thì lịch nhập trước đứng trước, trong một lịch giữ thứ tự buổi.
    const joined = newest
      .filter((p) => scaleOf(p.progress) === scaleOf(top))
      .flatMap((p) => p.progress.points.map((point, i) => ({ point, value: p.progress.values[i], part: p })))
      .sort((a, b) => a.point.date.localeCompare(b.point.date) || a.part.order - b.part.order || a.point.index - b.point.index);
    const points = joined.map((j) => j.point);
    const values = joined.map((j) => j.value);
    const first = values[0];
    const latest = values[values.length - 1];
    const best = points.length < 2 ? null : bestSet(points, top.metric);
    return {
      ...top,
      exercise,
      points,
      values,
      first,
      latest,
      trend: trendText(top.metric, top.exercise.unit, first, latest),
      up: latest > first,
      segments: newest.map((p) => ({ planId: p.planId, title: p.title, points: p.progress.points })),
      sessions: parts.reduce((n, p) => n + p.progress.points.length, 0),
      breaks: joined.flatMap((j, i) => (i > 0 && joined[i - 1].part !== j.part ? [i] : [])),
      record: best && { text: recordText(best, top.metric, top.exercise.unit), date: best.date },
    };
  };

  // Bài chỉ là bài thay thế của lịch đang dùng thì chưa phải bài đang tập (như so hai lịch lúc nhập, D-123).
  const inDays = new Set((active?.days ?? []).flatMap((d) => d.items.map((i) => i.exercise)));
  const trained = groups.filter((g) => g.parts.length > 0);
  const isCurrent = (g: Group) => g.plan === active && (inDays.has(g.exercise.id) || g.parts.some((p) => p.planId === activeId));
  return {
    current: trained.filter(isCurrent).map(build),
    past: trained
      .filter((g) => !isCurrent(g))
      .map(build)
      .sort((a, b) => lastDate(b).localeCompare(lastDate(a))),
  };
}
