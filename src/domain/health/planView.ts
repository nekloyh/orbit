/**
 * Tracker Sức khỏe (D-120): chữ và phép tính nhỏ cho tab Kế hoạch và trang Nhập lịch tập. Thuần, không React, không DOM.
 */
import { formatDM, formatDMY, toISODate } from '../dates';
import { formatTarget } from './engine';
import { comingMonday, staleStart, totalSessions } from './plan';
import { type Exercise, type Issue, LIMITS, type Plan, type PlanDay, type PlanItem } from './types';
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
