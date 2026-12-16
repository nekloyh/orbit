/**
 * Bảng Chỉnh máy của một bài (trang phác chặng 1, mục 4): một ô ngắn cho mỗi chỗ chỉnh trong lịch (ô trống được phép), rồi ô
 * "Ghi chú bài này" có đếm ký tự. Cùng một bản ghi số chỉnh máy (exercisePrefs), lưu một lần bằng savePrefs.
 * Bài không có chỗ chỉnh (tạ đơn, thân người, bài kho; mở từ ⋯ → Ghi chú bài này) thì bảng chỉ có ô ghi chú, tên bảng là
 * "Ghi chú bài này". Xóa hết chữ rồi Lưu là bỏ ghim.
 */
import { useState } from 'react';
import { useOnce } from '../../../app/once';
import { PREF_NOTE_CHARS } from '../../../domain/health/storeCore';
import type { Exercise, MachineSetup } from '../../../domain/health/types';
import { useChanged } from '../../../ui/useChanged';
import { Button, TextField } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';
import { healthStore } from '../store';

export function SetupSheet({
  exercise,
  setups,
  focusNote,
  onClose,
}: {
  exercise: Pick<Exercise, 'id' | 'name' | 'setup'>;
  setups: readonly MachineSetup[];
  /** Mở để viết ghi chú (⋯ → Ghi chú bài này, chạm khối ghim): tiêu điểm vào ô ghi chú ngay. */
  focusNote?: boolean;
  onClose: () => void;
}) {
  const saved = setups.find((s) => s.exercise === exercise.id);
  const hasSetup = exercise.setup.length > 0;
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(exercise.setup.map((n) => [n, saved?.values[n] ?? ''])));
  const [note, setNote] = useState(() => saved?.note ?? '');
  const saving = useOnce();
  const dirty = useChanged({ values, note: note.trim() });
  const save = () =>
    void saving.run(async () => {
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(values)) if (v.trim()) clean[k] = v.trim().slice(0, 20);
      await healthStore.savePrefs(exercise.id, { ...(hasSetup ? { values: clean } : {}), note: note.trim() || null });
      onClose();
    });
  const title = hasSetup ? 'Chỉnh máy' : 'Ghi chú bài này';
  return (
    <Sheet
      title={title}
      onClose={onClose}
      dirty={dirty && !saving.busy}
      footer={
        <Button block disabled={saving.busy} onClick={save} data-testid="setup-save">
          Lưu
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        {exercise.setup.map((name) => (
          <TextField key={name} label={name[0].toLocaleUpperCase('vi') + name.slice(1)} value={values[name] ?? ''} onChange={(v) => setValues((cur) => ({ ...cur, [name]: v }))} placeholder="Ví dụ: 4" />
        ))}
        <div className="flex flex-col gap-1">
          {/* Bộ đếm nằm ngoài nhãn: tên của ô chỉ là "Ghi chú bài này", trình đọc không đọc kèm "22/120". */}
          <label className="flex flex-col gap-1">
            <span className={hasSetup ? 'text-[13px] leading-[18px] font-semibold' : 'sr-only'}>Ghi chú bài này</span>
            <textarea
              value={note}
              maxLength={PREF_NOTE_CHARS}
              rows={3}
              autoFocus={focusNote}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: hạ tới ngang cằm thôi"
              className="w-full resize-none well rounded-2xl border border-chu-phu/70 p-3 text-[16px] leading-6 text-muc outline-none placeholder:text-chu-phu focus:border-muc"
              data-testid="setup-note"
            />
          </label>
          <span className="self-end text-[13px] leading-[18px] text-chu-phu tabular" data-testid="setup-note-count">
            {note.length}/{PREF_NOTE_CHARS}
          </span>
        </div>
      </div>
    </Sheet>
  );
}
