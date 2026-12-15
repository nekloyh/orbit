/**
 * Dải 7 ngày của tuần này ở Hôm nay (v0.17.2), trong khối Cực quang của trạng thái Đã xong và Nghỉ. Mỗi cột: thứ viết tắt, dưới là
 * một dấu. Đã tập: tròn Đêm, dấu tích trắng. Buổi tới: vòng màu thu. Thứ tập khác: vòng xám. Không phải ngày tập: chấm xám nhỏ.
 * Cột hôm nay nằm trong rãnh lõm tròn, giống tab đang chọn. Trình đọc màn hình đọc mỗi ngày một câu ("thứ Ba, đã tập").
 * Dữ liệu dựng ở src/domain/health/view.ts (weekStrip).
 */
import type { StripDay } from '../../../domain/health/view';
import { Icon } from '../../../ui/Icon';

export function WeekStrip({ days }: { days: StripDay[] }) {
  return (
    // role="list": Safari bỏ vai trò danh sách khi list-style là none.
    <ol role="list" className="m-0 mt-4 grid list-none grid-cols-7 gap-1 p-0" aria-label="Tuần này" data-testid="health-week-strip">
      {days.map((d) => (
        <li
          key={d.date}
          className={`flex h-[60px] flex-col items-center justify-center gap-1.5 rounded-full ${d.today ? 'well text-muc' : 'text-chu-phu'}`}
          data-mark={d.mark}
          data-today={d.today || undefined}
          data-testid="health-strip-day"
        >
          <span className="sr-only">{d.a11y}</span>
          <span aria-hidden="true" className="text-[13px] leading-4 font-semibold">
            {d.label}
          </span>
          <Mark mark={d.mark} />
        </li>
      ))}
    </ol>
  );
}

function Mark({ mark }: { mark: StripDay['mark'] }) {
  if (mark === 'done') {
    return (
      <span aria-hidden="true" className="flex h-[22px] w-[22px] items-center justify-center rounded-full bg-muc text-white">
        <Icon name="check" size={14} stroke={3} />
      </span>
    );
  }
  if (mark === 'next') return <span aria-hidden="true" className="h-[22px] w-[22px] rounded-full border-2 border-thu" />;
  if (mark === 'planned') return <span aria-hidden="true" className="h-[22px] w-[22px] rounded-full border border-chu-phu" />;
  return (
    <span aria-hidden="true" className="flex h-[22px] w-[22px] items-center justify-center">
      <span className="h-1 w-1 rounded-full bg-chu-phu" />
    </span>
  );
}
