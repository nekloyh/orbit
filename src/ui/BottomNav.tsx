/** Thanh điều hướng dưới (thiết kế "Main"): nền Mực, 4 tab, nút + Vàng 52pt ở giữa. Dùng cho mọi tracker. */
import { Icon, type IconName } from './Icon';

export interface NavTab<T extends string> {
  id: T;
  label: string;
  icon: IconName;
  /** Chấm báo đỏ trên biểu tượng, kèm câu đọc cho VoiceOver. */
  dot?: string;
}

export function BottomNav<T extends string>({
  tabs,
  active,
  onTab,
  fab,
}: {
  tabs: NavTab<T>[];
  active: T;
  onTab: (id: T) => void;
  fab: { label: string; onClick: () => void; testId?: string };
}) {
  const half = Math.ceil(tabs.length / 2);
  return (
    <nav className="pb-home shrink-0 bg-muc px-3 pt-[5px]" aria-label="Điều hướng chính">
      <div className="mx-auto flex h-[53px] max-w-lg items-center">
        {tabs.slice(0, half).map((t) => (
          <TabButton key={t.id} t={t} active={active === t.id} onClick={() => onTab(t.id)} />
        ))}
        <button
          type="button"
          aria-label={fab.label}
          onClick={fab.onClick}
          className="press mx-1.5 flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-vang text-muc"
          data-testid={fab.testId}
        >
          <Icon name="plus" size={26} stroke={2.5} />
        </button>
        {tabs.slice(half).map((t) => (
          <TabButton key={t.id} t={t} active={active === t.id} onClick={() => onTab(t.id)} />
        ))}
      </div>
    </nav>
  );
}

function TabButton<T extends string>({ t, active, onClick }: { t: NavTab<T>; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      aria-label={t.dot ? `${t.label}, ${t.dot}` : t.label}
      onClick={onClick}
      className={`no-select flex h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-[3px] text-[11px] ${active ? 'font-bold text-vang' : 'font-medium text-tab-nghi'}`}
    >
      <span className="relative flex">
        <Icon name={t.icon} size={22} stroke={active ? 2.3 : 1.8} />
        {t.dot && <span className="absolute -top-0.5 -right-[5px] h-[9px] w-[9px] rounded-full bg-cham-bao shadow-[0_0_0_2px_#17172b]" data-testid={`${t.id}-dot`} />}
      </span>
      <span aria-hidden="true">{t.label}</span>
    </button>
  );
}
