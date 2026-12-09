/**
 * CHỖ GIỮ CHỖ (D-120): tab Kế hoạch của tracker Sức khỏe. Người làm tab này thay phần thân, giữ tên export và props
 * (HealthTabProps ở ./nav.ts), giữ TabScroll tone="cuc-quang" và TrackerHeader tone="cuc-quang" ở đầu.
 * Cần thành: Kế hoạch: lịch đang dùng, lời nhắc mẫu (buildPrompt) để chép cho Claude, nút Nhập lịch (openImport), chép nhật ký hết chu kỳ (exportLog), lịch cũ.
 */
import { useUI } from '../../app/ui';
import { Button, EmptyState } from '../../ui/controls';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import { type HealthTabProps, openImport } from './nav';

export function KeHoachScreen(_props: HealthTabProps) {
  const ui = useUI();
  return (
    <TabScroll
      testId="health-kehoach-scroll"
      tone="cuc-quang"
      paperClassName="pt-3"
      band={
        <>
          <TrackerHeader name="Sức khỏe" tone="cuc-quang" />
          <h1 className="ten-man m-0 mt-1">Kế hoạch</h1>
        </>
      }
    >
      <EmptyState
        title="Đang làm"
        text="Phần này sẽ có trong bản thử tiếp theo."
        action={
          <Button variant="secondary" onClick={() => openImport(ui)}>
            Nhập lịch tập
          </Button>
        }
      />
    </TabScroll>
  );
}
