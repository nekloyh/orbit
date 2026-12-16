/**
 * F-64: danh sách khoản vay, chi tiết, trả từng phần, sửa ngày hẹn.
 * v0.16.3: "+ Khoản vay" mở màn Ghi ở tab Vay nợ ngay trên trang (D-58: một màn ghi cho mọi khoản tiền); hàng "Chia tiền"
 * luôn ở đầu danh sách.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useDebts, useLinkedSums } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { formatDM, formatDMY } from '../../domain/dates';
import { KIND_LABELS } from '../../domain/exportFormats';
import { debtNetTotalsFrom, debtStatuses, debtStatusesFrom } from '../../domain/ledgers';
import { formatCompact, formatVND } from '../../domain/money';
import { splitNets, splitRowText } from '../../domain/split';
import type { Debt } from '../../domain/types';
import { updateDebt } from '../../db/repo';
import { db } from '../../db/schema';
import { Button, Card, Empty, SectionTitle, TextAction, TextField } from '../../ui/controls';
import { GROUP } from '../../ui/Group';
import { Icon } from '../../ui/Icon';
import { Page } from '../../ui/Page';

export function DebtsPage({ onBack }: { onBack: () => void }) {
  const ui = useUI();
  const debts = useDebts();
  const linked = useLinkedSums();
  const statuses = debtStatusesFrom(debts, linked, ui.today).sort((a, b) => Number(b.remaining > 0) - Number(a.remaining > 0) || b.debt.createdAt - a.debt.createdAt);
  const totals = debtNetTotalsFrom(debts, linked, ui.today);
  return (
    <Page
      title="Vay nợ"
      onBack={onBack}
      right={
        <TextAction onClick={() => ui.openAdd({ kind: 'lend' })} data-testid="debts-add">
          + Khoản vay
        </TextAction>
      }
    >
      {/* D-133: hai tổng chung một thẻ; các khoản vay là một nhóm dòng trong thẻ, không kẻ. */}
      <section className="card mb-3 grid grid-cols-2 gap-3 rounded-[20px] p-4">
        <div>
          <div className="text-[13px] text-muted">Đang cho vay</div>
          <div className="ten-muc tabular">{formatVND(totals.lent)}</div>
        </div>
        <div>
          <div className="text-[13px] text-muted">Đang nợ</div>
          <div className="ten-muc tabular">{formatVND(totals.borrowed)}</div>
        </div>
      </section>
      <SplitsRow debts={debts} />
      {statuses.length === 0 ? (
        <Empty>Chưa có khoản vay nào.</Empty>
      ) : (
        <ul className={`m-0 list-none ${GROUP}`}>
          {statuses.map((s) => (
            <li key={s.debt.id}>
              <button type="button" onClick={() => ui.push({ name: 'debt', debtId: s.debt.id })} className={`flex min-h-[52px] w-full items-center justify-between gap-3 py-2 pr-3.5 pl-4 text-left text-muc active:bg-muc/[0.05] ${s.remaining === 0 ? 'opacity-55' : ''}`}>
                <div className="min-w-0">
                  <div className="truncate text-[15px]">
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
      )}
    </Page>
  );
}

/**
 * Hàng "Chia tiền" luôn ở đầu danh sách (v0.16.3). Đã chia: số người và hai số ròng của trang Chia tiền (splitNets qua
 * splitRowText, không tính lại cách khác); chưa chia: chỉ cách ghi. Chạm mở trang Chia tiền.
 */
function SplitsRow({ debts }: { debts: Debt[] }) {
  const ui = useUI();
  const ever = debts.some((d) => d.split);
  // Chỉ đọc giao dịch gắn khoản vay khi đã có lần chia. Đang đọc thì chưa có dòng phụ (không hiện "Đã xong" giả).
  const txs = useLiveQuery(() => (ever ? db.transactions.where('debtId').above('').toArray() : []), [ever]);
  const sub = !ever ? splitRowText(false, []) : txs ? splitRowText(true, splitNets(debts, txs)) : null;
  return (
    <button
      type="button"
      onClick={() => ui.push({ name: 'splits' })}
      className="card press mb-3 flex min-h-14 w-full items-center gap-2 rounded-[20px] py-1.5 pr-3.5 pl-4 text-left text-muc"
      data-testid="debts-open-splits"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] leading-5">Chia tiền</span>
        {/* Hai chiều cùng lúc ("… nợ mình 250k · mình nợ 120k") dài hơn một dòng ở khổ 375: xuống dòng, không cắt mất số. */}
        <span className="min-h-[17px] text-[13px] leading-[17px] text-chu-phu" data-testid="debts-splits-sub">
          {sub}
        </span>
      </span>
      <Icon name="forward" size={18} />
    </button>
  );
}

export function DebtPage({ debtId, onBack }: { debtId: string; onBack: () => void }) {
  const ui = useUI();
  const debt = useLiveQuery(() => db.debts.get(debtId).then((d) => d ?? null), [debtId]);
  const txs = useLiveQuery(() => db.transactions.where('debtId').equals(debtId).toArray(), [debtId]);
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
          <div className="so-lon tabular" data-testid="debt-remaining">
            {formatVND(status.remaining)}
          </div>
          <p className="mt-1 text-[13px] text-muted">
            Tổng {formatVND(status.principal)} · đã {lent ? 'thu' : 'trả'} {formatVND(status.paid)}
          </p>
          {status.remaining > 0 && (
            <Button block className="mt-3" onClick={() => ui.openAdd({ debtId: debt.id })}>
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
              <button type="button" className="hit text-[13px] font-semibold text-muc" onClick={() => setDue(debt.dueDate ?? '')}>
                Sửa
              </button>
            </div>
          ) : (
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <TextField label="Ngày hẹn" type="date" value={due} onChange={setDue} />
              </div>
              <Button
                variant="secondary"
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
          <ul className="m-0 list-none p-0">
            {history.map((t) => (
              <li key={t.id}>
                <button type="button" onClick={() => ui.openAdd({ edit: t.id })} className="flex min-h-11 w-full items-center justify-between text-left text-[15px]">
                  <span>
                    {formatDMY(t.date)} · {KIND_LABELS[t.kind]}
                  </span>
                  <span className="tabular">{formatVND(t.amount)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </Page>
  );
}
