/**
 * CHỖ GIỮ CHỖ (D-120): tab Lịch của tracker Sức khỏe. Người làm tab này thay phần thân, giữ tên export và props
 * (HealthTabProps ở ./nav.ts), giữ TabScroll tone="cuc-quang" và TrackerHeader tone="cuc-quang" ở đầu.
 * Cần thành: Lịch theo tuần: buổi đã tập, buổi sắp tới theo schedule.weekdays, chạm một buổi xem nhật ký.
 */
import { EmptyState } from '../../ui/controls';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import type { HealthTabProps } from './nav';

export function LichScreen(_props: HealthTabProps) {
  return (
    <TabScroll
      testId="health-lich-scroll"
      tone="cuc-quang"
      paperClassName="pt-3"
      band={
        <>
          <TrackerHeader name="Sức khỏe" tone="cuc-quang" />
          <h1 className="ten-man m-0 mt-1">Lịch</h1>
        </>
      }
    >
      <EmptyState title="Đang làm" text="Phần này sẽ có trong bản thử tiếp theo." />
    </TabScroll>
  );
}
