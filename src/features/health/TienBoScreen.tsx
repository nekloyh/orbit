/**
 * CHỖ GIỮ CHỖ (D-120): tab Tiến bộ của tracker Sức khỏe. Người làm tab này thay phần thân, giữ tên export và props
 * (HealthTabProps ở ./nav.ts), giữ TabScroll tone="cuc-quang" và TrackerHeader tone="cuc-quang" ở đầu.
 * Cần thành: Tiến bộ: mức tạ từng bài qua các buổi, cân nặng (health.metrics), kỷ lục.
 */
import { EmptyState } from '../../ui/controls';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import type { HealthTabProps } from './nav';

export function TienBoScreen(_props: HealthTabProps) {
  return (
    <TabScroll
      testId="health-tienbo-scroll"
      tone="cuc-quang"
      paperClassName="pt-3"
      band={
        <>
          <TrackerHeader name="Sức khỏe" tone="cuc-quang" />
          <h1 className="ten-man m-0 mt-1">Tiến bộ</h1>
        </>
      }
    >
      <EmptyState title="Đang làm" text="Phần này sẽ có trong bản thử tiếp theo." />
    </TabScroll>
  );
}
