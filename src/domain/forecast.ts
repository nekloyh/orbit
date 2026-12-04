/**
 * Quỹ đạo cuối tháng và Ghi là thử (SPEC-v0.10, D-76): với nhịp tiêu gần đây thì cuối tháng dư hay thiếu bao nhiêu.
 * Chỉ tính tiền để tiêu (như `flexSpentOf`): khoản cố định của kế hoạch và chi từ quỹ nằm ngoài.
 *
 * Nhịp một ngày = trung bình tiền tiêu của tối đa 14 ngày ngay trước hôm nay (lấy cả ngày của tháng trước, không lấy ngày
 * trước khi bắt đầu dùng Orbit). Ngày tiêu hơn 3 lần ngày thường (trung vị các ngày có tiêu) chỉ tính bằng 3 lần, để một
 * khoản lớn hiếm gặp không bị nhân lên cho mọi ngày còn lại. Hôm nay không vào nhịp vì chưa hết ngày.
 * Dự báo = đã tiêu tới hết hôm qua + max(đã tiêu hôm nay, nhịp) + nhịp × số ngày sau hôm nay.
 */
import type { Budget } from './budget';
import { addDays, dateInMonth, dayOf, daysInMonth, formatDM, monthOf } from './dates';
import { floorTo, formatCompact } from './money';
import type { Transaction } from './types';

export const FORECAST_WINDOW = 14;
/** Số ngày có ghi tối thiểu trong cửa sổ thì mới dự báo. */
export const FORECAST_MIN_DAYS = 5;
const OUTLIER_TIMES = 3;

export interface Forecast {
  /** Nhịp một ngày (đồng, không âm). */
  rate: number;
  /** Tiền để tiêu dự kiến đã tiêu tính tới hết tháng. */
  projected: number;
  /** projected ÷ tiền để tiêu của tháng (có thể > 1): chỗ của điểm hạ cánh trên vòng. */
  landing: number;
  /** Tiền để tiêu dự kiến còn dư cuối tháng (âm là thiếu). */
  left: number;
  /** Ngày dự báo tiêu hết tiền để tiêu; null khi không hết trong tháng hoặc đã vượt từ trước. */
  runOut: string | null;
}

function median(sorted: number[]): number {
  const m = sorted.length >> 1;
  return sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
}

/**
 * Nhịp một ngày. `fixedIds`: khoản cố định của kế hoạch tháng này. Giao dịch của tháng khác mà gắn khoản cố định thì
 * cũng bỏ, vì đó là hóa đơn của kế hoạch tháng ấy. null khi chưa đủ `FORECAST_MIN_DAYS` ngày có ghi.
 */
export function dailyRate(txs: Transaction[], today: string, fixedIds: ReadonlySet<string>, start?: string): number | null {
  const month = monthOf(today);
  let from = addDays(today, -FORECAST_WINDOW);
  if (start && start > from) from = start;
  const flex = new Map<string, number>();
  const logged = new Set<string>();
  for (const t of txs) {
    if (t.date < from || t.date >= today) continue;
    logged.add(t.date);
    if ((t.kind !== 'expense' && t.kind !== 'refund') || t.goalId) continue;
    if (t.fixedItemId && (fixedIds.has(t.fixedItemId) || monthOf(t.date) !== month)) continue;
    flex.set(t.date, (flex.get(t.date) ?? 0) + (t.kind === 'expense' ? t.amount : -t.amount));
  }
  if (logged.size < FORECAST_MIN_DAYS) return null;
  const days: number[] = [];
  for (let d = from; d < today; d = addDays(d, 1)) days.push(Math.max(0, flex.get(d) ?? 0));
  const spentDays = days.filter((v) => v > 0).sort((a, b) => a - b);
  const cap = spentDays.length >= 3 ? OUTLIER_TIMES * median(spentDays) : Infinity;
  return days.reduce((sum, v) => sum + Math.min(v, cap), 0) / days.length;
}

/** Dự báo từ nhịp đã có. `extraToday`: một khoản chi đang gõ, chưa lưu (Ghi là thử). */
export function forecastFrom(b: Budget, rate: number, today: string, extraToday = 0): Forecast {
  const before = b.flexSpent - b.todayFlexSpent;
  const todaySpend = Math.max(b.todayFlexSpent + extraToday, rate);
  const after = Math.max(0, b.daysLeft - 1);
  const projected = before + todaySpend + rate * after;
  let runOut: string | null = null;
  if (b.flexLeft > 0 && projected > b.flexMonth) {
    // Ngày đầu tiên mà cộng dồn chạm tiền để tiêu của tháng.
    const room = b.flexMonth - before - todaySpend;
    const more = room <= 0 ? 0 : Math.ceil(room / rate);
    runOut = dateInMonth(b.month, Math.min(daysInMonth(b.month), dayOf(today) + more));
  }
  return { rate, projected, landing: projected / b.flexMonth, left: b.flexMonth - projected, runOut };
}

/** null khi tháng của kế hoạch không chứa hôm nay, chưa có tiền để tiêu, hoặc chưa đủ ngày có ghi. */
export function forecastOf(b: Budget, txs: Transaction[], today: string, fixedIds: ReadonlySet<string>, start?: string): Forecast | null {
  if (b.flexMonth <= 0 || b.month !== monthOf(today)) return null;
  const rate = dailyRate(txs, today, fixedIds, start);
  return rate === null ? null : forecastFrom(b, rate, today);
}

/** Số tiền dự báo: dư làm tròn xuống, thiếu làm tròn lên; bước 100k (dưới 100k thì bước 10k). */
function about(n: number, up: boolean): string {
  const step = n >= 100_000 ? 100_000 : 10_000;
  const v = up ? Math.ceil(n / step) * step : floorTo(n, step);
  return formatCompact(Math.max(step, v));
}

/** Dưới 2% tiền để tiêu của tháng thì coi như vừa khít: sai số của dự báo lớn hơn thế. */
const tight = (left: number, flexMonth: number) => Math.abs(left) < flexMonth * 0.02;

export interface Words {
  text: string;
  /** Phần in đậm đứng sau `text`. */
  value?: string;
  /** Số là tiền thiếu hoặc vượt (màu Sao Hỏa ở màn Ghi). */
  bad?: boolean;
}

/** Câu khi chạm vòng ở Tổng quan. */
export function forecastWords(f: Forecast, b: Budget): Words {
  if (b.flexLeft <= 0) return { text: 'Với nhịp này, cuối tháng vượt khoảng', value: about(-f.left, true), bad: true };
  if (f.runOut) return { text: 'Với nhịp này, hết tiền khoảng', value: formatDM(f.runOut), bad: true };
  if (tight(f.left, b.flexMonth)) return { text: 'Với nhịp này, cuối tháng vừa khít' };
  return { text: 'Với nhịp này, cuối tháng dư khoảng', value: about(f.left, false) };
}

/** "gần 2", "6", "hơn 6": số ngày tiêu mà một khoản chiếm. */
function dayCount(n: number): string {
  const k = Math.round(n);
  return n < k - 0.1 ? `gần ${k}` : n > k + 0.1 ? `hơn ${k}` : `${k}`;
}

/**
 * Dòng thử ở màn Ghi: một khoản chi thường `amount` ghi cho hôm nay thì sao. Trả về các vế, nối bằng " · ".
 * Khoản nằm trong phần của hôm nay: chỉ nói hôm nay còn bao nhiêu. Lớn hơn: quy ra ngày tiêu (từ 1,5 ngày) hoặc nói phần quá,
 * rồi nói cuối tháng dư hay thiếu (khi đã có nhịp). null khi không có gì đáng nói (chưa gõ số, tháng đã vượt từ trước).
 */
export function tryWords(b: Budget, rate: number | null, today: string, amount: number): Words[] | null {
  if (amount <= 0 || b.flexMonth <= 0 || b.month !== monthOf(today) || !b.daily) return null;
  const rest = b.daily.upper - Math.max(0, b.todayFlexSpent);
  if (amount <= rest) {
    const left = floorTo(rest - amount, 10_000);
    return [left > 0 ? { text: 'Lưu xong, hôm nay còn', value: formatCompact(left) } : { text: 'Lưu xong là hết phần của hôm nay' }];
  }
  const out: Words[] = [];
  const days = amount / (b.flexMonth / daysInMonth(b.month));
  if (days >= 1.5) out.push({ text: `Bằng ${dayCount(days)} ngày tiêu` });
  else out.push({ text: 'Quá phần hôm nay', value: formatCompact(Math.ceil((amount - Math.max(0, rest)) / 10_000) * 10_000) });
  if (amount > b.flexLeft) out.push({ text: 'vượt tiền để tiêu của tháng', value: about(amount - b.flexLeft, true), bad: true });
  else if (rate !== null) {
    const f = forecastFrom(b, rate, today, amount);
    if (tight(f.left, b.flexMonth)) out.push({ text: 'cuối tháng vừa khít' });
    else if (f.left > 0) out.push({ text: 'cuối tháng dư còn khoảng', value: about(f.left, false) });
    else out.push({ text: 'cuối tháng thiếu khoảng', value: about(-f.left, true), bad: true });
  }
  return out;
}
