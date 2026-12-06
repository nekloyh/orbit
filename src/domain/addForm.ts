/**
 * Màn Ghi (đợt 6, v0.16.3): trạng thái biểu mẫu và mọi lần đổi trạng thái, thuần (không React, Dexie, DOM).
 * Màn gửi việc người dùng vừa làm (`AddAction`); điều phải đọc từ kho (quỹ đầu tiên, ví nhận khác ví đi, danh mục Lương…)
 * đi kèm việc đó. Ghi vào sổ, đóng màn, thông báo vẫn ở màn (src/features/add/AddScreen.tsx).
 */
import { missingForSave, NEW_GOAL } from './addSave';
import { monthOf } from './dates';
import { INCOME_WALLET_ID } from './defaults';
import { type AmountEntry, type KeypadKey, altEntry, amountFromInput, entryOf, pressEntry } from './money';
import type { DebtStatus } from './ledgers';
import type { QuickItem } from './quick';
import type { FixedItem, Transaction, TxKind } from './types';
import { type Wallet, usableWallet } from './wallets';

/** Năm tab của thẻ chọn loại khoản ("Chi ⌄", D-71). */
export type AddTab = 'chi' | 'thu' | 'chuyen' | 'quy' | 'no';

export const TAB_KIND: Record<AddTab, TxKind> = { chi: 'expense', thu: 'income', chuyen: 'transfer', quy: 'save', no: 'lend' };

const DEBT_KINDS: readonly TxKind[] = ['lend', 'borrow', 'repay', 'collect'];

export function tabOf(kind: TxKind): AddTab {
  if (kind === 'income' || kind === 'refund') return 'thu';
  if (kind === 'transfer') return 'chuyen';
  if (kind === 'save') return 'quy';
  return DEBT_KINDS.includes(kind) ? 'no' : 'chi';
}

/** Sửa giao dịch (D-58): tab nào đổi được. Khoản vay nợ, chuyển ví, góp quỹ, khoản cố định, khoản chia tiền giữ loại. */
export function editTabs(t: Transaction): AddTab[] {
  if (t.kind === 'transfer') return ['chuyen'];
  if (t.kind === 'save') return ['quy'];
  if (DEBT_KINDS.includes(t.kind) || t.debtId) return ['no'];
  if (t.fixedItemId || t.splitId) return [t.goalId ? 'quy' : tabOf(t.kind)];
  return ['chi', 'thu', 'quy'];
}

/** Loại khoản có danh mục: chi, thu, hoàn tiền. */
export const hasCategory = (k: TxKind) => k === 'expense' || k === 'income' || k === 'refund';

/** Một khoản vừa điền từ Nhập nhanh (D-81): nhãn "AI điền" hay "Tách trên máy", câu nghe được. */
export interface Filled {
  heard: string | null;
  unsure: boolean;
  ai: boolean;
}

export interface AddForm {
  tab: AddTab;
  kind: TxKind;
  /** Số đang gõ (domain/money.ts: AmountEntry). */
  entry: AmountEntry;
  categoryId: string | null;
  /** Người dùng đã tự chọn danh mục: không chọn sẵn, không đoán đè. */
  picked: boolean;
  /** A-04: danh mục do AI đoán. */
  aiGuess: string | null;
  /** A-06: vì sao AI không đoán, hay Nhập nhanh chỉ tách trên máy. */
  aiNote: string | null;
  /** Quỹ, người, khoản nợ hoặc ví đến. `NEW_GOAL`: quỹ mới đang gõ tên. */
  target: string | null;
  newGoal: string | null;
  loanDir: 'lend' | 'borrow';
  /** null: ví tự chọn theo D-55. */
  walletId: string | null;
  /** Hơn 3 ví: thẻ chọn ví đang mở (D-59). */
  walletMenu: boolean;
  /** Khoản cố định đang trả (N5). */
  bill: { month: string; fixedItemId: string } | null;
  /** Tháng của thu nhập dự kiến đang ghi (N10). */
  incomeFor: string | null;
  date: string;
  /** Ngày hẹn trả của khoản vay mới; '' là không hẹn. */
  due: string;
  note: string;
  filled: Filled | null;
  /** Đang sửa một giao dịch đã lưu: số đã lưu do người dùng gõ, gợi ý ghi chú không thay. */
  edit: boolean;
  /** Đã điền sẵn theo việc mở màn (D-58). */
  started: boolean;
  /** Bộ (loại, danh sách danh mục, đã tự chọn) mà lần chọn sẵn danh mục gần nhất đã áp. */
  autoKey: string;
}

export function initialForm(o: { tab: AddTab; kind: TxKind; date: string; walletId: string | null; edit: boolean }): AddForm {
  return {
    ...o,
    entry: entryOf(0),
    categoryId: null,
    picked: false,
    aiGuess: null,
    aiNote: null,
    target: null,
    newGoal: null,
    loanDir: 'lend',
    walletMenu: false,
    bill: null,
    incomeFor: null,
    due: '',
    note: '',
    filled: null,
    started: false,
    autoKey: '',
  };
}

/** Điều tab mới cần biết: quỹ đầu tiên (tab Quỹ), ví đến (Chuyển ví), loại của giao dịch đang sửa. */
export interface TabCtx {
  goal?: string | null;
  to?: string | null;
  editKind?: TxKind;
}

export type AddAction =
  | { type: 'key'; key: KeypadKey }
  | { type: 'alt' }
  | { type: 'kind'; kind: TxKind }
  | ({ type: 'tab'; tab: AddTab } & TabCtx)
  | { type: 'goalMode'; mode: 'save' | 'expense'; goal: string | null }
  | { type: 'category'; id: string }
  | { type: 'guess'; id: string; ai: boolean }
  | { type: 'auto'; key: string; first: string | null }
  /** N5: trả một khoản cố định. `due`: số còn phải trả (đã trả một phần, quyết định 1); không có thì số của kế hoạch. */
  | { type: 'bill'; item: FixedItem; month: string; due?: number }
  | { type: 'unbill' }
  | { type: 'income'; month: string; expected: number; salary: string | null }
  | { type: 'openDebt'; debt: DebtStatus }
  | { type: 'loanDir'; dir: 'lend' | 'borrow' }
  | { type: 'person'; name: string }
  | { type: 'target'; target: string | null }
  | { type: 'newGoal'; name: string }
  | { type: 'wallet'; id: string }
  | { type: 'walletMenu'; open?: boolean }
  /** Chuyển ví: chọn ví đi (`wallet`: ví đi hiện tại). Trùng ví đến thì đổi chỗ hai ví. */
  | { type: 'from'; id: string; wallet: string }
  /** Chuyển ví: chọn ví đến. Trùng ví đi thì ví đi thành ví đến cũ, hoặc `other` (một ví khác `id`). */
  | { type: 'to'; id: string; wallet: string; other: string }
  | { type: 'date'; date: string; today: string }
  | { type: 'due'; due: string }
  | { type: 'note'; note: string }
  | { type: 'aiNote'; note: string | null }
  /** "Điền" từ một dòng "phở 45k" (F-63). */
  | { type: 'parsed'; amount: number; note: string; kind: TxKind; categoryId: string | null }
  /** Gợi ý ghi chú theo lịch sử (F-43). */
  | { type: 'suggest'; amount: number; note: string; categoryId: string }
  /** Nhập nhanh tách được đúng một khoản (D-81). */
  | { type: 'fill'; item: QuickItem; filled: Filled; aiNote: string | null; today: string }
  | { type: 'unfill' }
  /** Điền sẵn theo việc mở màn, một lần: các trường, số tiền, rồi các việc kèm theo (chọn hóa đơn, khoản nợ…). */
  | { type: 'start'; set?: Partial<AddForm>; amount?: number; then?: AddAction[] };

export const amountOf = (s: AddForm) => amountFromInput(s.entry.input);

/** Số đang có là số app điền sẵn hoặc chưa có số: chọn hóa đơn, khoản nợ, thu nhập dự kiến thì điền số của nó (D-54). */
const free = (s: AddForm) => amountOf(s) === 0 || s.entry.fresh;

const prefill = (s: AddForm, amount: number, when = true): AddForm => (when ? { ...s, entry: entryOf(amount) } : s);

/** Đổi loại; danh mục vẫn cùng nhóm (Chi ↔ Chi từ quỹ) thì giữ danh mục đã chọn. */
function changeKind(s: AddForm, kind: TxKind): AddForm {
  const sameCats = (kind === 'income') === (s.kind === 'income');
  return {
    ...s,
    kind,
    picked: sameCats && s.picked,
    aiGuess: sameCats ? s.aiGuess : null,
    incomeFor: kind === 'income' ? s.incomeFor : null,
    bill: kind === 'expense' ? s.bill : null,
    walletMenu: false,
  };
}

function switchTab(s: AddForm, tab: AddTab, c: TabCtx): AddForm {
  if (tab === s.tab) return s;
  // Đang sửa một khoản chi/thu: tab Quỹ chỉ đổi thành chi từ quỹ, không thành khoản góp quỹ.
  const kind = tab === 'no' ? s.loanDir : tab === 'quy' && c.editKind ? (c.editKind === 'save' ? 'save' : 'expense') : TAB_KIND[tab];
  return { ...changeKind({ ...s, tab, bill: null }, kind), target: tab === 'quy' ? (c.goal ?? null) : tab === 'chuyen' ? (c.to ?? null) : null };
}

/** Ngày ghi được: không trống, không sau hôm nay. */
export const okDate = (d: string, today: string) => !!d && d <= today;

function setDate(s: AddForm, date: string, today: string): AddForm {
  if (!okDate(date, today)) return s;
  // Khoản cố định và thu nhập dự kiến thuộc kế hoạch của một tháng: sang tháng khác thì bỏ liên kết, chip của tháng mới hiện lại.
  const moved = monthOf(date) !== monthOf(s.date);
  return {
    ...s,
    date,
    bill: moved ? null : s.bill,
    incomeFor: moved ? null : s.incomeFor,
    // Hạn trả không được trước ngày cho vay.
    due: s.due && s.due < date ? '' : s.due,
  };
}

export function addFormReducer(s: AddForm, a: AddAction): AddForm {
  switch (a.type) {
    case 'key': {
      const n = { ...s, entry: pressEntry(s.entry, a.key) };
      // Xóa hết số thì nhãn "AI điền" không còn đúng.
      return amountOf(n) === 0 ? { ...n, filled: null } : n;
    }
    case 'alt':
      return { ...s, entry: altEntry(s.entry) };
    case 'kind':
      return changeKind(s, a.kind);
    case 'tab':
      return switchTab(s, a.tab, a);
    case 'goalMode': {
      const n = changeKind(s, a.mode);
      return a.mode === 'expense' && s.target === NEW_GOAL ? { ...n, target: a.goal } : n;
    }
    case 'category':
      return { ...s, categoryId: a.id, picked: true, aiGuess: null };
    case 'guess':
      return a.ai ? { ...s, categoryId: a.id, aiGuess: a.id, aiNote: null } : { ...s, categoryId: a.id, aiGuess: null };
    case 'auto':
      // Chọn sẵn danh mục dùng nhiều nhất khi loại, danh sách hay việc tự chọn đổi; người dùng chạm chip khác để đổi.
      return { ...s, autoKey: a.key, categoryId: !s.picked && hasCategory(s.kind) ? a.first : s.categoryId };
    case 'bill': {
      // Chip hóa đơn chưa trả gắn khoản chi với khoản cố định, để "Còn lại để tiêu" không trừ hai lần. Chạm lại là bỏ.
      const { item } = a;
      if (s.bill?.fixedItemId === item.id) return { ...s, bill: null };
      const n = { ...s, bill: { month: a.month, fixedItemId: item.id }, categoryId: item.categoryId, picked: true, aiGuess: null };
      return prefill(n, a.due ?? item.amount, free(s));
    }
    case 'unbill':
      return { ...s, bill: null };
    case 'income':
      if (s.incomeFor) return { ...s, incomeFor: null };
      // N10: thu nhập dự kiến vào ví nhận của kế hoạch (ví tự chọn), danh mục Lương nếu còn dùng.
      return prefill(
        { ...s, incomeFor: a.month, walletId: null, ...(a.salary ? { categoryId: a.salary, picked: true } : {}) },
        a.expected,
        free(s),
      );
    case 'openDebt': {
      const { debt, remaining } = a.debt;
      return prefill({ ...s, kind: debt.direction === 'lent' ? 'collect' : 'repay', target: debt.id }, remaining, free(s));
    }
    case 'loanDir':
      return { ...s, loanDir: a.dir, kind: a.dir, target: s.kind === 'collect' || s.kind === 'repay' ? null : s.target };
    case 'person':
      return { ...s, kind: s.loanDir, target: a.name };
    case 'target':
      return { ...s, target: a.target };
    case 'newGoal':
      return { ...s, newGoal: a.name, target: NEW_GOAL };
    case 'wallet':
      return { ...s, walletId: a.id, walletMenu: false };
    case 'walletMenu':
      return { ...s, walletMenu: a.open ?? !s.walletMenu };
    case 'from':
      return { ...s, target: a.id === s.target ? a.wallet : s.target, walletId: a.id };
    case 'to':
      return { ...s, walletId: a.id === a.wallet ? (s.target ?? a.other) : s.walletId, target: a.id };
    case 'date':
      return setDate(s, a.date, a.today);
    case 'due':
      return { ...s, due: a.due && a.due < s.date ? '' : a.due };
    case 'note':
      // Nhãn "AI đoán" và lời giải thích chỉ đúng cho ghi chú đã gửi.
      return { ...s, note: a.note, aiNote: null, aiGuess: null };
    case 'aiNote':
      return { ...s, aiNote: a.note };
    case 'parsed': {
      let n = prefill({ ...s, note: a.note }, a.amount);
      if (a.kind !== s.kind) n = switchTab(n, a.kind === 'income' ? 'thu' : 'chi', {});
      return a.categoryId ? { ...n, categoryId: a.categoryId, picked: true } : n;
    }
    case 'suggest':
      // Số do app điền sẵn vẫn được thay; số người dùng đã gõ, số đã lưu của giao dịch đang sửa thì giữ (D-54).
      return prefill({ ...s, note: a.note, categoryId: a.categoryId, picked: true }, a.amount, amountOf(s) === 0 || (s.entry.fresh && !s.edit));
    case 'fill': {
      const { item } = a;
      const tab = item.kind === 'income' ? 'thu' : 'chi';
      // Ảnh chuyển khoản tiền vào: sang tab Thu.
      let n = tab !== s.tab ? switchTab(s, tab, {}) : s.kind !== item.kind ? changeKind(s, item.kind) : s;
      n = prefill({ ...n, note: item.note }, item.amount);
      if (item.categoryId) n = { ...n, categoryId: item.categoryId, picked: true, aiGuess: null };
      n = setDate(n, item.date, a.today);
      if (item.fixedItemId && item.kind === 'expense') n = { ...n, bill: { month: monthOf(item.date), fixedItemId: item.fixedItemId } };
      return { ...n, filled: amountOf(n) === 0 ? null : a.filled, aiNote: a.aiNote };
    }
    case 'unfill':
      return { ...s, filled: null };
    case 'start': {
      let n: AddForm = { ...s, ...a.set, started: true };
      if (a.amount) n = prefill(n, a.amount);
      for (const b of a.then ?? []) n = addFormReducer(n, b);
      return n;
    }
  }
}

/** Tab Quỹ, "Chi từ quỹ": không trừ vào tiền tiêu tháng này. */
export const fromGoal = (s: AddForm) => s.tab === 'quy' && s.kind === 'expense';

/** Còn thiếu gì để lưu (addSave.ts): `null` là lưu được. */
export function formMissing(s: AddForm, c: { wallet: string; goals: number; wallets: number }): string | null {
  return missingForSave({ amount: amountOf(s), kind: s.kind, categoryId: s.categoryId, fromGoal: fromGoal(s), target: s.target, newGoal: s.newGoal, ...c });
}

/**
 * D-55: ví mặc định của khoản mới. Thu nhập dự kiến (N10) vào ví nhận của kế hoạch. Chi, thu, hoàn tiền theo ví của khoản
 * gần nhất cùng loại và danh mục (ví đã ẩn không còn là ví mặc định, D-60: bỏ qua, xét khoản kế tiếp). Không có thì thu nhập
 * vào ví nhận của kế hoạch, còn lại theo ví lần trước (`last`).
 */
export function defaultWallet(
  cat: string | null,
  kind: TxKind,
  c: { incomeFor: string | null; recent: Transaction[] | undefined; wallets: Wallet[]; incomeWallet: string | undefined; last: string },
): string {
  const income = () => usableWallet(c.incomeWallet ?? INCOME_WALLET_ID, c.wallets);
  if (kind === 'income' && c.incomeFor) return income();
  if (hasCategory(kind) && cat && c.recent) {
    let best: Transaction | undefined;
    for (const t of c.recent) {
      if (t.categoryId !== cat || t.kind !== kind || !t.walletId || usableWallet(t.walletId, c.wallets) !== t.walletId) continue;
      if (!best || t.date > best.date || (t.date === best.date && t.createdAt > best.createdAt)) best = t;
    }
    if (best?.walletId) return best.walletId;
  }
  return kind === 'income' ? income() : c.last;
}
