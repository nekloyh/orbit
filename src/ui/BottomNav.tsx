/**
 * Thanh tab v0.8 (D-69, nối tiếp D-63): một thẻ trắng nổi, cao 56, bo 28, cách mép màn 16 và cách đáy 22.
 * Năm ô chỉ có icon: hai tab, nút Ghi (ô Nắng phẳng 48×40) ở giữa, hai tab. Tab đang chọn nằm trong một rãnh lõm tròn 42,
 * icon nét màu Đêm (lõm là "đang ở đây", nổi là "bấm được").
 * Tên của mỗi ô đọc được bằng VoiceOver; giữ ngón tay 0,5 giây thì hiện tên to phía trên thanh, thả ra không chuyển tab.
 * Nội dung tan dần ở 128 pt cuối màn trước khi chạm thanh (EdgeFade). Dùng cho mọi tracker; tracker có `fab.toneClass` (Sức khỏe)
 * thay mép mờ bằng một dải nền đặc sau thanh.
 */
import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { TabIcon, type TabIconName } from './TabIcon';

export interface NavTab<T extends string> {
  id: T;
  label: string;
  icon: TabIconName;
  /** Chấm báo đỏ trên biểu tượng, kèm câu đọc cho VoiceOver. */
  dot?: string;
}

/** Thời gian giữ để hiện tên ô (giống chế độ chữ lớn của iOS). */
export const HOLD_MS = 500;

type Held = { label: string; icon: TabIconName | 'plus' };

/**
 * Giữ để xem tên: sau HOLD_MS hiện tên, và lần chạm đó không còn là một cú bấm.
 * Bấm bằng bàn phím (detail = 0) luôn là bấm.
 */
function useHold() {
  const [held, setHeld] = useState<Held | null>(null);
  const timer = useRef<number | null>(null);
  const shown = useRef(false);
  const stop = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  const bind = (item: Held, onPress: () => void) => ({
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      stop();
      shown.current = false;
      timer.current = window.setTimeout(() => {
        timer.current = null;
        shown.current = true;
        setHeld(item);
      }, HOLD_MS);
    },
    onPointerUp: () => {
      stop();
      setHeld(null);
    },
    onPointerLeave: () => {
      stop();
      setHeld(null);
    },
    onPointerCancel: () => {
      stop();
      shown.current = false;
      setHeld(null);
    },
    onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
    onClick: (e: { detail: number }) => {
      if (shown.current && e.detail !== 0) {
        shown.current = false;
        return;
      }
      onPress();
    },
  });
  return { held, bind };
}

/**
 * Màu ô nút + mặc định: Nắng (Tài chính, Thói quen). Tracker khác truyền `fab.toneClass` (Sức khỏe: Cực quang, D-120, ở
 * src/features/health/tone.ts). Chuỗi lớp của Nắng giữ nguyên từng ký tự để ảnh chụp các màn Tài chính không đổi điểm ảnh nào.
 */
const FAB_NANG = 'bg-vang-dam shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_4px_8px_-4px_rgba(168,116,0,0.6)]';

export function BottomNav<T extends string>({
  tabs,
  active,
  onTab,
  fab,
}: {
  tabs: NavTab<T>[];
  active: T;
  onTab: (id: T) => void;
  fab: { label: string; onClick: () => void; testId?: string; toneClass?: string };
}) {
  const { held, bind } = useHold();
  const half = Math.ceil(tabs.length / 2);
  const cell = (t: NavTab<T>) => <TabButton key={t.id} t={t} active={active === t.id} hold={bind({ label: t.label, icon: t.icon }, () => onTab(t.id))} />;
  return (
    <>
      {fab.toneClass === undefined ? (
        <div aria-hidden="true" className="edge-fade pointer-events-none absolute inset-x-0 bottom-0 z-[19]" data-testid="edge-fade" />
      ) : (
        // Tracker có màu riêng (Sức khỏe, v0.17.2): dải nền đất đặc từ đáy màn tới mép trên thanh tab, tan dần 24 pt phía trên,
        // để dòng danh sách không lộ ra quanh và dưới thanh. Tài chính, Thói quen giữ mép mờ cũ, không đổi điểm ảnh nào.
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-[19] h-[calc(var(--nav-bottom)+80px)] bg-[linear-gradient(to_top,var(--color-nen)_calc(100%-24px),rgb(236_234_228/0))]"
          data-testid="nav-band"
        />
      )}
      <nav className="pointer-events-none absolute inset-x-0 bottom-nav z-20 px-4" aria-label="Điều hướng chính">
        <div className="tab-bar pointer-events-auto mx-auto grid h-14 max-w-lg grid-cols-5 rounded-[28px]" data-testid="tab-bar">
          {tabs.slice(0, half).map(cell)}
          <button
            type="button"
            aria-label={fab.label}
            className="no-select group flex h-14 items-center justify-center rounded-[28px] outline-none focus-visible:shadow-[inset_0_0_0_2px_#17172b]"
            data-testid={fab.testId}
            {...bind({ label: fab.label, icon: 'plus' }, fab.onClick)}
          >
            <span className={`flex h-10 w-12 items-center justify-center rounded-[14px] text-muc transition-transform duration-75 group-active:scale-95 ${fab.toneClass ?? FAB_NANG}`}>
              <Icon name="plus" size={24} stroke={2.4} />
            </span>
          </button>
          {tabs.slice(half).map(cell)}
        </div>
      </nav>
      {held && (
        <div
          aria-hidden="true"
          className="nav-hud anim-fade-in pointer-events-none absolute left-1/2 z-[21] flex min-w-32 -translate-x-1/2 flex-col items-center gap-2 rounded-[22px] bg-muc/[0.86] px-4 pt-5 pb-4 text-vang"
          // Trên cả thông báo (đáy 66 + cao 48 trên thanh), để thông báo đang hiện không che tên.
          style={{ bottom: 'calc(var(--nav-bottom) + 122px)' }}
          data-testid="nav-hud"
        >
          {held.icon === 'plus' ? <Icon name="plus" size={44} stroke={1.75} /> : <TabIcon name={held.icon} on size={44} cut="var(--color-muc)" />}
          <span className="text-[15px] leading-5 font-semibold whitespace-nowrap">{held.label}</span>
        </div>
      )}
    </>
  );
}

function TabButton<T extends string>({ t, active, hold }: { t: NavTab<T>; active: boolean; hold: ReturnType<ReturnType<typeof useHold>['bind']> }) {
  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      aria-label={t.dot ? `${t.label}, ${t.dot}` : t.label}
      className={`no-select flex h-14 min-w-0 items-center justify-center rounded-[28px] outline-none transition-transform duration-75 focus-visible:shadow-[inset_0_0_0_2px_#17172b] active:scale-95 ${active ? 'text-muc' : 'text-chu-phu'}`}
      {...hold}
    >
      <span className={`relative flex h-[42px] w-[42px] items-center justify-center rounded-full ${active ? 'well' : ''}`} data-active={active || undefined}>
        <TabIcon name={t.icon} on={false} size={24} />
        {t.dot && <span className="absolute top-1 right-1 h-[9px] w-[9px] rounded-full bg-cham-bao shadow-[0_0_0_2px_#ffffff]" data-testid={`${t.id}-dot`} />}
      </span>
    </button>
  );
}

/** Khoảng đệm cuối vùng cuộn của một tab: dòng cuối dừng trên thanh tab nổi 24 pt. */
export function NavSpacer() {
  return <div aria-hidden="true" className="h-nav shrink-0" data-testid="nav-spacer" />;
}
