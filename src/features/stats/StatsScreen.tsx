/**
 * Thống kê (thiết kế "Stats", "StatsIncome"): tổng chi hoặc thu của tháng, câu so sánh với tháng trước,
 * cột 6 tháng gần nhất (đơn vị triệu ₫), và tỷ trọng theo danh mục.
 * D-66 (bản final v0.7): cột bo tròn trên tờ giấy, tháng đang xem màu Nắng và chỉ cột đó có số; danh mục là dòng 56
 * có emoji, thanh mảnh dưới tên, số tiền và phần trăm bên phải.
 * D-80: mục Kỷ lục gập sẵn ở cuối, không phụ thuộc tháng đang xem.
 * v0.16.3: mục Nhìn lại (tuần trước, tháng trước) ngay trên Kỷ lục, cũng không phụ thuộc tháng đang xem.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useCategoryMap, useSettings } from '../../app/hooks';
import { readRecordsCache, refreshRecordsCache } from '../../app/records';
import { useUI } from '../../app/ui';
import { addDays, addMonths, formatDM, formatMonthName, monthEnd, monthOf, monthStart, toISODate, weekStart } from '../../domain/dates';
import { lookBack } from '../../domain/lookBack';
import { type Records, needsRefresh } from '../../domain/records';
import { formatCompact, formatNumber, formatPercent } from '../../domain/money';
import { type StatType, categoryShares, elapsedDays, monthSeries, monthTotal } from '../../domain/stats';
import { readLedgerRev } from '../../db/repo';
import { db } from '../../db/schema';
import { amountSize } from '../../ui/AmountField';
import { DropButton, ProgressBar, Segmented } from '../../ui/controls';
import { TrackerHeader } from '../common/TrackerHeader';
import { FoldSection } from '../../ui/FoldSection';
import { Icon } from '../../ui/Icon';
import { GroupHeader, ListGroup, ListRow } from '../../ui/List';
import { TabScroll } from '../../ui/TabFrame';
import { glyphOf } from '../ledger/txDisplay';

const BAR_MAX = 88;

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
  // Đang đọc giao dịch: không hiện số nào (không có "0" hay "chưa có khoản chi" giả), chỉ chỗ trống cùng cỡ.
  const loading = txs === undefined;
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
    <TabScroll
      testId="stats-scroll"
      flush
      band={
        <>
          <TrackerHeader
            control={
              <>
                <button
                  type="button"
                  onClick={() => ui.push({ name: 'ask' })}
                  aria-label="Hỏi Orbit về chi tiêu"
                  className="press flex h-11 items-center gap-1 rounded-full px-1 text-[13px] leading-[18px] font-semibold text-muc"
                  data-testid="open-ask"
                >
                  <Icon name="chat" size={16} stroke={2.2} />
                  Hỏi
                </button>
                <DropButton label={`Chọn tháng, đang xem tháng ${monthNo}`} onClick={() => ui.openSheet({ name: 'month', current: month })}>
                  {formatMonthName(month, today)}
                </DropButton>
              </>
            }
          />
          <h1 className="sr-only">Thống kê</h1>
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
          <div className="mt-3.5 text-[15px] leading-5">{income ? 'Đã thu' : 'Đã chi'}</div>
          <div className={`flex items-baseline gap-1.5 whitespace-nowrap ${income ? 'text-thu' : ''}`}>
            {loading ? (
              // Khối mờ cùng chiều cao với số: báo đang đọc, không phải số 0.
              <span className="flex items-center" style={{ height: amountSize('0') }} role="status" aria-busy="true" aria-label="Đang đọc số liệu" data-testid="stats-loading">
                <span className="block h-3/4 w-40 rounded-[12px] bg-muc/10" />
              </span>
            ) : (
              <>
                <span className="font-so font-extrabold tracking-[-1px] tabular" style={{ fontSize: amountSize(totalText), lineHeight: 1 }} data-testid="stats-total">
                  {totalText}
                </span>
                <span className="don-vi">₫</span>
              </>
            )}
          </div>
          {compare.length > 0 && (
            <p className="m-0 mt-1.5 text-[13px] leading-[18px] text-chu-phu tabular" data-testid="stats-compare">
              {compare.join(' · ')}
            </p>
          )}
        </>
      }
    >
      {loading ? (
        // Cùng chiều cao với cột và nhãn tháng, để khi số liệu tới trang không nhảy.
        <div className="mx-5 mt-3.5 h-[130px]" aria-busy="true" />
      ) : (
        <div
          role="img"
          aria-label={`${income ? 'Thu nhập' : 'Chi tiêu'} 6 tháng gần nhất, đơn vị triệu đồng: ${series.map((s) => `tháng ${Number(s.month.slice(5, 7))} ${millions(s.total)}`).join('; ')}`}
          className="flex flex-col px-5 pt-3.5"
          data-testid="stats-bars"
        >
          <div className="grid h-[110px] grid-cols-6 items-end gap-2.5">
            {series.map((s) => {
              const current = s.month === month;
              return (
                <div key={s.month} className="flex h-full flex-col items-center justify-end gap-1">
                  {current && s.total > 0 && <span className="text-[11px] leading-[14px] font-semibold tabular">{formatCompact(s.total)}</span>}
                  <div
                    className={`w-full rounded-[7px] ${current ? 'bg-vang-dam' : 'bg-muc/10'}`}
                    style={{ height: Math.max(current ? 6 : 4, Math.round((s.total / maxBar) * BAR_MAX)) }}
                    data-current={current || undefined}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1.5 grid grid-cols-6 gap-2.5 text-center text-[11px] leading-[14px] text-chu-phu">
            {series.map((s) => (
              <span key={s.month} className={s.month === month ? 'font-semibold text-muc' : ''}>
                T{Number(s.month.slice(5, 7))}
              </span>
            ))}
          </div>
        </div>
      )}

      <section className="mt-2 flex flex-col">
        <GroupHeader title={income ? 'Thu từ đâu' : 'Chi vào đâu'} />
        {loading ? null : shares.length === 0 ? (
          <p className="m-0 px-5 py-3 text-[13px] text-chu-phu">{income ? 'Tháng này chưa có khoản thu nào.' : 'Tháng này chưa có khoản chi nào.'}</p>
        ) : (
          <ListGroup>
            {shares.map((s) => {
              const c = cats.get(s.categoryId);
              const name = c?.name ?? 'Khác';
              return (
                <ListRow
                  key={s.categoryId}
                  glyph={{ char: c ? glyphOf(c.icon, c.name) : '•', tone: income ? 'in' : 'plain' }}
                  title={name}
                  sub={<ProgressBar value={s.amount / topShare} />}
                  valueTone={income ? 'in' : 'plain'}
                  value={
                    // Cột số rộng ít nhất 88 để rãnh thanh tỷ trọng dài bằng nhau; số từ 1 tỷ thì cột tự rộng ra, không đè lên thanh.
                    <span className="flex min-w-[88px] flex-col items-end">
                      <span>{formatNumber(s.amount)}</span>
                      <span className="text-[13px] leading-[17px] text-chu-phu">{formatPercent(s.share)}</span>
                    </span>
                  }
                  onClick={() => ui.openLedger(s.categoryId, month)}
                  ariaLabel={`${name} ${formatNumber(s.amount)} ₫, ${formatPercent(s.share)}, xem giao dịch`}
                  testId="share-row"
                />
              );
            })}
          </ListGroup>
        )}
      </section>
      <LookBackSection today={today} />
      <RecordsSection today={today} />
    </TabScroll>
  );
}

/**
 * Nhìn lại (v0.16.3): lối vào trang Tuần của tuần trước và Tổng kết tháng trước, không phụ thuộc thẻ nhắc N-13 (tắt được).
 * Kết luận của tuần tính bằng đúng hàm của trang Tuần (lookBack: weeklyReview, weekCompare). Kỳ kết thúc trước ngày bắt
 * đầu dùng thì không có hàng; không còn hàng nào thì không có mục.
 */
function LookBackSection({ today }: { today: string }) {
  const ui = useUI();
  const settings = useSettings();
  const ws = addDays(weekStart(today), -7);
  const data = useLiveQuery(async () => {
    // Tuần trước và tuần trước nữa (weeklyReview so hai tuần); kế hoạch của các tháng trong khoảng đó.
    const from = addDays(ws, -7);
    const to = addDays(ws, 6);
    const [txs, first, plans] = await Promise.all([
      db.transactions.where('date').between(from, to, true, true).toArray(),
      db.transactions.orderBy('date').first(),
      db.monthPlans.where('month').between(monthOf(from), monthOf(to), true, true).toArray(),
    ]);
    return { txs, first: first?.date, plans };
  }, [ws]);
  if (!data || !settings) return null;
  // Ngày bắt đầu dùng: ngày cài hoặc khoản sớm nhất, như trang Tuần và trang Tổng kết.
  const installed = toISODate(new Date(settings.installedAt));
  const start = data.first && data.first < installed ? data.first : installed;
  const { week, month } = lookBack(today, start, data.txs, data.plans);
  if (!week && !month) return null;
  const weekSub = week ? (week.verdict ? `${week.range} · ${week.verdict}` : week.range) : '';
  return (
    <section className="mt-2 flex flex-col" data-testid="lookback-section">
      <GroupHeader title="Nhìn lại" />
      <ListGroup>
        {week && (
          <ListRow
            title="Tuần trước"
            sub={weekSub}
            value={<Icon name="forward" size={18} />}
            onClick={() => ui.push({ name: 'review', weekStart: week.weekStart })}
            ariaLabel={`Tuần trước, ${weekSub}. Xem lại tuần`}
            testId="lookback-week"
          />
        )}
        {month && (
          <ListRow
            title="Tháng trước"
            sub={month.title}
            value={<Icon name="forward" size={18} />}
            onClick={() => ui.push({ name: 'summary', month: month.month })}
            ariaLabel={`Tháng trước, ${month.title}`}
            testId="lookback-month"
          />
        )}
      </ListGroup>
    </section>
  );
}

/** Kỷ lục (D-80): chuỗi ngày trong mức, tuần tiêu nhẹ nhất, tháng nhiều ngày không chi; kỷ lục bên phải, chuỗi đang chạy bên dưới. */
function RecordsSection({ today }: { today: string }) {
  // v0.15: hiện từ đệm; chỉ đọc cả lịch sử để tính lại khi dữ liệu đổi (rev) hoặc sang ngày, và chỉ khi tab đang được
  // xem. Trong lúc tính vẫn hiện số cũ. Lưu một khoản khi tab đang ẩn chỉ đọc lại một dòng rev.
  const { tab } = useUI();
  const rev = useLiveQuery(() => readLedgerRev(), []);
  const [cache, setCache] = useState(readRecordsCache);
  useEffect(() => {
    if (tab !== 'stats' || rev === undefined || !needsRefresh(cache, today, rev)) return;
    let alive = true;
    refreshRecordsCache(today).then(
      (c) => alive && setCache(c),
      (e: unknown) => console.error('Lỗi tính kỷ lục', e),
    );
    return () => {
      alive = false;
    };
  }, [tab, rev, today, cache]);
  const r: Records | undefined = cache?.records;
  if (!r) return null;
  const { streak, lightWeek, zeroMonth } = r;
  const rows: { key: string; title: string; sub: string; value: string }[] = [
    {
      key: 'streak',
      title: 'Ngày liền trong mức',
      sub: streak.best === 0 ? 'Ngày có ghi và không quá hạn mức' : streak.current > 0 ? `Đang chạy ${streak.current} ngày` : 'Chưa có chuỗi đang chạy',
      value: streak.best > 0 ? `${streak.best} ngày` : '—',
    },
    {
      key: 'week',
      title: 'Tuần tiêu nhẹ nhất',
      sub: lightWeek ? `Tuần từ ${formatDM(lightWeek.start)}` : 'Tuần trọn, có ghi từ 5 ngày',
      value: lightWeek ? formatCompact(lightWeek.amount) : '—',
    },
    {
      key: 'zero',
      title: 'Ngày không chi trong tháng',
      sub: zeroMonth && zeroMonth.days > 0 ? `Tháng ${Number(zeroMonth.month.slice(5, 7))}` : 'Ngày không có khoản chi nào',
      value: zeroMonth && zeroMonth.days > 0 ? `${zeroMonth.days} ngày` : '—',
    },
  ];
  return (
    <div className="mt-2">
      <FoldSection id="records" title="Kỷ lục" summary={streak.current > 0 ? `đang ${streak.current} ngày liền` : undefined} testId="records-section" defaultFolded>
        <ListGroup>
          {rows.map((row) => (
            <ListRow key={row.key} title={row.title} sub={row.sub} value={row.value} testId={`record-${row.key}`} ariaLabel={`${row.title}: ${row.value === '—' ? 'chưa có' : row.value}. ${row.sub}`} />
          ))}
        </ListGroup>
      </FoldSection>
    </div>
  );
}
