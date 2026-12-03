/** Ngày là chuỗi 'YYYY-MM-DD' theo giờ máy, tháng là 'YYYY-MM'. Tính toán qua UTC để không lệch múi giờ. */

const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

export const WEEKDAYS_VI = ['Chủ nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'] as const;

export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO(now: Date = new Date()): string {
  return toISODate(now);
}

function toUTC(date: string): number {
  return Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
}

function fromUTC(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function isISODate(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromUTC(toUTC(s)) === s;
}

export function isISOMonth(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
}

export function addDays(date: string, n: number): string {
  return fromUTC(toUTC(date) + n * DAY_MS);
}

/** Số ngày từ b đến a (a − b). */
export function diffDays(a: string, b: string): number {
  return Math.round((toUTC(a) - toUTC(b)) / DAY_MS);
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function dayOf(date: string): number {
  return Number(date.slice(8, 10));
}

export function daysInMonth(month: string): number {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
}

export function addMonths(month: string, n: number): string {
  const d = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + n, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

export function monthStart(month: string): string {
  return `${month}-01`;
}

export function monthEnd(month: string): string {
  return `${month}-${pad(daysInMonth(month))}`;
}

/** Ngày `day` của tháng; quá số ngày của tháng thì lấy ngày cuối tháng. */
export function dateInMonth(month: string, day: number): string {
  return `${month}-${pad(Math.min(Math.max(1, day), daysInMonth(month)))}`;
}

/** Số ngày còn lại của tháng, tính cả hôm nay. */
export function daysLeftInMonth(date: string): number {
  return daysInMonth(monthOf(date)) - dayOf(date) + 1;
}

/** 0 = Chủ nhật … 6 = Thứ Bảy. */
export function weekday(date: string): number {
  return new Date(toUTC(date)).getUTCDay();
}

/** Thứ Hai đầu tuần chứa `date`. */
export function weekStart(date: string): string {
  const wd = weekday(date);
  return addDays(date, wd === 0 ? -6 : 1 - wd);
}

export function formatDM(date: string): string {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

export function formatDMY(date: string): string {
  return `${formatDM(date)}/${date.slice(0, 4)}`;
}

export function formatMonthLabel(month: string): string {
  return `Tháng ${Number(month.slice(5, 7))}/${month.slice(0, 4)}`;
}

export function formatMonthShort(month: string): string {
  return `tháng ${Number(month.slice(5, 7))}`;
}

/** "Hôm nay", "Hôm qua", "Thứ Hai, 30/11" (thêm năm nếu khác năm). */
export function formatDayLabel(date: string, today: string): string {
  const diff = diffDays(today, date);
  if (diff === 0) return 'Hôm nay';
  if (diff === 1) return 'Hôm qua';
  const dm = date.slice(0, 4) === today.slice(0, 4) ? formatDM(date) : formatDMY(date);
  return `${WEEKDAYS_VI[weekday(date)]}, ${dm}`;
}

/** Hạn trả dạng người đọc: "hôm nay", "ngày mai", "thứ Sáu", "ngày 05/12", "đã quá hạn 2 ngày". */
export function formatDue(date: string, today: string): string {
  const diff = diffDays(date, today);
  if (diff < 0) return `đã quá hạn ${-diff} ngày`;
  if (diff === 0) return 'hôm nay';
  if (diff === 1) return 'ngày mai';
  if (diff < 7) {
    const name = WEEKDAYS_VI[weekday(date)];
    return name === 'Chủ nhật' ? 'Chủ nhật' : name.replace('Thứ', 'thứ');
  }
  return `ngày ${formatDM(date)}`;
}

/** "1/12": ngày/tháng không có số 0 đầu, như thiết kế. Khác năm thì thêm năm. */
export function formatDMShort(date: string, today?: string): string {
  const dm = `${Number(date.slice(8, 10))}/${Number(date.slice(5, 7))}`;
  return today && date.slice(0, 4) !== today.slice(0, 4) ? `${dm}/${date.slice(0, 4)}` : dm;
}

function weekdayLower(date: string): string {
  const name = WEEKDAYS_VI[weekday(date)];
  return name.startsWith('Thứ') ? name.replace('Thứ', 'thứ') : name;
}

/** Tiêu đề ngày: "Hôm nay, thứ Hai 30/11", "Hôm qua, Chủ nhật 29/11", "Thứ Bảy 28/11". */
export function formatDayHeading(date: string, today: string): string {
  const dm = formatDMShort(date, today);
  const diff = diffDays(today, date);
  if (diff === 0) return `Hôm nay, ${weekdayLower(date)} ${dm}`;
  if (diff === 1) return `Hôm qua, ${weekdayLower(date)} ${dm}`;
  return `${WEEKDAYS_VI[weekday(date)]} ${dm}`;
}

/**
 * Tiêu đề ngày tách hai phần (D-64, bản final "Tiêu đề ngày"): phần đậm màu Đêm và phần ngày tháng chữ thường màu phụ.
 * "Hôm nay" · "thứ Bảy 12/12"; "Thứ Sáu" · "11/12".
 */
export function dayHeadingParts(date: string, today: string): { title: string; detail: string } {
  const dm = formatDMShort(date, today);
  const diff = diffDays(today, date);
  if (diff === 0) return { title: 'Hôm nay', detail: `${weekdayLower(date)} ${dm}` };
  if (diff === 1) return { title: 'Hôm qua', detail: `${weekdayLower(date)} ${dm}` };
  return { title: WEEKDAYS_VI[weekday(date)], detail: dm };
}

/** Nhãn ngày ngắn ở màn Thêm giao dịch: "Hôm nay, 30/11", "Thứ Bảy 28/11". */
export function formatDayShort(date: string, today: string): string {
  const dm = formatDMShort(date, today);
  const diff = diffDays(today, date);
  if (diff === 0) return `Hôm nay, ${dm}`;
  if (diff === 1) return `Hôm qua, ${dm}`;
  return `${WEEKDAYS_VI[weekday(date)]} ${dm}`;
}

/** "Tháng 11", thêm năm nếu khác năm hiện tại. */
export function formatMonthName(month: string, today: string): string {
  const m = `Tháng ${Number(month.slice(5, 7))}`;
  return month.slice(0, 4) === today.slice(0, 4) ? m : `${m}/${month.slice(0, 4)}`;
}
