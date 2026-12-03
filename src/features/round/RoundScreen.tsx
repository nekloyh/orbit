/**
 * Hết vòng (bản final v0.7 mục 8, D-67): lần mở đầu tiên của tháng mới, tháng vừa hết khép vòng lại.
 * Vòng lớn vẽ một lần trong 900 ms, số còn dư ở giữa, ba dòng tóm tắt, một nút "Sang tháng N".
 * Từ thương hiệu "Hết vòng" luôn đi cùng một câu có số (VoiceOver đọc câu đó làm mô tả).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect } from 'react';
import { useMonthTxs, usePlan, useSettings } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { addMonths, formatDMShort, toISODate } from '../../domain/dates';
import { formatCompact, formatNumber } from '../../domain/money';
import { roundSentence, roundSummary } from '../../domain/round';
import { updateSettings } from '../../db/repo';
import { db } from '../../db/schema';
import { amountSize } from '../../ui/AmountField';
import { BigOrbit } from '../../ui/BigOrbit';
import { Button } from '../../ui/controls';
import { ListGroup, ListRow } from '../../ui/List';

export function RoundScreen({ month, onDone }: { month: string; onDone: () => void }) {
  const { today } = useUI();
  const plan = usePlan(month);
  const txs = useMonthTxs(month);
  const settings = useSettings();
  // Ngày bắt đầu dùng Orbit như Tổng kết tháng: ngày cài, hoặc ngày của khoản sớm nhất nếu đã ghi bù trước đó.
  const first = useLiveQuery(async () => (await db.transactions.orderBy('date').first())?.date ?? null, []);
  const installed = settings ? toISODate(new Date(settings.installedAt)) : undefined;
  const start = installed && first !== undefined ? (first && first < installed ? first : installed) : undefined;
  const ready = plan !== undefined && txs !== undefined && start !== undefined;
  const r = ready && plan ? roundSummary(plan, txs!, today, start) : null;
  const finish = async () => {
    await updateSettings({ roundSeen: month });
    onDone();
  };

  // Tháng không có tiền để tiêu thì không có vòng để khép: ghi là đã xem, không hiện gì.
  useEffect(() => {
    if (ready && !r) void finish();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, r === null]);

  if (!r) return null;
  const m = Number(month.slice(5, 7));
  const next = Number(addMonths(month, 1).slice(5, 7));
  const over = r.left < 0;
  const text = formatNumber(Math.abs(r.left));
  return (
    <div
      className="anim-fade-in pt-safe fixed inset-0 z-[45] overflow-y-auto overscroll-contain bg-[linear-gradient(180deg,var(--color-vang)_0%,var(--color-vang)_58%,var(--color-nen-phim)_78%)] text-muc"
      role="dialog"
      aria-modal="true"
      aria-label={`Hết vòng tháng ${m}`}
      aria-describedby="round-sentence"
      data-testid="round-screen"
    >
      {/* Bố cục theo khung 375 của iPhone 12 mini; màn rộng hơn (trình duyệt máy tính) thì giữ giữa, màn thấp thì cuộn được để luôn tới nút. */}
      <div className="mx-auto flex min-h-full w-full max-w-lg flex-col">
        <p id="round-sentence" className="sr-only">
          {roundSentence(r)}
        </p>
        <h1 className="ten-man m-0 mt-8 text-center">Hết vòng tháng {m}</h1>
        <div className="relative mx-auto mt-1.5 w-full max-w-[375px]">
          <BigOrbit spent={r.spent} over={over} />
          {/* Số ở giữa vòng: 34% chiều cao vòng (82 trên 240 ở khung 375), co giãn cùng vòng. */}
          <div className="absolute inset-x-0 top-[34%] flex flex-col items-center" aria-hidden="true">
            <span className="text-[13px] leading-[18px] text-chu-phu">{over ? 'Chi vượt' : 'Còn dư'}</span>
            <span className="flex items-baseline gap-1.5 whitespace-nowrap">
              <span className="font-so font-extrabold tracking-[-1px] tabular" style={{ fontSize: amountSize(text), lineHeight: '56px' }} data-testid="round-left">
                {text}
              </span>
              <span className="don-vi">₫</span>
            </span>
          </div>
        </div>
        <div className="mx-3 mt-6 overflow-hidden rounded-[22px] bg-giay shadow-[0_1px_2px_rgba(23,23,43,0.05)]">
          <ListGroup label={`Tóm tắt tháng ${m}`}>
            <ListRow compact title="Đã tiêu" value={formatNumber(r.flexSpent)} />
            <ListRow compact title="Ngày tiêu nhiều nhất" value={r.topDay ? `${formatDMShort(r.topDay.date)} · ${formatCompact(r.topDay.amount)}` : 'không có'} />
            <ListRow compact title="Ngày không chi" value={String(r.zeroDays)} />
          </ListGroup>
        </div>
        <div className="mt-auto px-4" style={{ paddingBottom: 'max(24px, calc(var(--home) + 22px))' }}>
          <Button block onClick={() => void finish()} data-testid="round-next">
            Sang tháng {next}
          </Button>
        </div>
      </div>
    </div>
  );
}
