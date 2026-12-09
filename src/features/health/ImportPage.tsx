/**
 * CHỖ GIỮ CHỖ (D-120): trang Nhập lịch tập, mở bằng openImport(ui) (./nav.ts). Người làm trang này thay phần thân, giữ tên
 * export và props.
 * Cần thành: ô dán chữ (đường chính) và chọn file (đường phụ) → parsePlan; dán nối phần sau khi `truncated`; lỗi và cảnh báo
 * theo tên buổi, tên bài, nút chép lời nhờ Claude sửa (fixRequest); xem trước (comparePlans với lịch đang dùng); lưu bằng
 * healthStore.savePlan(plan, { activate: true }) rồi đóng trang (dirty khi đã dán chữ).
 */
import { EmptyState } from '../../ui/controls';
import { Page } from '../../ui/Page';

export function ImportPage({ onBack }: { onBack: () => void }) {
  return (
    <Page title="Nhập lịch tập" onBack={onBack}>
      <EmptyState title="Đang làm" text="Dán lịch từ Claude sẽ có trong bản thử tiếp theo." />
    </Page>
  );
}
