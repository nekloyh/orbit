/**
 * Xong buổi (chặng 1 mục 5): bảng đọc như kết quả, không như mẫu đơn. Đầu bảng là ba con số 20 px với nhãn 13 px (6 bài · 18/18
 * hiệp · 48 phút); dưới là mỗi kỷ lục một dòng "↑ Đẩy vai máy 22,5 kg × 12" với "trước 20 kg" bên phải, tối đa 3 dòng; ghi chú
 * buổi gập sau "+ Ghi chú" (200 chữ) vì phần lớn buổi không ghi. Không pháo hoa, không âm thanh. "Lưu buổi tập".
 */
import { useState } from 'react';
import { useOnce } from '../../../app/once';
import type { SessionRecord } from '../../../domain/health/records';
import { type SessionStats, statsLine } from '../../../domain/health/sessionView';
import { Button } from '../../../ui/controls';
import { Icon } from '../../../ui/Icon';
import { Sheet } from '../../../ui/Sheet';

export const NOTE_MAX = 200;
/** Bảng hiện nhiều nhất bấy nhiêu kỷ lục. */
export const FINISH_RECORDS_MAX = 3;

function ArrowUp() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-thu">
      <path d="M12 19V5M6 11l6-6 6 6" />
    </svg>
  );
}

export function FinishSheet({
  stats,
  records,
  onSave,
  onClose,
}: {
  stats: SessionStats;
  /** Kỷ lục của buổi (records.sessionRecords), theo thứ tự trong buổi. */
  records: readonly SessionRecord[];
  onSave: (note: string) => Promise<void>;
  onClose: () => void;
}) {
  const [note, setNote] = useState('');
  const [writing, setWriting] = useState(false);
  const saving = useOnce();
  const numbers: { value: string; label: string }[] = [
    { value: String(stats.exercises), label: 'bài' },
    { value: `${stats.setsDone}/${stats.setsTotal}`, label: 'hiệp' },
    { value: String(stats.minutes), label: 'phút' },
  ];
  const shown = records.slice(0, FINISH_RECORDS_MAX);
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
      {/* Ba con số đọc một lần như dòng tóm tắt ("6 bài · 18/18 hiệp · 48 phút"), không đọc từng ô. */}
      {/* D-133: ba con số trong một thẻ trắng, kỷ lục một nhóm dòng trong thẻ, ô ghi chú là rãnh lõm; không kẻ. */}
      <div className="card grid grid-cols-3 gap-2 rounded-[20px] p-4" role="group" aria-label={statsLine(stats)} data-testid="finish-summary">
        {numbers.map((n) => (
          <div key={n.label} className="flex flex-col" aria-hidden="true">
            <span className="ten-muc tabular text-muc">{n.value}</span>
            <span className="text-[13px] leading-[18px] text-chu-phu">{n.label}</span>
          </div>
        ))}
      </div>
      {stats.skipped > 0 && (
        <p className="m-0 mt-2 px-4 text-[13px] leading-[18px] text-chu-phu" aria-hidden="true">
          Bỏ {stats.skipped} bài
        </p>
      )}
      {shown.length > 0 && (
        <section className="card mt-3 rounded-[20px] px-4 pt-3 pb-1" aria-labelledby="finish-records" data-testid="finish-records">
          <h3 id="finish-records" className="m-0 mb-1 text-[13px] leading-[18px] font-semibold">
            Kỷ lục
          </h3>
          <ul className="m-0 list-none p-0">
            {shown.map((r) => (
              <li key={`${r.li}-${r.exercise}`} className="flex min-h-11 items-center gap-2" data-testid="finish-record">
                <ArrowUp />
                <span className="min-w-0 flex-1 truncate text-[15px] leading-5 tabular">
                  {r.name} {r.text}
                </span>
                <span className="shrink-0 text-[13px] leading-[18px] text-chu-phu tabular">{r.before}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {writing ? (
        <div className="mt-3 flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            <span className="text-[13px] leading-[18px] font-semibold">Ghi chú cho buổi này</span>
            <textarea
              value={note}
              maxLength={NOTE_MAX}
              rows={3}
              autoFocus
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: vai hơi mỏi, máy đạp đùi bận"
              className="w-full resize-none well rounded-2xl border border-chu-phu/70 p-3 text-[16px] leading-6 text-muc outline-none placeholder:text-chu-phu focus:border-muc"
              data-testid="finish-note"
            />
          </label>
          <span className="self-end text-[13px] leading-[18px] text-chu-phu tabular" aria-hidden="true">
            {note.length}/{NOTE_MAX}
          </span>
        </div>
      ) : (
        <button type="button" onClick={() => setWriting(true)} className="press hit mt-1 flex h-11 items-center gap-1.5 text-[15px] font-semibold text-muc" data-testid="finish-note-open">
          <Icon name="plus" size={18} stroke={2.5} />
          Ghi chú
        </button>
      )}
    </Sheet>
  );
}
