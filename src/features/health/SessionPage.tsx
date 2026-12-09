/**
 * CHỖ GIỮ CHỖ (D-120): màn Đang tập, toàn màn hình, mở bằng openSession(ui, sessionId) (./nav.ts) sau
 * healthStore.startSession. Người làm màn này thay phần thân, giữ tên export và props.
 * Cần thành: mỗi bài một màn (hình to, ý hướng dẫn, số chỉnh máy sửa được → healthStore.saveSetup), từng hiệp tích xong
 * (sửa số lần, mức tạ; mỗi lần tích gọi healthStore.updateSession), đếm giờ nghỉ theo restSec, "Còn sức mấy lần?" sau hiệp
 * cuối (effort), "Máy bận"/"Đau" đổi bài bằng swapTarget, bỏ bài (skipped), cuối buổi healthStore.finishSession(id, ghi chú)
 * hoặc discardSession. Buổi đã xong hay đã bỏ (không còn là currentSession) thì báo và cho quay lại.
 */
import { EmptyState } from '../../ui/controls';
import { Page } from '../../ui/Page';
import { useHealth } from './store';

export function SessionPage({ sessionId, onBack }: { sessionId: string; onBack: () => void }) {
  const { activeSession } = useHealth();
  const live = activeSession?.id === sessionId;
  return (
    <Page title="Đang tập" onBack={onBack}>
      <EmptyState title="Đang làm" text={live ? 'Màn dẫn từng bài sẽ có trong bản thử tiếp theo. Buổi vẫn được giữ, quay lại là tiếp tục.' : 'Buổi này không còn đang tập.'} />
    </Page>
  );
}
