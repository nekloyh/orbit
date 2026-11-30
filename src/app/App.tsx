import { useEffect, useState } from 'react';
import { ensureSeed } from '../db/repo';
import { computeBudget, limitStatuses } from '../domain/budget';
import { monthOf } from '../domain/dates';
import { BudgetScreen } from '../features/budget/BudgetScreen';
import { OverviewScreen } from '../features/overview/OverviewScreen';
import { StatsScreen } from '../features/stats/StatsScreen';
import { TransactionsScreen } from '../features/transactions/TransactionsScreen';
import { Icon, type IconName } from '../ui/Icon';
import { allowBrowserTrial, browserTrialAllowed, isIOS, isStandalone } from './env';
import { useMonthTxs, usePlan, useSettings } from './hooks';
import { useAppLifecycle } from './lifecycle';
import { InstallGuide, Onboarding } from './Onboarding';
import { Overlays } from './Overlays';
import { PwaProvider } from './pwa';
import { type Tab, UIProvider, useUI } from './ui';

export function App() {
  // N-05: trên iPhone, tab Safari chỉ hiện hướng dẫn cài (kho dữ liệu của tab và của app đã cài tách biệt).
  const [gate, setGate] = useState<'install' | 'app'>(() =>
    isStandalone() || (!isIOS() && browserTrialAllowed()) ? 'app' : 'install',
  );
  if (gate === 'install') {
    return (
      <InstallGuide
        ios={isIOS()}
        onTrial={() => {
          allowBrowserTrial();
          setGate('app');
        }}
      />
    );
  }
  return (
    <PwaProvider>
      <UIProvider>
        <Shell />
      </UIProvider>
    </PwaProvider>
  );
}

function Shell() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ensureSeed().then(
      () => setReady(true),
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    );
  }, []);
  const settings = useSettings();

  if (error) {
    return (
      <div className="pt-safe flex h-full flex-col justify-center gap-2 px-4">
        <h1 className="ten-man m-0">Không mở được kho dữ liệu</h1>
        <p className="chu m-0 text-chu-phu">Trình duyệt chặn lưu trữ (chế độ riêng tư?) hoặc bộ nhớ đầy.</p>
        <p className="chu-thich m-0 break-all text-chu-phu">{error}</p>
      </div>
    );
  }
  if (!ready || !settings) return <div className="h-full" aria-busy="true" />;
  if (!settings.onboardingDone) {
    return (
      <>
        <Onboarding />
        <Overlays />
      </>
    );
  }
  return <Main />;
}

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'overview', label: 'Tổng quan', icon: 'calendar' },
  { id: 'transactions', label: 'Giao dịch', icon: 'list' },
  { id: 'stats', label: 'Thống kê', icon: 'chart' },
  { id: 'budget', label: 'Ngân sách', icon: 'budget' },
];

/** Màu thanh trạng thái iOS theo màn: Vàng khi khối trên cùng là khối Vàng, trắng ở chỗ khác. */
function useThemeColor(color: string) {
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
  }, [color]);
}

/** Chấm báo ở tab Ngân sách: có mục "Lưu ý", hoặc tháng này có danh mục vượt hạn mức / vượt kế hoạch. */
function useBudgetAlert(): boolean {
  const { today, card } = useUI();
  const month = monthOf(today);
  const plan = usePlan(month);
  const txs = useMonthTxs(month);
  if (card) return true;
  if (!plan || !txs) return false;
  return computeBudget(plan, txs, today).overspent || limitStatuses(plan, txs).some((l) => l.ratio > 1);
}

function Main() {
  useAppLifecycle();
  const ui = useUI();
  const { tab, setTab } = ui;
  const alert = useBudgetAlert();
  const yellowTop = ui.add !== null || (tab === 'overview' && ui.pages.length === 0);
  useThemeColor(yellowTop ? '#ffd23f' : '#ffffff');

  return (
    <div className="flex h-full flex-col">
      <div className="relative min-h-0 flex-1">
        <div className={tab === 'overview' ? 'h-full' : 'hidden'}>
          <OverviewScreen />
        </div>
        <div className={tab === 'transactions' ? 'h-full' : 'hidden'}>
          <TransactionsScreen />
        </div>
        <div className={tab === 'stats' ? 'h-full' : 'hidden'}>
          <StatsScreen />
        </div>
        <div className={tab === 'budget' ? 'h-full' : 'hidden'}>
          <BudgetScreen />
        </div>
      </div>
      <nav className="pb-safe shrink-0 bg-muc px-3 pt-[5px]" aria-label="Điều hướng chính">
        <div className="mx-auto flex h-[53px] max-w-lg items-center">
          {TABS.slice(0, 2).map((t) => (
            <TabButton key={t.id} t={t} active={tab === t.id} onClick={() => setTab(t.id)} />
          ))}
          <button
            type="button"
            aria-label="Thêm giao dịch"
            onClick={() => ui.openAdd()}
            className="press mx-1.5 flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-vang text-muc"
            data-testid="fab-add"
          >
            <Icon name="plus" size={26} stroke={2.5} />
          </button>
          {TABS.slice(2).map((t) => (
            <TabButton key={t.id} t={t} active={tab === t.id} onClick={() => setTab(t.id)} dot={t.id === 'budget' && alert} />
          ))}
        </div>
      </nav>
      <Overlays />
    </div>
  );
}

function TabButton({ t, active, onClick, dot }: { t: (typeof TABS)[number]; active: boolean; onClick: () => void; dot?: boolean }) {
  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      aria-label={dot ? `${t.label}, có điều cần lưu ý` : t.label}
      onClick={onClick}
      className={`no-select flex h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-[3px] text-[11px] ${active ? 'font-bold text-vang' : 'font-medium text-tab-nghi'}`}
    >
      <span className="relative flex">
        <Icon name={t.icon} size={22} stroke={active ? 2.3 : 1.8} />
        {dot && <span className="absolute -top-0.5 -right-[5px] h-[9px] w-[9px] rounded-full bg-cham-bao shadow-[0_0_0_2px_#17172b]" data-testid="budget-dot" />}
      </span>
      <span aria-hidden="true">{t.label}</span>
    </button>
  );
}
