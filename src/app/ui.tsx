/**
 * Trạng thái giao diện dùng chung: tab, tháng đang xem (chung cho Tổng quan, Thống kê, Ngân sách),
 * màn Thêm giao dịch, trang/bảng đang mở, thanh thông báo, mục "Lưu ý" của Ngân sách.
 */
import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { monthOf, todayISO } from '../domain/dates';
import type { Insight } from '../domain/insights/types';
import type { Category, CategoryType, GoalTemplate } from '../domain/types';
import { APP_ERROR_TEXT, onAppError } from './errors';

export type Tab = 'overview' | 'transactions' | 'stats' | 'budget';

/** Mở màn Thêm giao dịch, có thể chọn sẵn loại và ngày (ghi bù từ lịch). */
/** Mở màn Thêm (D-55, D-58): ghi mới, ghi có điền sẵn từ kế hoạch, khoản nợ, quỹ, hoặc sửa một giao dịch. */
export interface AddRoute {
  /** Loại mở sẵn. 'lend': tab Vay nợ, khoản cho vay mới (nút "+ Khoản vay" của trang Vay nợ, v0.16.3). */
  kind?: 'expense' | 'income' | 'transfer' | 'lend';
  date?: string;
  /** Sửa giao dịch có sẵn (N4). */
  edit?: string;
  /** Trả một khoản cố định của kế hoạch tháng (N5). amount: số điền sẵn (số còn lại khi đã trả một phần, quyết định 1). */
  bill?: { month: string; fixedItemId: string; amount?: number };
  /** Ghi đã nhận thu nhập dự kiến của tháng (N10). */
  income?: string;
  /** Ghi trả hoặc thu một khoản nợ đang mở (N3). */
  debtId?: string;
  /** Góp vào quỹ hoặc chi từ quỹ (N3). */
  goal?: { id: string; mode: 'save' | 'expense' };
}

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
  | { name: 'goals' }
  | { name: 'wallets' }
  | { name: 'ai' }
  | { name: 'debt'; debtId: string }
  | { name: 'summary'; month: string }
  | { name: 'review'; weekStart: string }
  | { name: 'ask' }
  | { name: 'splits' }
  // Sức khỏe (D-120): màn Đang tập (toàn màn hình, mỗi bài một màn) và Nhập lịch tập. Mở bằng openSession/openImport ở
  // src/features/health/nav.ts; trang nằm trong gói tải sau của Sức khỏe.
  | { name: 'health-session'; sessionId: string }
  | { name: 'health-import' };

export type SheetRoute =
  | { name: 'new-goal'; template?: GoalTemplate; target?: number; initialSave?: number }
  | { name: 'recurring-edit'; id?: string }
  /** `onAdded`: màn Ghi chọn sẵn danh mục vừa thêm (v0.16.3). */
  | { name: 'category-edit'; id?: string; type: CategoryType; onAdded?: (c: Category) => void }
  | { name: 'quickadd-edit'; id?: string }
  | { name: 'month'; current: string; tracker?: 'habits' }
  | { name: 'tracker' }
  | { name: 'profile' }
  | { name: 'habit'; id?: string }
  /** Sức khỏe: Ghi nhanh (cân nặng), mở từ nút + của tracker. */
  | { name: 'health-quick-log' };

/** Thông điệp insight đang hiện; logId để ghi nhận đã đóng. */
export interface InsightCard {
  type: 'insight';
  insight: Insight;
  logId: string;
}

/**
 * Giá trị `undo` trả về khi không hoàn tác được (và đã tự báo lý do): thông báo bỏ lời "Đã hoàn tác". Dùng ký hiệu riêng, không
 * dùng `false`, vì vài hàm hoàn tác của Tài chính trả về false theo nghĩa khác.
 */
export const UNDO_FAILED: unique symbol = Symbol('undo-failed');

export interface Toast {
  id: number;
  text: string;
  undo?: () => Promise<unknown> | void;
  /**
   * Giao dịch vừa lưu. Lưu ý của giao dịch này tính xong sau khi thông báo đã hiện (v0.14) thì VoiceOver vẫn được báo
   * (D-63: thông báo không còn chứa thông điệp nên VoiceOver đọc thêm một câu).
   */
  txId?: string;
  /** Vẫn hiện khi màn Thêm đang mở (lỗi lưu trong bảng con của màn Thêm). */
  keep?: boolean;
  /** Giữ lâu hơn thông báo thường (báo lỗi: người dùng cần kịp đọc rồi bấm lại). */
  long?: boolean;
}

/** B-04: yêu cầu mở tab Giao dịch đã lọc sẵn danh mục và tháng; `seq` tăng mỗi lần để chạm lại cùng dòng vẫn lọc lại. */
export interface LedgerRequest {
  seq: number;
  categoryId: string;
  month: string;
}

/** Mục "Lưu ý" ở Ngân sách: thông điệp insight hoặc danh sách khoản định kỳ đến hạn. */
export type Card = InsightCard | { type: 'recurring' };

interface UIValue {
  today: string;
  setToday: (d: string) => void;
  tab: Tab;
  setTab: (t: Tab) => void;
  month: string;
  setMonth: (m: string) => void;
  /** Tháng đang xem ở tracker Thói quen, tách khỏi tháng của Tài chính. */
  habitMonth: string;
  setHabitMonth: (m: string) => void;
  add: AddRoute | null;
  openAdd: (r?: AddRoute) => void;
  closeAdd: () => void;
  /** D-55: ngày ghi bù đang dùng ở màn Thêm, giữ cho lần mở sau trong cùng phiên; null là hôm nay. */
  addDate: string | null;
  setAddDate: (d: string | null) => void;
  pages: PageRoute[];
  push: (p: PageRoute) => void;
  pop: () => void;
  /** Đóng mọi trang chồng (đổi tracker từ Cài đặt thì về thẳng màn chính của tracker mới). */
  popAll: () => void;
  sheet: SheetRoute | null;
  openSheet: (s: SheetRoute) => void;
  closeSheet: () => void;
  toast: Toast | null;
  showToast: (t: Omit<Toast, 'id'>) => void;
  hideToast: () => void;
  card: Card | null;
  setCard: Dispatch<SetStateAction<Card | null>>;
  /** Khoảnh khắc Hết vòng đang chờ hiện: tháng vừa hết (D-67). */
  round: string | null;
  setRound: Dispatch<SetStateAction<string | null>>;
  ledger: LedgerRequest | null;
  openLedger: (categoryId: string, month: string) => void;
}

const UIContext = createContext<UIValue | null>(null);

export function UIProvider({ children }: { children: ReactNode }) {
  const [today, setToday] = useState(() => todayISO());
  const [tab, setTab] = useState<Tab>('overview');
  const [month, setMonth] = useState(() => monthOf(todayISO()));
  const [habitMonth, setHabitMonth] = useState(() => monthOf(todayISO()));
  const [add, setAdd] = useState<AddRoute | null>(null);
  const [addDate, setAddDate] = useState<string | null>(null);
  // Ngày ghi bù chỉ sống trong một phiên: qua ngày mới hoặc app vào nền thì về hôm nay.
  useEffect(() => setAddDate(null), [today]);
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && setAddDate(null);
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, []);
  const [pages, setPages] = useState<PageRoute[]>([]);
  const [sheet, setSheet] = useState<SheetRoute | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [round, setRound] = useState<string | null>(null);
  const toastSeq = useRef(0);
  const [ledger, setLedger] = useState<LedgerRequest | null>(null);
  const ledgerSeq = useRef(0);
  const openLedger = useCallback((categoryId: string, m: string) => {
    ledgerSeq.current += 1;
    setLedger({ seq: ledgerSeq.current, categoryId, month: m });
    setTab('transactions');
  }, []);

  const openAdd = useCallback((r: AddRoute = {}) => setAdd(r), []);
  const closeAdd = useCallback(() => setAdd(null), []);
  const push = useCallback((p: PageRoute) => setPages((s) => [...s, p]), []);
  const pop = useCallback(() => setPages((s) => s.slice(0, -1)), []);
  const popAll = useCallback(() => setPages([]), []);
  const openSheet = useCallback((s: SheetRoute) => setSheet(s), []);
  const closeSheet = useCallback(() => setSheet(null), []);
  const showToast = useCallback((t: Omit<Toast, 'id'>) => {
    toastSeq.current += 1;
    setToast({ ...t, id: toastSeq.current });
  }, []);
  const hideToast = useCallback(() => setToast(null), []);
  // v0.16.3: lỗi không ai bắt (lời hứa bị từ chối, lỗi ngoài React) báo một câu chung, gộp các lỗi lặp lại (src/app/errors.ts).
  useEffect(() => onAppError(() => showToast({ text: APP_ERROR_TEXT, keep: true, long: true })), [showToast]);

  const value = useMemo<UIValue>(
    () => ({
      today,
      setToday,
      tab,
      setTab,
      month,
      setMonth,
      habitMonth,
      setHabitMonth,
      add,
      openAdd,
      closeAdd,
      addDate,
      setAddDate,
      pages,
      push,
      pop,
      popAll,
      sheet,
      openSheet,
      closeSheet,
      toast,
      showToast,
      hideToast,
      card,
      setCard,
      round,
      setRound,
      ledger,
      openLedger,
    }),
    [today, tab, month, habitMonth, add, openAdd, closeAdd, addDate, pages, push, pop, popAll, sheet, openSheet, closeSheet, toast, showToast, hideToast, card, round, ledger, openLedger],
  );
  return <UIContext.Provider value={value}>{children}</UIContext.Provider>;
}

export function useUI(): UIValue {
  const v = useContext(UIContext);
  if (!v) throw new Error('useUI phải nằm trong UIProvider');
  return v;
}
