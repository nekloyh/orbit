/** Trang chồng lên tab, bảng trượt và thanh thông báo. */
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { DebtPage, DebtsPage } from '../features/debts/DebtPages';
import { GoalPage } from '../features/goals/GoalPage';
import { NewGoalSheet } from '../features/goals/NewGoalSheet';
import { EditTxSheet } from '../features/ledger/EditTxSheet';
import { NewDebtSheet } from '../features/debts/NewDebtSheet';
import { PayBillSheet } from '../features/overview/PayBillSheet';
import { PlanPage } from '../features/overview/PlanPage';
import { ReviewPage, SummaryPage } from '../features/overview/ReportPages';
import { BackupPage } from '../features/settings/BackupPage';
import { DiagnosticsPage } from '../features/settings/DiagnosticsPage';
import {
  CategoriesPage,
  CategoryEditSheet,
  QuickAddEditSheet,
  QuickAddsPage,
  RecurringEditSheet,
  RecurringsPage,
  RulesPage,
} from '../features/settings/ManagePages';
import { SettingsPage } from '../features/settings/SettingsPage';
import { type PageRoute, type SheetRoute, useUI } from './ui';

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
    case 'debt':
      return <DebtPage debtId={route.debtId} onBack={onBack} />;
    case 'summary':
      return <SummaryPage month={route.month} onBack={onBack} />;
    case 'review':
      return <ReviewPage weekStart={route.weekStart} onBack={onBack} />;
  }
}

function SheetView({ route, onClose }: { route: SheetRoute; onClose: () => void }) {
  switch (route.name) {
    case 'edit-tx':
      return <EditTxSheet txId={route.txId} onClose={onClose} />;
    case 'pay-bill':
      return <PayBillSheet month={route.month} fixedItemId={route.fixedItemId} onClose={onClose} />;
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
  }
}

/** F-06: thanh "Đã lưu · Hoàn tác" hiện 5 giây. */
function ToastView() {
  const { toast, hideToast, showToast } = useUI();
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(hideToast, 5000);
    return () => window.clearTimeout(t);
  }, [toast, hideToast]);
  if (!toast) return null;
  return createPortal(
    <div className="pt-safe pointer-events-none fixed inset-x-0 top-0 z-50 px-3">
      <div
        key={toast.id}
        role="status"
        data-testid="toast"
        className="anim-toast-in pointer-events-auto mx-auto mt-2 flex max-w-lg items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-bg shadow-lg"
      >
        <span className="flex-1 text-[14px] leading-snug font-medium">{toast.text}</span>
        {toast.undo && (
          <button
            type="button"
            className="shrink-0 text-[14px] font-bold text-primary-soft"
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
    </div>,
    document.body,
  );
}

export function Overlays() {
  const { pages, pop, sheet, closeSheet } = useUI();
  return (
    <>
      {pages.map((p, i) => (
        <PageView key={`${i}-${p.name}`} route={p} onBack={pop} />
      ))}
      {sheet && <SheetView route={sheet} onClose={closeSheet} />}
      <ToastView />
    </>
  );
}
