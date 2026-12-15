/**
 * Bảng nhỏ của một hiệp thêm (trang phác chặng 1, mục 1): chạm số hiệp ("4") của hiệp thêm. Chặng 1 chỉ có dòng tóm tắt và
 * "Xóa hiệp này"; loại hiệp (Thường, Khởi động, Giảm tạ) là chặng 2. Hiệp đề bài không mở bảng này: không xóa được, không tích
 * là chưa làm.
 */
import { formatNum, loadBox } from '../../../domain/health/sessionView';
import type { LoadUnit, SetLog } from '../../../domain/health/types';
import { Button } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';

/** "Hiệp thêm · 22,5 kg × 10", "Hiệp thêm · nấc 6 × 15", "Hiệp thêm · 12 lần", "Hiệp thêm · 40 giây". */
function setSummary(set: Pick<SetLog, 'load' | 'reps'>, unit: LoadUnit, isSec: boolean): string {
  const reps = `${formatNum(set.reps)}${isSec ? ' giây' : ''}`;
  if (unit === 'thân' || set.load === null) return `Hiệp thêm · ${isSec ? reps : `${reps} lần`}`;
  return `Hiệp thêm · ${loadBox(set.load, unit)} × ${reps}`;
}

export function SetSheet({
  setNo,
  set,
  unit,
  isSec,
  onDelete,
  onClose,
}: {
  /** Số thứ tự hiệp trong bảng, đếm từ 1 ("Hiệp 4"). */
  setNo: number;
  set: Pick<SetLog, 'load' | 'reps'>;
  unit: LoadUnit;
  /** Bài giữ (đếm giây). */
  isSec: boolean;
  /** Xóa hiệp này (sessionView.removeSet); màn cha đóng bảng và báo "Đã xóa hiệp 4 · Hoàn tác" nếu hiệp đã tích. */
  onDelete: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      title={`Hiệp ${setNo}`}
      onClose={onClose}
      footer={
        <Button variant="secondary" block className="text-vuot!" onClick={onDelete} data-testid="set-delete">
          Xóa hiệp này
        </Button>
      }
    >
      <p className="m-0 text-[13px] leading-[18px] text-chu-phu tabular" data-testid="set-summary">
        {setSummary(set, unit, isSec)}
      </p>
    </Sheet>
  );
}
