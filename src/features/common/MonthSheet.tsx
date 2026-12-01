import { useLiveQuery } from 'dexie-react-hooks';
import { useUI } from '../../app/ui';
import { addMonths, formatMonthLabel, monthOf } from '../../domain/dates';
import { db } from '../../db/schema';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';

/**
 * Chọn tháng đang xem. Tài chính (chung cho Tổng quan, Thống kê, Ngân sách): từ tháng có giao dịch đầu tiên đến tháng sau
 * (để lập kế hoạch). Thói quen (Lịch, Thống kê): tháng riêng, từ tháng của thói quen đầu tiên đến tháng này.
 */
export function MonthSheet({ tracker, onClose }: { tracker?: 'habits'; onClose: () => void }) {
  const ui = useUI();
  const habits = tracker === 'habits';
  const month = habits ? ui.habitMonth : ui.month;
  const setMonth = habits ? ui.setHabitMonth : ui.setMonth;
  const first = useLiveQuery(
    () =>
      habits
        ? db.habits.toArray().then((hs) => (hs.length ? monthOf(hs.map((h) => h.startDate).sort()[0]!) : null))
        : db.transactions.orderBy('date').first().then((t) => (t ? monthOf(t.date) : null)),
    [habits],
  );
  const current = monthOf(ui.today);
  const oldest = [first ?? current, addMonths(current, -2), month].sort()[0]!;
  const months: string[] = [];
  for (let m = habits ? current : addMonths(current, 1); m >= oldest && months.length < 36; m = addMonths(m, -1)) months.push(m);
  return (
    <Sheet title="Chọn tháng" onClose={onClose}>
      <ul className="m-0 list-none p-0">
        {months.map((m) => (
          <li key={m} className="border-b border-ke-nhat last:border-b-0">
            <button
              type="button"
              aria-pressed={m === month}
              onClick={() => {
                setMonth(m);
                onClose();
              }}
              className="flex h-12 w-full items-center justify-between text-left text-[15px] font-semibold"
            >
              <span>
                {formatMonthLabel(m)}
                {m === current && <span className="ml-2 text-[13px] font-medium text-chu-phu">tháng này</span>}
              </span>
              {m === month && (
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-muc text-giay">
                  <Icon name="check" size={16} stroke={2.5} />
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
