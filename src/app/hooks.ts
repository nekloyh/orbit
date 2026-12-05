/** Đọc dữ liệu phản ứng từ Dexie: giao diện tự cập nhật khi dữ liệu đổi. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo } from 'react';
import { monthEnd, monthStart } from '../domain/dates';
import type { Category, Debt, Goal, Habit, HabitLog, MonthPlan, QuickAdd, Recurring, Settings, Transaction } from '../domain/types';
import { type Wallet, activeWallets, balancesFromNets, setWalletRegistry, walletListOf } from '../domain/wallets';
import type { TxLookup } from '../features/ledger/txDisplay';
import { type LinkedSums, emptyLinkedSums } from '../domain/ledgers';
import { readLinkedSums, readWalletNets } from '../db/repo';
import { db } from '../db/schema';

export function useSettings(): Settings | undefined {
  return useLiveQuery(() => db.settings.get('app'));
}

export function useCategories(): Category[] {
  return useLiveQuery(() => db.categories.toArray().then((cs) => cs.sort((a, b) => a.order - b.order)), [], []);
}

export function useCategoryMap(): Map<string, Category> {
  const categories = useCategories();
  return useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
}

/** undefined = đang tải, null = tháng chưa có kế hoạch. */
export function usePlan(month: string): MonthPlan | null | undefined {
  return useLiveQuery(() => db.monthPlans.get(month).then((p) => p ?? null), [month]);
}

export function useMonthTxs(month: string): Transaction[] | undefined {
  return useLiveQuery(
    () => db.transactions.where('date').between(monthStart(month), monthEnd(month), true, true).toArray(),
    [month],
  );
}

export function useTxsSince(date: string): Transaction[] | undefined {
  return useLiveQuery(() => db.transactions.where('date').aboveOrEqual(date).toArray(), [date]);
}

/** Số dư hiện tại của từng ví (B-02). Đọc tổng cộng sẵn trong ledgerSums (chỉ các dòng `w:`), không đọc transactions. */
export function useWalletBalances(): Record<string, number> | undefined {
  return useLiveQuery(async () => {
    const [nets, s] = await Promise.all([readWalletNets(), db.settings.get('app')]);
    return balancesFromNets(nets, s?.walletOpening, walletListOf(s?.wallets));
  });
}

/**
 * Danh sách ví (D-59). Cập nhật bảng tên ví dùng chung ngay khi vẽ, nên `walletName` ở mọi nơi theo kịp.
 * Trả mọi ví (`all`, kể cả đã ẩn) và ví còn dùng (`active`).
 */
export function useWallets(): { all: Wallet[]; active: Wallet[] } {
  const s = useSettings();
  const all = walletListOf(s?.wallets);
  setWalletRegistry(s?.wallets);
  return { all, active: activeWallets(all) };
}

export function useAllTxs(): Transaction[] | undefined {
  return useLiveQuery(() => db.transactions.toArray());
}

const NO_LINKED: LinkedSums = emptyLinkedSums();

/**
 * Số dư từng quỹ, gốc và phần đã trả của từng khoản vay (v0.15): đọc tổng cộng sẵn trong ledgerSums (dòng `g:`, `dp:`,
 * `dd:`), không đọc transactions. Đang tải thì là tổng rỗng (mọi số dư 0), như useLinkedTxs trước đây trả [].
 */
export function useLinkedSums(): LinkedSums {
  return useLiveQuery(readLinkedSums, [], NO_LINKED);
}

/** Giao dịch gắn khoản vay hoặc quỹ: chỉ cho trang cần từng khoản (Chia tiền: khoản lẻ theo người). Số dư thì dùng useLinkedSums. */
export function useLinkedTxs(): Transaction[] {
  return useLiveQuery(
    async () => {
      const [debtTxs, goalTxs] = await Promise.all([
        db.transactions.where('debtId').above('').toArray(),
        db.transactions.where('goalId').above('').toArray(),
      ]);
      return [...debtTxs, ...goalTxs];
    },
    [],
    [],
  );
}

export function useGoals(): Goal[] {
  return useLiveQuery(() => db.goals.toArray().then((gs) => gs.sort((a, b) => a.createdAt - b.createdAt)), [], []);
}

export function useDebts(): Debt[] {
  return useLiveQuery(() => db.debts.toArray().then((ds) => ds.sort((a, b) => b.createdAt - a.createdAt)), [], []);
}

/**
 * Tên người trong sổ: người trong vay nợ, các lần chia tiền và nhóm (G-10).
 * Câu có tên này không gửi lên AI (D-23, D-48).
 */
export function usePeopleNames(): string[] {
  return useLiveQuery(
    async () => {
      const [debts, splits, groups] = await Promise.all([db.debts.toArray(), db.splits.toArray(), db.splitGroups.toArray()]);
      const names = [...debts.map((d) => d.person), ...splits.flatMap((s) => [...s.members.map((m) => m.name), s.payer ?? '']), ...groups.flatMap((g) => g.members)];
      return [...new Set(names.map((n) => n.trim()).filter(Boolean))];
    },
    [],
    [],
  );
}

export function useQuickAdds(): QuickAdd[] {
  return useLiveQuery(() => db.quickAdds.toArray().then((qs) => qs.sort((a, b) => a.order - b.order)), [], []);
}

export function useRecurrings(): Recurring[] {
  return useLiveQuery(() => db.recurrings.toArray(), [], []);
}

export function useDayMark(date: string): boolean | undefined {
  return useLiveQuery(() => db.dayMarks.get(date).then((m) => !!m), [date]);
}

/** Tra cứu danh mục, quỹ, khoản vay để hiện tên giao dịch. */
export function useTxLookup(): TxLookup {
  const categories = useCategories();
  const goals = useGoals();
  const debts = useDebts();
  return useMemo(
    () => ({
      categories: new Map(categories.map((c) => [c.id, c])),
      goals: new Map(goals.map((g) => [g.id, g])),
      debts: new Map(debts.map((d) => [d.id, d])),
    }),
    [categories, goals, debts],
  );
}

/** Thói quen theo thứ tự tạo (kể cả đã ẩn). */
export function useHabits(): Habit[] | undefined {
  return useLiveQuery(() => db.habits.orderBy('order').toArray());
}

/** Mọi lần check-in (mỗi thói quen mỗi ngày tối đa một bản ghi, nên nhỏ). */
export function useHabitLogs(): HabitLog[] | undefined {
  return useLiveQuery(() => db.habitLogs.toArray());
}

/**
 * Màu thanh trạng thái iOS theo màn: Vàng khi khối trên cùng là khối Vàng, trắng ở chỗ khác.
 * D-52: iOS 26 không còn đọc theme-color mà lấy màu vùng thanh trạng thái từ nền trang (html/body),
 * nên nền trang đổi theo cùng màu. Khung app luôn nền trắng nên nền trang chỉ lộ ở vùng thanh trạng thái.
 */
export function useThemeColor(color: string) {
  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color);
    document.documentElement.style.backgroundColor = color;
    document.body.style.backgroundColor = color;
  }, [color]);
}
