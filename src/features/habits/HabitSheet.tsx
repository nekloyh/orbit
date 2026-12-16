/** H-02 tạo hoặc sửa thói quen: tên, mục tiêu (mỗi ngày, hoặc N ngày mỗi tuần); sửa thì ẩn được, có hoàn tác. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useUI } from '../../app/ui';
import { createHabit, updateHabit } from '../../db/repo';
import { db } from '../../db/schema';
import type { Habit } from '../../domain/types';
import { Button, Chip, Segmented, TextField } from '../../ui/controls';
import { Sheet } from '../../ui/Sheet';
import { useChanged } from '../../ui/useChanged';

export function HabitSheet({ id, onClose }: { id?: string; onClose: () => void }) {
  const existing = useLiveQuery<Habit | null>(async () => (id ? ((await db.habits.get(id)) ?? null) : null), [id]);
  if (id && existing === undefined) return null;
  return <HabitForm habit={existing ?? undefined} onClose={onClose} />;
}

function HabitForm({ habit, onClose }: { habit?: Habit; onClose: () => void }) {
  const ui = useUI();
  const [name, setName] = useState(habit?.name ?? '');
  const [mode, setMode] = useState<'daily' | 'weekly'>(habit && habit.perWeek < 7 ? 'weekly' : 'daily');
  const [perWeek, setPerWeek] = useState(habit && habit.perWeek < 7 ? habit.perWeek : 3);
  const dirty = useChanged({ name, mode, perWeek });
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const error = tried && !name.trim() ? 'Nhập tên thói quen.' : undefined;

  const save = async () => {
    setTried(true);
    if (!name.trim() || saving) return;
    setSaving(true);
    const target = mode === 'daily' ? 7 : perWeek;
    if (habit) {
      await updateHabit(habit.id, { name, perWeek: target });
      ui.showToast({ text: `Đã lưu "${name.trim()}"` });
    } else {
      await createHabit({ name, perWeek: target }, ui.today);
      ui.showToast({ text: `Đã thêm "${name.trim()}"` });
    }
    onClose();
  };

  const hide = async () => {
    if (!habit) return;
    await updateHabit(habit.id, { archived: true }, ui.today);
    ui.showToast({ text: `Đã ẩn "${habit.name}"`, undo: () => updateHabit(habit.id, { archived: false }) });
    onClose();
  };

  return (
    <Sheet
      title={habit ? 'Sửa thói quen' : 'Thói quen mới'}
      onClose={onClose}
      dirty={dirty}
      footer={
        <Button block disabled={saving} onClick={() => void save()} data-testid="habit-save">
          {habit ? 'Lưu' : 'Thêm thói quen'}
        </Button>
      }
    >
      <TextField label="Tên thói quen" value={name} onChange={setName} placeholder="Ví dụ: Đọc sách 20 phút" error={error} autoFocus={!habit} />
      <div className="mt-5 flex flex-col gap-2">
        <span className="text-[13px] leading-[18px] font-semibold">Mục tiêu</span>
        <Segmented
          label="Mục tiêu"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'daily', label: 'Mỗi ngày' },
            { value: 'weekly', label: 'Mỗi tuần' },
          ]}
        />
        {mode === 'weekly' && (
          <div className="mt-1 flex flex-col gap-2">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Số ngày mỗi tuần">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <Chip key={n} selected={perWeek === n} onClick={() => setPerWeek(n)} className={perWeek === n ? '' : 'bg-giay!'} aria-label={`${n} ngày mỗi tuần`}>
                  {n}
                </Chip>
              ))}
            </div>
            <p className="chu-thich m-0 text-chu-phu">{perWeek} ngày mỗi tuần (thứ Hai đến Chủ nhật). Chuỗi tính theo số tuần đạt liền nhau.</p>
          </div>
        )}
      </div>
      {habit && (mode === 'daily' ? 7 : perWeek) !== habit.perWeek && (
        <p className="chu-thich m-0 mt-2 text-chu-phu" data-testid="habit-goal-note">
          Đổi mục tiêu thì chuỗi và thống kê các tuần trước cũng tính lại theo mục tiêu mới.
        </p>
      )}
      {habit && (
        <div className="mt-6 flex flex-col items-start">
          <Button variant="ghost" className="-ml-1" onClick={() => void hide()}>
            Ẩn thói quen này
          </Button>
          <p className="chu-thich m-0 text-chu-phu">Ẩn thì không tính vào Hôm nay và thống kê; lịch sử vẫn giữ, hiện lại được ở tab Thói quen.</p>
        </div>
      )}
    </Sheet>
  );
}
