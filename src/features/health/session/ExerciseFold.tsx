/**
 * Dòng gập của màn Đang tập (chặng 4, D-132): trên bảng hiệp chỉ còn một dòng chữ phụ cao 44, ví dụ "Giữ 30 kg · Máy tựa lưng 4 ·
 * đệm đùi 2 · Khởi động ⌄" (foldText.ts). Chạm một lần mở thẻ trắng có đủ: lý do của mức hôm nay, số chỉnh máy kèm "sửa", khởi
 * động, cách làm, ghi chú ghim; chạm lần nữa thì gập. Màn cha giữ trạng thái mở (để thu nhỏ hình bài khi mở) và mỗi bài mở ra là
 * gập (vùng cuộn dựng lại theo bài).
 * Lúc gập, phần mở vẫn nằm trong trang (ẩn bằng `hidden`): chữ đọc được bằng mã, trình đọc màn hình bỏ qua tới khi mở.
 * Mọi thứ chạm được cao ít nhất 44 và không chồng vùng chạm của nhau: "sửa" là hộp 44 × 44 thật ở cuối dòng Máy, khối ghi chú
 * ghim cao ít nhất 44, các dòng chữ không bấm được nằm giữa.
 */
import { useId } from 'react';
import type { Reason } from '../../../domain/health/types';
import { Icon } from '../../../ui/Icon';
import { foldSummary } from './foldText';
import { PinnedNote } from './PinnedNote';

export function ExerciseFold({
  open,
  onToggle,
  reasons,
  hasSetup,
  setupLine,
  warmup,
  cues,
  note,
  onSetup,
  onNote,
}: {
  open: boolean;
  onToggle: () => void;
  reasons: readonly Reason[];
  hasSetup: boolean;
  setupLine: string | null;
  warmup: string | null;
  /** Các ý cách làm khi hiện cỡ nhỏ (bài có hình); null khi không có hay đã hiện cỡ lớn ở ô hình. */
  cues: readonly string[] | null;
  note: string | undefined;
  onSetup: () => void;
  onNote: () => void;
}) {
  const id = useId();
  const summary = foldSummary({ reasons, hasSetup, setupLine, warmup, note: !!note, cues: cues !== null });
  if (!summary) return null;
  return (
    <div className="mt-1" data-testid="exercise-fold" data-open={open || undefined}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={id}
        className="press no-select -mx-1 flex h-11 w-[calc(100%+8px)] items-center gap-2 rounded-[12px] px-1 text-left text-[13px] leading-[18px] text-chu-phu"
        data-testid="exercise-more"
      >
        <span className="min-w-0 flex-1 truncate">
          {summary.head && <span className="font-semibold text-thu">{summary.head}</span>}
          {summary.head && summary.rest.length > 0 ? ' · ' : ''}
          {summary.rest.join(' · ')}
        </span>
        <Icon name="down" size={16} stroke={2.4} className={`shrink-0 text-muc transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
      </button>
      <div id={id} hidden={!open} className={`card mt-1 mb-1 flex-col gap-1.5 rounded-[20px] px-4 py-2.5 text-[13px] leading-[18px] ${open ? 'flex' : 'hidden'}`} data-testid="exercise-fold-body">
        {reasons.map((r, i) => (
          <p key={i} className="m-0 font-semibold text-thu" data-testid="session-reason">
            {r.text}
          </p>
        ))}
        {hasSetup && (
          // Dòng cao 44 cho nút "sửa", lấn 5 px vào khoảng cách trên dưới để chữ không cách xa dòng bên cạnh; vẫn còn 1 px tới khối
          // ghim khi khối đó đứng ngay sau.
          <div className="-my-[5px] flex min-h-11 items-center gap-2" data-testid="exercise-setup">
            <p className="m-0 min-w-0 flex-1 text-muc">{setupLine ? `Máy: ${setupLine}` : 'Máy: chưa ghi số chỉnh'}</p>
            <button
              type="button"
              onClick={onSetup}
              className="press no-select -mr-2 flex h-11 min-w-11 shrink-0 items-center justify-center rounded-full px-2 text-[13px] font-semibold text-muc"
              aria-label={setupLine ? 'Sửa số chỉnh máy' : 'Ghi số chỉnh máy'}
              data-testid="setup-edit"
            >
              {setupLine ? 'sửa' : 'ghi'}
            </button>
          </div>
        )}
        {warmup && (
          <p className="m-0 text-chu-phu" data-testid="exercise-warmup">
            {warmup}
          </p>
        )}
        {cues && (
          <p className="m-0 text-chu-phu" data-testid="exercise-cues">
            {cues.join(' · ')}
          </p>
        )}
        {note && <PinnedNote note={note} onEdit={onNote} />}
      </div>
    </div>
  );
}
