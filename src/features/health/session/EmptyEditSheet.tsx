/**
 * Bộ sửa buổi đã lưu, bấm Lưu khi mọi hiệp đều đã bỏ tích (trang phác chặng 1, mục 7): storeCore.editSession không lưu một buổi
 * không còn hiệp nào, nên bảng đề nghị xóa hẳn buổi đó. Tiếp tục sửa (hay đóng bảng) là quay lại bộ sửa, số còn nguyên.
 */
import { Button } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';

export function EmptyEditSheet({
  sessionNo,
  busy,
  onDelete,
  onClose,
}: {
  /** Số thứ tự buổi, đếm từ 1 ("buổi 4" = Session.index + 1). */
  sessionNo: number;
  /** Đang xóa: tắt nút Xóa để không xóa hai lần. */
  busy?: boolean;
  /** Xóa buổi (bộ sửa dùng history/useDeleteSession, có Hoàn tác). */
  onDelete: () => void;
  /** Tiếp tục sửa. */
  onClose: () => void;
}) {
  return (
    <Sheet
      title="Buổi này không còn hiệp nào"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" block onClick={onClose} data-testid="empty-edit-keep">
            Tiếp tục sửa
          </Button>
          <Button variant="danger" block disabled={busy} onClick={onDelete} data-testid="empty-edit-delete">
            Xóa buổi này
          </Button>
        </div>
      }
    >
      <p className="m-0 text-[15px] leading-[22px]">Lưu thế này thì buổi {sessionNo} không còn số nào. Không tập buổi đó thì xóa hẳn.</p>
    </Sheet>
  );
}
