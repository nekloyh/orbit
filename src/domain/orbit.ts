/**
 * Vòng nhịp tiêu (D-64, bản final v0.7 mục 2): một tháng là một vòng; tiền đã tiêu là một chấm đi trên vòng.
 * Chấm Đêm nhỏ là hôm nay (phần tháng đã qua), chấm màu là phần tiền để tiêu đã tiêu. Đọc bằng màu:
 * Nắng = ổn (tiêu chậm hơn ngày), Hoàng hôn = tiêu nhanh hơn ngày, Sao Hỏa = đã vượt tiền để tiêu.
 * Hai từ thương hiệu chỉ hiện khi chạm vòng, luôn kèm một câu có số.
 */
import type { Budget } from './budget';
import { dayOf, daysInMonth, monthOf } from './dates';
import { formatCompact, formatPercent } from './money';

export type PaceState = 'on' | 'fast' | 'over';

export interface Pace {
  /** Phần tiền để tiêu đã tiêu (có thể > 1). */
  spent: number;
  /** Phần tháng đã qua, tính cả hôm nay (0..1). */
  elapsed: number;
  state: PaceState;
  /** Tháng đã hết. */
  past: boolean;
}

/** null khi tháng chưa có tiền để tiêu (kế hoạch trống hoặc khoản cố định đã ăn hết thu nhập). */
export function paceOf(b: Budget, today: string): Pace | null {
  if (b.flexMonth <= 0) return null;
  const current = monthOf(today);
  const past = b.month < current;
  const elapsed = past ? 1 : b.month > current ? 0 : dayOf(today) / daysInMonth(b.month);
  const spent = Math.max(0, b.flexSpent) / b.flexMonth;
  // Trạng thái theo đúng hai số phần trăm câu chữ hiện ra, để không có "Lệch quỹ đạo · đã tiêu 32% khi tháng qua 32%".
  const state: PaceState = spent > 1 ? 'over' : pct(spent) > pct(elapsed) ? 'fast' : 'on';
  return { spent, elapsed, state, past };
}

const pct = (r: number) => Math.round(r * 100);

/** Câu khi chạm vòng: từ thương hiệu và một câu thường có số. Hạn mức hôm nay đã ở dòng "Hôm nay nên tiêu" ngay trên, không nói lại. */
export function paceWords(p: Pace, b: Budget): { title: 'Đúng quỹ đạo' | 'Lệch quỹ đạo'; text: string } {
  const title = p.state === 'on' ? 'Đúng quỹ đạo' : 'Lệch quỹ đạo';
  const spent = formatPercent(p.spent);
  if (p.past) return { title, text: `Cả tháng đã tiêu ${spent} tiền để tiêu.` };
  // Đã vượt thì không bao giờ làm tròn xuống 100%.
  if (p.state === 'over') return { title, text: `Đã tiêu ${Math.max(101, pct(p.spent))}% tiền để tiêu, vượt ${formatCompact(-b.flexLeft)}.` };
  if (p.state === 'on') return { title, text: `Đã tiêu ${spent} khi tháng qua ${formatPercent(p.elapsed)}.` };
  return { title, text: `Đã tiêu ${spent} khi tháng mới qua ${formatPercent(p.elapsed)}.` };
}

/** Hình vòng trong khung 84 × 84: elip nghiêng 18°, t = 0 ở mép trái, đi theo chiều kim đồng hồ qua đỉnh. */
export const RING = { cx: 42, cy: 42, rx: 37, ry: 17, tilt: -18 } as const;

export function orbitPoint(t: number, e: { cx: number; cy: number; rx: number; ry: number; tilt: number } = RING): [number, number] {
  const r = (e.tilt * Math.PI) / 180;
  const a = Math.PI + t * 2 * Math.PI;
  const x = e.rx * Math.cos(a);
  const y = e.ry * Math.sin(a);
  return [e.cx + x * Math.cos(r) - y * Math.sin(r), e.cy + x * Math.sin(r) + y * Math.cos(r)];
}

/** Cung trên vòng từ t0 tới t1 (0..1), không khép: dùng cho cung chấm tới điểm hạ cánh (D-76). */
export function orbitArc(t0: number, t1: number, e: { cx: number; cy: number; rx: number; ry: number; tilt: number } = RING): string {
  const n = Math.max(2, Math.round((t1 - t0) * 120));
  let d = '';
  for (let i = 0; i <= n; i++) {
    const [x, y] = orbitPoint(t0 + ((t1 - t0) * i) / n, e);
    d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return d;
}

/** Đường đi trên vòng từ t = 0 tới t1 (0..1); t1 = 1 là cả vòng (khép kín). */
export function orbitPath(t1: number, e: { cx: number; cy: number; rx: number; ry: number; tilt: number } = RING): string {
  const end = Math.min(1, Math.max(0, t1));
  const n = Math.max(2, Math.round(end * 120));
  let d = '';
  for (let i = 0; i <= n; i++) {
    const [x, y] = orbitPoint((end * i) / n, e);
    d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return end >= 1 ? `${d}Z` : d;
}
