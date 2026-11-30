/** Trạng thái giao diện dùng chung: tab, ngày đang ghi (N-09), trang/bảng đang mở, thông báo, thẻ trên màn Nhập. */
import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from 'react';
import { todayISO } from '../domain/dates';
import type { Insight } from '../domain/insights/types';
import type { CategoryType, DebtDirection, GoalTemplate } from '../domain/types';

export type Tab = 'entry' | 'overview' | 'ledger';

export type PageRoute =
  | { name: 'settings' }
  | { name: 'plan'; month: string }
  | { name: 'backup' }
  | { name: 'categories' }
  | { name: 'quickadds' }
  | { name: 'rules' }
  | { name: 'recurrings' }
  | { name: 'diagnostics' }
  | { name: 'goal'; goalId: string }
  | { name: 'debts' }
  | { name: 'debt'; debtId: string }
  | { name: 'summary'; month: string }
  | { name: 'review'; weekStart: string };

export type SheetRoute =
  | { name: 'edit-tx'; txId: string }
  | { name: 'pay-bill'; month: string; fixedItemId: string }
  | { name: 'new-goal'; template?: GoalTemplate; target?: number; initialSave?: number }
  | { name: 'new-debt'; direction: DebtDirection; amount: number; date: string; person?: string }
  | { name: 'recurring-edit'; id?: string }
  | { name: 'category-edit'; id?: string; type: CategoryType }
  | { name: 'quickadd-edit'; id?: string };

export interface Toast {
  id: number;
  text: string;
  undo?: () => Promise<unknown> | void;
}

/** Thẻ duy nhất trên màn Nhập: thông điệp insight hoặc danh sách khoản định kỳ đến hạn. */
export type Card = { type: 'insight'; insight: Insight; logId: string } | { type: 'recurring' };

interface UIValue {
  today: string;
  setToday: (d: string) => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  entryDate: string;
  setEntryDate: (d: string) => void;
  pages: PageRoute[];
  push: (p: PageRoute) => void;
  pop: () => void;
  sheet: SheetRoute | null;
  openSheet: (s: SheetRoute) => void;
  closeSheet: () => void;
  toast: Toast | null;
  showToast: (t: Omit<Toast, 'id'>) => void;
  hideToast: () => void;
  card: Card | null;
  setCard: Dispatch<SetStateAction<Card | null>>;
}

const UIContext = createContext<UIValue | null>(null);

export function UIProvider({ children }: { children: ReactNode }) {
  const [today, setToday] = useState(() => todayISO());
  const [tab, setTab] = useState<Tab>('entry');
  const [entryDate, setEntryDate] = useState(() => todayISO());
  const [pages, setPages] = useState<PageRoute[]>([]);
  const [sheet, setSheet] = useState<SheetRoute | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const toastSeq = useRef(0);

  const push = useCallback((p: PageRoute) => setPages((s) => [...s, p]), []);
  const pop = useCallback(() => setPages((s) => s.slice(0, -1)), []);
  const openSheet = useCallback((s: SheetRoute) => setSheet(s), []);
  const closeSheet = useCallback(() => setSheet(null), []);
  const showToast = useCallback((t: Omit<Toast, 'id'>) => {
    toastSeq.current += 1;
    setToast({ ...t, id: toastSeq.current });
  }, []);
  const hideToast = useCallback(() => setToast(null), []);

  const value = useMemo<UIValue>(
    () => ({
      today,
      setToday,
      tab,
      setTab,
      entryDate,
      setEntryDate,
      pages,
      push,
      pop,
      sheet,
      openSheet,
      closeSheet,
      toast,
      showToast,
      hideToast,
      card,
      setCard,
    }),
    [today, tab, entryDate, pages, push, pop, sheet, openSheet, closeSheet, toast, showToast, hideToast, card],
  );
  return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
}

export function useUI(): UIValue {
  const v = useContext(UIContext);
  if (!v) throw new Error('useUI phải nằm trong UIProvider');
  return v;
}
