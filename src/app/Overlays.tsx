/**
 * Màn Thêm giao dịch, trang chồng lên tab, bảng trượt và thanh thông báo.
 * B-05: trang ít dùng (cài đặt, sao lưu kèm Zod, kế hoạch, tổng kết, vay nợ, quỹ, ví) tách thành gói riêng.
 * Mọi gói đều nằm trong bộ nhớ offline của service worker.
 */
import { type ComponentType, Suspense, lazy, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AddScreen } from '../features/add/AddScreen';
import { MonthSheet } from '../features/common/MonthSheet';
import { EditTxSheet } from '../features/ledger/EditTxSheet';
import { PayBillSheet } from '../features/overview/PayBillSheet';
import { ReceiveIncomeSheet } from '../features/overview/ReceiveIncomeSheet';
import { dismissInsight } from '../db/repo';
import { ChunkBoundary } from '../ui/ChunkBoundary';
import { useInsightActions } from './actions';
import { type PageRoute, type SheetRoute, useUI } from './ui';

const LOADERS = {
  settings: () => import('../features/settings/SettingsPage'),
  backup: () => import('../features/settings/BackupPage'),
  diagnostics: () => import('../features/settings/DiagnosticsPage'),
  manage: () => import('../features/settings/ManagePages'),
  plan: () => import('../features/overview/PlanPage'),
  reports: () => import('../features/overview/ReportPages'),
  debts: () => import('../features/debts/DebtPages'),
  goal: () => import('../features/goals/GoalPage'),
  wallets: () => import('../features/budget/WalletsPage'),
  ai: () => import('../features/settings/AiPage'),
  habits: () => import('../features/habits/HabitSheet'),
  ask: () => import('../features/ask/AskPage'),
  split: () => import('../features/split/SplitPage'),
  // Bảng ít dùng tải sau để gói chính còn chỗ (B-05, D-55).
  newGoal: () => import('../features/goals/NewGoalSheet'),
  newDebt: () => import('../features/debts/NewDebtSheet'),
  profile: () => import('../features/settings/ProfileSheets'),
  // Bảng Chia của màn Thêm (G-10), tải sẵn như phần AI.
  splitSheet: () => import('../features/split/SplitSheet'),
  // Không phải trang: phần AI của màn Thêm, tải sẵn để AI đoán danh mục không phải chờ tải gói.
  aiCore: () => Promise.all([import('../ai/client'), import('../ai/features'), import('../features/add/SentenceSheet')]),
};

/** React.lazy cho một export có tên trong module. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function named<M extends Record<string, any>, K extends keyof M>(load: () => Promise<M>, key: K): M[K] {
  return lazy(() => load().then((m) => ({ default: m[key] as ComponentType<unknown> }))) as unknown as M[K];
}

const SettingsPage = named(LOADERS.settings, 'SettingsPage');
const BackupPage = named(LOADERS.backup, 'BackupPage');
const DiagnosticsPage = named(LOADERS.diagnostics, 'DiagnosticsPage');
const CategoriesPage = named(LOADERS.manage, 'CategoriesPage');
const CategoryEditSheet = named(LOADERS.manage, 'CategoryEditSheet');
const QuickAddEditSheet = named(LOADERS.manage, 'QuickAddEditSheet');
const QuickAddsPage = named(LOADERS.manage, 'QuickAddsPage');
const RecurringEditSheet = named(LOADERS.manage, 'RecurringEditSheet');
const RecurringsPage = named(LOADERS.manage, 'RecurringsPage');
const RulesPage = named(LOADERS.manage, 'RulesPage');
const PlanPage = named(LOADERS.plan, 'PlanPage');
const SummaryPage = named(LOADERS.reports, 'SummaryPage');
const ReviewPage = named(LOADERS.reports, 'ReviewPage');
const DebtsPage = named(LOADERS.debts, 'DebtsPage');
const DebtPage = named(LOADERS.debts, 'DebtPage');
const GoalPage = named(LOADERS.goal, 'GoalPage');
const WalletsPage = named(LOADERS.wallets, 'WalletsPage');
const AiPage = named(LOADERS.ai, 'AiPage');
const HabitSheet = named(LOADERS.habits, 'HabitSheet');
const AskPage = named(LOADERS.ask, 'AskPage');
const SplitPage = named(LOADERS.split, 'SplitPage');
const NewGoalSheet = named(LOADERS.newGoal, 'NewGoalSheet');
const NewDebtSheet = named(LOADERS.newDebt, 'NewDebtSheet');
const ProfileSheet = named(LOADERS.profile, 'ProfileSheet');
const TrackerSheet = named(LOADERS.profile, 'TrackerSheet');

/**
 * Tải sẵn các gói trang nhỏ khi app rảnh (sau lần vẽ đầu) để lần mở đầu không chờ; lỗi thì bỏ qua, mở trang sẽ tải lại.
 * Gói Sao lưu (có Zod, lớn nhất) chỉ tải khi mở trang Sao lưu (B-05).
 */
function usePrefetchPages() {
  useEffect(() => {
    const run = () =>
      Object.entries(LOADERS).forEach(([name, load]) => {
        if (name !== 'backup') void load().catch(() => undefined);
      });
    const id = window.setTimeout(run, 1500);
    return () => window.clearTimeout(id);
  }, []);
}


function PageView({ route, onBack }: { route: PageRoute; onBack: () => void }) {
  switch (route.name) {
    case 'settings':
      return <SettingsPage onBack={onBack} />;
    case 'plan':
      return <PlanPage month={route.month} onBack={onBack} />;
    case 'backup':
      return <BackupPage onBack={onBack} />;
    case 'categories':
      return <CategoriesPage onBack={onBack} />;
    case 'quickadds':
      return <QuickAddsPage onBack={onBack} />;
    case 'rules':
      return <RulesPage onBack={onBack} />;
    case 'recurrings':
      return <RecurringsPage onBack={onBack} />;
    case 'diagnostics':
      return <DiagnosticsPage onBack={onBack} />;
    case 'goal':
      return <GoalPage goalId={route.goalId} onBack={onBack} />;
    case 'debts':
      return <DebtsPage onBack={onBack} />;
    case 'wallets':
      return <WalletsPage onBack={onBack} />;
    case 'ai':
      return <AiPage onBack={onBack} />;
    case 'debt':
      return <DebtPage debtId={route.debtId} onBack={onBack} />;
    case 'summary':
      return <SummaryPage month={route.month} onBack={onBack} />;
    case 'review':
      return <ReviewPage weekStart={route.weekStart} onBack={onBack} />;
    case 'ask':
      return <AskPage onBack={onBack} />;
    case 'splits':
      return <SplitPage onBack={onBack} />;
  }
}

function SheetView({ route, onClose }: { route: SheetRoute; onClose: () => void }) {
  switch (route.name) {
    case 'edit-tx':
      return <EditTxSheet txId={route.txId} onClose={onClose} />;
    case 'pay-bill':
      return <PayBillSheet month={route.month} fixedItemId={route.fixedItemId} onClose={onClose} />;
    case 'receive-income':
      return <ReceiveIncomeSheet month={route.month} onClose={onClose} />;
    case 'new-goal':
      return <NewGoalSheet template={route.template} target={route.target} initialSave={route.initialSave} onClose={onClose} />;
    case 'new-debt':
      return <NewDebtSheet direction={route.direction} amount={route.amount} date={route.date} person={route.person} onClose={onClose} />;
    case 'recurring-edit':
      return <RecurringEditSheet id={route.id} onClose={onClose} />;
    case 'category-edit':
      return <CategoryEditSheet id={route.id} type={route.type} onClose={onClose} />;
    case 'quickadd-edit':
      return <QuickAddEditSheet id={route.id} onClose={onClose} />;
    case 'month':
      return <MonthSheet tracker={route.tracker} onClose={onClose} />;
    case 'tracker':
      return <TrackerSheet onClose={onClose} />;
    case 'profile':
      return <ProfileSheet onClose={onClose} />;
    case 'habit':
      return <HabitSheet id={route.id} onClose={onClose} />;
  }
}

/** F-06: thanh Mực ngay trên thanh điều hướng, "Đã lưu · Hoàn tác"; có thông điệp thì kèm theo bên dưới. */
function ToastView() {
  const { toast, hideToast, showToast, setCard, add } = useUI();
  const run = useInsightActions();
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(hideToast, toast.insight ? 10_000 : 5_000);
    return () => window.clearTimeout(t);
  }, [toast, hideToast]);
  // D-55: mở màn Thêm để ghi khoản tiếp theo thì thông báo cũ đóng lại, không che bàn phím số.
  const adding = add !== null;
  useEffect(() => {
    if (adding) hideToast();
  }, [adding, hideToast]);
  // Màn Thêm đang mở thì thông báo che bàn phím số: chỉ hiện thông báo lỗi của chính màn Thêm.
  if (!toast || (adding && !toast.keep)) return null;
  const card = toast.insight;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 z-50 px-3" style={{ bottom: 'calc(var(--home) + 66px)' }}>
      <div
        key={toast.id}
        role="status"
        data-testid="toast"
        className="anim-toast-in pointer-events-auto mx-auto flex max-w-lg flex-col gap-1.5 bg-muc px-4 py-3 text-giay"
      >
        <div className="flex items-center gap-3">
          <span className="flex-1 text-[14px] leading-5 font-semibold">{toast.text}</span>
          {toast.undo && (
            <button
              type="button"
              className="press -my-2 h-11 shrink-0 text-[14px] font-bold text-vang-dam"
              onClick={async () => {
                const undo = toast.undo;
                hideToast();
                await undo?.();
                showToast({ text: 'Đã hoàn tác' });
              }}
            >
              Hoàn tác
            </button>
          )}
        </div>
        {card && (
          <div data-testid="insight-card" data-rule={card.insight.ruleId} className="border-t border-white/20 pt-2">
            <p className="m-0 text-[13px] leading-[19px] text-tab-nghi">{card.insight.text}</p>
            <div className="mt-1 flex flex-wrap gap-x-4">
              {card.insight.actions.map((a) => (
                <button
                  key={a.type + a.label}
                  type="button"
                  className="press h-9 text-[14px] font-bold text-vang-dam"
                  onClick={async () => {
                    hideToast();
                    setCard((c) => (c?.type === 'insight' && c.logId === card.logId ? null : c));
                    void dismissInsight(card.logId);
                    await run(a);
                  }}
                >
                  {a.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function Overlays() {
  const { add, closeAdd, pages, pop, sheet, closeSheet } = useUI();
  usePrefetchPages();
  return (
    <>
      {/* Màn Thêm (z 35) nằm trên các trang (z 30): trang Ví mở được màn Chuyển ví. */}
      {add && <AddScreen route={add} onClose={closeAdd} />}
      {pages.map((p, i) => (
        <ChunkBoundary key={`${i}-${p.name}`} onClose={pop}>
          <Suspense fallback={null}>
            <PageView route={p} onBack={pop} />
          </Suspense>
        </ChunkBoundary>
      ))}
      {sheet && (
        <ChunkBoundary key={sheet.name} onClose={closeSheet}>
          <Suspense fallback={null}>
            <SheetView route={sheet} onClose={closeSheet} />
          </Suspense>
        </ChunkBoundary>
      )}
      <ToastView />
    </>
  );
}
