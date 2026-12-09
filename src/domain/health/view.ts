/**
 * Tracker Sức khỏe (D-120): các phép tính nhỏ cho giao diện (chữ hiện ra, ước lượng thời gian, cân nặng gõ tay, hình của bài).
 * Thuần, không React, không DOM; màn hình chỉ ghép kết quả.
 */
import { WEEKDAYS_VI, diffDays, formatDM, formatDMY, weekday } from '../dates';
import { catalogEntry } from './catalog';
import { KG_MAX, KG_MIN } from './storeCore';
import { REGIONS, type Exercise, type MachineSetup, type Plan, type Readiness, type Region, type Target } from './types';

/** Thời gian ước cho một hiệp, chưa kể nghỉ (giây). Chỉ để nói "khoảng 45 phút", không cần đúng từng phút. */
export const SET_SECONDS = 40;

/** Phút ước của cả buổi: Σ hiệp × (40 giây + nghỉ), làm tròn tới 5 phút, ít nhất 5 phút khi có bài. */
export function estimateMinutes(targets: readonly Pick<Target, 'sets' | 'restSec'>[]): number {
  const sec = targets.reduce((s, t) => s + Math.max(0, t.sets) * (SET_SECONDS + Math.max(0, t.restSec)), 0);
  if (sec <= 0) return 0;
  return Math.max(5, Math.round(sec / 300) * 5);
}

/** "5 bài · khoảng 45 phút". */
export function sessionSummary(targets: readonly Pick<Target, 'sets' | 'restSec'>[]): string {
  if (targets.length === 0) return 'Không còn bài nào hôm nay';
  return `${targets.length} bài · khoảng ${estimateMinutes(targets)} phút`;
}

/** Các vùng đau theo thứ tự cố định của REGIONS: "gối, vai" đọc giống nhau dù chọn theo thứ tự nào. */
export function regionList(regions: readonly Region[]): string {
  return REGIONS.filter((r) => regions.includes(r)).join(', ');
}

/** Chữ trên chip "Đau…": chưa chọn vùng thì "Đau…", đã chọn thì "Đau gối, vai". */
export function painChipLabel(r: Readiness): string {
  return r.kind === 'đau' && r.regions.length > 0 ? `Đau ${regionList(r.regions)}` : 'Đau…';
}

/** "Còn 2 buổi là hết chu kỳ" khi còn từ 1 đến 2 buổi (kể cả buổi hôm nay); còn nhiều hơn thì không nói. */
export function cycleEndLine(index: number, total: number): string | null {
  const left = total - index;
  return left >= 1 && left <= 2 ? `Còn ${left} buổi là hết chu kỳ` : null;
}

/**
 * Số cân gõ tay: nhận dấu phẩy hoặc dấu chấm thập phân ("72,5", "72.5"), bỏ khoảng trắng hai đầu. Không phải số thì null.
 * Không nhận dấu tách nghìn: cân nặng không bao giờ tới 1.000.
 */
export function parseKg(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Lỗi của ô cân nặng, hoặc null khi dùng được. */
export function kgError(text: string): string | null {
  if (!text.trim()) return 'Nhập cân nặng.';
  const n = parseKg(text);
  if (n === null) return 'Chỉ gõ số, ví dụ 72,5.';
  if (n < KG_MIN || n > KG_MAX) return `Cân nặng từ ${KG_MIN} đến ${KG_MAX} kg.`;
  return null;
}

/** "72,5 kg". */
export function formatKg(kg: number): string {
  return `${String(Math.round(kg * 100) / 100).replace('.', ',')} kg`;
}

/** Số chỉnh máy đã nhớ của một bài, theo thứ tự chỗ chỉnh trong lịch: "ghế 5, tựa lưng 3". Chưa có số nào thì null. */
export function setupText(exercise: Pick<Exercise, 'id' | 'setup'>, setups: readonly MachineSetup[]): string | null {
  const values = setups.find((s) => s.exercise === exercise.id)?.values;
  if (!values) return null;
  const parts = exercise.setup.filter((name) => values[name]).map((name) => `${name} ${values[name]}`);
  return parts.length ? parts.join(', ') : null;
}

/** Bài theo id trong lịch; bài lạ (không xảy ra với lịch đã qua bộ đọc) thì một bài tối thiểu mang tên là id. */
export function exerciseIn(plan: Plan, id: string): Exercise {
  return plan.exercises.find((e) => e.id === id) ?? { id, name: id, equipment: 'máy', unit: 'kg', step: 0, setup: [], regions: [], cues: [], alternatives: [] };
}

/**
 * SVG để vẽ hình của bài, hoặc null. Hình trong kho theo `image.id`; SVG riêng của lịch (đã qua bộ lọc lúc nhập);
 * bài không ghi hình mà mã bài trùng một bài trong kho thì lấy hình kho. "same" chưa được thay (lịch cũ đã mất) thì không có hình.
 */
export function exerciseSvg(exercise: Pick<Exercise, 'id' | 'image'>): string | null {
  const img = exercise.image;
  if (img?.kind === 'svg') return img.svg;
  if (img?.kind === 'catalog') return catalogEntry(img.id)?.svg ?? null;
  if (!img) return catalogEntry(exercise.id)?.svg ?? null;
  return null;
}

/** Tên buổi ngắn ("Buổi B", "Đẩy") hiện bằng số chính 64; tên dài kiểu "Thứ Hai: ngực, vai giữa, tay sau" thì cỡ tên màn 28, để khối đầu không chiếm nửa màn. */
export const BIG_DAY_NAME_CHARS = 12;
export function bigDayName(name: string): boolean {
  return [...name.trim()].length <= BIG_DAY_NAME_CHARS;
}

/** Chữ cái đầu của tên bài, viết hoa, cho ô hình khi bài không có hình. */
export function initialOf(name: string): string {
  const first = [...name.trim()][0];
  return first ? first.toLocaleUpperCase('vi') : '?';
}

/**
 * "Hôm nay", "Hôm qua", "Thứ Hai, 30/11" (thêm năm nếu khác năm): ngày của một lần cân. Nằm ở đây chứ không ở dates.ts vì
 * chỉ Sức khỏe dùng: dates.ts thuộc gói chính, hàm nào ở đó có nơi dùng là vào gói chính.
 */
export function formatDayLabel(date: string, today: string): string {
  const diff = diffDays(today, date);
  if (diff === 0) return 'Hôm nay';
  if (diff === 1) return 'Hôm qua';
  const dm = date.slice(0, 4) === today.slice(0, 4) ? formatDM(date) : formatDMY(date);
  return `${WEEKDAYS_VI[weekday(date)]}, ${dm}`;
}
