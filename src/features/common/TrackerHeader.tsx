/**
 * Hàng đầu chung của mọi tab ở cả ba tracker (D-129), cao 44, nằm trên cùng khối đầu màn.
 * Trái: rãnh lõm (well) chứa ba vòng nhỏ, mỗi vòng một tracker, vùng chạm 44 × 44; vòng của tracker đang mở nằm trên một núm.
 * Chạm một vòng là sang tracker đó (một chạm). Vòng của tracker đang đóng màu Đêm 70%, có chấm báo khi tracker đó còn việc hôm
 * nay; số liệu đọc từ dòng trạng thái mỗi tracker tự ghi (src/app/trackerStatus.ts), nên gói chính không nhập mã Thói quen, Sức khỏe.
 * Vừa đổi tracker thì tên tracker mới hiện cạnh ba vòng 1,2 giây rồi tan (Giảm chuyển động: tắt ngay); trình đọc màn hình nghe
 * "Đã chuyển sang …" từ vùng thông báo ở Main.
 * Phải: điều khiển của màn nếu có (ví dụ "Tháng 12 ⌄", chữ 13/600), rồi nút tài khoản mở Cài đặt (một chạm từ mọi tab; có
 * chấm khi có bản cập nhật). Bảng Chọn tracker vẫn mở được từ dòng Tracker trong Cài đặt.
 */
import { type ReactNode, useEffect, useState } from 'react';
import { useSettings } from '../../app/hooks';
import { useSaveFailed } from '../../app/once';
import { usePwa } from '../../app/pwa';
import { TRACKER_NAMES, chooseTracker, endTrackerName, markTrackerSwitch, trackerNameLeft, useShellTracker } from '../../app/tracker';
import { useTrackerStatuses } from '../../app/trackerStatus';
import { useUI } from '../../app/ui';
import { ringView } from '../../domain/trackerStatus';
import type { TrackerId } from '../../domain/types';
import { Avatar } from '../../ui/controls';
import { TrackerRing } from '../../ui/TrackerRing';

const ORDER: readonly TrackerId[] = ['finance', 'habits', 'health'];
/** Tâm ba vòng cách nhau 44 (20, 64, 108 trong rãnh rộng 128). */
const LEFT = ['left-[-2px]', 'left-[42px]', 'left-[86px]'];

/** Chấm bản mới có viền cùng màu khối đầu; chữ trên avatar theo màu nhấn của tracker (Thói quen, Sức khỏe không dùng vàng). */
const LOOK: Record<TrackerId, { dot: string; letter?: string }> = {
  finance: { dot: 'shadow-[0_0_0_2px_var(--color-vang)]' },
  habits: { dot: 'shadow-[0_0_0_2px_var(--color-hoang-hon-nen)]', letter: 'text-nhiet-3' },
  health: { dot: 'shadow-[0_0_0_2px_var(--color-cuc-quang-nen)]', letter: 'text-cuc-quang' },
};

/** `control`: điều khiển của màn, đứng trước nút tài khoản. */
export function TrackerHeader({ control }: { control?: ReactNode }) {
  const ui = useUI();
  const settings = useSettings();
  const pwa = usePwa();
  const current = useShellTracker();
  const statuses = useTrackerStatuses(ui.today);
  const failed = useSaveFailed();
  const [nameMs] = useState(() => trackerNameLeft(current));
  const [showName, setShowName] = useState(nameMs > 0);
  useEffect(() => {
    if (!showName) return;
    const id = window.setTimeout(() => {
      setShowName(false);
      endTrackerName(current);
    }, nameMs);
    return () => window.clearTimeout(id);
  }, [showName, nameMs, current]);

  const go = (id: TrackerId) => {
    if (id === current) return;
    markTrackerSwitch(id);
    // Tài chính nhớ tab đang xem qua lần đổi tracker: sang bằng vòng nhỏ thì vào Tổng quan, như Thói quen, Sức khỏe vào tab đầu.
    if (id === 'finance') ui.setTab('overview');
    chooseTracker(id).catch((e: unknown) => {
      markTrackerSwitch(null);
      failed(e);
    });
  };

  const name = TRACKER_NAMES[current];
  return (
    <header className="flex h-11 shrink-0 items-center" data-testid="tracker-header">
      <div role="group" aria-label={`Đổi tracker, đang chọn ${name}`} className="well relative h-10 w-32 shrink-0 rounded-[20px]">
        {ORDER.map((id, i) => {
          const open = id === current;
          const view = ringView(id, statuses[id], open);
          return (
            <button
              key={id}
              type="button"
              onClick={() => go(id)}
              aria-label={view.label}
              aria-current={open ? 'true' : undefined}
              className={`group absolute -top-0.5 ${LEFT[i]} flex h-11 w-11 items-center justify-center rounded-full outline-none ${open ? 'text-muc' : 'text-muc/70'}`}
              data-testid={`tracker-ring-${id}`}
            >
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-full transition-transform duration-75 group-active:scale-[0.94] group-focus-visible:shadow-[0_0_0_2px_#ffffff,0_0_0_4px_#17172b] ${open ? 'knob' : ''}`}
              >
                <TrackerRing id={id} view={view} />
              </span>
            </button>
          );
        })}
      </div>
      <span
        aria-hidden="true"
        className="tracker-name min-w-0 flex-1 overflow-hidden pl-2 text-[13px] leading-[18px] font-semibold whitespace-nowrap"
        data-shown={showName || undefined}
        data-testid="tracker-name"
      >
        {name}
      </span>
      <div className="flex shrink-0 items-center gap-1">
        {control}
        <button type="button" onClick={() => ui.push({ name: 'settings' })} aria-label="Tài khoản và cài đặt" className="press hit ml-1 rounded-full">
          <Avatar name={settings?.name} letterClass={LOOK[current].letter} />
          {pwa.needRefresh && <span className={`absolute -top-0.5 -right-0.5 h-[11px] w-[11px] rounded-full bg-cham-bao ${LOOK[current].dot}`} />}
        </button>
      </div>
    </header>
  );
}
