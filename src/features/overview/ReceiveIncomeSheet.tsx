import { useState } from 'react';
import { useRecorder } from '../../app/actions';
import { useMonthTxs, usePlan } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { INCOME_WALLET_ID } from '../../domain/defaults';
import { monthEnd, monthOf, monthStart } from '../../domain/dates';
import { incomeStatus } from '../../domain/budget';
import { formatVND } from '../../domain/money';
import { WALLETS } from '../../domain/wallets';
import { dismissInsight, receiveIncome } from '../../db/repo';
import { AmountSheet } from '../../ui/AmountField';
import { Chip } from '../../ui/controls';

/**
 * "Đã nhận" thu nhập dự kiến (D-40): ghi khoản thu vào ví nhận, sửa được số thực nhận và ví. Tháng đã có khoản thu thì
 * nói rõ và đổi nút thành "Ghi thêm", để không ghi trùng. Ghi xong thì tắt thẻ nhắc W-10 của tháng đó.
 */
export function ReceiveIncomeSheet({ month, onClose }: { month: string; onClose: () => void }) {
  const { today, card, setCard } = useUI();
  const plan = usePlan(month);
  const txs = useMonthTxs(month);
  const record = useRecorder();
  const [walletId, setWalletId] = useState<string | null>(null);
  if (!plan || plan.expectedIncome <= 0 || !txs) return null;
  const s = incomeStatus(plan, txs, today);
  const wallet = walletId ?? plan.incomeWalletId ?? INCOME_WALLET_ID;
  const current = monthOf(today);
  const date = month === current ? today : month < current ? monthEnd(month) : monthStart(month);
  const monthNo = Number(month.slice(5, 7));
  return (
    <AmountSheet
      title={`Đã nhận thu nhập tháng ${monthNo}`}
      initial={plan.expectedIncome}
      confirmLabel={s && s.recorded > 0 ? 'Ghi thêm' : 'Ghi đã nhận'}
      onClose={onClose}
      onDone={async (amount) => {
        onClose();
        if (card?.type === 'insight' && card.insight.ruleId === 'W-10' && card.insight.subject === month) {
          setCard(null);
          void dismissInsight(card.logId);
        }
        await record(() => receiveIncome(month, amount, date, wallet), `Thu nhập tháng ${monthNo}`);
      }}
    >
      {s && s.recorded > 0 && (
        <p className="mb-2 bg-vang px-3 py-2 text-center text-[13px] leading-[18px] font-semibold" role="status" data-testid="income-already">
          Tháng {monthNo} đã ghi thu {formatVND(s.recorded)}
          {s.received !== null ? `, trong đó "Đã nhận" ${formatVND(s.received)}` : ''}. Chỉ ghi thêm nếu đây là khoản khác.
        </p>
      )}
      <p className="mb-2 text-center text-[13px] text-chu-phu">Dự kiến {formatVND(plan.expectedIncome)}. Sửa nếu số thực nhận khác.</p>
      <div className="mb-3 flex justify-center gap-2" role="group" aria-label="Vào ví">
        {WALLETS.map((w) => (
          <Chip key={w.id} selected={w.id === wallet} onClick={() => setWalletId(w.id)}>
            {w.name}
          </Chip>
        ))}
      </div>
    </AmountSheet>
  );
}
