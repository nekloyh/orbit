/**
 * Thêm giao dịch (thiết kế "AddTransaction"): khối kem với số tiền; 5 loại giao dịch luôn thấy (D-55):
 * Chi · Thu · Chuyển ví · Quỹ · Vay nợ, mỗi loại một nhóm chip; ghi chú, ngày (Hôm qua một chạm) và ví (chạm để đổi),
 * bàn phím số, nút lưu. Thay màn Nhập cũ (F-01…F-08, F-40…F-44, N-03).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useRecorder } from '../../app/actions';
import { useCategories, useDebts, useGoals, useLinkedTxs, useMonthTxs, usePeopleNames, usePlan, useQuickAdds, useSettings, useTxsSince, useWallets } from '../../app/hooks';
import { type AddRoute, useUI } from '../../app/ui';
import { billsOf, incomeStatus, keptIncomeMonth } from '../../domain/budget';
import { addDays, formatDayShort, monthEnd, monthOf, monthStart, toISODate } from '../../domain/dates';
import { INCOME_WALLET_ID, SALARY_CATEGORY_ID } from '../../domain/defaults';
import { usableWallet } from '../../domain/wallets';
import { KIND_LABELS } from '../../domain/exportFormats';
import { type DebtStatus, debtStatuses, goalBalance, openDebts } from '../../domain/ledgers';
import { type KeypadKey, formatCompact, formatNumber, formatVND } from '../../domain/money';
import { guessCategory, parseLine } from '../../domain/parseLine';
import { categoriesByUsage, noteSuggestions } from '../../domain/suggest';
import type { Category, DebtDirection, FixedItem, Transaction, TxKind } from '../../domain/types';
import {
  addTransaction,
  addTransfer,
  createDebt,
  createGoal,
  deleteDebt,
  deleteGoal,
  deleteTransaction,
  dismissInsight,
  duplicateTransaction,
  payBill,
  receiveIncome,
  recordDebtPayment,
  restoreTransaction,
  saveToGoal,
  updateSettings,
  updateTransaction,
  walletName,
} from '../../db/repo';
import { db } from '../../db/schema';
import { glyphOf } from '../ledger/txDisplay';
import { AltAmountButton, amountSize, FRESH_TINT, FreshCaption, useAmountInput } from '../../ui/AmountField';
import { Button, Chip, DateChip, InlineNameChip, Segmented } from '../../ui/controls';
import { ChunkBoundary } from '../../ui/ChunkBoundary';
import { Icon } from '../../ui/Icon';
import { Keypad } from '../../ui/Keypad';
// Phần AI và bảng nhập bằng câu tải khi cần, không nằm trong gói chính (B-05).
const SentenceSheet = lazy(() => import('./SentenceSheet').then((m) => ({ default: m.SentenceSheet })));
const SplitSheet = lazy(() => import('../split/SplitSheet').then((m) => ({ default: m.SplitSheet })));

type AddTab = 'chi' | 'thu' | 'chuyen' | 'quy' | 'no';

const TABS: { value: AddTab; label: string }[] = [
  { value: 'chi', label: 'Chi' },
  { value: 'thu', label: 'Thu' },
  { value: 'chuyen', label: 'Chuyển ví' },
  { value: 'quy', label: 'Quỹ' },
  { value: 'no', label: 'Vay nợ' },
];
const TAB_KIND: Record<AddTab, TxKind> = { chi: 'expense', thu: 'income', chuyen: 'transfer', quy: 'save', no: 'lend' };

function tabOf(kind: TxKind): AddTab {
  if (kind === 'income' || kind === 'refund') return 'thu';
  if (kind === 'transfer') return 'chuyen';
  if (kind === 'save') return 'quy';
  if (kind === 'lend' || kind === 'borrow' || kind === 'repay' || kind === 'collect') return 'no';
  return 'chi';
}

const SAVE_LABEL: Record<TxKind, string> = {
  expense: 'Lưu khoản chi',
  income: 'Lưu khoản thu',
  refund: 'Lưu tiền hoàn',
  save: 'Lưu khoản góp quỹ',
  lend: 'Lưu khoản cho vay',
  borrow: 'Lưu khoản đi vay',
  repay: 'Lưu khoản trả nợ',
  collect: 'Lưu khoản thu nợ',
  transfer: 'Lưu chuyển tiền',
};

/** Quỹ mới gõ tên ngay trong màn Thêm; quỹ chỉ được tạo khi lưu (D-55). */
const NEW_GOAL = 'new-goal';

type LocalSheet = null | 'sentence' | 'split';

const DEBT_KINDS = new Set<TxKind>(['lend', 'borrow', 'repay', 'collect']);

/** Sửa giao dịch (D-58): tab nào đổi được. Khoản vay nợ, chuyển ví, góp quỹ, khoản cố định, khoản chia tiền giữ loại. */
function editTabs(t: Transaction): AddTab[] {
  if (t.kind === 'transfer') return ['chuyen'];
  if (t.kind === 'save') return ['quy'];
  if (DEBT_KINDS.has(t.kind) || t.debtId) return ['no'];
  if (t.fixedItemId || t.splitId) return [t.goalId ? 'quy' : tabOf(t.kind)];
  return ['chi', 'thu', 'quy'];
}

/** Ngày ghi cho một việc của kế hoạch tháng: tháng này là hôm nay, tháng trước là ngày cuối tháng. */
function planDate(month: string, today: string): string {
  const current = monthOf(today);
  return month === current ? today : month < current ? monthEnd(month) : monthStart(month);
}

export function AddScreen({ route, onClose }: { route: AddRoute; onClose: () => void }) {
  const ui = useUI();
  const { today } = ui;
  const settings = useSettings();
  const categories = useCategories();
  const recent = useTxsSince(addDays(today, -30));
  const quickAdds = useQuickAdds();
  const goals = useGoals();
  const debts = useDebts();
  const linked = useLinkedTxs();
  const record = useRecorder();

  // D-58: mọi khoản tiền ghi ở một màn. Loại đầu tiên theo việc mở màn: hóa đơn, thu nhập dự kiến, khoản nợ, quỹ.
  const firstKind: TxKind = route.income ? 'income' : route.goal ? route.goal.mode : (route.kind ?? 'expense');
  const [tab, setTab] = useState<AddTab>(route.debtId ? 'no' : route.goal ? 'quy' : tabOf(firstKind));
  const [kind, setKind] = useState<TxKind>(firstKind);
  const { amount, prefill, press, alt, fresh } = useAmountInput();
  const editing = route.edit !== undefined;
  const editTx = useLiveQuery(async () => (route.edit ? ((await db.transactions.get(route.edit)) ?? null) : undefined), [route.edit]);
  const [ready, setReady] = useState(!editing);
  const [bill, setBill] = useState<{ month: string; fixedItemId: string } | null>(null); // khoản cố định đang trả (N5)
  const [incomeFor, setIncomeFor] = useState<string | null>(null); // tháng của thu nhập dự kiến đang ghi (N10)
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [picked, setPicked] = useState(false); // người dùng đã tự chọn danh mục
  const [target, setTarget] = useState<string | null>(null); // quỹ, người, khoản nợ hoặc ví đến
  const [newGoal, setNewGoal] = useState<string | null>(null);
  const [newPeople, setNewPeople] = useState<string[]>([]);
  const [loanDir, setLoanDir] = useState<'lend' | 'borrow'>('lend');
  const [due, setDue] = useState('');
  const [note, setNote] = useState('');
  const [noteFocus, setNoteFocus] = useState(false);
  // D-55: ngày ghi bù được giữ cho lần mở sau trong cùng phiên.
  // Mở từ nơi đã chọn ngày (lịch, Hôm nay) thì theo ngày đó; mở cho hôm nay thì bỏ ngày ghi bù cũ.
  // Việc của kế hoạch tháng (hóa đơn, thu nhập) ghi vào ngày của tháng đó; sửa giao dịch giữ ngày của giao dịch.
  const sticky = ui.addDate && ui.addDate <= today ? ui.addDate : null;
  const planMonth = route.bill?.month ?? route.income;
  const [date, setDateState] = useState(() =>
    route.date && route.date <= today ? route.date : planMonth ? planDate(planMonth, today) : editing ? today : (sticky ?? today),
  );
  useEffect(() => {
    if (route.date === today && ui.addDate) ui.setAddDate(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setDate = (d: string) => {
    if (!d || d > today) return;
    // Khoản cố định và thu nhập dự kiến thuộc kế hoạch của một tháng: sang tháng khác thì bỏ liên kết, chip của tháng mới hiện lại.
    if (monthOf(d) !== monthOf(date)) {
      setBill(null);
      setIncomeFor(null);
    }
    setDateState(d);
    if (!editing) ui.setAddDate(d === today ? null : d);
    // Hạn trả không được trước ngày cho vay.
    if (due && due < d) setDue('');
  };
  const [walletId, setWalletId] = useState<string | null>(null); // null: ví tự chọn theo D-55
  const [sheet, setSheet] = useState<LocalSheet>(null);
  const [aiGuess, setAiGuess] = useState<string | null>(null); // A-04: danh mục do AI đoán
  const [aiNote, setAiNote] = useState<string | null>(null); // A-06: vì sao AI không đoán
  const noteRef = useRef<HTMLInputElement>(null);
  // Hẹn ẩn nút lưu trong hàng ghi chú sau khi rời ô (để kịp bấm nút). Quay lại ô trước hạn thì hủy hẹn, nếu không nút biến mất dù ô đang gõ.
  const noteBlurTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (noteBlurTimer.current !== null) window.clearTimeout(noteBlurTimer.current);
  }, []);

  const plan = usePlan(monthOf(date));
  const monthTxs = useMonthTxs(monthOf(date));
  const wallets = useWallets();
  // Sửa giao dịch của ví đã ẩn: ví đó vẫn hiện để thấy đang chọn gì.
  const WALLETS = wallets.all.filter((w) => !w.archived || w.id === editTx?.walletId || w.id === editTx?.toWalletId);
  const [walletMenu, setWalletMenu] = useState(false); // nhiều hơn 3 ví: chạm ô ví mở danh sách chip
  const lastWallet = usableWallet(settings?.lastWalletId, wallets.all);
  // D-55: ví mặc định là ví của khoản gần nhất cùng danh mục; không có thì thu nhập vào ví nhận lương của kế hoạch,
  // còn lại theo ví lần trước.
  const walletFor = (cat: string | null, k: TxKind): string => {
    // Thu nhập dự kiến vào đúng ví nhận đã đặt trong kế hoạch.
    if (k === 'income' && incomeFor) return usableWallet(plan?.incomeWalletId ?? INCOME_WALLET_ID, wallets.all);
    if ((k === 'expense' || k === 'income' || k === 'refund') && cat && recent) {
      let best: Transaction | undefined;
      for (const t of recent) {
        // Ví đã ẩn không còn là ví mặc định cho khoản mới (D-60): bỏ qua, xét khoản kế tiếp.
        if (t.categoryId !== cat || t.kind !== k || !t.walletId || usableWallet(t.walletId, wallets.all) !== t.walletId) continue;
        if (!best || t.date > best.date || (t.date === best.date && t.createdAt > best.createdAt)) best = t;
      }
      if (best?.walletId) return best.walletId;
    }
    if (k === 'income') return usableWallet(plan?.incomeWalletId ?? INCOME_WALLET_ID, wallets.all);
    return lastWallet;
  };
  const wallet = walletId ?? walletFor(categoryId, kind);
  const otherWallet = (from: string) => (WALLETS.find((w) => w.id !== from) ?? WALLETS[0]!).id;
  // Đến 3 ví thì chạm là đổi sang ví kế tiếp; nhiều hơn thì mở danh sách chip (D-59).
  const cycleWallet = () => {
    if (WALLETS.length > 3) return setWalletMenu((m) => !m);
    const i = WALLETS.findIndex((w) => w.id === wallet);
    setWalletId(WALLETS[(i + 1) % WALLETS.length]!.id);
  };
  // Mở thẳng Chuyển ví (từ trang Ví): chọn sẵn ví đến khác ví đi.
  useEffect(() => {
    if (kind === 'transfer' && target === null && settings) setTarget(otherWallet(wallet));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, settings === undefined]);
  const activeGoals = goals.filter((g) => !g.archived);
  const statuses = useMemo(() => debtStatuses(debts, linked, today), [debts, linked, today]);
  const openList = openDebts(statuses);
  const loanPeople = useMemo(() => debts.filter((d) => !d.split).map((d) => d.person), [debts]);
  const people = usePeopleNames();
  const knownLoanPeople = [...new Set([...loanPeople, ...newPeople])];
  const allTxs = useLiveQuery(async () => (noteFocus ? db.transactions.toArray() : undefined), [noteFocus]);

  // F-40: xếp danh mục theo số lần dùng, tính một lần khi mở màn để chip không đổi chỗ dưới ngón tay.
  const catType = kind === 'income' ? 'income' : 'expense';
  const catSignature = categories.map((c) => `${c.id}:${c.order}:${c.archived ? 1 : 0}`).join(',');
  const recentLoaded = recent !== undefined;
  const orderedIds = useMemo(
    () => categoriesByUsage(categories, recent ?? [], catType, today).map((c) => c.id),
    // cố ý không phụ thuộc `recent`
    [catType, today, catSignature, recentLoaded],
  );
  const usedCats = orderedIds.flatMap((id) => categories.find((c) => c.id === id) ?? []);
  // Đang sửa: giữ chip danh mục đã lưu trữ của giao dịch, để thấy danh mục đang có (như bảng Sửa cũ).
  const editCat = editTx ? categories.find((c) => c.id === editTx.categoryId && c.archived && c.type === catType) : undefined;
  const orderedCats = editCat ? [...usedCats, editCat] : usedCats;

  // Chọn sẵn danh mục dùng nhiều nhất, như thiết kế; người dùng chạm chip khác để đổi.
  useEffect(() => {
    if (!picked && (kind === 'expense' || kind === 'income' || kind === 'refund')) setCategoryId(orderedIds[0] ?? null);
  }, [kind, orderedIds, picked]);

  // Đổi loại mà danh mục vẫn cùng nhóm (Chi ↔ Chi từ quỹ) thì giữ danh mục đã chọn.
  const changeKind = (k: TxKind) => {
    const sameCats = (k === 'income') === (kind === 'income');
    if (!sameCats) {
      setPicked(false);
      setAiGuess(null);
    }
    if (k !== 'income') setIncomeFor(null);
    if (k !== 'expense') setBill(null);
    setWalletMenu(false);
    setKind(k);
  };
  const switchTab = (t: AddTab) => {
    if (t === tab) return;
    setTab(t);
    setBill(null);
    // Đang sửa một khoản chi/thu: tab Quỹ chỉ đổi thành chi từ quỹ, không thành khoản góp quỹ.
    changeKind(t === 'no' ? loanDir : t === 'quy' && editTx ? editTx.kind === 'save' ? 'save' : 'expense' : TAB_KIND[t]);
    // Ví đi của Chuyển ví là ví đang chọn tay hoặc ví lần trước, không phải ví theo danh mục của tab cũ.
    const from = walletId ?? lastWallet;
    setTarget(t === 'quy' ? (activeGoals[0]?.id ?? null) : t === 'chuyen' ? otherWallet(from) : null);
  };
  const setGoalMode = (k: 'save' | 'expense') => {
    changeKind(k);
    if (k === 'expense' && target === NEW_GOAL) setTarget(activeGoals[0]?.id ?? null);
  };
  const pickOpenDebt = (s: DebtStatus) => {
    setKind(s.debt.direction === 'lent' ? 'collect' : 'repay');
    setTarget(s.debt.id);
    if (amount === 0 || fresh) prefill(s.remaining);
  };
  const pickLoanDir = (k: 'lend' | 'borrow') => {
    setLoanDir(k);
    if (kind === 'collect' || kind === 'repay') setTarget(null);
    setKind(k);
  };
  const pickPerson = (p: string) => {
    setKind(loanDir);
    setTarget(p);
  };
  const pickCategory = (c: Category) => {
    setCategoryId(c.id);
    setPicked(true);
    setAiGuess(null);
  };
  // N5: chip hóa đơn chưa trả gắn khoản chi với khoản cố định, để "Còn lại để tiêu" không trừ hai lần.
  const pickBill = (item: FixedItem, month: string) => {
    if (bill?.fixedItemId === item.id) return setBill(null);
    setBill({ month, fixedItemId: item.id });
    setCategoryId(item.categoryId);
    setPicked(true);
    setAiGuess(null);
    if (amount === 0 || fresh) prefill(item.amount);
  };
  // N10: chip thu nhập dự kiến ghi "Đã nhận" của kế hoạch tháng, vào ví nhận của kế hoạch.
  const pickIncome = (month: string, expected: number) => {
    if (incomeFor) return setIncomeFor(null);
    setIncomeFor(month);
    setWalletId(null);
    const salary = categories.find((c) => c.id === SALARY_CATEGORY_ID && !c.archived);
    if (salary) {
      setCategoryId(salary.id);
      setPicked(true);
    }
    if (amount === 0 || fresh) prefill(expected);
  };

  // Mở màn với việc cụ thể (D-58): điền sẵn khi dữ liệu đã đọc xong, một lần.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    if (route.edit !== undefined) {
      if (editTx === undefined) return;
      started.current = true;
      if (editTx === null) {
        onClose();
        ui.showToast({ text: 'Giao dịch không còn tồn tại' });
        return;
      }
      const t = editTx;
      setTab(editTabs(t)[0] === 'quy' || (t.kind === 'expense' && t.goalId) ? 'quy' : tabOf(t.kind));
      setKind(t.kind);
      prefill(t.amount);
      setCategoryId(t.categoryId);
      setPicked(true);
      setNote(t.note);
      setDateState(t.date);
      setWalletId(t.walletId ?? null);
      setTarget(t.kind === 'transfer' ? (t.toWalletId ?? null) : (t.goalId ?? t.debtId ?? null));
      setReady(true);
      return;
    }
    if (route.bill || route.income) {
      if (plan === undefined || categories.length === 0) return;
      started.current = true;
      const item = route.bill && plan?.fixedItems.find((f) => f.id === route.bill!.fixedItemId);
      if (item) pickBill(item, route.bill!.month);
      if (route.income && plan && plan.expectedIncome > 0) pickIncome(route.income, plan.expectedIncome);
      return;
    }
    if (route.debtId) {
      // Chờ giao dịch của khoản nợ đọc xong (trước đó số còn lại là 0).
      const s = statuses.find((x) => x.debt.id === route.debtId);
      if (!s || s.remaining <= 0) return;
      started.current = true;
      pickOpenDebt(s);
      return;
    }
    if (route.goal) setTarget(route.goal.id);
    started.current = true;
  });

  const withCategory = kind === 'expense' || kind === 'income' || kind === 'refund';
  const newLoan = kind === 'lend' || kind === 'borrow';
  const goalSpend = tab === 'quy' && kind === 'expense';
  const canSave =
    amount > 0 &&
    (withCategory
      ? !!categoryId && (!goalSpend || (!!target && target !== NEW_GOAL))
      : kind === 'transfer'
        ? !!target && target !== wallet
        : kind === 'save'
          ? !!target && (target !== NEW_GOAL || !!newGoal)
          : !!target);

  /** catOverride: danh mục đoán từ ghi chú khi lưu từ thanh trên bàn phím iOS (N9), lúc ô ghi chú chưa mất tiêu điểm. */
  const save = async (catOverride?: string | null) => {
    if (!canSave) return;
    const [a, d, n, w] = [amount, date, note.trim(), wallet];
    const cat = catOverride ?? categoryId;
    const catName = categories.find((c) => c.id === cat)?.name ?? '';
    if (editTx) {
      onClose();
      await updateTransaction(editTx.id, {
        kind,
        amount: a,
        categoryId: withCategory ? cat : editTx.categoryId,
        date: d,
        note: n,
        goalId: kind === 'save' || goalSpend ? target! : undefined,
        walletId: w,
        toWalletId: kind === 'transfer' ? target! : undefined,
        incomeMonth: keptIncomeMonth({ kind, date: d, incomeMonth: editTx.incomeMonth }),
      });
      ui.showToast({ text: 'Đã lưu thay đổi' });
      return;
    }
    // D-55: chỉ khoản chi tự chọn ví mới đổi ví mặc định (ghi lương vào Ngân hàng không làm khoản cà phê sau thành Ngân hàng).
    if (kind === 'expense' && walletId && walletId !== settings?.lastWalletId) void updateSettings({ lastWalletId: walletId });
    onClose();
    if (bill && kind === 'expense' && !goalSpend && bill.month === monthOf(d)) {
      const item = plan?.fixedItems.find((f) => f.id === bill.fixedItemId);
      await record(() => payBill(bill.month, bill.fixedItemId, a, d, Date.now(), { walletId: w, note: n, categoryId: cat ?? undefined }), item?.name ?? catName);
    } else if (incomeFor && kind === 'income' && incomeFor === monthOf(d)) {
      // Ghi rồi thì thẻ nhắc W-10 của tháng đó không cần nữa.
      const c = ui.card;
      if (c?.type === 'insight' && c.insight.ruleId === 'W-10' && c.insight.subject === incomeFor) {
        ui.setCard(null);
        void dismissInsight(c.logId);
      }
      await record(() => receiveIncome(incomeFor, a, d, w, Date.now(), { categoryId: cat, note: n }), `Thu nhập tháng ${Number(incomeFor.slice(5, 7))}`);
    } else if (withCategory) {
      const goalId = goalSpend ? target! : undefined;
      const label = kind === 'refund' ? `Hoàn tiền ${catName}` : goalId ? `${catName} (chi từ quỹ)` : catName;
      await record(() => addTransaction({ kind, amount: a, categoryId: cat, date: d, note: n, goalId, walletId: w }), label);
    } else if (kind === 'save') {
      if (target === NEW_GOAL) {
        const name = newGoal!;
        await record(
          async () => saveToGoal((await createGoal({ name, target: 0 })).id, a, d, Date.now(), w, n),
          `Góp ${name} (quỹ mới)`,
          async (t) => deleteGoal(t.goalId!),
        );
      } else {
        const g = activeGoals.find((x) => x.id === target);
        await record(() => saveToGoal(target!, a, d, Date.now(), w, n), `Góp ${g?.name ?? 'quỹ'}`);
      }
    } else if (kind === 'transfer') {
      const to = target!;
      await record(() => addTransfer(w, to, a, d, n), `${walletName(w)} → ${walletName(to)}`);
    } else if (kind === 'lend' || kind === 'borrow') {
      const direction: DebtDirection = kind === 'lend' ? 'lent' : 'borrowed';
      await record(
        async () => (await createDebt({ person: target!, direction, note: n, dueDate: due && due >= d ? due : undefined }, a, d, Date.now(), w)).tx,
        `${kind === 'lend' ? 'Cho vay' : 'Vay'} ${target}`,
        async (t) => deleteDebt(t.debtId!),
      );
    } else {
      const s = statuses.find((x) => x.debt.id === target);
      await record(() => recordDebtPayment(target!, a, d, Date.now(), w, n), `${kind === 'repay' ? 'Trả nợ' : 'Thu nợ'} ${s?.debt.person ?? ''}`);
    }
  };

  const remove = async () => {
    if (!editTx) return;
    onClose();
    const removed = await deleteTransaction(editTx.id);
    if (removed) ui.showToast({ text: `Đã xóa ${formatVND(removed.amount)}`, undo: () => restoreTransaction(removed) });
  };
  const duplicate = async () => {
    if (!editTx) return;
    onClose();
    const copy = await duplicateTransaction(editTx.id, today);
    if (copy) ui.showToast({ text: 'Đã nhân bản sang hôm nay', undo: () => deleteTransaction(copy.id) });
  };
  // G-10: khoản của một lần chia. Xóa riêng khoản này làm lệch phần còn lại, nên có nút xóa cả lần chia.
  const [removingSplit, setRemovingSplit] = useState(false);
  const removeSplit = async () => {
    if (!editTx?.splitId || removingSplit) return; // chạm hai lần: lần sau không còn gì để xóa và làm mất nút Hoàn tác thật
    setRemovingSplit(true);
    const { deleteSplit, restoreSplit } = await import('../../db/splits');
    const removed = await deleteSplit(editTx.splitId);
    onClose();
    if (removed.txs.length === 0 && !removed.split) return;
    ui.showToast({
      text: `Đã xóa lần chia${removed.split?.note ? ` "${removed.split.note}"` : ''} (${removed.txs.length} khoản)`,
      undo: () => restoreSplit(removed),
    });
  };

  // Bàn phím vật lý khi dùng thử trên máy tính.
  const latest = useRef({ save, onClose });
  latest.current = { save, onClose };
  useEffect(() => {
    if (sheet || ui.sheet) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
      if (e.key === 'Escape') return latest.current.onClose();
      if (e.key === 'Enter') return void latest.current.save();
      const key: KeypadKey | null = /^[0-9]$/.test(e.key) ? (e.key as KeypadKey) : e.key === 'Backspace' ? 'back' : null;
      if (!key) return;
      e.preventDefault();
      press(key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sheet, ui.sheet]);

  // Gợi ý khi gõ ghi chú (F-43) và nhập một dòng "phở 45k" (F-63).
  const history = allTxs ?? recent ?? [];
  // Gợi ý theo lịch sử chỉ cho khoản chi, khoản thu thường (không cho chi từ quỹ, hoàn tiền).
  const canSuggest = noteFocus && (tab === 'chi' || (tab === 'thu' && kind === 'income')) && note.trim() !== '';
  const suggestions = canSuggest ? noteSuggestions(note, history, categories, 3).filter((s) => s.kind === kind) : [];
  // Ghi chú là câu chia tiền ("trà sữa 120 chia 3"): không gợi ý "Điền" (sẽ lấy nhầm số 3), bấm Chia để đọc cả câu.
  // Cùng quy tắc với mentionsSplitWord (domain/splitSentence), viết lại ở đây để gói chính không mang bộ tách câu.
  const splitNote = /(?:^|[^\p{L}])chia(?![\p{L}])/iu.test(note.normalize('NFC'));
  // Số do app điền sẵn (fresh) vẫn được thay bằng lựa chọn sau; số người dùng đã gõ thì giữ (D-54).
  // Đang sửa: số đã lưu do người dùng gõ, gợi ý ghi chú và "Điền" không được thay (chỉ bàn phím số thay được).
  const appFilled = fresh && !editing;
  const parsedRaw = canSuggest && (amount === 0 || appFilled) && !splitNote ? parseLine(note, categories, history) : null;
  // "Điền" không được đổi sang loại mà giao dịch đang sửa không cho đổi (khoản cố định, khoản chia tiền).
  const parsed = parsedRaw && (!editTx || editTabs(editTx).includes(parsedRaw.kind === 'income' ? 'thu' : 'chi')) ? parsedRaw : null;
  const now = useRef({ picked, note, kind });
  now.current = { picked, note, kind };
  const applyNote = () => {
    if (picked || !note.trim() || (kind !== 'expense' && kind !== 'income')) return;
    const g = guessCategory(note, categories.filter((c) => c.type === kind), history);
    if (g) {
      setCategoryId(g);
      setAiGuess(null);
      return;
    }
    void guessWithAI(note.trim(), kind);
  };
  // Ô ghi chú mất tiêu điểm ngay trong lúc bấm "Điền"/gợi ý, trước khi React cập nhật ghi chú mới:
  // đoán sau khi cập nhật xong, bằng applyNote của lần vẽ mới nhất.
  const applyNoteRef = useRef(applyNote);
  applyNoteRef.current = applyNote;
  // A-04: lịch sử và từ khóa không đoán được thì hỏi model nhỏ (chỉ gửi ghi chú và tên danh mục).
  const guessWithAI = async (n: string, k: 'expense' | 'income') => {
    const mods = await Promise.all([import('../../ai/client'), import('../../ai/features'), import('../../ai/openai')]).catch(() => null);
    if (!mods) return; // gói AI không tải được (mất mạng lần đầu): giữ cách đoán trên máy
    const [{ aiAvailable, askAI }, { acceptCategory, categorizeRequest, mentionsDebt, mentionsSplit }, { FAIL_TEXT }] = mods;
    if (mentionsSplit(n)) {
      // D-48: ghi chú kiểu "vé bowling 400 chia với Hoàng" có tên người: không gửi lên AI.
      if (now.current.note.trim() === n && (await aiAvailable('categorize'))) setAiNote('Ghi chú có chia tiền nên chỉ đoán trên máy.');
      return;
    }
    if (mentionsDebt(n, people)) {
      // D-23: ghi chú có vay nợ hoặc tên người trong sổ nợ không gửi lên AI.
      if (now.current.note.trim() === n && (await aiAvailable('categorize'))) setAiNote('Ghi chú có vay nợ nên chỉ đoán trên máy.');
      return;
    }
    const r = await askAI({
      feature: 'categorize',
      ...categorizeRequest(n, k, categories),
      accept: (d: unknown) => (typeof (d as { category?: unknown })?.category === 'string' ? { id: acceptCategory(d, k, categories) } : null),
    });
    const cur = now.current;
    if (cur.picked || cur.note.trim() !== n || cur.kind !== k) return;
    if (r.ok && r.data.id) {
      setCategoryId(r.data.id);
      setAiGuess(r.data.id);
      setAiNote(null);
    } else if (!r.ok && r.reason !== 'no-key' && r.reason !== 'off') {
      setAiNote(FAIL_TEXT[r.reason]);
    }
  };

  const amountText = formatNumber(amount);
  // Ghi chú có chữ "chia" thì mở được bảng Chia trước khi gõ số (bảng đọc cả câu).
  // Khoản cố định đang chọn: bảng Chia không giữ liên kết khoản cố định, nên không chia (bỏ chọn chip để chia).
  const canSplit = !bill && (amount > 0 || splitNote);

  const catChip = (c: Category) => (
    <Chip key={c.id} selected={c.id === categoryId} onClick={() => pickCategory(c)}>
      {/* D-67: chip danh mục có emoji như hình đầu dòng (D-62); emoji ẩn với VoiceOver, tên đọc như cũ. */}
      <span aria-hidden="true" className="mr-1">
        {glyphOf(c.icon, c.name)}
      </span>
      {c.name}
      {aiGuess === c.id && c.id === categoryId && (
        <span className="ml-1 opacity-80" data-testid="ai-guess">
          · AI đoán
        </span>
      )}
    </Chip>
  );
  const caption = (text: string) => <p className="chu-thich m-0 mb-1.5 text-chu-phu">{text}</p>;

  const tabOptions = editTx ? TABS.filter((t) => editTabs(editTx).includes(t.value)) : TABS;
  const shownGoals = goals.filter((g) => !g.archived || g.id === editTx?.goalId);
  const unpaidBills = !editing && plan && monthTxs ? billsOf(plan, monthTxs, today).filter((b) => b.paidAmount === null) : [];
  // Cùng mốc ngày bắt đầu dùng với Ngân sách và "Cần làm" (D-40).
  const startDate = settings ? toISODate(new Date(settings.installedAt)) : undefined;
  const income = !editing && plan && monthTxs ? incomeStatus(plan, monthTxs, today, startDate) : null;
  // D-40: tháng đã có khoản thu thì nói rõ, để không ghi trùng thu nhập dự kiến.
  const incomeAlready = incomeFor !== null && kind === 'income' && income && income.recorded > 0 ? income : null;
  const showIncomeChip = !!income && (incomeFor !== null || !income.covered);
  // N9: bàn phím iOS che bàn phím số và nút lưu khi gõ ghi chú. Nút lưu nằm ngay trong hàng ghi chú (iOS luôn giữ
  // hàng đang gõ trong tầm nhìn, ngay trên bàn phím), ghi rõ danh mục sẽ lưu, kể cả danh mục đoán từ ghi chú.
  const barGuess =
    noteFocus && !picked && note.trim() && (kind === 'expense' || kind === 'income')
      ? guessCategory(note, categories.filter((c) => c.type === kind), history)
      : null;
  const barCat = categories.find((c) => c.id === (barGuess ?? categoryId));

  if (!ready) return null;
  return (
    <div
      className="anim-sheet-in fixed inset-0 z-[35] flex flex-col bg-vang"
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'Sửa giao dịch' : 'Thêm giao dịch'}
    >
      <section className="pt-safe shrink-0 bg-vang px-4 pb-10">
        <header className="flex h-11 items-center justify-between gap-2">
          <button type="button" aria-label="Đóng" onClick={onClose} className="press -ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center text-muc">
            <Icon name="close" size={24} />
          </button>
          <span className="min-w-0 truncate text-[13px] font-semibold" data-testid="add-context">
            {editing ? 'Sửa giao dịch' : date !== today ? `Ghi bù · ${formatDayShort(date, today)}` : ''}
          </span>
          {editing ? (
            <button
              type="button"
              aria-label="Nhân bản sang hôm nay"
              onClick={() => void duplicate()}
              className="press -mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center text-muc"
            >
              <Icon name="copy" size={22} />
            </button>
          ) : (
            <button
              type="button"
              aria-label="Nhập bằng câu"
              onClick={() => setSheet('sentence')}
              className="press -mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center text-muc"
              data-testid="open-sentence"
            >
              <Icon name="sentence" size={24} />
            </button>
          )}
        </header>
        <div className="mt-1 flex items-baseline justify-center gap-1.5 whitespace-nowrap" aria-live="polite">
          <span
            className={`font-so font-extrabold tracking-[-1px] tabular ${amount ? '' : 'text-muc/35'} ${fresh ? FRESH_TINT : ''}`}
            style={{ fontSize: amountSize(amountText), lineHeight: '56px' }}
            data-testid="amount-preview"
            data-fresh={fresh || undefined}
          >
            {amountText}
          </span>
          <span className="don-vi">₫</span>
        </div>
        <div className="flex justify-center">
          <AltAmountButton alt={alt} />
          {!alt && fresh && <FreshCaption />}
        </div>
      </section>

      {/* D-67: tờ giấy gối 28 pt lên dải Trăng như các tab (bản final: màn Ghi toàn trang). */}
      <div
        className="relative -mt-7 flex min-h-0 flex-1 flex-col gap-2 rounded-t-[28px] bg-giay px-4 pt-4 shadow-[0_-0.5px_0_rgba(23,23,43,0.06)]"
        style={{ paddingBottom: 'max(12px, var(--home))' }}
        data-testid="add-paper"
      >
        <Segmented fit label="Loại giao dịch" value={tab} onChange={switchTab} options={tabOptions} />
        <div className="min-h-[52px] flex-1 overflow-y-auto overscroll-contain pt-1.5" data-testid="add-chips">
          {tab === 'chi' && (
            <>
              {!editing && quickAdds.length > 0 && (
                <div className="-mx-4 -mt-1 mb-1 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]" aria-label="Ghi nhanh">
                  {quickAdds.map((q) => (
                    <Chip
                      key={q.id}
                      action
                      className="inline-flex items-center gap-1 bg-vang/70!"
                      onClick={() => {
                        onClose();
                        void record(
                          () =>
                            addTransaction({
                              kind: 'expense',
                              amount: q.amount,
                              categoryId: q.categoryId,
                              note: q.note,
                              date,
                              walletId: walletId ?? walletFor(q.categoryId, 'expense'),
                            }),
                          q.label,
                        );
                      }}
                    >
                      {q.label} {formatCompact(q.amount)}
                    </Chip>
                  ))}
                </div>
              )}
              {unpaidBills.length > 0 && (
                <div className="-mx-4 mb-2 flex items-center gap-2 overflow-x-auto px-4 [scrollbar-width:none]" role="group" aria-label="Hóa đơn chưa trả">
                  <span className="shrink-0 text-[13px] font-semibold">Chưa trả</span>
                  {unpaidBills.map((b) => (
                    <Chip key={b.item.id} selected={bill?.fixedItemId === b.item.id} onClick={() => pickBill(b.item, plan!.month)} className="shrink-0">
                      {b.item.name} <span className=" opacity-70">{formatCompact(b.item.amount)}</span>
                    </Chip>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2" role="group" aria-label="Danh mục">
                {orderedCats.map(catChip)}
                <Chip dashed onClick={() => ui.openSheet({ name: 'category-edit', type: 'expense' })}>
                  Thêm danh mục
                </Chip>
              </div>
            </>
          )}
          {tab === 'thu' && (
            <>
              <Segmented
                label="Loại khoản thu"
                value={kind === 'refund' ? 'refund' : 'income'}
                onChange={changeKind}
                options={[
                  { value: 'income', label: 'Thu nhập' },
                  { value: 'refund', label: 'Hoàn tiền' },
                ]}
                className="mb-2.5"
              />
              {kind === 'income' && showIncomeChip && (
                <div className="mb-2 flex items-center gap-2" role="group" aria-label="Thu nhập dự kiến">
                  <span className="shrink-0 text-[13px] font-semibold">Kế hoạch</span>
                  <Chip selected={incomeFor !== null} onClick={() => pickIncome(plan!.month, plan!.expectedIncome)}>
                    Thu nhập tháng {Number(plan!.month.slice(5, 7))} <span className=" opacity-70">{formatCompact(plan!.expectedIncome)}</span>
                  </Chip>
                </div>
              )}
              {incomeAlready && (
                <p className="chu-thich m-0 mb-2 font-semibold" role="status" data-testid="income-already">
                  Tháng {Number(incomeFor!.slice(5, 7))} đã ghi thu {formatVND(incomeAlready.recorded)}
                  {incomeAlready.received !== null ? `, trong đó "Đã nhận" ${formatVND(incomeAlready.received)}` : ''}. Chỉ lưu nếu đây là khoản khác.
                </p>
              )}
              <div className="flex flex-wrap gap-2" role="group" aria-label="Danh mục">
                {orderedCats.map(catChip)}
                {kind === 'income' && (
                  <Chip dashed onClick={() => ui.openSheet({ name: 'category-edit', type: 'income' })}>
                    Thêm nguồn thu
                  </Chip>
                )}
              </div>
            </>
          )}
          {tab === 'chuyen' && (
            <div className="flex flex-col gap-2.5">
              {(['from', 'to'] as const).map((end) => (
                <div key={end} className="flex flex-wrap items-center gap-2" role="group" aria-label={end === 'from' ? 'Từ ví' : 'Đến ví'}>
                  <span className="w-8 text-[13px] font-semibold">{end === 'from' ? 'Từ' : 'Đến'}</span>
                  {WALLETS.map((w) => (
                    <Chip
                      key={w.id}
                      selected={end === 'from' ? w.id === wallet : w.id === target}
                      onClick={() => {
                        // Chọn trùng ví ở đầu kia thì đổi chỗ hai ví.
                        if (end === 'from') {
                          if (w.id === target) setTarget(wallet);
                          setWalletId(w.id);
                        } else {
                          if (w.id === wallet) setWalletId(target ?? otherWallet(w.id));
                          setTarget(w.id);
                        }
                      }}
                    >
                      {w.name}
                    </Chip>
                  ))}
                </div>
              ))}
            </div>
          )}
          {tab === 'quy' && (
            <>
              <Segmented
                label="Góp hay chi quỹ"
                value={kind === 'expense' ? 'expense' : 'save'}
                onChange={setGoalMode}
                options={(
                  [
                    { value: 'save', label: 'Góp vào quỹ' },
                    { value: 'expense', label: 'Chi từ quỹ' },
                  ] as const
                ).filter((o) => !editTx || (o.value === 'save') === (editTx.kind === 'save'))}
                className="mb-2.5"
              />
              <div className="flex flex-wrap gap-2" role="group" aria-label="Quỹ">
                {shownGoals.map((g) => (
                  <Chip key={g.id} selected={g.id === target} onClick={() => setTarget(g.id)}>
                    {g.name} <span className=" opacity-70">{formatCompact(goalBalance(g.id, linked))}</span>
                  </Chip>
                ))}
                {!editing && kind === 'save' && newGoal && (
                  <Chip selected={target === NEW_GOAL} onClick={() => setTarget(NEW_GOAL)}>
                    {newGoal} <span className=" opacity-70">quỹ mới</span>
                  </Chip>
                )}
                {!editing && kind === 'save' && (
                  <InlineNameChip
                    label="+ Quỹ mới"
                    placeholder="Tên quỹ"
                    onSubmit={(name) => {
                      setNewGoal(name);
                      setTarget(NEW_GOAL);
                    }}
                  />
                )}
              </div>
              {kind === 'expense' && (
                <>
                  <p className="chu-thich mt-2 mb-1.5 text-chu-phu">
                    {shownGoals.length ? 'Không trừ vào tiền tiêu tháng này.' : 'Chưa có quỹ.'}
                  </p>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Danh mục">
                    {orderedCats.map(catChip)}
                  </div>
                </>
              )}
            </>
          )}
          {tab === 'no' && editTx && (
            // Sửa khoản vay nợ: người và chiều vay giữ nguyên, chỉ sửa số tiền, ngày, ví, ghi chú.
            <p className="m-0 text-[15px] leading-[22px]" data-testid="edit-debt">
              <b>{KIND_LABELS[kind]}</b> · {debts.find((d) => d.id === target)?.person ?? ''}
            </p>
          )}
          {tab === 'no' && !editTx && (
            <>
              {openList.length > 0 && (
                <>
                  {caption('Đang mở')}
                  <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Khoản đang mở">
                    {openList.map((st) => (
                      <Chip key={st.debt.id} selected={st.debt.id === target} onClick={() => pickOpenDebt(st)}>
                        {st.debt.direction === 'lent' ? 'Thu' : 'Trả'} · {st.debt.person}{' '}
                        <span className=" opacity-70">
                          còn {formatCompact(st.remaining)}
                          {st.debt.split ? ' · chia tiền' : ''}
                        </span>
                      </Chip>
                    ))}
                  </div>
                </>
              )}
              <div className="mb-2.5 flex items-center justify-between gap-3">
                <p className="chu-thich m-0 text-chu-phu">Khoản mới</p>
                {/* Đang ghi trả/thu một khoản đang mở thì không ô nào sáng, tránh tưởng là khoản cho vay mới. */}
                <Segmented
                  label="Khoản vay mới"
                  value={newLoan ? loanDir : null}
                  onChange={pickLoanDir}
                  options={[
                    { value: 'lend', label: 'Cho vay' },
                    { value: 'borrow', label: 'Đi vay' },
                  ]}
                />
              </div>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Người">
                {knownLoanPeople.map((p) => (
                  <Chip key={p} selected={newLoan && p === target} onClick={() => pickPerson(p)}>
                    {p}
                  </Chip>
                ))}
                <InlineNameChip
                  label="+ Người mới"
                  placeholder="Tên người"
                  onSubmit={(name) => {
                    setNewPeople((ps) => (ps.includes(name) ? ps : [...ps, name]));
                    pickPerson(name);
                  }}
                />
                {newLoan && (
                  <DateChip value={due} min={date} onChange={(d) => setDue(d && d < date ? '' : d)} label="Ngày hẹn trả" selected={!!due}>
                    {due ? `Hẹn ${formatDayShort(due, today)}` : 'Hẹn trả'}
                  </DateChip>
                )}
              </div>
            </>
          )}
          {aiNote && (
            <p className="chu-thich mt-2 mb-0 text-chu-phu" role="status" data-testid="ai-note">
              {aiNote}
            </p>
          )}
          {editTx?.fixedItemId && <p className="chu-thich mt-2 mb-0 text-chu-phu">Khoản cố định của kế hoạch tháng.</p>}
          {editTx?.splitId && (
            <div className="mt-2 flex flex-wrap items-center gap-x-3" data-testid="edit-split">
              <p className="chu-thich m-0 text-chu-phu">Thuộc một lần chia tiền.</p>
              <Button variant="ghost" className="text-vuot" disabled={removingSplit} onClick={() => void removeSplit()}>
                Xóa cả lần chia
              </Button>
            </div>
          )}
        </div>

        <div className="relative shrink-0">
          {noteFocus && (parsed || suggestions.length > 0) && (
            <div className="absolute inset-x-0 bottom-full z-10 border-t border-ke-nhat bg-giay" data-testid="note-suggestions">
              {parsed && (
                <button
                  type="button"
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => {
                    prefill(parsed.amount);
                    setNote(parsed.note);
                    if (parsed.kind !== kind) switchTab(parsed.kind === 'income' ? 'thu' : 'chi');
                    if (parsed.categoryId) {
                      setCategoryId(parsed.categoryId);
                      setPicked(true);
                    }
                    noteRef.current?.blur();
                  }}
                  className="flex h-12 w-full items-center gap-2 border-b border-ke-nhat text-left"
                >
                  <span className="text-[13px] font-semibold">Điền</span>
                  <span className="min-w-0 flex-1 truncate text-[15px]">
                    {parsed.note || 'Không ghi chú'}
                    {parsed.categoryId && <span className="text-chu-phu"> {categories.find((c) => c.id === parsed.categoryId)?.name}</span>}
                  </span>
                  <span className="text-[15px] font-semibold tabular">{formatNumber(parsed.amount)}</span>
                </button>
              )}
              {suggestions.map((s) => (
                <button
                  key={s.note + s.categoryId}
                  type="button"
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setNote(s.note);
                    setCategoryId(s.categoryId);
                    setPicked(true);
                    if (amount === 0 || appFilled) prefill(s.amount);
                    noteRef.current?.blur();
                  }}
                  className="flex h-12 w-full items-center gap-2 border-b border-ke-nhat text-left last:border-b-0 active:bg-nen-phim"
                >
                  <span className="min-w-0 flex-1 truncate text-[15px]">
                    {s.note} <span className="text-[13px] text-chu-phu">{categories.find((c) => c.id === s.categoryId)?.name}</span>
                  </span>
                  <span className="text-[15px] font-semibold tabular">{formatNumber(s.amount)}</span>
                </button>
              ))}
            </div>
          )}
          <div className="flex h-11 items-center border-b border-ke-nhat">
            <input
              ref={noteRef}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                setAiNote(null);
                setAiGuess(null); // nhãn "AI đoán" chỉ đúng cho ghi chú đã gửi
              }}
              onFocus={() => {
                if (noteBlurTimer.current !== null) window.clearTimeout(noteBlurTimer.current);
                noteBlurTimer.current = null;
                setNoteFocus(true);
              }}
              onBlur={() => {
                noteBlurTimer.current = window.setTimeout(() => {
                  noteBlurTimer.current = null;
                  setNoteFocus(false);
                }, 150);
                window.setTimeout(() => applyNoteRef.current(), 0);
              }}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              enterKeyHint="done"
              placeholder="Ghi chú"
              aria-label="Ghi chú"
              className="h-11 min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] text-muc outline-none placeholder:text-chu-phu"
            />
            {noteFocus && (
              <button
                type="button"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => (canSave ? void save(barGuess) : noteRef.current?.blur())}
                className="press relative h-9 max-w-[60%] shrink-0 truncate rounded-full bg-muc px-3 text-[13px] font-semibold text-giay before:absolute before:inset-x-0 before:-inset-y-[4px]"
                data-testid="keyboard-save"
              >
                {canSave ? `Lưu ${formatCompact(amount)}${withCategory && barCat ? ` · ${barCat.name}` : ''}` : 'Xong'}
              </button>
            )}
          </div>
          <div className="flex h-11 items-center justify-between gap-2 border-b border-ke-nhat">
            <div className="flex min-w-0 items-center gap-2">
              <DateChip value={date} max={today} onChange={setDate} label="Chọn ngày">
                <Icon name="calendar" size={16} stroke={1.8} />
                <span data-testid="add-date">{formatDayShort(date, today)}</span>
              </DateChip>
              {date === today ? (
                <Chip action onClick={() => setDate(addDays(today, -1))}>
                  Hôm qua
                </Chip>
              ) : (
                <Chip action onClick={() => setDate(today)}>
                  Hôm nay
                </Chip>
              )}
            </div>
            {kind !== 'transfer' && (
              <div className="relative flex min-w-0 shrink">
                {walletMenu && WALLETS.length > 3 && (
                  <div className="absolute right-0 bottom-full z-10 mb-1 flex w-[calc(100vw-32px)] max-w-[343px] flex-wrap justify-end gap-2 rounded-[18px] bg-giay p-2 shadow-[0_0_0_0.5px_rgba(23,23,43,0.08),0_10px_28px_-12px_rgba(23,23,43,0.35)]" role="group" aria-label="Chọn ví" data-testid="wallet-menu">
                    {WALLETS.map((w) => (
                      <Chip
                        key={w.id}
                        selected={w.id === wallet}
                        onClick={() => {
                          setWalletId(w.id);
                          setWalletMenu(false);
                        }}
                      >
                        {w.name}
                      </Chip>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  onClick={cycleWallet}
                  aria-label={`Ví: ${walletName(wallet)}, chạm để đổi ví`}
                  className="press flex h-11 min-w-0 shrink items-center gap-1.5 text-[15px] font-semibold whitespace-nowrap"
                  data-testid="add-wallet"
                >
                  <Icon name="wallet" size={18} stroke={1.8} className="shrink-0" />
                  <span className="truncate">{walletName(wallet)}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="shrink-0">
          <Keypad onKey={press} />
        </div>
        <div className="flex shrink-0 gap-2">
          {editing ? (
            <Button variant="secondary" onClick={() => void remove()} className="w-24 shrink-0 text-vuot">
              Xóa
            </Button>
          ) : (
            tab === 'chi' && (
              <Button variant="secondary" disabled={!canSplit} onClick={() => setSheet('split')} className="w-24 shrink-0" data-testid="open-split">
                Chia
              </Button>
            )
          )}
          <Button block disabled={!canSave} onClick={() => void save()} data-testid="add-save">
            {editing ? 'Lưu thay đổi' : bill && kind === 'expense' ? 'Lưu đã trả' : incomeFor && kind === 'income' ? (incomeAlready ? 'Lưu thu thêm' : 'Lưu đã nhận') : SAVE_LABEL[kind]}
          </Button>
        </div>
      </div>

      {sheet === 'sentence' && (
        <ChunkBoundary onClose={() => setSheet(null)}>
          <Suspense fallback={null}>
            <SentenceSheet
              categories={categories}
              history={history}
              people={people}
              loanPeople={loanPeople}
              walletId={walletId ?? lastWallet}
              onClose={() => setSheet(null)}
              onSaved={onClose}
            />
          </Suspense>
        </ChunkBoundary>
      )}
      {sheet === 'split' && (
        <ChunkBoundary onClose={() => setSheet(null)}>
          <Suspense fallback={null}>
            <SplitSheet
              draft={{ total: amount, note: note.trim(), categoryId, categoryPicked: picked, date, walletId: wallet }}
              categories={categories}
              history={history}
              onClose={() => setSheet(null)}
              people={people}
              onSaved={({ walletId: used }) => {
                // Như lưu khoản chi thường: chỉ ví người dùng tự chọn mới thành ví mặc định lần sau (D-55).
                if ((walletId !== null || used !== wallet) && used !== settings?.lastWalletId) void updateSettings({ lastWalletId: used });
                onClose();
              }}
            />
          </Suspense>
        </ChunkBoundary>
      )}
    </div>
  );
}
