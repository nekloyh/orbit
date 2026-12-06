/**
 * Mở màn Ghi (D-58): trạng thái đầu theo việc mở màn, và việc điền sẵn khi dữ liệu cần cho việc đó đã đọc xong.
 * Cũng là chỗ sửa một khoản của trang Kiểm tra bằng màn Ghi (D-81, `DraftEdit`).
 */
import { useEffect, useState } from 'react';
import type { AddRoute } from '../../app/ui';
import { type AddAction, type AddForm, type AddTab, editTabs, initialForm, tabOf } from '../../domain/addForm';
import { monthEnd, monthOf, monthStart } from '../../domain/dates';
import { SALARY_CATEGORY_ID } from '../../domain/defaults';
import type { DebtStatus } from '../../domain/ledgers';
import type { QuickItem } from '../../domain/quick';
import type { Category, MonthPlan, Transaction, TxKind } from '../../domain/types';
import { db } from '../../db/schema';

/** D-81: sửa một khoản của trang Kiểm tra bằng màn Ghi. */
export interface DraftEdit {
  item: QuickItem;
  /** Thứ tự hiện ra ("Khoản 3 / 4"); khoản mới thì bằng total. */
  index: number;
  total: number;
  isNew: boolean;
  walletId: string;
  onDone: (item: QuickItem) => void;
  onRemove: () => void;
}

/** Khoản thứ `i` của trang Kiểm tra; `i` bằng số khoản là khoản mới (ngày theo khoản đầu). `update`: đổi danh sách khoản. */
export function draftOf(items: QuickItem[], i: number, today: string, walletId: string, update: (f: (items: QuickItem[]) => QuickItem[]) => void): DraftEdit {
  return {
    item: items[i] ?? { amount: 0, note: '', kind: 'expense', categoryId: null, date: items[0]?.date ?? today, unsure: false },
    index: i + 1,
    total: items.length,
    isNew: i >= items.length,
    walletId,
    onDone: (item) => update((list) => (i >= list.length ? [...list, item] : list.map((x, j) => (j === i ? item : x)))),
    onRemove: () => update((list) => list.filter((_, j) => j !== i)),
  };
}

/**
 * Giao dịch từ `date`, đọc một lần khi mở màn (không theo dõi). Từ v0.16.3 màn Ghi còn mở trong lúc ghi (ghi xong mới
 * đóng): một truy vấn theo dõi sẽ đọc lại cả 30 ngày ngay sau mỗi lần lưu (cổng số dòng đọc lúc lưu, e2e/perf.spec.ts).
 * Lịch sử này chỉ dùng cho thứ tự danh mục, ví mặc định và gợi ý, nên không cần theo kịp từng khoản vừa ghi.
 */
export function useTxsSinceOnce(date: string): Transaction[] | undefined {
  const [read, setRead] = useState<{ date: string; txs: Transaction[] } | null>(null);
  useEffect(() => {
    let live = true;
    void db.transactions
      .where('date')
      .aboveOrEqual(date)
      .toArray()
      .then((txs) => live && setRead({ date, txs }));
    return () => {
      live = false;
    };
  }, [date]);
  return read?.date === date ? read.txs : undefined;
}

/** Ngày ghi cho một việc của kế hoạch tháng: tháng này là hôm nay, tháng trước là ngày cuối tháng. */
function planDate(month: string, today: string): string {
  const current = monthOf(today);
  return month === current ? today : month < current ? monthEnd(month) : monthStart(month);
}

/**
 * Trạng thái đầu. Loại đầu tiên theo việc mở màn: hóa đơn, thu nhập dự kiến, khoản nợ, quỹ, hoặc loại mở sẵn (Chuyển ví từ
 * trang Ví; 'lend' từ nút "+ Khoản vay" của trang Vay nợ: tab Vay nợ, khoản cho vay mới).
 * D-55: ngày ghi bù (`sticky`) được giữ cho lần mở sau trong cùng phiên. Mở từ nơi đã chọn ngày (lịch, Hôm nay) thì theo ngày
 * đó; việc của kế hoạch tháng (hóa đơn, thu nhập) ghi vào ngày của tháng đó; sửa giao dịch giữ ngày của giao dịch.
 */
export function firstForm(route: AddRoute, draft: DraftEdit | undefined, today: string, sticky: string | null): AddForm {
  const kind: TxKind = draft ? draft.item.kind : route.income ? 'income' : route.goal ? route.goal.mode : (route.kind ?? 'expense');
  const editing = route.edit !== undefined;
  const kept = sticky && sticky <= today ? sticky : null;
  const planMonth = route.bill?.month ?? route.income;
  const date = draft ? draft.item.date : route.date && route.date <= today ? route.date : planMonth ? planDate(planMonth, today) : editing ? today : (kept ?? today);
  return initialForm({ tab: route.debtId ? 'no' : route.goal ? 'quy' : tabOf(kind), kind, date, walletId: draft?.item.walletId ?? null, edit: editing });
}

/** N10: ghi "Đã nhận" thu nhập dự kiến của tháng, danh mục Lương nếu còn dùng. */
export function incomeAction(month: string, expected: number, categories: Category[]): AddAction {
  return { type: 'income', month, expected, salary: categories.find((c) => c.id === SALARY_CATEGORY_ID && !c.archived)?.id ?? null };
}

/**
 * Điền sẵn theo việc mở màn, một lần. null: dữ liệu cần cho việc đó chưa đọc xong (giao dịch đang sửa, kế hoạch tháng,
 * giao dịch của khoản nợ), hoặc giao dịch đang sửa không còn.
 */
export function startOf(
  route: AddRoute,
  draft: DraftEdit | undefined,
  d: { editTx: Transaction | null | undefined; plan: MonthPlan | null | undefined; categories: Category[]; statuses: DebtStatus[] },
): AddAction | null {
  if (draft) {
    const { item } = draft;
    return { type: 'start', amount: item.amount, set: { note: item.note, ...(item.categoryId ? { categoryId: item.categoryId, picked: true } : {}) } };
  }
  if (route.edit !== undefined) {
    const t = d.editTx;
    if (!t) return null;
    const tab: AddTab = editTabs(t)[0] === 'quy' || (t.kind === 'expense' && t.goalId) ? 'quy' : tabOf(t.kind);
    const target = t.kind === 'transfer' ? (t.toWalletId ?? null) : (t.goalId ?? t.debtId ?? null);
    return { type: 'start', amount: t.amount, set: { tab, kind: t.kind, categoryId: t.categoryId, picked: true, note: t.note, date: t.date, walletId: t.walletId ?? null, target } };
  }
  if (route.bill || route.income) {
    const { plan } = d;
    if (plan === undefined || d.categories.length === 0) return null;
    const then: AddAction[] = [];
    const item = route.bill && plan?.fixedItems.find((f) => f.id === route.bill!.fixedItemId);
    if (item) then.push({ type: 'bill', item, month: route.bill!.month, due: route.bill!.amount });
    if (route.income && plan && plan.expectedIncome > 0) then.push(incomeAction(route.income, plan.expectedIncome, d.categories));
    return { type: 'start', then };
  }
  if (route.debtId) {
    // Chờ giao dịch của khoản nợ đọc xong (trước đó số còn lại là 0).
    const s = d.statuses.find((x) => x.debt.id === route.debtId);
    return s && s.remaining > 0 ? { type: 'start', then: [{ type: 'openDebt', debt: s }] } : null;
  }
  return { type: 'start', set: route.goal ? { target: route.goal.id } : {} };
}
