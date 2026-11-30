import { useUI } from '../../app/ui';
import { usePlan, useMonthTxs } from '../../app/hooks';
import { type Budget, computeBudget } from '../../domain/budget';
import { formatMonthShort, monthOf } from '../../domain/dates';
import { formatCompact, formatPercent } from '../../domain/money';

export function dailyRangeLabel(b: Budget): string {
  if (b.overspent) return 'Đã vượt kế hoạch tháng';
  if (!b.daily) return '—';
  if (b.daily.upper < 10_000) return 'dưới 10k';
  return `${formatCompact(b.daily.lower)}–${formatCompact(b.daily.upper)}`;
}

/** Số tiền chi linh hoạt hôm nay vượt cận trên hạn mức ngày (0 nếu chưa vượt). */
export function todayOver(b: Budget): number {
  return b.daily && b.todayFlexSpent > b.daily.upper ? b.todayFlexSpent - b.daily.upper : 0;
}

export function paceTone(b: Budget): 'bad' | 'warn' | 'primary' {
  if (b.overspent) return 'bad';
  if (b.pctSpent !== null && b.pctSpent > b.pctTime + 0.15) return 'warn';
  return 'primary';
}

/** N-06: dải nhịp chi trên màn Nhập — hạn mức hôm nay dạng khoảng và % đã chi so với % thời gian. */
export function PaceStrip() {
  const { today, setTab, push } = useUI();
  const month = monthOf(today);
  const plan = usePlan(month);
  const txs = useMonthTxs(month);

  if (plan === undefined || txs === undefined) return <div className="h-11" />;
  if (plan === null) {
    return (
      <button
        type="button"
        onClick={() => push({ name: 'plan', month })}
        className="flex h-11 w-full items-center justify-between rounded-xl bg-primary-soft px-3 text-[14px] font-medium text-primary"
      >
        <span>Chưa có kế hoạch {formatMonthShort(month)}</span>
        <span>Lập ngay · 1 phút ›</span>
      </button>
    );
  }
  const b = computeBudget(plan, txs, today);
  const tone = paceTone(b);
  const over = b.overspent ? 0 : todayOver(b);
  const bar = { bad: 'bg-bad', warn: 'bg-warn', primary: 'bg-primary' }[tone];
  return (
    <button
      type="button"
      onClick={() => setTab('overview')}
      className="block w-full rounded-xl bg-surface px-3 py-2 text-left"
      aria-label="Nhịp chi tháng này"
      data-testid="pace-strip"
    >
      <div className="flex items-baseline justify-between gap-2 text-[13px]">
        <span className="truncate">
          Hôm nay{' '}
          {over > 0 ? (
            <b className="tabular text-warn">vượt {formatCompact(over)}</b>
          ) : (
            <b className={`tabular ${b.overspent ? 'text-bad' : ''}`}>{dailyRangeLabel(b)}</b>
          )}
        </span>
        <span className="shrink-0 text-muted">
          Đã chi <b className="tabular text-ink">{b.pctSpent === null ? '—' : formatPercent(b.pctSpent)}</b> · Tháng{' '}
          {formatPercent(b.pctTime)}
        </span>
      </div>
      <div className="relative mt-1.5 h-1.5 rounded-full bg-surface-2">
        <div className={`absolute inset-y-0 left-0 rounded-full ${bar}`} style={{ width: `${Math.min(1, b.pctSpent ?? 0) * 100}%` }} />
        <div className="absolute -top-[3px] h-3 w-0.5 rounded bg-ink/70" style={{ left: `${b.pctTime * 100}%` }} title="Thời gian đã qua" />
      </div>
    </button>
  );
}
