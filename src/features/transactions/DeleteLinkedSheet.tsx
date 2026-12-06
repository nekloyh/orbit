/**
 * Hỏi lại trước khi xóa một giao dịch kéo theo giao dịch khác (v0.16.3): khoản của lần chia (xóa cả lần chia), khoản gốc
 * của khoản vay (xóa cả khoản vay và mọi lần trả). Nêu rõ số giao dịch sẽ xóa; xóa xong có Hoàn tác.
 * Đọc kho ra là chỉ xóa riêng giao dịch đó (khoản gốc thừa, khoản tất toán của sổ Chia tiền) thì xóa luôn, không hỏi.
 * Màn Sửa và vuốt Xóa ở tab Giao dịch cùng dùng bảng này.
 */
import { useEffect, useState } from 'react';
import { useOnce, useSaveFailed } from '../../app/once';
import { useUI } from '../../app/ui';
import type { Transaction } from '../../domain/types';
import { type DeletePlan, planDelete, runDelete } from '../../db/linkedDelete';
import { Button } from '../../ui/controls';
import { Sheet } from '../../ui/Sheet';

export function DeleteLinkedSheet({ tx, onClose, onDeleted }: { tx: Transaction; onClose: () => void; onDeleted: () => void }) {
  const { showToast } = useUI();
  const failed = useSaveFailed();
  const deleting = useOnce();
  const [plan, setPlan] = useState<DeletePlan | null>(null);

  const confirm = (p: DeletePlan) =>
    deleting.run(async () => {
      const done = await runDelete(p);
      if (done) showToast({ text: done.text, undo: done.undo });
      onDeleted();
    });

  useEffect(() => {
    let live = true;
    planDelete(tx).then(
      (p) => {
        if (!live) return;
        if (p.scope === 'one') void confirm(p);
        else setPlan(p);
      },
      (e: unknown) => {
        failed(e);
        onClose();
      },
    );
    return () => {
      live = false;
    };
    // Kế hoạch đọc một lần khi mở bảng.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!plan || plan.scope === 'one') return null;
  const lent = plan.debt?.direction === 'lent';
  const title = plan.scope === 'split' ? 'Xóa cả lần chia?' : `Xóa khoản ${lent ? 'cho vay' : 'đi vay'} ${plan.debt?.person ?? ''}?`;
  const body =
    plan.scope === 'split'
      ? `Khoản này thuộc lần chia${plan.splitNote ? ` "${plan.splitNote}"` : ''}. Xóa là xóa cả lần chia: ${plan.count} giao dịch, gồm phần của mình và phần của từng người.`
      : plan.count > 1
        ? `Đây là khoản gốc. Xóa là xóa cả khoản vay: ${plan.count} giao dịch, gồm khoản gốc và ${plan.count - 1} lần ${lent ? 'thu' : 'trả'} nợ.`
        : 'Đây là khoản gốc. Xóa là xóa cả khoản vay này.';
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <Button block variant="danger" disabled={deleting.busy} onClick={() => void confirm(plan)} data-testid="delete-linked-confirm">
          {`Xóa ${plan.count} giao dịch`}
        </Button>
      }
    >
      <p className="m-0 text-[15px] leading-[22px]" data-testid="delete-linked-body">
        {body}
      </p>
    </Sheet>
  );
}
