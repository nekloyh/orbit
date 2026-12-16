/**
 * Dòng trạng thái của ba tracker cho ba vòng nhỏ ở hàng đầu mọi tab (D-129). Mỗi tracker tự tính dòng của mình khi dữ liệu
 * đổi và ghi một chuỗi nhỏ vào localStorage (src/app/trackerStatus.ts); hàng đầu chỉ đọc các dòng này, nên gói chính không
 * phải nhập mã Thói quen hay Sức khỏe để vẽ vòng của hai tracker đó.
 * File này thuần: dựng dòng (Tài chính tính từ kế hoạch và giao dịch; Thói quen, Sức khỏe nhận số đếm sẵn), mã hóa, đọc lại,
 * luật "khác ngày thì coi như trống", và cách vẽ một vòng (cung, chấm, màu, chấm báo, nhãn đọc).
 */
import { billsOf, computeBudget } from './budget';
import { type PaceState, paceOf } from './orbit';
import type { MonthPlan, TrackerId, Transaction } from './types';

/**
 * Lý do bật chấm báo khi tracker đang đóng. Tài chính: đã vượt kế hoạch, đang tiêu nhanh hơn ngày, có khoản cố định tới hạn
 * hôm nay chưa trả xong. Thói quen: còn thói quen chưa tích hôm nay. Sức khỏe: hôm nay có buổi tập chưa xong.
 */
export type StatusAlert = 'over' | 'fast' | 'bill' | 'habit' | 'session';

export interface TrackerStatus {
  /** Ngày tính (YYYY-MM-DD). Khác hôm nay thì dòng này coi như trống (readStatus). */
  day: string;
  /** Phần đã xong, từ 0. Tài chính là phần tiền để tiêu đã tiêu, có thể quá 1 khi đã vượt. */
  share: number;
  /** Thói quen, Sức khỏe: [đã xong, tổng]. */
  count?: [number, number];
  /** Tài chính: tháng đã có kế hoạch (không có thì vòng trống, nhãn nói chưa có kế hoạch). */
  plan?: boolean;
  /** Tài chính: màu nhịp tiêu (orbit.ts); không có khi tháng chưa có tiền để tiêu. */
  pace?: PaceState;
  alert: StatusAlert | null;
}

/** Phiên bản của chuỗi đã lưu: đổi hình dạng thì tăng số, chuỗi cũ đọc ra trống cho tới lần tracker đó ghi lại. */
export const STATUS_VERSION = 1;

/** Tài chính hôm nay, cùng luật với vòng ở Tổng quan (paceOf) và lịch (billsOf). `plan` null: tháng chưa có kế hoạch. */
export function financeStatus(plan: MonthPlan | null, txs: Transaction[], today: string): TrackerStatus {
  if (!plan) return { day: today, share: 0, plan: false, alert: null };
  const budget = computeBudget(plan, txs, today);
  const pace = paceOf(budget, today);
  // Khoản cố định tới hạn hôm nay mà chưa trả xong (trả một phần vẫn là còn phải trả, như dấu trên lịch).
  const bill = billsOf(plan, txs, today).some((b) => b.dueDate === today && b.status !== 'paid');
  // Có kế hoạch mà khoản cố định đã ăn hết thu nhập: không có tiền để tiêu, vòng trống.
  if (!pace) return { day: today, share: 0, plan: true, alert: bill ? 'bill' : null };
  const alert: StatusAlert | null = pace.state === 'over' ? 'over' : pace.state === 'fast' ? 'fast' : bill ? 'bill' : null;
  return { day: today, share: pace.spent, plan: true, pace: pace.state, alert };
}

/** Thói quen hôm nay: số đã đạt trên số thói quen của hôm nay (màn Hôm nay, habits.ts dayCounts). */
export function habitsStatus(done: number, total: number, today: string): TrackerStatus {
  const d = Math.max(0, Math.min(done, total));
  return { day: today, share: total > 0 ? d / total : 0, count: [d, total], alert: d < total ? 'habit' : null };
}

/** Sức khỏe: buổi đã tập trên tổng buổi của chu kỳ; `sessionToday`: hôm nay có buổi tập chưa xong (đang tập dở cũng tính). */
export function healthStatus(done: number, total: number, sessionToday: boolean, today: string): TrackerStatus {
  const d = Math.max(0, Math.min(done, total));
  return { day: today, share: total > 0 ? d / total : 0, count: [d, total], alert: sessionToday && total > 0 ? 'session' : null };
}

export function encodeStatus(s: TrackerStatus): string {
  return JSON.stringify({ v: STATUS_VERSION, ...s });
}

const ALERTS: readonly string[] = ['over', 'fast', 'bill', 'habit', 'session'];
const PACES: readonly string[] = ['on', 'fast', 'over'];

/** Đọc chuỗi đã lưu; sai hình dạng, khác phiên bản hay khác ngày `today` thì trống (null): không bao giờ vẽ số của hôm qua. */
export function readStatus(raw: string | null, today: string): TrackerStatus | null {
  if (!raw) return null;
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof o !== 'object' || o === null) return null;
  const r = o as Record<string, unknown>;
  if (r.v !== STATUS_VERSION || r.day !== today) return null;
  if (typeof r.share !== 'number' || !Number.isFinite(r.share) || r.share < 0) return null;
  const alert = r.alert === null || (typeof r.alert === 'string' && ALERTS.includes(r.alert)) ? (r.alert as StatusAlert | null) : undefined;
  if (alert === undefined) return null;
  const s: TrackerStatus = { day: today, share: r.share, alert };
  if (Array.isArray(r.count) && r.count.length === 2 && r.count.every((n) => Number.isInteger(n) && n >= 0)) s.count = [r.count[0] as number, r.count[1] as number];
  if (typeof r.plan === 'boolean') s.plan = r.plan;
  if (typeof r.pace === 'string' && PACES.includes(r.pace)) s.pace = r.pace as PaceState;
  return s;
}

/** Màu cung của một vòng nhỏ: nhịp tiêu của Tài chính, Hoàng hôn của Thói quen, Cực quang đậm khi đủ và ở Sức khỏe, Đêm 70% khi tracker đang đóng. */
export type RingTone = 'on' | 'fast' | 'over' | 'habit' | 'done' | 'closed';

export interface RingView {
  /** Độ dài cung, 0..1, bắt đầu từ đỉnh theo chiều kim đồng hồ. */
  arc: number;
  /** Vị trí chấm đầu cung (0..1 trên vòng); null khi chưa có cung, hoặc vòng đã khép (Thói quen, Sức khỏe đủ). */
  head: number | null;
  tone: RingTone;
  /** Chấm báo: chỉ ở tracker đang đóng. */
  alert: boolean;
  /** Nhãn đọc của nút: "Thói quen: 1 trên 3, còn việc hôm nay". */
  label: string;
}

const NAMES: Record<TrackerId, string> = { finance: 'Tài chính', habits: 'Thói quen', health: 'Sức khỏe' };

const FINANCE_WHY: Partial<Record<StatusAlert, string>> = {
  over: 'đã vượt kế hoạch',
  fast: 'đang tiêu nhanh hơn ngày',
  bill: 'có khoản tới hạn hôm nay',
};

function labelOf(id: TrackerId, s: TrackerStatus | null): string {
  const name = NAMES[id];
  if (!s) return `${name}: chưa có số hôm nay`;
  if (id === 'finance') {
    const why = s.alert ? FINANCE_WHY[s.alert] : undefined;
    if (!s.plan) return `${name}: chưa có kế hoạch tháng`;
    if (!s.pace) return `${name}: tháng này chưa có tiền để tiêu${why ? `, ${why}` : ''}`;
    // Đã vượt thì không bao giờ làm tròn xuống 100% (như paceWords).
    const pct = s.share > 1 ? Math.max(101, Math.round(s.share * 100)) : Math.round(s.share * 100);
    return `${name}: đã tiêu ${pct}% tiền để tiêu tháng này${why ? `, ${why}` : ''}`;
  }
  const [done, total] = s.count ?? [0, 0];
  if (id === 'habits') {
    if (total === 0) return `${name}: hôm nay không có việc`;
    return `${name}: ${done} trên ${total}, ${done < total ? 'còn việc hôm nay' : 'đủ vòng hôm nay'}`;
  }
  if (total === 0) return `${name}: chưa có lịch tập`;
  return `${name}: ${done} trên ${total} buổi${s.alert === 'session' ? ', hôm nay có buổi tập' : ''}`;
}

/** Cách vẽ vòng nhỏ của tracker `id`; `open`: đây là tracker đang mở (vòng nằm trên núm, màu riêng, không chấm báo). */
export function ringView(id: TrackerId, s: TrackerStatus | null, open: boolean): RingView {
  const label = labelOf(id, s);
  const share = s ? s.share : 0;
  const arc = Math.min(share, 1);
  // Thói quen, Sức khỏe đủ vòng thì cung khép kín, không chấm. Tài chính quá 100% thì chấm đi tiếp vòng thứ hai (như vòng lớn).
  const closedLoop = id !== 'finance' && share >= 1;
  const head = share <= 0 || closedLoop ? null : share > 1 ? Math.min(share - 1, 1) : share;
  const tone: RingTone = !open
    ? 'closed'
    : id === 'finance'
      ? (s?.pace ?? 'on')
      : id === 'habits'
        ? closedLoop
          ? 'done'
          : 'habit'
        : 'done';
  return { arc, head, tone, alert: !open && s !== null && s.alert !== null, label };
}
