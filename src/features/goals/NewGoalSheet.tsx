import { useState } from 'react';
import { usePlan } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { fixedTotal } from '../../domain/budget';
import { monthOf } from '../../domain/dates';
import { GOAL_TEMPLATES, TET_2027 } from '../../domain/ledgers';
import { formatVND } from '../../domain/money';
import type { Goal, GoalTemplate } from '../../domain/types';
import { createGoal, saveToGoal } from '../../db/repo';
import { AmountField } from '../../ui/AmountField';
import { Button, TextField } from '../../ui/controls';
import { Sheet } from '../../ui/Sheet';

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

  const save = async () => {
    const goal = await createGoal({
      name,
      target: amount,
      deadline: deadline || undefined,
      template: choice === 'custom' ? undefined : choice,
    });
    if (initialSave) await saveToGoal(goal.id, initialSave, today);
    showToast({ text: initialSave ? `Đã tạo ${goal.name} và góp ${formatVND(initialSave)}` : `Đã tạo ${goal.name}` });
    onCreated?.(goal);
    onClose();
  };

  return (
    <Sheet
      title="Quỹ mới"
      onClose={onClose}
      footer={
        <Button block disabled={!name.trim() || amount <= 0} onClick={save}>
          Tạo quỹ
        </Button>
      }
    >
      <div className="mb-3 flex gap-2">
        {(
          [
            ['tet', '🧧 Quỹ Tết'],
            ['emergency', '🛟 Quỹ khẩn cấp'],
            ['custom', 'Tự đặt'],
          ] as const
        ).map(([c, label]) => (
          <button
            key={c}
            type="button"
            onClick={() => pick(c)}
            className={`press h-11 rounded-full border-[1.5px] border-muc px-[14px] text-[13px] font-semibold ${choice === c ? 'bg-muc text-giay' : 'bg-giay text-muc'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="space-y-3">
        <TextField label="Tên quỹ" value={name} onChange={setName} placeholder="Ví dụ: Mua laptop" />
        <AmountField label="Số mục tiêu" value={amount} onChange={setAmount} />
        {choice === 'emergency' && (
          <p className="text-[13px] text-muted">Gợi ý: 3–6 tháng chi cố định. Mặc định 3 tháng theo kế hoạch tháng này.</p>
        )}
        <TextField label="Hạn (không bắt buộc)" type="date" value={deadline} min={today} onChange={setDeadline} />
        {initialSave ? <p className="text-[14px]">Sẽ góp ngay {formatVND(initialSave)} vào quỹ này.</p> : null}
      </div>
    </Sheet>
  );
}
