/** F-65 quỹ mục tiêu: góp quỹ, chi từ quỹ (N-03), sửa, lưu trữ. */
import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useState } from 'react';
import { useRecorder } from '../../app/actions';
import { useCategories } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { diffDays, formatDMY } from '../../domain/dates';
import { goalBalance } from '../../domain/ledgers';
import { formatCompact, formatVND } from '../../domain/money';
import { addTransaction, saveToGoal, updateGoal } from '../../db/repo';
import { db } from '../../db/schema';
import { AmountField, AmountSheet } from '../../ui/AmountField';
import { Button, Card, ProgressBar, SectionTitle, SelectField, TextField } from '../../ui/controls';
import { Page } from '../../ui/Page';
import { Sheet } from '../../ui/Sheet';

export function GoalPage({ goalId, onBack }: { goalId: string; onBack: () => void }) {
  const ui = useUI();
  const record = useRecorder();
  const categories = useCategories();
  const goal = useLiveQuery(() => db.goals.get(goalId).then((g) => g ?? null), [goalId]);
  const txs = useLiveQuery(() => db.transactions.where('goalId').equals(goalId).toArray(), [goalId]);
  const [mode, setMode] = useState<null | 'save' | 'spend' | 'edit'>(null);
  const expenseCats = categories.filter((c) => c.type === 'expense' && !c.archived);
  const [spendCat, setSpendCat] = useState('');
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
          <div className="font-so text-[40px] leading-[40px] font-extrabold tracking-[-1px] tabular" data-testid="goal-balance">{formatVND(balance)}</div>
          <div className="mt-2">
            <ProgressBar value={ratio} tone={ratio >= 1 ? 'good' : 'primary'} label="Tiến độ quỹ" />
          </div>
          <p className="mt-2 text-[14px] text-muted">
            {/* Quỹ tạo nhanh ở màn Thêm chưa có số mục tiêu (D-55): đặt ở nút Sửa. */}
            {goal.target > 0 ? `Mục tiêu ${formatVND(goal.target)}` : 'Chưa đặt mục tiêu'}
            {goal.deadline && ` · hạn ${formatDMY(goal.deadline)}`}
            {goal.target > 0 && need > 0 && monthsLeft !== null && daysLeft !== null && daysLeft >= 0 && ` · cần khoảng ${formatCompact(need / monthsLeft)}/tháng`}
            {goal.target > 0 && need === 0 && ' · đã đạt mục tiêu 🎉'}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Button onClick={() => setMode('save')}>Góp quỹ</Button>
            <Button
              variant="secondary"
              onClick={() => {
                setSpendCat(expenseCats[0]?.id ?? '');
                setMode('spend');
              }}
            >
              Chi từ quỹ
            </Button>
          </div>
          <p className="mt-2 text-[12px] text-muted">Chi từ quỹ không trừ vào tiền để tiêu của tháng.</p>
        </Card>

        <Card>
          <SectionTitle>Lịch sử</SectionTitle>
          {history.length === 0 ? (
            <p className="text-[14px] text-muted">Chưa có giao dịch.</p>
          ) : (
            <ul className="divide-y divide-line">
              {history.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => ui.openSheet({ name: 'edit-tx', txId: t.id })} className="flex w-full justify-between py-2 text-left text-[14px]">
                    <span>
                      {formatDMY(t.date)} · {t.kind === 'save' ? 'Góp' : (categories.find((c) => c.id === t.categoryId)?.name ?? 'Chi')}
                    </span>
                    <span className={`tabular font-medium ${t.kind === 'save' ? 'text-good' : ''}`}>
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

      {mode === 'save' && (
        <AmountSheet
          title={`Góp ${goal.name}`}
          confirmLabel="Góp"
          onClose={() => setMode(null)}
          onDone={async (amount) => {
            setMode(null);
            await record(() => saveToGoal(goal.id, amount, ui.today), `Góp ${goal.name}`);
          }}
        />
      )}
      {mode === 'spend' && (
        <AmountSheet
          title={`Chi từ ${goal.name}`}
          confirmLabel="Ghi khoản chi"
          onClose={() => setMode(null)}
          onDone={async (amount) => {
            setMode(null);
            const cat = categories.find((c) => c.id === spendCat);
            await record(
              () => addTransaction({ kind: 'expense', amount, categoryId: spendCat, goalId: goal.id, date: ui.today, note: '' }),
              `${cat?.name ?? 'Chi'} (từ ${goal.name})`,
            );
          }}
        >
          <div className="mb-3">
            <SelectField label="Danh mục" value={spendCat} options={expenseCats.map((c) => ({ value: c.id, label: c.name }))} onChange={setSpendCat} />
          </div>
        </AmountSheet>
      )}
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
  return (
    <FormSheet title="Sửa quỹ" onClose={onClose} onSave={onSave}>
      <TextField label="Tên quỹ" value={value.name} onChange={(name) => onChange({ ...value, name })} />
      <AmountField label="Số mục tiêu" value={value.target} onChange={(target) => onChange({ ...value, target })} />
      <TextField label="Hạn" type="date" value={value.deadline} onChange={(deadline) => onChange({ ...value, deadline })} />
    </FormSheet>
  );
}

function FormSheet({ title, onClose, onSave, children }: { title: string; onClose: () => void; onSave: () => void; children: ReactNode }) {
  return (
    <Sheet title={title} onClose={onClose} footer={<Button block onClick={onSave}>Lưu</Button>}>
      <div className="space-y-3">{children}</div>
    </Sheet>
  );
}
