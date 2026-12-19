import { Suspense, lazy, useEffect, useState, useSyncExternalStore } from 'react';
import { ensureSeed } from '../db/repo';
import { db } from '../db/schema';
import { Button } from '../ui/controls';
import { computeBudget, limitStatuses } from '../domain/budget';
import { monthOf } from '../domain/dates';
import { OverviewScreen } from '../features/overview/OverviewScreen';
import { BottomNav, type NavTab } from '../ui/BottomNav';
import { ChunkBoundary } from '../ui/ChunkBoundary';
import { backgroundRef } from '../ui/inert';
import { allowBrowserTrial, browserTrialAllowed, isIOS, isStandalone } from './env';
import { GROUND, SURFACE_TOP } from '../ui/theme';
import { useMonthTxs, usePlan, useSettings, useThemeColor, useWallets } from './hooks';
import { useBackClose } from './backStack';
import { ShellTracker, TRACKER_NAMES, activeTrackerOf, chooseTracker, promoteLegacyHealthFlag, useLegacyHealthFlag } from './tracker';
import { useStatusRefresh, useTrackerStatusWriter } from './trackerStatus';
import { financeStatus } from '../domain/trackerStatus';
import { useAppLifecycle } from './lifecycle';
import { Overlays } from './Overlays';
import { PwaProvider, usePwa } from './pwa';
import { type Tab, UIProvider, useUI } from './ui';
import type { TrackerId } from '../domain/types';

export function App() {
  // N-05: trên iPhone, tab Safari chỉ hiện hướng dẫn cài (kho dữ liệu của tab và của app đã cài tách biệt).
  const [gate, setGate] = useState<'install' | 'app'>(() =>
    isStandalone() || (!isIOS() && browserTrialAllowed()) ? 'app' : 'install',
  );
  if (gate === 'install') {
    return (
      <ChunkBoundary onClose={() => location.reload()}>
        <Suspense fallback={<div className="h-full bg-giay" aria-busy="true" />}>
          <InstallGuide
            ios={isIOS()}
            onTrial={() => {
              allowBrowserTrial();
              setGate('app');
            }}
          />
        </Suspense>
      </ChunkBoundary>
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

/** Mở kho dữ liệu. Màn "tải lại" không đọc gì từ kho: kho đã đóng thì truy vấn sống ném lỗi ngay trong lúc vẽ. */
function Shell() {
  const access = useSyncExternalStore(db.onAccessChange, () => db.access);
  const { reloadReady } = usePwa();
  const { showToast } = useUI();
  // Bản mới nắm quyền vì cửa sổ khác bấm Cập nhật: cửa sổ này không tự tải lại để giữ việc đang làm dở.
  useEffect(() => {
    if (reloadReady) showToast({ text: 'Đã có bản mới, tải lại khi xong việc.' });
  }, [reloadReady, showToast]);
  // Cửa sổ khác mở bản mới hơn: kho ở đây đã đóng (src/db/schema.ts), mọi lần ghi đều hỏng nên chỉ còn tải lại.
  if (access === 'stale') {
    return (
      <div className="pt-safe flex h-full flex-col justify-center gap-2 bg-giay px-4" role="alert" data-testid="db-stale">
        <h1 className="ten-man m-0">Orbit vừa cập nhật ở cửa sổ khác</h1>
        <p className="chu m-0 text-chu-phu">Tải lại để dùng tiếp. Dữ liệu đã lưu không mất.</p>
        <Button className="mt-2 self-start" onClick={() => location.reload()}>
          Tải lại
        </Button>
      </div>
    );
  }
  return <OpenedShell blocked={access === 'blocked'} />;
}

function OpenedShell({ blocked }: { blocked: boolean }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ensureSeed()
      // M-32: cờ Sức khỏe cũ vào cài đặt trước khi vẽ (không ném), để không thoáng hiện tracker khác.
      .then(() => promoteLegacyHealthFlag())
      .then(
        () => {
          setReady(true);
          migrateHealthWhenIdle();
        },
        (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
      );
  }, []);
  const settings = useSettings();
  const legacyHealth = useLegacyHealthFlag();

  // Cửa sổ khác (thẻ đang ngủ) giữ bản cũ và chưa nhường: bước nâng cấp chờ, tự mở tiếp khi cửa sổ đó đóng.
  if (!ready && blocked) {
    return (
      <div className="pt-safe flex h-full flex-col justify-center gap-2 bg-giay px-4" role="alert" data-testid="db-blocked">
        <h1 className="ten-man m-0">Đang có cửa sổ Orbit khác mở</h1>
        <p className="chu m-0 text-chu-phu">Đóng cửa sổ đó (thẻ trình duyệt hoặc app đã cài) rồi mở lại.</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="pt-safe flex h-full flex-col justify-center gap-2 bg-giay px-4">
        <h1 className="ten-man m-0">Không mở được kho dữ liệu</h1>
        <p className="chu m-0 text-chu-phu">Trình duyệt chặn lưu trữ (chế độ riêng tư?) hoặc bộ nhớ đầy.</p>
        <p className="chu-thich m-0 break-all text-chu-phu">{error}</p>
      </div>
    );
  }
  if (!ready || !settings) return <div className="h-full bg-vang" aria-busy="true" />;
  if (!settings.onboardingDone) {
    return (
      <>
        <div className="contents" ref={backgroundRef}>
          <ChunkBoundary onClose={() => location.reload()}>
            <Suspense fallback={<div className="h-full bg-vang" aria-busy="true" />}>
              <Onboarding />
            </Suspense>
          </ChunkBoundary>
        </div>
        <Overlays />
      </>
    );
  }
  return <Main tracker={activeTrackerOf(settings, legacyHealth)} />;
}

/**
 * M-32: chép dữ liệu Sức khỏe cũ từ localStorage sang IndexedDB lúc rảnh, kể cả khi đang ở tracker khác, để bản sao lưu có
 * Sức khỏe. Gói chép tải sau; máy đã chép rồi thì chỉ đọc một dòng dấu. Hỏng thì thôi: lần mở này Sức khỏe báo chưa chuyển
 * được, lần mở sau thử lại. Chép xong và đã sao lưu sau lúc chép thì xóa các khóa cũ (D-134).
 */
function migrateHealthWhenIdle(): void {
  const run = () =>
    void import('../db/healthLegacy')
      .then(async (m) => {
        await m.ensureHealthMigrated();
        await m.cleanupHealthKeys();
      })
      .catch((e: unknown) => console.error('Orbit: chưa chuyển được dữ liệu Sức khỏe', e));
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 5000 });
  else setTimeout(run, 2000);
}

const TABS: NavTab<Tab>[] = [
  { id: 'overview', label: 'Tổng quan', icon: 'calendar' },
  { id: 'transactions', label: 'Giao dịch', icon: 'ledger' },
  { id: 'stats', label: 'Thống kê', icon: 'stats' },
  { id: 'budget', label: 'Ngân sách', icon: 'wallet' },
];

/** Tracker Thói quen tải sau (gói riêng), chỉ khi đang dùng. */
// Chào mừng và hướng dẫn cài chỉ dùng lần đầu: tải riêng để gói chính còn chỗ (D-59), vẫn nằm trong bộ nhớ offline.
const Onboarding = lazy(() => import('./Onboarding').then((m) => ({ default: m.Onboarding })));
const InstallGuide = lazy(() => import('./Onboarding').then((m) => ({ default: m.InstallGuide })));
// Tab Giao dịch và Thống kê tải riêng (D-76): gói chính chạm trần B-05 khi thêm dự báo. Từ v0.14 (D-98) tab chỉ dựng khi mở
// lần đầu; hai gói vẫn nằm trong bộ nhớ offline của service worker nên mở được khi mất mạng.
const TransactionsScreen = lazy(() => import('../features/transactions/TransactionsScreen').then((m) => ({ default: m.TransactionsScreen })));
const StatsScreen = lazy(() => import('../features/stats/StatsScreen').then((m) => ({ default: m.StatsScreen })));
// v0.16.3: tab Ngân sách cũng tải riêng và chỉ dựng khi mở lần đầu, như Giao dịch và Thống kê: gói chính lại chạm trần B-05
// sau đợt làm vững, và dựng sẵn lúc khởi động là đọc kế hoạch, ví, quỹ, vay nợ cho tab chưa xem. Chấm báo trên tab tính riêng
// ở useBudgetAlert nên vẫn hiện khi tab chưa dựng.
const BudgetScreen = lazy(() => import('../features/budget/BudgetScreen').then((m) => ({ default: m.BudgetScreen })));
const HabitShell = lazy(() => import('../features/habits/HabitShell').then((m) => ({ default: m.HabitShell })));
// Sức khỏe (D-120): gói riêng như Thói quen. Không nhập tĩnh bất cứ thứ gì của src/features/health từ vỏ app (trần 160 kB).
const HealthShell = lazy(() => import('../features/health/HealthShell').then((m) => ({ default: m.HealthShell })));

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

/**
 * Dòng trạng thái cho ba vòng nhỏ ở hàng đầu (D-129), luôn chạy, ở cả khi đang mở Thói quen hay Sức khỏe. Tài chính: tính lại
 * mỗi khi kế hoạch, giao dịch đổi, nên vòng Tài chính đúng ngay từ lần mở app vào thẳng tracker khác. Thói quen, Sức khỏe: dòng
 * của hôm nay còn thiếu thì tính lúc rảnh (useStatusRefresh); tracker đang mở tự ghi dòng của nó. Thành phần riêng, không vẽ gì:
 * giao dịch đổi thì chỉ nó vẽ lại.
 */
function StatusLines() {
  const { today } = useUI();
  const month = monthOf(today);
  const plan = usePlan(month);
  const txs = useMonthTxs(month);
  useTrackerStatusWriter('finance', plan === undefined || txs === undefined ? null : financeStatus(plan, txs, today));
  useStatusRefresh(today);
  return null;
}

/** Dùng tracker từ cài đặt Shell đã đọc xong, để lần mở app không vẽ Tài chính trước rồi mới sang Thói quen. */
function Main({ tracker }: { tracker: TrackerId }) {
  useAppLifecycle(tracker);
  useWallets(); // cập nhật bảng tên ví dùng chung cho cả app (D-59)
  // D-129: đổi tracker (vòng nhỏ hay bảng Chọn tracker) thì trình đọc màn hình nói tracker mới; tên hiện trên màn chỉ là chữ thoáng qua.
  const [shown, setShown] = useState(tracker);
  const [said, setSaid] = useState('');
  if (shown !== tracker) {
    setShown(tracker);
    setSaid(`Đã chuyển sang ${TRACKER_NAMES[tracker]}`);
  }
  return (
    // relative: thanh tab nổi, mép cuộn mờ và tên khi giữ ngón tay đặt tuyệt đối theo khung này (D-63).
    <div className="relative flex h-full flex-col bg-nen">
      <StatusLines />
      <div className="sr-only" aria-live="polite" data-testid="tracker-announce">
        {said}
      </div>
      {/* Nền (tab và thanh tab) trơ khi có trang chồng, màn Ghi hay bảng trượt (src/ui/inert.ts). `contents`: không thêm hộp nào vào bố cục. */}
      <div className="contents" ref={backgroundRef} data-testid="app-background">
        <ShellTracker.Provider value={tracker}>
          {tracker === 'finance' ? (
            <FinanceShell />
          ) : (
            // Gói tracker tải lỗi (mất mạng lần đầu) thì đóng bảng báo lỗi là về Tài chính, không kẹt ở màn trống.
            <ChunkBoundary key={tracker} onClose={() => void chooseTracker('finance')}>
              <Suspense fallback={<div className="min-h-0 flex-1" aria-busy="true" />}>{tracker === 'habits' ? <HabitShell /> : <HealthShell />}</Suspense>
            </ChunkBoundary>
          )}
        </ShellTracker.Provider>
      </div>
      <Overlays />
    </div>
  );
}

/** Tracker Tài chính: 4 tab Tổng quan, Giao dịch, Thống kê, Ngân sách; nút + ở giữa thêm giao dịch. */
function FinanceShell() {
  const ui = useUI();
  const { tab, setTab } = ui;
  const alert = useBudgetAlert();
  // Giao dịch, Thống kê (v0.14, D-84) và Ngân sách (v0.16.3) chỉ dựng khi mở lần đầu: dựng sẵn lúc khởi động là đọc cả lịch sử cho tab chưa xem.
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set([tab]));
  if (!seen.has(tab)) setSeen(new Set([...seen, tab]));
  const [staleLedgerSeq] = useState(() => ui.ledger?.seq ?? 0);
  // D-63: tab nào cũng mở đầu bằng dải Trăng; chỉ trang chồng (Nền đất, D-133) mới đổi thanh trạng thái sang Nền đất.
  const yellowTop = ui.round !== null || ui.add !== null || ui.pages.length === 0;
  useThemeColor(yellowTop ? SURFACE_TOP : GROUND);
  const tabs = TABS.map((t) => (t.id === 'budget' && alert ? { ...t, dot: 'có điều cần lưu ý' } : t));
  // D-75: Quay lại của Android ở tab khác thì về Tổng quan; ở Tổng quan mới thoát app.
  useBackClose(() => setTab('overview'), tab !== 'overview');

  return (
    <>
      <div className="relative min-h-0 flex-1">
        <div className={tab === 'overview' ? 'h-full' : 'hidden'}>
          <OverviewScreen />
        </div>
        <div className={tab === 'transactions' ? 'h-full' : 'hidden'}>
          <ChunkBoundary onClose={() => setTab('overview')}>
            <Suspense fallback={<div className="h-full" aria-busy="true" />}>
              {seen.has('transactions') && <TransactionsScreen staleLedgerSeq={staleLedgerSeq} />}
            </Suspense>
          </ChunkBoundary>
        </div>
        <div className={tab === 'stats' ? 'h-full' : 'hidden'}>
          <ChunkBoundary onClose={() => setTab('overview')}>
            <Suspense fallback={<div className="h-full" aria-busy="true" />}>
              {seen.has('stats') && <StatsScreen />}
            </Suspense>
          </ChunkBoundary>
        </div>
        <div className={tab === 'budget' ? 'h-full' : 'hidden'}>
          <ChunkBoundary onClose={() => setTab('overview')}>
            <Suspense fallback={<div className="h-full" aria-busy="true" />}>
              {seen.has('budget') && <BudgetScreen />}
            </Suspense>
          </ChunkBoundary>
        </div>
      </div>
      <BottomNav tabs={tabs} active={tab} onTab={setTab} fab={{ label: 'Thêm giao dịch', onClick: () => ui.openAdd(), testId: 'fab-add' }} />
    </>
  );
}
