/**
 * Hết vòng (D-67, v0.8 D-72): lần mở đầu tiên của tháng mới, tháng vừa hết khép vòng lại.
 * Một kết quả, một câu, một nút: vòng phẳng vẽ một lần trong 900 ms, số còn dư ở giữa (không ₫), "Tiêu … trên …", "Sang tháng N".
 * Ngày tiêu nhiều nhất và số ngày không chi xem ở Thống kê. Từ thương hiệu "Hết vòng" luôn đi cùng một câu có số
 * (VoiceOver đọc câu đó làm mô tả).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useEffectEvent } from 'react';
import { useBackClose } from '../../app/backStack';
import { useMonthTxs, usePlan, useSettings } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { addMonths, toISODate } from '../../domain/dates';
import { formatNumber } from '../../domain/money';
import { roundSentence, roundSummary } from '../../domain/round';
import { updateSettings } from '../../db/repo';
import { db } from '../../db/schema';
import { amountSize } from '../../ui/AmountField';
import { RoundOrbit } from '../../ui/BigOrbit';
import { Button } from '../../ui/controls';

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
  // U-13: Quay lại của Android đi tiếp như nút "Sang tháng", không thoát app.
  useBackClose(() => void finish(), r !== null);

  // Tháng không có tiền để tiêu thì không có vòng để khép: ghi là đã xem, không hiện gì. Chạy một lần, khi dữ liệu vừa đọc
  // xong mà không có vòng; `finish` là Effect Event nên mỗi lần vẽ có hàm mới cũng không làm hiệu ứng chạy lại.
  const skip = useEffectEvent(() => void finish());
  const empty = ready && !r;
  useEffect(() => {
    if (empty) skip();
  }, [empty]);

  if (!r) return null;
  const m = Number(month.slice(5, 7));
  const next = Number(addMonths(month, 1).slice(5, 7));
  const over = r.left < 0;
  const text = formatNumber(Math.abs(r.left));
  return (
    <div
      className="anim-fade-in fixed inset-0 z-[45] overflow-y-auto overscroll-contain bg-nen text-muc"
      role="dialog"
      aria-modal="true"
      aria-label={`Hết vòng tháng ${m}`}
      aria-describedby="round-sentence"
      data-testid="round-screen"
    >
      {/* Vòng chạy hết bề ngang điện thoại, tới 430 của iPhone 15 Plus (D-137); màn rộng hơn (trình duyệt máy tính) thì giữ giữa, màn thấp thì cuộn được để luôn tới nút. */}
      <div className="mx-auto flex min-h-full w-full max-w-lg flex-col">
        <p id="round-sentence" className="sr-only">
          {roundSentence(r)}
        </p>
        {/* D-72: một kết quả, một câu, một nút. Khối Trăng chứa tên khoảnh khắc, vòng với số còn dư ở giữa và câu "Tiêu … trên …". */}
        <section className="hero pt-safe shrink-0 pb-8">
          <h1 className="ten-man m-0 mt-11 text-center">Hết vòng tháng {m}</h1>
          <div className="relative mx-auto mt-2 w-full max-w-[430px]">
            <RoundOrbit spent={r.spent} over={over} />
            <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
              <span className="text-[13px] leading-[18px] text-chu-phu">{over ? 'Chi vượt' : 'Còn dư'}</span>
              <span className="font-so font-extrabold tracking-[-1px] whitespace-nowrap tabular" style={{ fontSize: amountSize(text), lineHeight: 1 }} data-testid="round-left">
                {text}
              </span>
            </div>
          </div>
          <p className="m-0 mt-3 text-center text-[15px] leading-[22px] tabular" data-testid="round-spent">
            <span className="text-chu-phu">Tiêu</span> <b className="font-semibold">{formatNumber(r.flexSpent)}</b> <span className="text-chu-phu">trên</span>{' '}
            <b className="font-semibold">{formatNumber(r.flexMonth)}</b>
          </p>
        </section>
        <div className="mt-auto px-4 pt-8" style={{ paddingBottom: 'max(24px, calc(var(--home) + 22px))' }}>
          <Button block onClick={() => void finish()} data-testid="round-next">
            Sang tháng {next}
          </Button>
        </div>
      </div>
    </div>
  );
}
