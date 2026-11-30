import { useEffect, useState } from 'react';
import { EntryScreen } from '../features/entry/EntryScreen';
import { LedgerScreen } from '../features/ledger/LedgerScreen';
import { OverviewScreen } from '../features/overview/OverviewScreen';
import { ensureSeed } from '../db/repo';
import { Icon, type IconName } from '../ui/Icon';
import { allowBrowserTrial, browserTrialAllowed, isIOS, isStandalone } from './env';
import { useSettings } from './hooks';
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
      <div className="pt-safe flex h-full flex-col items-center justify-center px-8 text-center">
        <h1 className="text-[20px] font-bold">Không mở được kho dữ liệu</h1>
        <p className="mt-2 text-[15px] text-muted">Trình duyệt chặn lưu trữ (chế độ riêng tư?) hoặc bộ nhớ đầy.</p>
        <p className="mt-2 text-[12px] break-all text-muted">{error}</p>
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
  { id: 'entry', label: 'Nhập', icon: 'pen' },
  { id: 'overview', label: 'Tổng quan', icon: 'chart' },
  { id: 'ledger', label: 'Sổ', icon: 'list' },
];

function Main() {
  useAppLifecycle();
  const { tab, setTab } = useUI();
  return (
    <div className="flex h-full flex-col">
      <div className="relative min-h-0 flex-1">
        <div className={tab === 'entry' ? 'h-full' : 'hidden'}>
          <EntryScreen />
        </div>
        <div className={tab === 'overview' ? 'h-full' : 'hidden'}>
          <OverviewScreen />
        </div>
        <div className={tab === 'ledger' ? 'h-full' : 'hidden'}>
          <LedgerScreen />
        </div>
      </div>
      <nav className="pb-safe border-t border-line bg-surface" aria-label="Điều hướng chính">
        <div className="mx-auto grid max-w-lg grid-cols-3">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={tab === t.id ? 'page' : undefined}
              onClick={() => setTab(t.id)}
              className={`no-select flex h-[52px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${tab === t.id ? 'text-primary' : 'text-muted'}`}
            >
              <Icon name={t.icon} size={22} />
              {t.label}
            </button>
          ))}
        </div>
      </nav>
      <Overlays />
    </div>
  );
}
