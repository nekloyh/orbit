import { useState } from 'react';
import { usePlan } from '../../app/hooks';
import { useOnce } from '../../app/once';
import { useUI } from '../../app/ui';
import { fixedTotal } from '../../domain/budget';
import { monthOf } from '../../domain/dates';
import { GOAL_TEMPLATES, TET_2027 } from '../../domain/ledgers';
import { formatVND } from '../../domain/money';
import type { Goal, GoalTemplate } from '../../domain/types';
import { createGoalAndSave } from '../../db/repo';
import { AmountField } from '../../ui/AmountField';
import { Button, Chip, TextField } from '../../ui/controls';
import { Sheet } from '../../ui/Sheet';
import { useChanged } from '../../ui/useChanged';

type Choice = GoalTemplate | 'custom';

/** F-65: tạo quỹ mục tiêu, có mẫu Quỹ Tết và Quỹ khẩn cấp. */
export function NewGoalSheet({
  template,
  target,
  initialSave,
  onClose,
  onCreated,
}: {
  template?: GoalTemplate;
  target?: number;
  initialSave?: number;
  onClose: () => void;
  onCreated?: (goal: Goal) => void;
}) {
  const { today, showToast } = useUI();
  const plan = usePlan(monthOf(today));
  const emergencyTarget = () => (plan ? 3 * fixedTotal(plan) : 0);
  const tetDeadline = today <= TET_2027 ? TET_2027 : '';

  const [choice, setChoice] = useState<Choice>(template ?? 'custom');
  const [name, setName] = useState(template ? GOAL_TEMPLATES[template].name : '');
  const [amount, setAmount] = useState(target ?? 0);
  const [deadline, setDeadline] = useState(template === 'tet' ? tetDeadline : '');
  const dirty = useChanged({ choice, name, amount, deadline });

  const pick = (c: Choice) => {
    setChoice(c);
    if (c === 'tet') {
      setName(GOAL_TEMPLATES.tet.name);
      setDeadline(tetDeadline);
    } else if (c === 'emergency') {
      setName(GOAL_TEMPLATES.emergency.name);
      setDeadline('');
      if (!amount) setAmount(emergencyTarget());
    } else {
      setName('');
      setDeadline('');
    }
  };

  // Chạm hai lần không tạo hai quỹ; quỹ và khoản góp sẵn ghi trong một giao dịch Dexie, lỗi thì bảng giữ nguyên (v0.16.3).
  const saving = useOnce();
  const save = () =>
    saving.run(async () => {
      const { goal } = await createGoalAndSave(
        { name: name.trim(), target: amount, deadline: deadline || undefined, template: choice === 'custom' ? undefined : choice },
        initialSave ? { amount: initialSave, date: today } : null,
      );
      showToast({ text: initialSave ? `Đã tạo ${goal.name} và góp ${formatVND(initialSave)}` : `Đã tạo ${goal.name}` });
      onCreated?.(goal);
      onClose();
    });

  return (
    <Sheet
      title="Quỹ mới"
      onClose={onClose}
      dirty={dirty}
      footer={
        <Button block disabled={!name.trim() || saving.busy} onClick={() => void save()} data-testid="goal-create">
          Tạo quỹ
        </Button>
      }
    >
      <div className="mb-3 flex gap-2">
        {(
          [
            ['tet', '🧧', 'Quỹ Tết'],
            ['emergency', '🛟', 'Quỹ khẩn cấp'],
            ['custom', '', 'Tự đặt'],
          ] as const
        ).map(([c, emoji, label]) => (
          <Chip key={c} selected={choice === c} onClick={() => pick(c)} className={choice === c ? '' : 'bg-giay!'}>
            {/* U-16: hình chỉ để nhìn, tên đọc là chữ. */}
            {emoji && <span aria-hidden="true">{emoji} </span>}
            {label}
          </Chip>
        ))}
      </div>
      <div className="space-y-3">
        <TextField label="Tên quỹ" value={name} onChange={setName} placeholder="Ví dụ: Mua laptop" />
        <AmountField label="Số mục tiêu" value={amount} onChange={setAmount} testId="goal-target" />
        {choice === 'emergency' && (
          <p className="text-[13px] text-muted">Gợi ý: 3–6 tháng chi cố định. Mặc định 3 tháng theo kế hoạch tháng này.</p>
        )}
        <TextField label="Hạn" type="date" value={deadline} min={today} onChange={setDeadline} />
        {initialSave ? <p className="text-[15px]">Sẽ góp ngay {formatVND(initialSave)} vào quỹ này.</p> : null}
      </div>
    </Sheet>
  );
}
