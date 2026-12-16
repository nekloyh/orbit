/** F-65 quỹ mục tiêu: góp quỹ, chi từ quỹ (N-03), sửa, lưu trữ. */
import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useState } from 'react';
import { useCategories } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { diffDays, formatDMY } from '../../domain/dates';
import { goalBalance } from '../../domain/ledgers';
import { formatCompact, formatVND } from '../../domain/money';
import { updateGoal } from '../../db/repo';
import { db } from '../../db/schema';
import { AmountField } from '../../ui/AmountField';
import { Button, Card, ProgressBar, SectionTitle, TextField } from '../../ui/controls';
import { Page } from '../../ui/Page';
import { Sheet } from '../../ui/Sheet';
import { useChanged } from '../../ui/useChanged';

export function GoalPage({ goalId, onBack }: { goalId: string; onBack: () => void }) {
  const ui = useUI();
  const categories = useCategories();
  const goal = useLiveQuery(() => db.goals.get(goalId).then((g) => g ?? null), [goalId]);
  const txs = useLiveQuery(() => db.transactions.where('goalId').equals(goalId).toArray(), [goalId]);
  const [mode, setMode] = useState<null | 'edit'>(null);
  const [edit, setEdit] = useState({ name: '', target: 0, deadline: '' });

  if (goal === undefined || !txs) return <Page title="Quỹ" onBack={onBack}>{null}</Page>;
  if (goal === null) return <Page title="Quỹ" onBack={onBack}><p className="text-muted">Quỹ không còn tồn tại.</p></Page>;

  const balance = goalBalance(goalId, txs);
  const ratio = goal.target > 0 ? balance / goal.target : 0;
  const daysLeft = goal.deadline ? diffDays(goal.deadline, ui.today) : null;
  const monthsLeft = daysLeft !== null ? Math.max(1, Math.ceil(daysLeft / 30)) : null;
  const need = Math.max(0, goal.target - balance);
  const history = [...txs].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);

  return (
    <Page title={goal.name} onBack={onBack}>
      <div className="space-y-3">
        <Card>
          <div className="text-[13px] text-muted">Số dư</div>
          <div className="so-lon tabular" data-testid="goal-balance">{formatVND(balance)}</div>
          <div className="mt-2">
            <ProgressBar value={ratio} tone={ratio >= 1 ? 'good' : 'primary'} label="Tiến độ quỹ" />
          </div>
          <p className="mt-2 text-[13px] text-muted">
            {/* Quỹ tạo nhanh ở màn Thêm chưa có số mục tiêu (D-55): đặt ở nút Sửa. */}
            {goal.target > 0 ? `Mục tiêu ${formatVND(goal.target)}` : 'Chưa đặt mục tiêu'}
            {goal.deadline && ` · hạn ${formatDMY(goal.deadline)}`}
            {goal.target > 0 && need > 0 && monthsLeft !== null && daysLeft !== null && daysLeft >= 0 && ` · cần khoảng ${formatCompact(need / monthsLeft)}/tháng`}
            {goal.target > 0 && need === 0 && ' · đã đạt mục tiêu 🎉'}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {/* D-58: góp và chi từ quỹ ghi ở màn Thêm, có ngày, ví, ghi chú như mọi khoản khác. */}
            <Button onClick={() => ui.openAdd({ goal: { id: goal.id, mode: 'save' } })}>Góp quỹ</Button>
            <Button variant="secondary" onClick={() => ui.openAdd({ goal: { id: goal.id, mode: 'expense' } })}>
              Chi từ quỹ
            </Button>
          </div>
          <p className="mt-2 text-[13px] text-muted">Chi từ quỹ không trừ vào tiền để tiêu của tháng.</p>
        </Card>

        <Card>
          <SectionTitle>Lịch sử</SectionTitle>
          {history.length === 0 ? (
            <p className="text-[13px] text-muted">Chưa có giao dịch.</p>
          ) : (
            <ul className="m-0 list-none p-0">
              {history.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => ui.openAdd({ edit: t.id })} className="flex min-h-11 w-full items-center justify-between text-left text-[15px]">
                    <span>
                      {formatDMY(t.date)} · {t.kind === 'save' ? 'Góp' : (categories.find((c) => c.id === t.categoryId)?.name ?? 'Chi')}
                    </span>
                    <span className={`tabular ${t.kind === 'save' ? 'text-good' : ''}`}>
                      {t.kind === 'save' ? '+' : '−'}
                      {formatVND(t.amount)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="secondary"
            onClick={() => {
              setEdit({ name: goal.name, target: goal.target, deadline: goal.deadline ?? '' });
              setMode('edit');
            }}
          >
            Sửa quỹ
          </Button>
          <Button
            variant="danger"
            onClick={async () => {
              await updateGoal(goal.id, { archived: !goal.archived });
              ui.showToast({ text: goal.archived ? 'Đã mở lại quỹ' : 'Đã lưu trữ quỹ', undo: () => updateGoal(goal.id, { archived: goal.archived }) });
              if (!goal.archived) onBack();
            }}
          >
            {goal.archived ? 'Mở lại quỹ' : 'Lưu trữ quỹ'}
          </Button>
        </div>
      </div>

      {mode === 'edit' && (
        <EditGoal
          value={edit}
          onChange={setEdit}
          onClose={() => setMode(null)}
          onSave={async () => {
            await updateGoal(goal.id, { name: edit.name.trim() || goal.name, target: edit.target, deadline: edit.deadline || undefined });
            setMode(null);
          }}
        />
      )}
    </Page>
  );
}

function EditGoal({
  value,
  onChange,
  onClose,
  onSave,
}: {
  value: { name: string; target: number; deadline: string };
  onChange: (v: { name: string; target: number; deadline: string }) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const dirty = useChanged(value);
  return (
    <FormSheet title="Sửa quỹ" onClose={onClose} onSave={onSave} dirty={dirty}>
      <TextField label="Tên quỹ" value={value.name} onChange={(name) => onChange({ ...value, name })} />
      <AmountField label="Số mục tiêu" value={value.target} onChange={(target) => onChange({ ...value, target })} />
      <TextField label="Hạn" type="date" value={value.deadline} onChange={(deadline) => onChange({ ...value, deadline })} />
    </FormSheet>
  );
}

function FormSheet({ title, onClose, onSave, children, dirty }: { title: string; onClose: () => void; onSave: () => void; children: ReactNode; dirty?: boolean }) {
  return (
    <Sheet title={title} onClose={onClose} dirty={dirty} footer={<Button block onClick={onSave}>Lưu</Button>}>
      <div className="space-y-3">{children}</div>
    </Sheet>
  );
}
