/**
 * Tracker Sức khỏe (D-120): chữ và phép tính nhỏ cho tab Kế hoạch và trang Nhập lịch tập. Thuần, không React, không DOM.
 */
import { diffDays, formatDM, formatDMY, toISODate, WEEKDAYS_VI, weekday } from '../dates';
import { formatLoad, formatTarget, nextSession } from './engine';
import { comingMonday, comparePlansDetail, type PlanDiff, staleStart, totalSessions } from './plan';
import { formatNum } from './sessionView';
import type { LogIssue } from './texts';
import { type BodyMetric, type Exercise, type Issue, LIMITS, type Plan, type PlanDay, type PlanItem, type Session } from './types';
import { exerciseIn } from './view';

/** Câu nhắc cố định ở bản xem trước: lịch do Claude soạn, chưa qua chuyên gia. */
export const CAUTION_LINE = 'Lịch do Claude soạn, chưa qua chuyên gia. Đau kéo dài hoặc có bệnh nền thì hỏi bác sĩ trước.';

const WEEKDAY_SHORT = ['', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;

/** "T2 · T4 · T6": các thứ theo thứ tự trong tuần, bỏ số lạ và số trùng. */
export function weekdaysLine(weekdays: readonly number[]): string {
  const days = [...new Set(weekdays)].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort((a, b) => a - b);
  return days.map((d) => WEEKDAY_SHORT[d]).join(' · ');
}

/** "6 tuần · 18 buổi · bắt đầu 14/12". */
export function spanLine(plan: Plan): string {
  return `${plan.weeks} tuần · ${totalSessions(plan)} buổi · bắt đầu ${formatDM(plan.startDate)}`;
}

/** "tuần 5", "tuần 3, 6" hoặc "không có". */
export function deloadLine(plan: Plan): string {
  const weeks = [...new Set(plan.deloadWeeks)].sort((a, b) => a - b);
  return weeks.length ? `tuần ${weeks.join(', ')}` : 'không có';
}

/** Số bài một buổi: "5 bài". */
export function itemCountLine(day: Pick<PlanDay, 'items'>): string {
  return `${day.items.length} bài`;
}

/** "3 × 10–12 · 60 kg": mức theo lịch của một bài (chưa qua luật), cùng khuôn với màn Hôm nay. */
export function itemLine(item: PlanItem, exercise: Pick<Exercise, 'unit'>): string {
  return formatTarget({
    exercise: item.exercise,
    planned: item.exercise,
    sets: item.sets,
    reps: item.reps,
    sec: item.sec,
    load: item.load,
    unit: exercise.unit,
    restSec: item.restSec,
    previous: [],
    reasons: [],
  });
}

/** "3 × 10–12 · 60 kg · máy": mức theo lịch kèm dụng cụ; bài thân người đã nói "thân người" ở mức nên không lặp. */
export function itemDetailLine(item: PlanItem, exercise: Pick<Exercise, 'unit' | 'equipment'>): string {
  const base = itemLine(item, exercise);
  return exercise.equipment === 'thân người' ? base : `${base} · ${exercise.equipment}`;
}

/** Tối đa `max` hình đầu của một buổi (mỗi bài một hình, bài trùng chỉ tính một lần) và số bài còn lại ("+2"). */
export function dayThumbs(plan: Plan, day: Pick<PlanDay, 'items'>, max = 5): { shown: Exercise[]; more: number } {
  const seen = new Set<string>();
  const all: Exercise[] = [];
  for (const it of day.items) {
    if (seen.has(it.exercise)) continue;
    seen.add(it.exercise);
    all.push(exerciseIn(plan, it.exercise));
  }
  return { shown: all.slice(0, max), more: Math.max(0, all.length - max) };
}

/** "giữ 6 bài · thêm 2 · bỏ 1"; phần bằng 0 thì bỏ. Nhận kết quả của `comparePlans` (removed) lẫn `comparePlansDetail` (dropped). */
export function compareLine(c: { kept: readonly unknown[]; added: readonly unknown[]; removed?: readonly unknown[]; dropped?: readonly unknown[] }): string {
  const removed = (c.removed ?? c.dropped ?? []).length;
  const parts = [`giữ ${c.kept.length} bài`];
  if (c.added.length) parts.push(`thêm ${c.added.length}`);
  if (removed) parts.push(`bỏ ${removed}`);
  return parts.join(' · ');
}

/**
 * Lịch vừa nhập ghi ngày bắt đầu đã qua (`staleStart`): câu hỏi và hai ngày để chọn (hôm nay, thứ Hai tới); chọn xong thì lưu
 * `withStart(plan, ngày)`. Ngày chưa qua thì null. Tiến độ tính theo số buổi nên ngày này chỉ để hiện và để so cân nặng.
 */
export function staleStartChoice(plan: Plan, today: string): { question: string; today: string; monday: string } | null {
  if (!staleStart(plan, today)) return null;
  const monday = comingMonday(today);
  return { question: `Lịch ghi bắt đầu ${formatDM(plan.startDate)}, đã qua. Bắt đầu từ hôm nay (${formatDM(today)}) hay thứ Hai tới (${formatDM(monday)})?`, today, monday };
}

/**
 * Dòng xem trước của nhật ký chép cho Claude, cùng số với `exportLog`: "24 buổi · 6 tuần · cân 78,4 → 77,6 kg". Tuần đếm từ
 * buổi xong đầu tới buổi xong cuối; cân nặng lấy lần cân cũ nhất và mới nhất như nhật ký. Chưa có buổi xong thì nói thẳng.
 */
export function logPreviewLine(sessions: readonly Pick<Session, 'status' | 'date'>[], metrics: readonly Pick<BodyMetric, 'date' | 'kg'>[]): string {
  const dates = sessions.filter((s) => s.status === 'xong').map((s) => s.date).sort();
  const parts: string[] = [];
  if (dates.length === 0) parts.push('Chưa có buổi nào tập xong');
  else parts.push(`${dates.length} buổi`, `${Math.max(1, Math.ceil((diffDays(dates[dates.length - 1], dates[0]) + 1) / 7))} tuần`);
  const kg = [...metrics].sort((a, b) => a.date.localeCompare(b.date)).map((m) => m.kg);
  if (kg.length === 1) parts.push(`cân ${formatNum(kg[0])} kg`);
  else if (kg.length > 1) parts.push(`cân ${formatNum(kg[0])} → ${formatNum(kg[kg.length - 1])} kg`);
  return parts.join(' · ');
}

/** Thẻ trước khi chép nhật ký: "2 bài chưa ghi mức: Chèo cáp ngồi, Đẩy vai tạ đơn ngồi."; quá `max` + 1 tên thì "và N bài khác". Rỗng thì null. */
export function logIssuesLine(issues: readonly Pick<LogIssue, 'name'>[], max = 4): string | null {
  if (issues.length === 0) return null;
  // "và 1 bài khác" dài hơn chính tên bài đó: thiếu đúng một thì kê hết.
  const names = issues.slice(0, issues.length > max + 1 ? max : issues.length).map((i) => i.name);
  const rest = issues.length - names.length;
  return `${issues.length} bài chưa ghi mức: ${names.join(', ')}${rest > 0 ? ` và ${rest} bài khác` : ''}.`;
}

/** Thẻ ngày bắt đầu đã qua ở trang Nhập lịch: "Lịch bắt đầu 19/01, đã qua 7 ngày". Ngày chưa qua (hay ngày hỏng) thì null. */
export function staleStartLine(plan: Plan, today: string): string | null {
  if (!staleStart(plan, today)) return null;
  return `Lịch bắt đầu ${formatDM(plan.startDate)}, đã qua ${diffDays(today, plan.startDate)} ngày`;
}

/** Dòng gập sau khi chọn "Bắt đầu từ hôm nay": "Bắt đầu hôm nay, thứ Ba 26/01" (Chủ nhật giữ chữ hoa). */
export function startTodayLine(today: string): string {
  const name = WEEKDAYS_VI[weekday(today)];
  return `Bắt đầu hôm nay, ${name.startsWith('Thứ') ? name.replace('Thứ', 'thứ') : name} ${formatDM(today)}`;
}

/**
 * So hai lịch chỉ theo các bài có trong buổi tập (bỏ bài chỉ nằm trong danh sách bài thay thế): "Thêm 3" là 3 bài mới người
 * dùng sẽ tập, "Bỏ 2" là 2 bài thôi tập. Cách nhận bài như `comparePlansDetail` (cùng mã, hoặc cùng tên khi chắc chắn).
 */
export function scheduledDiff(oldPlan: Plan, newPlan: Plan): PlanDiff {
  const only = (p: Plan): Plan => {
    const used = new Set(p.days.flatMap((d) => d.items.map((it) => it.exercise)));
    return { ...p, exercises: p.exercises.filter((e) => used.has(e.id)) };
  };
  return comparePlansDetail(only(oldPlan), only(newPlan));
}

/** "Đạp đùi máy, Kéo xô máy và 3 bài khác": tối đa `max` tên (thiếu đúng một thì kê hết), theo thứ tự đưa vào. */
export function namesLine(list: readonly { name: string }[], max = Infinity): string {
  const names = list.slice(0, list.length > max + 1 ? max : list.length).map((e) => e.name);
  const rest = list.length - names.length;
  return `${names.join(', ')}${rest > 0 ? ` và ${rest} bài khác` : ''}`;
}

/** Mức khởi đầu của một bài giữ lại khi đổi sang lịch mới. */
export interface KeptLoad {
  id: string;
  name: string;
  /** "60 kg", "nấc 7", "thân người", "chưa có mức". */
  load: string;
  /** Mức lấy từ đâu: buổi đã tập của lịch cũ (luật mang mức sang), số Claude ghi trong lịch mới, hay không có số. */
  from: 'chu kỳ trước' | 'lịch mới' | null;
}

/** Mã lịch giả cho phép tính xem trước: không buổi nào mang mã này, nên mọi buổi đã tập đều là của lịch khác. */
const PREVIEW_PLAN_ID = 'xem-truoc:lich-moi';

/**
 * Mức của buổi đầu tiên mỗi bài giữ lại sẽ nhận nếu dùng lịch mới, tính đúng bằng `nextSession` (mức trong lịch mới nếu Claude
 * ghi, không thì mức mang sang từ buổi đã tập của lịch cũ, cùng khoảng lần), để trang Nhập lịch nói số thật. Mỗi buổi của lịch
 * tính riêng như thể là buổi kế tiếp, bỏ tuần nhẹ, sức khỏe "khỏe", và "hôm nay" là ngày tập gần nhất để luật nghỉ dài không
 * giảm mức. Bài có ở nhiều buổi lấy dòng đầu tiên theo thứ tự buổi. Không sửa `plan` (D-120).
 */
export function keptLoads(
  plan: Plan,
  kept: readonly Pick<Exercise, 'id' | 'name' | 'unit'>[],
  history: readonly Session[],
  plans: readonly { id: string; plan: Plan }[],
): KeptLoad[] {
  if (kept.length === 0) return [];
  const done = history.filter((s) => s.status === 'xong');
  const today = done.reduce((m, s) => (s.date > m ? s.date : m), done[0]?.date ?? plan.startDate);
  const want = new Set(kept.map((e) => e.id));
  const first = new Map<string, { load: number | null; carried: boolean }>();
  for (const day of plan.days) {
    if (!day.items.some((it) => want.has(it.exercise) && !first.has(it.exercise))) continue;
    const one: Plan = { ...plan, days: [day], deloadWeeks: [] };
    const next = nextSession(one, done, { kind: 'khỏe' }, today, { planId: PREVIEW_PLAN_ID, plans });
    for (const t of next.targets) {
      if (t.exercise !== t.planned || first.has(t.planned)) continue;
      first.set(t.planned, { load: t.load, carried: t.reasons.some((r) => r.kind === 'mức cũ') });
    }
  }
  return kept.map((e) => {
    const f = first.get(e.id);
    const load = e.unit === 'thân' ? null : (f?.load ?? null);
    return { id: e.id, name: e.name, load: formatLoad(load, e.unit), from: load === null ? null : f?.carried ? 'chu kỳ trước' : 'lịch mới' };
  });
}

/** Hết chu kỳ hoặc còn tối đa 2 buổi (và đã tập ít nhất một buổi): lúc này nên chép nhật ký cho Claude. */
export function logFirst(progress: { done: number; remaining: number }): boolean {
  return progress.done > 0 && progress.remaining <= 2;
}

/** Câu hỏi khi đổi sang lịch mới giữa chu kỳ; null khi chưa tập buổi nào hoặc đã xong chu kỳ. */
export function switchQuestion(done: number, total: number): string | null {
  return done > 0 && done < total ? `Lịch đang dùng mới xong ${done}/${total} buổi. Đổi sang lịch mới?` : null;
}

/** Lời của bảng xóa lịch, đúng với việc kho làm: xóa lịch cùng mọi buổi đã tập của nó, bỏ buổi đang tập dở. */
export function deleteQuestion(input: { sessions: number; inProgress: boolean; successor: string | null }): string {
  const parts: string[] = [];
  if (input.sessions > 0) parts.push(`${input.sessions} buổi đã tập theo lịch này cũng bị xóa khỏi Lịch và Tiến bộ.`);
  else parts.push('Lịch này chưa có buổi nào đã tập.');
  if (input.inProgress) parts.push('Buổi đang tập dở cũng mất.');
  if (input.successor) parts.push(`Lịch "${input.successor}" (nhập gần nhất) sẽ được dùng thay.`);
  parts.push('Không hoàn tác được.');
  return parts.join(' ');
}

/** "Chưa nhập được: 2 chỗ cần Claude sửa". */
export function problemTitle(count: number): string {
  return `Chưa nhập được: ${count} chỗ cần Claude sửa`;
}

/**
 * Chữ hiện trên màn hình cho một lỗi hay lưu ý. Lời của bộ đọc kèm tên trường trong file cho Claude sửa đúng chỗ ("số lần
 * (reps)", "thời gian nghỉ (restSec, tính bằng giây)"); người dùng không cần các tên đó nên bỏ đi, phần giải thích tiếng Việt
 * trong ngoặc thì giữ. Lời chép cho Claude (fixRequest) vẫn dùng nguyên văn.
 */
export function issueMessage(issue: Issue): string {
  return issue.message
    .replace(/ \(([A-Za-z]+) rỗng\)/g, '')
    .replace(/ \([A-Za-z]+(?:, ([^)]*))?\)/g, (_, rest: string | undefined) => (rest ? ` (${rest})` : ''));
}

/** Dán nối phần sau vào cuối chữ đang có, cách một dòng. */
export function appendPasted(existing: string, pasted: string): string {
  const head = existing.replace(/\s+$/, '');
  return head ? `${head}\n${pasted}` : pasted;
}

/** Lời báo khi file chọn không dùng được (rỗng hoặc quá trần chữ của bộ đọc); null là dùng được. */
export function fileProblem(bytes: number): string | null {
  if (bytes <= 0) return 'File này trống.';
  if (bytes > LIMITS.textBytes) return 'File lớn quá, tối đa 1,5 MB. Lịch tập thường chỉ vài chục kB.';
  return null;
}

/** Ngày nhập của một lịch: "09/12/2026". */
export function importedOn(ms: number): string {
  return formatDMY(toISODate(new Date(ms)));
}
