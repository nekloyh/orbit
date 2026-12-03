/**
 * Thống kê (thiết kế "Stats", "StatsIncome"): tổng chi hoặc thu của tháng, câu so sánh với tháng trước,
 * cột 6 tháng gần nhất (đơn vị triệu ₫), và tỷ trọng theo danh mục.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useCategoryMap } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { addMonths, formatMonthName, monthEnd, monthStart } from '../../domain/dates';
import { formatCompact, formatNumber, formatPercent } from '../../domain/money';
import { type StatType, categoryShares, elapsedDays, monthSeries, monthTotal } from '../../domain/stats';
import { db } from '../../db/schema';
import { amountSize } from '../../ui/AmountField';
import { DropButton, Segmented } from '../../ui/controls';
import { Icon } from '../../ui/Icon';

const BAR_MAX = 64;

/** 10.200.000 → "10,2"; dưới 50.000 → "0". */
function millions(n: number): string {
  const v = Math.round(n / 100_000) / 10;
  return v === 0 ? '0' : v.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
}

export function StatsScreen() {
  const ui = useUI();
  const { today, month } = ui;
  const [type, setType] = useState<StatType>('expense');
  const cats = useCategoryMap();
  const txs = useLiveQuery(
    () => db.transactions.where('date').between(monthStart(addMonths(month, -5)), monthEnd(month), true, true).toArray(),
    [month],
  );
  const all = txs ?? [];
  const total = monthTotal(all, month, type);
  const prevMonth = addMonths(month, -1);
  const prev = monthTotal(all, prevMonth, type);
  const series = monthSeries(all, month, 6, type);
  const maxBar = Math.max(1, ...series.map((s) => s.total));
  const shares = categoryShares(all, month, type);
  const topShare = shares[0]?.amount ?? 1;
  const days = elapsedDays(month, today);
  const perDay = days > 0 ? Math.round(total / days / 1000) * 1000 : 0;
  const monthNo = Number(month.slice(5, 7));
  const prevNo = Number(prevMonth.slice(5, 7));
  const income = type === 'income';
  const totalText = formatNumber(total);

  // D-61: một dòng ngắn "+300k so với tháng 11 · 42k/ngày". Tháng trước trống thì không so (ngầm hiểu).
  const compare: string[] = [];
  if (txs) {
    const diff = total - prev;
    if (prev > 0) compare.push(diff === 0 ? `Bằng tháng ${prevNo}` : `${diff > 0 ? '+' : '−'}${formatCompact(Math.abs(diff))} so với tháng ${prevNo}`);
    if (income && diff > 0 && prev > 0) {
      const before = new Map(categoryShares(all, prevMonth, 'income').map((s) => [s.categoryId, s.amount]));
      const best = shares
        .map((s) => ({ id: s.categoryId, up: s.amount - (before.get(s.categoryId) ?? 0) }))
        .sort((a, b) => b.up - a.up)[0];
      if (best && best.up > 0) compare.push(`nhờ ${cats.get(best.id)?.name ?? 'khoản khác'}`);
    }
    if (!income && perDay > 0) compare.push(`${formatCompact(perDay)}/ngày`);
  }

  return (
    <div className="band-top h-full overflow-y-auto overscroll-contain" data-testid="stats-scroll">
      <div className="flex flex-col px-4 pb-6">
        <header className="flex h-11 items-center justify-between">
          <h1 className="ten-man m-0">Thống kê</h1>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => ui.push({ name: 'ask' })}
              aria-label="Hỏi Orbit về chi tiêu"
              className="press flex h-11 items-center gap-1 text-[15px] font-semibold text-muc"
              data-testid="open-ask"
            >
              <Icon name="chat" size={20} stroke={2.2} />
              Hỏi
            </button>
            <DropButton label={`Chọn tháng, đang xem tháng ${monthNo}`} onClick={() => ui.openSheet({ name: 'month', current: month })}>
              {formatMonthName(month, today)}
            </DropButton>
          </div>
        </header>
        <Segmented
          className="mt-3"
          label="Loại số liệu"
          value={type}
          onChange={setType}
          options={[
            { value: 'expense', label: 'Chi tiêu' },
            { value: 'income', label: 'Thu nhập' },
          ]}
        />
        <div className="mt-3.5 text-[15px] leading-5">{income ? 'Đã thu trong tháng' : 'Đã chi trong tháng'}</div>
        <div className={`flex items-baseline gap-1.5 whitespace-nowrap ${income ? 'text-thu' : ''}`}>
          <span className="font-so font-extrabold tracking-[-1px] tabular" style={{ fontSize: amountSize(totalText), lineHeight: '56px' }} data-testid="stats-total">
            {totalText}
          </span>
          <span className="don-vi">₫</span>
        </div>
        {compare.length > 0 && (
          <p className="m-0 mt-1.5 text-[13px] leading-[18px] text-chu-phu tabular" data-testid="stats-compare">
            {compare.join(' · ')}
          </p>
        )}

        <div
          role="img"
          aria-label={`${income ? 'Thu nhập' : 'Chi tiêu'} 6 tháng gần nhất, đơn vị triệu đồng: ${series.map((s) => `tháng ${Number(s.month.slice(5, 7))} ${millions(s.total)}`).join('; ')}`}
          className="mt-4 flex flex-col"
        >
          <div className="grid grid-cols-6 items-end gap-2.5 border-b border-ke-nhat">
            {series.map((s) => {
              const current = s.month === month;
              return (
                <div key={s.month} className="flex flex-col items-center gap-[3px]">
                  <span className={`text-[11px] leading-[14px] tabular ${current ? 'font-semibold' : 'text-chu-phu'}`}>{s.total > 0 ? millions(s.total) : '\u00a0'}</span>
                  <div
                    className={`w-full ${current ? 'bg-vang-dam shadow-[inset_0_0_0_1.5px_#17172b]' : 'bg-[#d5d6e0]'}`}
                    style={{ height: Math.max(current ? 4 : 2, Math.round((s.total / maxBar) * BAR_MAX)) }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1 grid grid-cols-6 gap-2.5 text-center text-[11px] leading-4 text-chu-phu">
            {series.map((s) => (
              <span key={s.month} className={s.month === month ? 'font-semibold text-muc' : ''}>
                T{Number(s.month.slice(5, 7))}
              </span>
            ))}
          </div>
        </div>

        <section className="mt-3.5 flex flex-col">
          <h2 className="m-0 flex h-9 items-center border-b border-ke-nhat text-[13px] leading-[18px] font-semibold">{income ? 'Thu từ đâu' : 'Chi vào đâu'}</h2>
          {shares.length === 0 ? (
            <p className="m-0 py-4 text-[13px] text-chu-phu">{income ? 'Tháng này chưa có khoản thu nào.' : 'Tháng này chưa có khoản chi nào.'}</p>
          ) : (
            shares.map((s) => (
              <button
                key={s.categoryId}
                type="button"
                onClick={() => ui.openLedger(s.categoryId, month)}
                aria-label={`${cats.get(s.categoryId)?.name ?? 'Khác'} ${formatNumber(s.amount)} ₫, xem giao dịch`}
                className="flex h-9 w-full items-center gap-2.5 border-b border-ke-nhat text-left text-[15px] last:border-b-0 active:bg-nen-phim"
                data-testid="share-row"
              >
                <span className="w-[78px] flex-none truncate font-semibold">{cats.get(s.categoryId)?.name ?? 'Khác'}</span>
                <span className="h-2.5 flex-1 bg-nen-phim">
                  <span className="block h-2.5 bg-muc" style={{ width: `${(s.amount / topShare) * 100}%` }} />
                </span>
                <span className="w-[34px] flex-none text-right text-[13px] text-chu-phu tabular">{formatPercent(s.share)}</span>
                <span className="w-[76px] flex-none text-right font-semibold tabular">{formatNumber(s.amount)}</span>
              </button>
            ))
          )}
        </section>
      </div>
    </div>
  );
}
