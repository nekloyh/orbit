/** Hàng trên cùng của khối Vàng: tên tracker (chạm để đổi tracker) và avatar (mở Cài đặt, có chấm khi có bản cập nhật). */
import { useSettings } from '../../app/hooks';
import { usePwa } from '../../app/pwa';
import { useUI } from '../../app/ui';
import { Avatar, DropButton } from '../../ui/controls';

export function TrackerHeader({ name }: { name: string }) {
  const ui = useUI();
  const settings = useSettings();
  const pwa = usePwa();
  return (
    <header className="flex h-11 items-center justify-between">
      <DropButton label={`Đổi tracker, đang chọn ${name}`} onClick={() => ui.openSheet({ name: 'tracker' })}>
        {name}
      </DropButton>
      <button type="button" onClick={() => ui.push({ name: 'settings' })} aria-label="Tài khoản và cài đặt" className="press relative">
        <Avatar name={settings?.name} />
        {pwa.needRefresh && <span className="absolute -top-0.5 -right-0.5 h-[11px] w-[11px] rounded-full bg-cham-bao shadow-[0_0_0_2px_var(--color-vang)]" />}
      </button>
    </header>
  );
}
