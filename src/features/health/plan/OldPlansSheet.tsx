/**
 * Lịch cũ: các lịch đã nhập mà không đang dùng, mới nhất trước. "Dùng lại" đổi lịch đang dùng (buổi đang tập dở của lịch kia
 * bị bỏ, healthStore.activatePlan); "Xóa" xóa lịch cùng mọi buổi đã tập theo nó (healthStore.deletePlan), có hỏi lại.
 */
import { useState } from 'react';
import { importedOn, deleteQuestion } from '../../../domain/health/planView';
import { Button } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';
import type { Session } from '../../../domain/health/types';
import { type StoredPlan, healthStore } from '../store';
import { ConfirmSheet } from './ConfirmSheet';
import { useAction } from './useAction';

type Pending = { kind: 'reuse' | 'delete'; stored: StoredPlan };

/** `current`, `history`: buổi đang tập và buổi đã xong của mọi lịch (useHealth), để hỏi lại đúng số buổi sẽ mất. */
export function OldPlansSheet({ plans, current, history, onClose }: { plans: StoredPlan[]; current: Session | null; history: Session[]; onClose: () => void }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const action = useAction();
  const old = [...plans].filter((p) => !p.active).sort((a, b) => b.importedAt - a.importedAt);

  const reuse = (stored: StoredPlan) => {
    // Đổi lịch bỏ buổi đang tập dở: có buổi dở thì hỏi trước.
    if (current) setPending({ kind: 'reuse', stored });
    else void doReuse(stored);
  };
  const doReuse = (stored: StoredPlan) =>
    action.run(async () => {
      await healthStore.activatePlan(stored.id);
      setPending(null);
      onClose();
    });
  const doDelete = (stored: StoredPlan) =>
    action.run(async () => {
      await healthStore.deletePlan(stored.id);
      setPending(null);
    });

  return (
    <>
      <Sheet title="Lịch cũ" onClose={onClose}>
        {old.length === 0 ? (
          <p className="m-0 py-2 text-[13px] leading-5 text-chu-phu">Không còn lịch cũ nào.</p>
        ) : (
          // D-133: các lịch cũ là một nhóm dòng trong thẻ trắng bo 20, không kẻ.
          <ul className="card m-0 flex list-none flex-col rounded-[20px] px-0 py-1" aria-label="Lịch cũ">
            {old.map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-2.5 pr-2.5 pl-4" data-testid="health-old-plan">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[15px] leading-5 font-semibold text-balance [overflow-wrap:anywhere]">{p.plan.title}</span>
                  <span className="text-[13px] leading-[18px] text-chu-phu">Nhập {importedOn(p.importedAt)}</span>
                </span>
                <Button variant="secondary" size="md" disabled={action.busy} onClick={() => reuse(p)}>
                  Dùng lại
                </Button>
                <Button variant="ghost" className="min-w-11 justify-center text-vuot!" onClick={() => setPending({ kind: 'delete', stored: p })} aria-label={`Xóa lịch ${p.plan.title}`}>
                  Xóa
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
      {pending?.kind === 'reuse' && (
        <ConfirmSheet title="Dùng lại lịch này?" confirmLabel="Dùng lại" cancelLabel="Giữ lịch hiện tại" busy={action.busy} onConfirm={() => void doReuse(pending.stored)} onClose={() => setPending(null)}>
          <p className="m-0">Buổi đang tập dở sẽ bị bỏ.</p>
        </ConfirmSheet>
      )}
      {pending?.kind === 'delete' && (
        <ConfirmSheet
          title="Xóa lịch cũ?"
          confirmLabel="Xóa lịch"
          danger
          busy={action.busy}
          testId="health-old-delete-confirm"
          onConfirm={() => void doDelete(pending.stored)}
          onClose={() => setPending(null)}
        >
          <p className="m-0 font-semibold [overflow-wrap:anywhere]">{pending.stored.plan.title}</p>
          <p className="m-0">
            {deleteQuestion({
              sessions: history.filter((s) => s.planId === pending.stored.id).length,
              inProgress: current?.planId === pending.stored.id,
              successor: null,
            })}
          </p>
        </ConfirmSheet>
      )}
    </>
  );
}
