/**
 * Khối ghi chú ghim của một bài (trang phác chặng 1, mục 4): lời tự nhắc của người tập. Từ chặng 4 (D-132) nằm cuối thẻ mở của
 * dòng gập (ExerciseFold), sau cách làm. Nền xám nhạt, icon ghim, tối đa 2 dòng (dài hơn thì cắt bằng "…", bảng có đủ). Chạm khối
 * mở bảng Chỉnh máy (hay bảng Ghi chú bài này khi bài không có số chỉnh). Không có ghi chú thì màn không thêm gì.
 */

/** Ghim, cùng nét với Icon (24 × 24, nét 2). */
function PinIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-chu-phu">
      <path d="M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6zM12 14v7" />
    </svg>
  );
}

export function PinnedNote({ note, onEdit }: { note: string; /** Không có: khối chỉ để đọc (không chạm được). */ onEdit?: () => void }) {
  const body = (
    <>
      <PinIcon />
      <span className="line-clamp-2 min-w-0 text-left [overflow-wrap:anywhere]">{note}</span>
    </>
  );
  const look = 'flex min-h-11 w-full items-center gap-2 rounded-[14px] bg-nen-phim px-3 py-2 text-[13px] leading-[18px] text-muc';
  if (!onEdit) {
    return (
      <p className={`m-0 ${look}`} data-testid="pinned-note">
        <span className="sr-only">Ghi chú bài này: </span>
        {body}
      </p>
    );
  }
  return (
    // Cao ít nhất 44 bằng chính hộp nút (không nới bằng lớp `hit`), để vùng chạm không lấn nút "Sửa" của dòng Máy ngay trên.
    <button type="button" onClick={onEdit} className={`press ${look}`} aria-label={`Ghi chú bài này: ${note}. Chạm để sửa`} data-testid="pinned-note">
      {body}
    </button>
  );
}
