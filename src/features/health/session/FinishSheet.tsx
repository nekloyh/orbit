/** Xong buổi: dòng tóm tắt, ghi chú tùy chọn (200 chữ), "Lưu buổi tập". */
import { useState } from 'react';
import { useOnce } from '../../../app/once';
import { Button } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';

export const NOTE_MAX = 200;

export function FinishSheet({ summary, onSave, onClose }: { summary: string; onSave: (note: string) => Promise<void>; onClose: () => void }) {
  const [note, setNote] = useState('');
  const saving = useOnce();
  return (
    <Sheet
      title="Xong buổi tập"
      onClose={onClose}
      // Ghi chú đã gõ: chạm nền, kéo xuống hay Quay lại thì hỏi trước khi bỏ (PRODUCT.md §1).
      dirty={note.trim() !== '' && !saving.busy}
      footer={
        <Button block disabled={saving.busy} onClick={() => void saving.run(() => onSave(note.trim()))} data-testid="finish-save">
          Lưu buổi tập
        </Button>
      }
    >
      <p className="m-0 text-[15px] leading-[22px] font-semibold tabular" data-testid="finish-summary">
        {summary}
      </p>
      <label className="mt-4 flex flex-col gap-1">
        <span className="text-[13px] leading-[18px] font-semibold">Ghi chú cho buổi này (không bắt buộc)</span>
        <textarea
          value={note}
          maxLength={NOTE_MAX}
          rows={3}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ví dụ: vai hơi mỏi, máy đạp đùi bận"
          className="w-full resize-none rounded-2xl bg-nen-phim p-3 text-[16px] leading-6 text-muc outline-none placeholder:text-chu-phu focus:shadow-[0_0_0_2px_#17172b]"
          data-testid="finish-note"
        />
        <span className="self-end text-[13px] leading-[18px] text-chu-phu tabular">
          {note.length}/{NOTE_MAX}
        </span>
      </label>
    </Sheet>
  );
}
