/** Màn Thêm giao dịch, trang chồng lên tab, bảng trượt và thanh thông báo. */
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AddScreen } from '../features/add/AddScreen';
import { MonthSheet } from '../features/common/MonthSheet';
import { DebtPage, DebtsPage } from '../features/debts/DebtPages';
import { NewDebtSheet } from '../features/debts/NewDebtSheet';
import { GoalPage } from '../features/goals/GoalPage';
import { NewGoalSheet } from '../features/goals/NewGoalSheet';
import { EditTxSheet } from '../features/ledger/EditTxSheet';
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
import { ProfileSheet, TrackerSheet } from '../features/settings/ProfileSheets';
import { SettingsPage } from '../features/settings/SettingsPage';
import { dismissInsight } from '../db/repo';
import { useInsightActions } from './actions';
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
    case 'month':
      return <MonthSheet onClose={onClose} />;
    case 'tracker':
      return <TrackerSheet onClose={onClose} />;
    case 'profile':
      return <ProfileSheet onClose={onClose} />;
  }
}

/** F-06: thanh Mực ngay trên thanh điều hướng, "Đã lưu · Hoàn tác"; có thông điệp thì kèm theo bên dưới. */
function ToastView() {
  const { toast, hideToast, showToast, setCard } = useUI();
  const run = useInsightActions();
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(hideToast, toast.insight ? 10_000 : 5_000);
    return () => window.clearTimeout(t);
  }, [toast, hideToast]);
  if (!toast) return null;
  const card = toast.insight;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 z-50 px-3" style={{ bottom: 'calc(var(--sab, env(safe-area-inset-bottom)) + 66px)' }}>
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
              className="press -my-2 h-11 shrink-0 text-[14px] font-bold text-vang"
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
                  className="press h-9 text-[14px] font-bold text-vang"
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
  return (
    <>
      {add && <AddScreen route={add} onClose={closeAdd} />}
      {pages.map((p, i) => (
        <PageView key={`${i}-${p.name}`} route={p} onBack={pop} />
      ))}
      {sheet && <SheetView route={sheet} onClose={closeSheet} />}
      <ToastView />
    </>
  );
}
