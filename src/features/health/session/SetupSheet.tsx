/** Số chỉnh máy của một bài (ghế 4, đệm đùi 3): một ô ngắn cho mỗi chỗ chỉnh trong lịch; ô trống được phép. */
import { useState } from 'react';
import { useOnce } from '../../../app/once';
import { useChanged } from '../../../ui/useChanged';
import type { Exercise, MachineSetup } from '../../../domain/health/types';
import { Button, TextField } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';
import { healthStore } from '../store';

export function SetupSheet({ exercise, setups, onClose }: { exercise: Pick<Exercise, 'id' | 'name' | 'setup'>; setups: readonly MachineSetup[]; onClose: () => void }) {
  const saved = setups.find((s) => s.exercise === exercise.id)?.values ?? {};
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(exercise.setup.map((n) => [n, saved[n] ?? ''])));
  const saving = useOnce();
  const dirty = useChanged(values);
  const save = () =>
    void saving.run(async () => {
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(values)) if (v.trim()) clean[k] = v.trim().slice(0, 20);
      await healthStore.saveSetup(exercise.id, clean);
      onClose();
    });
  return (
    <Sheet
      title="Chỉnh máy"
      onClose={onClose}
      dirty={dirty && !saving.busy}
      footer={
        <Button block disabled={saving.busy} onClick={save} data-testid="setup-save">
          Lưu
        </Button>
      }
    >
      <p className="m-0 mb-3 text-[13px] leading-[18px] text-chu-phu">{exercise.name}: ghi số bạn chỉnh để lần sau khỏi nhớ.</p>
      <div className="flex flex-col gap-3">
        {exercise.setup.map((name) => (
          <TextField key={name} label={name[0].toLocaleUpperCase('vi') + name.slice(1)} value={values[name] ?? ''} onChange={(v) => setValues((cur) => ({ ...cur, [name]: v }))} placeholder="Ví dụ: 4" />
        ))}
      </div>
    </Sheet>
  );
}
