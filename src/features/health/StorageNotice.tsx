/**
 * Báo khi kho Sức khỏe không lưu được, đọc phải phần hỏng, hay chưa chép được dữ liệu sang IndexedDB (cờ `storageError` của
 * useHealth). Không có lỗi thì không vẽ gì.
 */
import type { HealthStorageError } from './store';

const TEXT: Record<Exclude<HealthStorageError, null>, string> = {
  unavailable: 'Trình duyệt đang chặn lưu trữ: dữ liệu Sức khỏe chưa lưu được trên máy này.',
  full: 'Bộ nhớ của trình duyệt đã đầy: lần ghi vừa rồi chưa lưu.',
  corrupt: 'Một phần dữ liệu Sức khỏe đọc không được nên đã bỏ qua.',
  migration: 'Chưa chuyển được dữ liệu Sức khỏe sang kho mới; dữ liệu vẫn ở chỗ cũ, sẽ thử lại lần mở sau.',
};

export function StorageNotice({ error }: { error: HealthStorageError }) {
  if (!error) return null;
  return (
    <p role="alert" className="m-0 mb-3 text-[13px] leading-[18px] font-semibold text-vuot" data-testid="health-storage-error">
      {TEXT[error]}
    </p>
  );
}
