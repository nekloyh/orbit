/**
 * Màn Ghi, nền đất (D-71): phần chọn của hai loại khoản hay dùng. Chi: hóa đơn đang trả, núm danh mục, Ghi là thử (D-76).
 * Thu: thu nhập hay hoàn tiền, thu nhập dự kiến (N10). Ba loại còn lại ở KindPanels.tsx (tải khi cần). Mỗi phần nhận trạng
 * thái biểu mẫu và gửi việc qua `act` (domain/addForm.ts).
 */
import type { Dispatch, ReactNode } from 'react';
import type { AddAction, AddForm } from '../../domain/addForm';
import type { Words } from '../../domain/forecast';
import { formatCompact, formatVND } from '../../domain/money';
import type { Transaction } from '../../domain/types';
import { Button, Chip, Segmented } from '../../ui/controls';

type Act = Dispatch<AddAction>;

const NOTE = 'chu-thich mt-2 mb-0 text-chu-phu';

export function ChiPanel({ bill, knobs, tryLine, act }: { bill: { name: string; amount: number } | undefined; knobs: ReactNode; tryLine: Words[] | null; act: Act }) {
  return (
    <>
      {bill && (
        // Đang trả một khoản cố định (mở từ "Cần làm" hoặc chọn trong "Tất cả"): chạm để bỏ liên kết.
        <div className="mb-3 flex items-center gap-2" role="group" aria-label="Hóa đơn chưa trả">
          <span className="shrink-0 text-[13px] font-semibold">Đang trả</span>
          <Chip selected onClick={() => act({ type: 'unbill' })}>
            {bill.name} <span className="opacity-70">{formatCompact(bill.amount)}</span>
          </Chip>
        </div>
      )}
      {knobs}
      {tryLine && (
        <p className="m-0 mt-4 text-center text-[13px] leading-[18px] text-chu-phu tabular" role="status" data-testid="add-try">
          {tryLine.map((w, i) => (
            <span key={w.text}>
              {i > 0 && ' · '}
              {w.text}
              {w.value && <b className={`font-semibold ${w.bad ? 'text-vuot' : 'text-muc'}`}> {w.value}</b>}
            </span>
          ))}
        </p>
      )}
    </>
  );
}

/**
 * `plan`: chip thu nhập dự kiến của kế hoạch tháng (null là không hiện). `already`: tháng đó đã có khoản thu, nói rõ để
 * không ghi trùng (D-40).
 */
export function ThuPanel({
  form,
  act,
  plan,
  already,
  knobs,
}: {
  form: AddForm;
  act: Act;
  plan: { month: string; expected: number; onPick: () => void } | null;
  already: { recorded: number; received: number | null } | null;
  knobs: ReactNode;
}) {
  return (
    <>
      <Segmented
        label="Loại khoản thu"
        value={form.kind === 'refund' ? 'refund' : 'income'}
        onChange={(kind) => act({ type: 'kind', kind })}
        options={[
          { value: 'income', label: 'Thu nhập' },
          { value: 'refund', label: 'Hoàn tiền' },
        ]}
        className="mb-2.5"
      />
      {form.kind === 'income' && plan && (
        <div className="mb-2.5 flex items-center gap-2" role="group" aria-label="Thu nhập dự kiến">
          <span className="shrink-0 text-[13px] font-semibold">Kế hoạch</span>
          <Chip selected={form.incomeFor !== null} onClick={plan.onPick}>
            Thu nhập tháng {Number(plan.month.slice(5, 7))} <span className="opacity-70">{formatCompact(plan.expected)}</span>
          </Chip>
        </div>
      )}
      {already && (
        <p className="chu-thich m-0 mb-3 font-semibold" role="status" data-testid="income-already">
          Tháng {Number(form.incomeFor!.slice(5, 7))} đã ghi thu {formatVND(already.recorded)}
          {already.received !== null ? `, trong đó "Đã nhận" ${formatVND(already.received)}` : ''}. Chỉ lưu nếu đây là khoản khác.
        </p>
      )}
      {knobs}
    </>
  );
}

/** Dưới phần chọn: vì sao AI không đoán; khoản cố định; khoản của lần chia (G-10: chỉ xóa được cùng cả lần chia, có Hoàn tác). */
export function ChipNotes({ aiNote, tx, busy, onRemove }: { aiNote: string | null; tx: Transaction | null | undefined; busy: boolean; onRemove: () => void }) {
  return (
    <>
      {aiNote && (
        <p className={NOTE} role="status" data-testid="ai-note">
          {aiNote}
        </p>
      )}
      {tx?.fixedItemId && <p className={NOTE}>Khoản cố định của kế hoạch tháng.</p>}
      {tx?.splitId && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3" data-testid="edit-split">
          <p className="chu-thich m-0 text-chu-phu">Thuộc một lần chia tiền.</p>
          <Button variant="ghost" className="text-vuot" disabled={busy} onClick={onRemove}>
            Xóa cả lần chia
          </Button>
        </div>
      )}
    </>
  );
}
