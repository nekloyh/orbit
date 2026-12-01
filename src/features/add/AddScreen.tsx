/**
 * Thêm giao dịch (thiết kế "AddTransaction"): khối kem với số tiền; 5 loại giao dịch luôn thấy (D-55):
 * Chi · Thu · Chuyển ví · Quỹ · Vay nợ, mỗi loại một nhóm chip; ghi chú, ngày (Hôm qua một chạm) và ví (chạm để đổi),
 * bàn phím số, nút lưu. Thay màn Nhập cũ (F-01…F-08, F-40…F-44, N-03).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useRecorder } from '../../app/actions';
import { useCategories, useDebts, useGoals, useLinkedTxs, usePeopleNames, usePlan, useQuickAdds, useSettings, useTxsSince } from '../../app/hooks';
import { type AddRoute, useUI } from '../../app/ui';
import { addDays, formatDayShort, monthOf } from '../../domain/dates';
import { INCOME_WALLET_ID } from '../../domain/defaults';
import { type DebtStatus, debtStatuses, goalBalance, openDebts } from '../../domain/ledgers';
import { type KeypadKey, formatCompact, formatNumber } from '../../domain/money';
import { guessCategory, parseLine } from '../../domain/parseLine';
import { categoriesByUsage, noteSuggestions } from '../../domain/suggest';
import type { Category, DebtDirection, Transaction, TxKind } from '../../domain/types';
import {
  WALLETS,
  addTransaction,
  addTransfer,
  createDebt,
  createGoal,
  deleteDebt,
  deleteGoal,
  recordDebtPayment,
  saveToGoal,
  updateSettings,
  walletName,
} from '../../db/repo';
import { db } from '../../db/schema';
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

  const [tab, setTab] = useState<AddTab>(tabOf(route.kind ?? 'expense'));
  const [kind, setKind] = useState<TxKind>(route.kind ?? 'expense');
  const { amount, prefill, press, alt, fresh } = useAmountInput();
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
  const sticky = ui.addDate && ui.addDate <= today ? ui.addDate : null;
  const [date, setDateState] = useState(route.date && route.date <= today ? route.date : (sticky ?? today));
  useEffect(() => {
    if (route.date === today && ui.addDate) ui.setAddDate(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setDate = (d: string) => {
    if (!d || d > today) return;
    setDateState(d);
    ui.setAddDate(d === today ? null : d);
    // Hạn trả không được trước ngày cho vay.
    if (due && due < d) setDue('');
  };
  const [walletId, setWalletId] = useState<string | null>(null); // null: ví tự chọn theo D-55
  const [sheet, setSheet] = useState<LocalSheet>(null);
  const [aiGuess, setAiGuess] = useState<string | null>(null); // A-04: danh mục do AI đoán
  const [aiNote, setAiNote] = useState<string | null>(null); // A-06: vì sao AI không đoán
  const noteRef = useRef<HTMLInputElement>(null);

  const plan = usePlan(monthOf(date));
  const lastWallet = settings?.lastWalletId ?? 'cash';
  // D-55: ví mặc định là ví của khoản gần nhất cùng danh mục; không có thì thu nhập vào ví nhận lương của kế hoạch,
  // còn lại theo ví lần trước.
  const walletFor = (cat: string | null, k: TxKind): string => {
    if ((k === 'expense' || k === 'income' || k === 'refund') && cat && recent) {
      let best: Transaction | undefined;
      for (const t of recent) {
        if (t.categoryId !== cat || t.kind !== k || !t.walletId) continue;
        if (!best || t.date > best.date || (t.date === best.date && t.createdAt > best.createdAt)) best = t;
      }
      if (best?.walletId) return best.walletId;
    }
    if (k === 'income') return plan?.incomeWalletId ?? INCOME_WALLET_ID;
    return lastWallet;
  };
  const wallet = walletId ?? walletFor(categoryId, kind);
  const otherWallet = (from: string) => WALLETS.find((w) => w.id !== from)!.id;
  const cycleWallet = () => {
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
  const orderedCats = orderedIds.flatMap((id) => categories.find((c) => c.id === id) ?? []);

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
    setKind(k);
  };
  const switchTab = (t: AddTab) => {
    if (t === tab) return;
    setTab(t);
    changeKind(t === 'no' ? loanDir : TAB_KIND[t]);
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

  const save = async () => {
    if (!canSave) return;
    const [a, d, n, w] = [amount, date, note.trim(), wallet];
    const catName = categories.find((c) => c.id === categoryId)?.name ?? '';
    // D-55: chỉ khoản chi tự chọn ví mới đổi ví mặc định (ghi lương vào Ngân hàng không làm khoản cà phê sau thành Ngân hàng).
    if (kind === 'expense' && walletId && walletId !== settings?.lastWalletId) void updateSettings({ lastWalletId: walletId });
    onClose();
    if (withCategory) {
      const goalId = goalSpend ? target! : undefined;
      const label = kind === 'refund' ? `Hoàn tiền ${catName}` : goalId ? `${catName} (chi từ quỹ)` : catName;
      await record(() => addTransaction({ kind, amount: a, categoryId, date: d, note: n, goalId, walletId: w }), label);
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
  const parsed = canSuggest && (amount === 0 || fresh) && !splitNote ? parseLine(note, categories, history) : null;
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
  const canSplit = amount > 0 || splitNote;

  const catChip = (c: Category) => (
    <Chip key={c.id} selected={c.id === categoryId} onClick={() => pickCategory(c)}>
      {c.name}
      {aiGuess === c.id && c.id === categoryId && (
        <span className="ml-1 font-medium opacity-80" data-testid="ai-guess">
          · AI đoán
        </span>
      )}
    </Chip>
  );
  const caption = (text: string) => <p className="chu-thich m-0 mb-1.5 text-chu-phu">{text}</p>;

  return (
    <div className="anim-sheet-in fixed inset-0 z-[35] flex flex-col bg-vang" role="dialog" aria-modal="true" aria-label="Thêm giao dịch">
      <section className="pt-safe shrink-0 bg-vang px-4 pb-3">
        <header className="flex h-11 items-center justify-between gap-2">
          <button type="button" aria-label="Đóng" onClick={onClose} className="press -ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center text-muc">
            <Icon name="close" size={24} />
          </button>
          <span className="min-w-0 truncate text-[13px] font-semibold" data-testid="add-context">
            {date !== today ? `Ghi bù · ${formatDayShort(date, today)}` : ''}
          </span>
          <button
            type="button"
            aria-label="Nhập bằng câu"
            onClick={() => setSheet('sentence')}
            className="press -mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center text-muc"
            data-testid="open-sentence"
          >
            <Icon name="sentence" size={24} />
          </button>
        </header>
        <div className="mt-1 flex items-baseline justify-center gap-1.5 whitespace-nowrap" aria-live="polite">
          <span
            className={`font-so font-extrabold tracking-[-1px] tabular ${amount ? '' : 'text-muc/35'} ${fresh ? FRESH_TINT : ''}`}
            style={{ fontSize: amountSize(amountText, 64), lineHeight: '64px' }}
            data-testid="amount-preview"
            data-fresh={fresh || undefined}
          >
            {amountText}
          </span>
          <span className="text-[20px] font-bold">₫</span>
        </div>
        <div className="flex justify-center">
          <AltAmountButton alt={alt} />
          {!alt && fresh && <FreshCaption />}
        </div>
      </section>

      <div className="flex min-h-0 flex-1 flex-col gap-2 bg-giay px-4 pt-3" style={{ paddingBottom: 'max(12px, var(--home))' }}>
        <Segmented fit label="Loại giao dịch" value={tab} onChange={switchTab} options={TABS} />
        <div className="min-h-[52px] flex-1 overflow-y-auto overscroll-contain pt-1.5" data-testid="add-chips">
          {tab === 'chi' && (
            <>
              {quickAdds.length > 0 && (
                <div className="-mx-4 -mt-1 mb-1 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]" aria-label="Ghi nhanh">
                  {quickAdds.map((q) => (
                    <Chip
                      key={q.id}
                      action
                      className="inline-flex items-center gap-1 border-muc! bg-giay!"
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
                options={[
                  { value: 'save', label: 'Góp vào quỹ' },
                  { value: 'expense', label: 'Chi từ quỹ' },
                ]}
                className="mb-2.5"
              />
              <div className="flex flex-wrap gap-2" role="group" aria-label="Quỹ">
                {activeGoals.map((g) => (
                  <Chip key={g.id} selected={g.id === target} onClick={() => setTarget(g.id)}>
                    {g.name} <span className="font-medium opacity-70">{formatCompact(goalBalance(g.id, linked))}</span>
                  </Chip>
                ))}
                {kind === 'save' && newGoal && (
                  <Chip selected={target === NEW_GOAL} onClick={() => setTarget(NEW_GOAL)}>
                    {newGoal} <span className="font-medium opacity-70">quỹ mới</span>
                  </Chip>
                )}
                {kind === 'save' && (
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
                    {activeGoals.length ? 'Chi từ quỹ không trừ vào tiền tiêu tháng này.' : 'Chưa có quỹ nào. Góp vào quỹ trước rồi mới chi từ quỹ.'}
                  </p>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Danh mục">
                    {orderedCats.map(catChip)}
                  </div>
                </>
              )}
            </>
          )}
          {tab === 'no' && (
            <>
              {openList.length > 0 && (
                <>
                  {caption('Đang mở: chạm để ghi trả hoặc thu')}
                  <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Khoản đang mở">
                    {openList.map((st) => (
                      <Chip key={st.debt.id} selected={st.debt.id === target} onClick={() => pickOpenDebt(st)}>
                        {st.debt.direction === 'lent' ? 'Thu' : 'Trả'} · {st.debt.person}{' '}
                        <span className="font-medium opacity-70">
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
        </div>

        <div className="relative shrink-0">
          {noteFocus && (parsed || suggestions.length > 0) && (
            <div className="absolute inset-x-0 bottom-full z-10 border-t border-muc bg-giay" data-testid="note-suggestions">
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
                  <span className="text-[13px] font-bold">Điền</span>
                  <span className="min-w-0 flex-1 truncate text-[14px]">
                    {parsed.note || 'Không ghi chú'}
                    {parsed.categoryId && <span className="text-chu-phu"> {categories.find((c) => c.id === parsed.categoryId)?.name}</span>}
                  </span>
                  <span className="text-[14px] font-semibold tabular">{formatNumber(parsed.amount)}</span>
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
                    if (amount === 0 || fresh) prefill(s.amount);
                    noteRef.current?.blur();
                  }}
                  className="flex h-12 w-full items-center gap-2 border-b border-ke-nhat text-left last:border-b-0 active:bg-nen-phim"
                >
                  <span className="min-w-0 flex-1 truncate text-[14px]">
                    {s.note} <span className="text-[12px] text-chu-phu">{categories.find((c) => c.id === s.categoryId)?.name}</span>
                  </span>
                  <span className="text-[14px] font-semibold tabular">{formatNumber(s.amount)}</span>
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
              onFocus={() => setNoteFocus(true)}
              onBlur={() => {
                window.setTimeout(() => setNoteFocus(false), 150);
                window.setTimeout(() => applyNoteRef.current(), 0);
              }}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              enterKeyHint="done"
              placeholder="Ghi chú, không bắt buộc"
              aria-label="Ghi chú"
              className="h-11 min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] text-muc outline-none placeholder:text-chu-phu"
            />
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
              <button
                type="button"
                onClick={cycleWallet}
                aria-label={`Ví: ${walletName(wallet)}, chạm để đổi ví`}
                className="press flex h-11 min-w-0 shrink items-center gap-1.5 text-[14px] font-semibold whitespace-nowrap"
                data-testid="add-wallet"
              >
                <Icon name="wallet" size={18} stroke={1.8} className="shrink-0" />
                <span className="truncate">{walletName(wallet)}</span>
              </button>
            )}
          </div>
        </div>

        <div className="shrink-0">
          <Keypad onKey={press} />
        </div>
        <div className="flex shrink-0 gap-2">
          {tab === 'chi' && (
            <Button variant="secondary" disabled={!canSplit} onClick={() => setSheet('split')} className="w-24 shrink-0" data-testid="open-split">
              Chia
            </Button>
          )}
          <Button block disabled={!canSave} onClick={() => void save()}>
            {SAVE_LABEL[kind]}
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
