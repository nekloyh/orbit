/** Hàng trên cùng của khối Vàng: tên tracker (chạm để đổi tracker) và avatar (mở Cài đặt, có chấm khi có bản cập nhật). */
import { useSettings } from '../../app/hooks';
import { usePwa } from '../../app/pwa';
import { useUI } from '../../app/ui';
import { Avatar, DropButton } from '../../ui/controls';

/** `tone`: màu khối đầu màn mà hàng này nằm trên (chấm báo bản mới có viền cùng màu nền; Sức khỏe không dùng vàng, D-120). */
export function TrackerHeader({ name, tone = 'trang' }: { name: string; tone?: 'trang' | 'cuc-quang' }) {
  const ui = useUI();
  const settings = useSettings();
  const pwa = usePwa();
  return (
    <header className="flex h-11 items-center justify-between">
      <DropButton label={`Đổi tracker, đang chọn ${name}`} onClick={() => ui.openSheet({ name: 'tracker' })}>
        {name}
      </DropButton>
      <button type="button" onClick={() => ui.push({ name: 'settings' })} aria-label="Tài khoản và cài đặt" className="press hit">
        <Avatar name={settings?.name} letterClass={tone === 'trang' ? undefined : 'text-cuc-quang'} />
        {pwa.needRefresh && (
          <span
            className={`absolute -top-0.5 -right-0.5 h-[11px] w-[11px] rounded-full bg-cham-bao ${tone === 'trang' ? 'shadow-[0_0_0_2px_var(--color-vang)]' : 'shadow-[0_0_0_2px_var(--color-cuc-quang-nen)]'}`}
          />
        )}
      </button>
    </header>
  );
}
