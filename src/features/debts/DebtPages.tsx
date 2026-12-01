/** F-64: danh sách khoản vay, chi tiết, trả từng phần, sửa ngày hẹn. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useRecorder } from '../../app/actions';
import { useDebts, useLinkedTxs } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { formatDM, formatDMY } from '../../domain/dates';
import { KIND_LABELS } from '../../domain/exportFormats';
import { debtStatuses, debtTotals } from '../../domain/ledgers';
import { formatCompact, formatVND } from '../../domain/money';
import { recordDebtPayment, updateDebt } from '../../db/repo';
import { db } from '../../db/schema';
import { AmountSheet } from '../../ui/AmountField';
import { Button, Card, Empty, LinkRow, SectionTitle, TextField } from '../../ui/controls';
import { Page } from '../../ui/Page';

export function DebtsPage({ onBack }: { onBack: () => void }) {
  const ui = useUI();
  const debts = useDebts();
  const linked = useLinkedTxs();
  const statuses = debtStatuses(debts, linked, ui.today).sort((a, b) => Number(b.remaining > 0) - Number(a.remaining > 0) || b.debt.createdAt - a.debt.createdAt);
  const totals = debtTotals(statuses);
  return (
    <Page title="Vay nợ" onBack={onBack}>
      <Card className="mb-3 grid grid-cols-2 gap-3 border-y-2 border-muc py-3">
        <div>
          <div className="text-[13px] text-muted">Đang cho vay</div>
          <div className="font-so text-[28px] leading-8 font-extrabold tabular">{formatVND(totals.lent)}</div>
        </div>
        <div>
          <div className="text-[13px] text-muted">Đang nợ</div>
          <div className="font-so text-[28px] leading-8 font-extrabold tabular">{formatVND(totals.borrowed)}</div>
        </div>
      </Card>
      <p className="mb-3 text-[13px] text-muted">Tạo khoản mới: chạm nút + rồi chọn Cho vay (ở Chi tiêu) hoặc Đi vay (ở Thu nhập).</p>
      {debts.some((d) => d.split) && <LinkRow label="Chia tiền: số ròng theo từng người" onClick={() => ui.push({ name: 'splits' })} testId="debts-open-splits" />}
      {statuses.length === 0 ? (
        <Empty>Chưa có khoản vay nào.</Empty>
      ) : (
        <Card className="!py-1">
          <ul className="divide-y divide-line">
            {statuses.map((s) => (
              <li key={s.debt.id}>
                <button type="button" onClick={() => ui.push({ name: 'debt', debtId: s.debt.id })} className={`flex w-full items-center justify-between py-3 text-left ${s.remaining === 0 ? 'opacity-55' : ''}`}>
                  <div className="min-w-0">
                    <div className="truncate text-[15px] font-medium">
                      {s.debt.direction === 'lent' ? 'Cho vay' : 'Vay'} · {s.debt.person}
                    </div>
                    <div className={`text-[13px] ${s.overdueDays ? 'text-bad' : 'text-muted'}`}>
                      {s.debt.split && 'Chia tiền · '}
                      {s.remaining === 0 ? 'Đã xong' : s.debt.dueDate ? `Hẹn ${formatDM(s.debt.dueDate)}${s.overdueDays ? ` · quá ${s.overdueDays} ngày` : ''}` : 'Không hẹn ngày'}
                    </div>
                  </div>
                  <span className="tabular shrink-0 text-[15px] font-semibold">{s.remaining === 0 ? formatCompact(s.principal) : `còn ${formatCompact(s.remaining)}`}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </Page>
  );
}

export function DebtPage({ debtId, onBack }: { debtId: string; onBack: () => void }) {
  const ui = useUI();
  const record = useRecorder();
  const debt = useLiveQuery(() => db.debts.get(debtId).then((d) => d ?? null), [debtId]);
  const txs = useLiveQuery(() => db.transactions.where('debtId').equals(debtId).toArray(), [debtId]);
  const [paying, setPaying] = useState(false);
  const [due, setDue] = useState<string | null>(null);

  if (debt === undefined || !txs) return <Page title="Khoản vay" onBack={onBack}>{null}</Page>;
  if (debt === null) return <Page title="Khoản vay" onBack={onBack}><p className="text-muted">Khoản vay không còn tồn tại.</p></Page>;

  const [s] = debtStatuses([debt], txs, ui.today);
  const status = s!;
  const lent = debt.direction === 'lent';
  const history = [...txs].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

  return (
    <Page title={`${lent ? 'Cho vay' : 'Vay'} · ${debt.person}`} onBack={onBack}>
      <div className="space-y-3">
        <Card>
          <div className="text-[13px] text-muted">{lent ? `${debt.person} còn nợ bạn` : `Bạn còn nợ ${debt.person}`}</div>
          <div className="font-so text-[48px] leading-[48px] font-extrabold tracking-[-1px] tabular" data-testid="debt-remaining">
            {formatVND(status.remaining)}
          </div>
          <p className="mt-1 text-[14px] text-muted">
            Tổng {formatVND(status.principal)} · đã {lent ? 'thu' : 'trả'} {formatVND(status.paid)}
          </p>
          {status.remaining > 0 && (
            <Button block className="mt-3" onClick={() => setPaying(true)}>
              {lent ? 'Ghi khoản thu nợ' : 'Ghi khoản trả nợ'}
            </Button>
          )}
        </Card>
        <Card>
          <SectionTitle>Ngày hẹn trả</SectionTitle>
          {due === null ? (
            <div className="flex items-center justify-between">
              <span className={`text-[15px] ${status.overdueDays ? 'text-bad' : ''}`}>
                {debt.dueDate ? `${formatDMY(debt.dueDate)}${status.overdueDays ? ` · quá ${status.overdueDays} ngày` : ''}` : 'Chưa hẹn'}
              </span>
              <button type="button" className="text-[14px] font-semibold text-primary" onClick={() => setDue(debt.dueDate ?? '')}>
                Sửa
              </button>
            </div>
          ) : (
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <TextField label="Ngày hẹn" type="date" value={due} onChange={setDue} />
              </div>
              <Button
                onClick={async () => {
                  await updateDebt(debt.id, { dueDate: due || undefined });
                  setDue(null);
                }}
              >
                Lưu
              </Button>
            </div>
          )}
        </Card>
        <Card>
          <SectionTitle>Lịch sử</SectionTitle>
          <ul className="divide-y divide-line">
            {history.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => ui.openSheet({ name: 'edit-tx', txId: t.id })} className="flex w-full justify-between py-2 text-left text-[14px]">
                  <span>
                    {formatDMY(t.date)} · {KIND_LABELS[t.kind]}
                  </span>
                  <span className="tabular font-medium">{formatVND(t.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {paying && (
        <AmountSheet
          title={lent ? `Thu nợ ${debt.person}` : `Trả nợ ${debt.person}`}
          initial={status.remaining}
          confirmLabel="Ghi"
          onClose={() => setPaying(false)}
          onDone={async (amount) => {
            setPaying(false);
            await record(() => recordDebtPayment(debt.id, amount, ui.today), `${lent ? 'Thu nợ' : 'Trả nợ'} ${debt.person}`);
          }}
        >
          <p className="mb-3 text-center text-[13px] text-muted">Còn lại {formatVND(status.remaining)} · trả một phần thì sửa số</p>
        </AmountSheet>
      )}
    </Page>
  );
}
