/**
 * Màn Thêm giao dịch, trang chồng lên tab, bảng trượt và thanh thông báo.
 * B-05: trang ít dùng (cài đặt, sao lưu kèm Zod, kế hoạch, tổng kết, vay nợ, quỹ, ví) tách thành gói riêng.
 * Mọi gói đều nằm trong bộ nhớ offline của service worker.
 */
import { type ComponentType, type ReactNode, Suspense, lazy, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChunkBoundary } from '../ui/ChunkBoundary';
import { LAYER, useHoldBackground, useLayer } from '../ui/inert';
import { type PageRoute, type SheetRoute, UNDO_FAILED, useUI } from './ui';

const LOADERS = {
  // Màn Ghi (lớn nhất trong gói chính cũ): tách gói riêng để khởi động nhẹ hơn, tải sẵn đầu tiên khi app rảnh.
  add: () => import('../features/add/AddScreen'),
  settings: () => import('../features/settings/SettingsPage'),
  backup: () => import('../features/settings/BackupPage'),
  diagnostics: () => import('../features/settings/DiagnosticsPage'),
  manage: () => import('../features/settings/ManagePages'),
  plan: () => import('../features/overview/PlanPage'),
  reports: () => import('../features/overview/ReportPages'),
  debts: () => import('../features/debts/DebtPages'),
  goal: () => import('../features/goals/GoalPage'),
  goals: () => import('../features/goals/GoalsPage'),
  wallets: () => import('../features/budget/WalletsPage'),
  ai: () => import('../features/settings/AiPage'),
  // Hết vòng (D-67): mỗi tháng hiện một lần nên không nằm trong gói chính.
  round: () => import('../features/round/RoundScreen'),
  habits: () => import('../features/habits/HabitSheet'),
  // Sức khỏe (D-120): một lệnh tải cho mọi trang và bảng của tracker (mỗi màn vẫn là gói riêng, xem overlays.tsx). Không
  // tải sẵn ở đây: HealthShell tự tải sẵn khi mở tracker đó.
  health: () => import('../features/health/overlays'),
  ask: () => import('../features/ask/AskPage'),
  split: () => import('../features/split/SplitPage'),
  // Bảng ít dùng tải sau để gói chính còn chỗ (B-05, D-55).
  newGoal: () => import('../features/goals/NewGoalSheet'),
  profile: () => import('../features/settings/ProfileSheets'),
  // Bảng Chia của màn Thêm (G-10), tải sẵn như phần AI.
  splitSheet: () => import('../features/split/SplitSheet'),
  // v0.8 (D-70, D-71): Tổng quan đổi tháng ngay trên lịch nên bảng chọn tháng chỉ còn ở Thống kê, Ngân sách, Thói quen;
  // bảng "Tất cả danh mục" của màn Ghi. Cả hai tải sẵn khi app rảnh.
  month: () => import('../features/common/MonthSheet'),
  categorySheet: () => import('../features/add/CategorySheet'),
  // Phần chọn của Chuyển ví, Quỹ, Vay nợ trên màn Ghi (đợt 6, v0.16.3): tải sẵn để lúc đổi loại không phải chờ.
  kindPanels: () => import('../features/add/KindPanels'),
  // Không phải trang: phần AI và Nhập nhanh của màn Ghi (D-81), tải sẵn để Nói, Ảnh, Gõ câu không phải chờ tải gói,
  // và dùng được cả khi mất mạng (tách trên máy).
  aiCore: () =>
    Promise.all([
      import('../ai/client'),
      import('../ai/features'),
      import('../features/add/quickRead'),
      import('../features/add/QuickReviewPage'),
      import('../features/add/TypePage'),
      import('../features/add/QuickParts'),
      import('../features/add/noteAI'),
    ]),
};

/** React.lazy cho một export có tên trong module. */
function named<M, K extends keyof M>(load: () => Promise<M>, key: K): M[K] {
  return lazy(() => load().then((m) => ({ default: m[key] as ComponentType<unknown> }))) as M[K];
}

const AddScreen = named(LOADERS.add, 'AddScreen');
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
const WeekReviewPage = named(LOADERS.reports, 'WeekReviewPage');
const DebtsPage = named(LOADERS.debts, 'DebtsPage');
const DebtPage = named(LOADERS.debts, 'DebtPage');
const GoalPage = named(LOADERS.goal, 'GoalPage');
const GoalsPage = named(LOADERS.goals, 'GoalsPage');
const WalletsPage = named(LOADERS.wallets, 'WalletsPage');
const AiPage = named(LOADERS.ai, 'AiPage');
const RoundScreen = named(LOADERS.round, 'RoundScreen');
const HabitSheet = named(LOADERS.habits, 'HabitSheet');
const HealthPage = named(LOADERS.health, 'HealthPage');
const HealthSheet = named(LOADERS.health, 'HealthSheet');
const AskPage = named(LOADERS.ask, 'AskPage');
const SplitPage = named(LOADERS.split, 'SplitPage');
const NewGoalSheet = named(LOADERS.newGoal, 'NewGoalSheet');
const ProfileSheet = named(LOADERS.profile, 'ProfileSheet');
const TrackerSheet = named(LOADERS.profile, 'TrackerSheet');
const MonthSheet = named(LOADERS.month, 'MonthSheet');

/**
 * Gốc lớp (src/ui/inert.ts) cho màn vẽ tại chỗ, không qua cổng: màn Ghi và Hết vòng. Khung `contents` không thêm hộp nào vào bố
 * cục. Mở thì trang chồng, bảng và nền bên dưới trơ (Hết vòng z 45 hiện khi đang có bảng thì bảng cũng trơ). Đóng thì tiêu điểm
 * về nút đã mở (`useLayer`): nút trên trang chồng (Chuyển ví ở trang Ví) mất tiêu điểm vì trang trơ suốt lúc màn Ghi mở.
 */
function LayerBox({ level, children }: { level: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayer(box, level);
  return (
    <div className="contents" ref={box}>
      {children}
    </div>
  );
}

/**
 * Tải sẵn các gói trang nhỏ khi app rảnh (sau lần vẽ đầu) để lần mở đầu không chờ; lỗi thì bỏ qua, mở trang sẽ tải lại.
 * Gói Sao lưu (có Zod, lớn nhất) chỉ tải khi mở trang Sao lưu (B-05). Gói Sức khỏe tải cùng HealthShell khi mở tracker đó:
 * tải sẵn ở tracker khác là chạy kho và kho hình của Sức khỏe cho người không dùng.
 */
function usePrefetchPages() {
  useEffect(() => {
    const run = () =>
      Object.entries(LOADERS).forEach(([name, load]) => {
        if (name !== 'backup' && name !== 'health') void load().catch(() => undefined);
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
    case 'goals':
      return <GoalsPage onBack={onBack} />;
    case 'wallets':
      return <WalletsPage onBack={onBack} />;
    case 'ai':
      return <AiPage onBack={onBack} />;
    case 'debt':
      return <DebtPage debtId={route.debtId} onBack={onBack} />;
    case 'summary':
      return <SummaryPage month={route.month} onBack={onBack} />;
    case 'review':
      return <WeekReviewPage weekStart={route.weekStart} onBack={onBack} />;
    case 'ask':
      return <AskPage onBack={onBack} />;
    case 'splits':
      return <SplitPage onBack={onBack} />;
    case 'health-session':
    case 'health-import':
      return <HealthPage route={route} onBack={onBack} />;
  }
}

function SheetView({ route, onClose }: { route: SheetRoute; onClose: () => void }) {
  switch (route.name) {
    case 'new-goal':
      return <NewGoalSheet template={route.template} target={route.target} initialSave={route.initialSave} onClose={onClose} />;
    case 'recurring-edit':
      return <RecurringEditSheet id={route.id} onClose={onClose} />;
    case 'category-edit':
      return <CategoryEditSheet id={route.id} type={route.type} onAdded={route.onAdded} onClose={onClose} />;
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
    case 'health-quick-log':
      return <HealthSheet route={route} onClose={onClose} />;
  }
}

/** F-06: thanh Mực ngay trên thanh điều hướng, "Đã lưu · Hoàn tác"; có thông điệp thì kèm theo bên dưới. */
/**
 * Thông báo v0.7 (D-63): viên Đêm cao 48, chữ 13 đậm màu Trăng, "Hoàn tác" màu Nắng; nổi cách mép trên thanh tab 10 pt
 * (22 + 56 + 10 = 88 pt từ đáy màn) nên không bao giờ chồng lên thanh. Câu dài (báo lỗi) xuống hai dòng chứ không bị cắt.
 * Lời khuyên sau giao dịch không nằm trong thông báo: nó ở mục Lưu ý của Ngân sách và trên dải Trăng của Tổng quan.
 * v0.17.4: bảng trượt bật `toastAbove` (src/ui/Sheet.tsx) đặt biến `--toast-bottom` trên <html> suốt lúc mở, thông báo nổi
 * ngay trên mép bảng thay vì che phần dưới bảng. Không bảng nào đặt biến thì `bottom` tính ra đúng như cũ.
 */
function ToastView() {
  const { toast, hideToast, showToast, add, card } = useUI();
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(hideToast, toast.long ? 9_000 : 5_000);
    return () => window.clearTimeout(t);
  }, [toast, hideToast]);
  // D-55: mở màn Thêm để ghi khoản tiếp theo thì thông báo cũ đóng lại, không che bàn phím số.
  const adding = add !== null;
  useEffect(() => {
    if (adding) hideToast();
  }, [adding, hideToast]);
  // Màn Thêm đang mở thì thông báo che bàn phím số: chỉ hiện thông báo lỗi của chính màn Thêm.
  if (!toast || (adding && !toast.keep)) return null;
  return createPortal(
    // data-inert-keep: thông báo nằm trên mọi lớp (z 50) và chạm được cả khi bảng đang mở, nên không trơ theo lớp: trình đọc màn
    // hình vẫn đọc "Đã lưu", và "Hoàn tác" vẫn tới được như với người nhìn thấy (src/ui/inert.ts).
    <div className="pointer-events-none fixed inset-x-0 z-50 px-4" style={{ bottom: 'var(--toast-bottom, calc(var(--nav-bottom) + 66px))' }} data-inert-keep="">
      <div
        key={toast.id}
        role="status"
        data-testid="toast"
        className="toast-pill anim-toast-in pointer-events-auto mx-auto flex min-h-12 max-w-lg items-center gap-2 rounded-[24px] bg-muc py-[7px] pr-2 pl-[18px] text-vang shadow-[0_10px_24px_-12px_rgba(23,23,43,0.5)]"
      >
        <span className="line-clamp-2 flex-1 text-[13px] leading-[17px] font-semibold">{toast.text}</span>
        {toast.txId !== undefined && card?.type === 'insight' && card.insight.txId === toast.txId && <span className="sr-only">Có lưu ý mới ở Ngân sách.</span>}
        {toast.undo && (
          <button
            type="button"
            className="toast-undo press -my-[5px] h-11 shrink-0 rounded-full px-3 text-[13px] font-semibold text-vang-dam"
            onClick={async () => {
              const undo = toast.undo;
              hideToast();
              if ((await undo?.()) !== UNDO_FAILED) showToast({ text: 'Đã hoàn tác' });
            }}
          >
            Hoàn tác
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}

export function Overlays() {
  const { add, closeAdd, pages, pop, sheet, closeSheet, round, setRound } = useUI();
  usePrefetchPages();
  // Trang chồng (kể cả màn Đang tập) che kín tab: nền trơ để VoiceOver và Tab không lọt ra sau, kể cả lúc gói của trang còn
  // đang tải (chưa có gốc trang để đăng ký lớp). Trang (src/ui/Page.tsx, SessionFrame), màn Ghi, Hết vòng (khung lớp ở dưới) và
  // bảng trượt (src/ui/Sheet.tsx) là lớp: mở là nền trơ, cùng với mọi thứ khác bên dưới lớp, kể cả trang bên dưới.
  useHoldBackground(pages.length > 0);
  return (
    <>
      {/* Màn Thêm (z 35) nằm trên các trang (z 30): trang Ví mở được màn Chuyển ví. */}
      {/* Mở màn Thêm cho việc khác trong lúc màn đang mở (ví dụ nút "Sửa" của thông báo): vẽ lại từ đầu để điền sẵn đúng việc. */}
      {add && (
        <LayerBox level={LAYER.add}>
          <ChunkBoundary key={JSON.stringify(add)} onClose={closeAdd}>
            <Suspense fallback={null}>
              <AddScreen route={add} onClose={closeAdd} />
            </Suspense>
          </ChunkBoundary>
        </LayerBox>
      )}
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
      {/* Hết vòng (z 45) che cả thanh tab: khoảnh khắc đầu tháng, một nút đi tiếp. */}
      {round && (
        <LayerBox level={LAYER.round}>
          <ChunkBoundary key={round} onClose={() => setRound(null)}>
            <Suspense fallback={null}>
              <RoundScreen month={round} onDone={() => setRound(null)} />
            </Suspense>
          </ChunkBoundary>
        </LayerBox>
      )}
      <ToastView />
    </>
  );
}
