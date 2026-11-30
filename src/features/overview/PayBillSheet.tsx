import { useRecorder } from '../../app/actions';
import { usePlan } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { monthEnd, monthOf, monthStart } from '../../domain/dates';
import { formatVND } from '../../domain/money';
import { payBill } from '../../db/repo';
import { AmountSheet } from '../../ui/AmountField';

/** F-50: "Đã trả" tạo khoản chi gắn fixedItemId; sửa được số tiền thực trả. */
export function PayBillSheet({ month, fixedItemId, onClose }: { month: string; fixedItemId: string; onClose: () => void }) {
  const { today } = useUI();
  const plan = usePlan(month);
  const record = useRecorder();
  const item = plan?.fixedItems.find((f) => f.id === fixedItemId);
  if (!item) return null;
  const current = monthOf(today);
  const date = month === current ? today : month < current ? monthEnd(month) : monthStart(month);
  return (
    <AmountSheet
      title={`Đã trả: ${item.name}`}
      initial={item.amount}
      confirmLabel="Ghi đã trả"
      onClose={onClose}
      onDone={async (amount) => {
        onClose();
        await record(() => payBill(month, item.id, amount, date), item.name);
      }}
    >
      <p className="mb-3 text-center text-[13px] text-muted">Kế hoạch {formatVND(item.amount)}. Sửa nếu số thực trả khác.</p>
    </AmountSheet>
  );
}
