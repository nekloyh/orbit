/**
 * Thêm giao dịch (thiết kế "AddTransaction", "AddIncome"): khối Vàng với Chi tiêu/Thu nhập và số tiền,
 * chip danh mục, ghi chú, ngày và ví, bàn phím số, nút lưu. Thay màn Nhập cũ (F-01…F-08, F-40…F-44, N-03).
 * Loại khác (góp quỹ, vay nợ, hoàn tiền, chuyển ví) là chip có mũi tên: chạm để chọn quỹ / người / khoản nợ / ví đến.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { useRecorder } from '../../app/actions';
import { useCategories, useDebts, useGoals, useLinkedTxs, usePeopleNames, useQuickAdds, useSettings, useTxsSince } from '../../app/hooks';
import { type AddRoute, useUI } from '../../app/ui';
import { addDays, formatDayShort } from '../../domain/dates';
import { debtStatuses, goalBalance, openDebts } from '../../domain/ledgers';
import {
  type KeypadKey,
  formatCompact,
  formatNumber,
  inputFromAmount,
} from '../../domain/money';
import { guessCategory, parseLine } from '../../domain/parseLine';
import { categoriesByUsage, noteSuggestions } from '../../domain/suggest';
import type { Category, DebtDirection, TxKind } from '../../domain/types';
import { WALLETS, addTransaction, addTransfer, createDebt, deleteDebt, recordDebtPayment, saveToGoal, updateSettings, walletName } from '../../db/repo';
import { db } from '../../db/schema';
import { AltAmountButton, amountSize, useAmountInput } from '../../ui/AmountField';
import { Button, Chip, Segmented } from '../../ui/controls';
import { ChunkBoundary } from '../../ui/ChunkBoundary';
import { Icon } from '../../ui/Icon';
import { Keypad } from '../../ui/Keypad';
import { Sheet } from '../../ui/Sheet';
import { NewDebtSheet } from '../debts/NewDebtSheet';
import { NewGoalSheet } from '../goals/NewGoalSheet';
// Phần AI và bảng nhập bằng câu tải khi cần, không nằm trong gói chính (B-05).
const SentenceSheet = lazy(() => import('./SentenceSheet').then((m) => ({ default: m.SentenceSheet })));
const SplitSheet = lazy(() => import('../split/SplitSheet').then((m) => ({ default: m.SplitSheet })));

type Side = 'expense' | 'income';
type Extra = 'save' | 'lend' | 'repay' | 'transfer' | 'refund' | 'borrow' | 'collect';

const EXTRAS: Record<Side, { kind: Extra; label: string }[]> = {
  expense: [
    { kind: 'save', label: 'Góp quỹ' },
    { kind: 'lend', label: 'Cho vay' },
    { kind: 'repay', label: 'Trả nợ' },
    { kind: 'transfer', label: 'Chuyển ví' },
  ],
  income: [
    { kind: 'refund', label: 'Hoàn tiền' },
    { kind: 'borrow', label: 'Đi vay' },
    { kind: 'collect', label: 'Thu nợ' },
  ],
};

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

type LocalSheet = null | 'wallet' | 'new-debt' | 'new-goal' | 'sentence' | 'split';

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

  const [side, setSide] = useState<Side>(route.kind === 'income' ? 'income' : 'expense');
  const [kind, setKind] = useState<TxKind>(route.kind ?? 'expense');
  const { amount, setInput, press, alt } = useAmountInput();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [picked, setPicked] = useState(false); // người dùng đã tự chọn danh mục
  const [target, setTarget] = useState<string | null>(null); // quỹ, người hoặc khoản nợ
  const [note, setNote] = useState('');
  const [noteFocus, setNoteFocus] = useState(false);
  const [date, setDate] = useState(route.date && route.date <= today ? route.date : today);
  const [walletId, setWalletId] = useState<string | null>(null);
  const [fromGoal, setFromGoal] = useState<string | null>(null);
  const [sheet, setSheet] = useState<LocalSheet>(null);
  const [aiGuess, setAiGuess] = useState<string | null>(null); // A-04: danh mục do AI đoán
  const [aiNote, setAiNote] = useState<string | null>(null); // A-06: vì sao AI không đoán
  const noteRef = useRef<HTMLInputElement>(null);
  const wallet = walletId ?? settings?.lastWalletId ?? 'cash';
  const otherWallet = (from: string) => WALLETS.find((w) => w.id !== from)!.id;
  // Mở thẳng màn Chuyển ví (từ trang Ví): chọn sẵn ví đến khi đã biết ví đi.
  useEffect(() => {
    if (kind === 'transfer' && target === null && settings) setTarget(otherWallet(wallet));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, settings === undefined]);
  const activeGoals = goals.filter((g) => !g.archived);
  const statuses = useMemo(() => debtStatuses(debts, linked, today), [debts, linked, today]);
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

  const switchSide = (s: Side) => {
    setSide(s);
    setKind(s);
    setPicked(false);
    setTarget(null);
    setFromGoal(null);
  };
  const openExtra = (k: Extra) => {
    setKind(k);
    setPicked(false);
    setTarget(k === 'save' ? (activeGoals[0]?.id ?? null) : k === 'transfer' ? otherWallet(wallet) : null);
    if (k === 'transfer') setFromGoal(null);
  };
  const backToBase = () => {
    setKind(side);
    setPicked(false);
    setTarget(null);
  };
  const pickCategory = (c: Category) => {
    setCategoryId(c.id);
    setPicked(true);
    setAiGuess(null);
  };

  const canSave =
    amount > 0 &&
    (kind === 'expense' || kind === 'income' || kind === 'refund'
      ? !!categoryId
      : kind === 'transfer'
        ? !!target && target !== wallet
        : !!target);

  const save = async () => {
    if (!canSave) return;
    const [a, d, n, w] = [amount, date, note.trim(), wallet];
    const catName = categories.find((c) => c.id === categoryId)?.name ?? '';
    // Ví đi của lần chuyển ví không thành ví mặc định cho các khoản chi sau.
    if (kind !== 'transfer' && walletId && walletId !== settings?.lastWalletId) void updateSettings({ lastWalletId: walletId });
    onClose();
    if (kind === 'expense' || kind === 'income' || kind === 'refund') {
      const goalId = kind === 'expense' && fromGoal ? fromGoal : undefined;
      const label = kind === 'refund' ? `Hoàn tiền ${catName}` : goalId ? `${catName} (chi từ quỹ)` : catName;
      await record(() => addTransaction({ kind, amount: a, categoryId, date: d, note: n, goalId, walletId: w }), label);
    } else if (kind === 'save') {
      const g = activeGoals.find((x) => x.id === target);
      await record(() => saveToGoal(target!, a, d, Date.now(), w), `Góp ${g?.name ?? 'quỹ'}`);
    } else if (kind === 'transfer') {
      const to = target!;
      await record(() => addTransfer(w, to, a, d, n), `${walletName(w)} → ${walletName(to)}`);
    } else if (kind === 'lend' || kind === 'borrow') {
      const direction: DebtDirection = kind === 'lend' ? 'lent' : 'borrowed';
      await record(
        async () => (await createDebt({ person: target!, direction, note: n }, a, d, Date.now(), w)).tx,
        `${kind === 'lend' ? 'Cho vay' : 'Vay'} ${target}`,
        async (t) => deleteDebt(t.debtId!),
      );
    } else {
      const s = statuses.find((x) => x.debt.id === target);
      await record(() => recordDebtPayment(target!, a, d, Date.now(), w), `${kind === 'repay' ? 'Trả nợ' : 'Thu nợ'} ${s?.debt.person ?? ''}`);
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
  const canSuggest = noteFocus && (kind === 'expense' || kind === 'income') && note.trim() !== '';
  const suggestions = canSuggest ? noteSuggestions(note, history, categories, 3).filter((s) => s.kind === kind) : [];
  // Ghi chú là câu chia tiền ("trà sữa 120 chia 3"): không gợi ý "Điền" (sẽ lấy nhầm số 3), bấm Chia để đọc cả câu.
  // Cùng quy tắc với mentionsSplitWord (domain/splitSentence), viết lại ở đây để gói chính không mang bộ tách câu.
  const splitNote = /(?:^|[^\p{L}])chia(?![\p{L}])/iu.test(note.normalize('NFC'));
  const parsed = canSuggest && amount === 0 && !splitNote ? parseLine(note, categories, history) : null;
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
  const people = usePeopleNames();
  const loanPeople = useMemo(() => debts.filter((d) => !d.split).map((d) => d.person), [debts]);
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
  const isBase = kind === side;

  return (
    <div className="anim-sheet-in fixed inset-0 z-[35] flex flex-col bg-vang" role="dialog" aria-modal="true" aria-label="Thêm giao dịch">
      <section className="pt-safe shrink-0 bg-vang px-4 pb-3.5">
        <header className="flex h-11 items-center justify-between">
          <button type="button" aria-label="Đóng" onClick={onClose} className="press -ml-2.5 flex h-11 w-11 items-center justify-center text-muc">
            <Icon name="close" size={24} />
          </button>
          <Segmented
            label="Loại giao dịch"
            value={side}
            onChange={switchSide}
            options={[
              { value: 'expense', label: 'Chi tiêu' },
              { value: 'income', label: 'Thu nhập' },
            ]}
          />
          <button
            type="button"
            aria-label="Nhập bằng câu"
            onClick={() => setSheet('sentence')}
            className="press -mr-2.5 flex h-11 w-11 items-center justify-center text-muc"
            data-testid="open-sentence"
          >
            <Icon name="sentence" size={24} />
          </button>
        </header>
        <div className="mt-3 flex items-baseline justify-center gap-1.5 whitespace-nowrap" aria-live="polite">
          <span
            className={`font-so font-extrabold tracking-[-1px] tabular ${amount ? '' : 'text-muc/35'}`}
            style={{ fontSize: amountSize(amountText, 84), lineHeight: '84px' }}
            data-testid="amount-preview"
          >
            {amountText}
          </span>
          <span className="text-[26px] font-bold">₫</span>
        </div>
        <div className="flex justify-center">
          <AltAmountButton alt={alt} />
        </div>
      </section>

      <div className="flex min-h-0 flex-1 flex-col gap-3 bg-giay px-4 pt-3" style={{ paddingBottom: 'max(12px, var(--home))' }}>
        <div className="min-h-[52px] flex-1 overflow-y-auto overscroll-contain" data-testid="add-chips">
          {isBase && kind === 'expense' && quickAdds.length > 0 && (
            <div className="-mx-4 mb-2 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]" aria-label="Ghi nhanh">
              {quickAdds.map((q) => (
                <Chip
                  key={q.id}
                  dashed
                  className="!border-solid !border-muc !text-muc"
                  onClick={() => {
                    onClose();
                    void record(
                      () => addTransaction({ kind: 'expense', amount: q.amount, categoryId: q.categoryId, note: q.note, date, walletId: wallet }),
                      q.label,
                    );
                  }}
                >
                  {q.label} {formatCompact(q.amount)}
                </Chip>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2" role="group" aria-label={isBase ? 'Danh mục' : SAVE_LABEL[kind]}>
            {isBase ? (
              <>
                {orderedCats.map((c) => (
                  <Chip key={c.id} selected={c.id === categoryId} onClick={() => pickCategory(c)}>
                    {c.name}
                    {aiGuess === c.id && c.id === categoryId && (
                      <span className="ml-1 font-medium opacity-80" data-testid="ai-guess">
                        · AI đoán
                      </span>
                    )}
                  </Chip>
                ))}
                <Chip dashed onClick={() => ui.openSheet({ name: 'category-edit', type: side })}>
                  {side === 'income' ? 'Thêm nguồn thu' : 'Thêm danh mục'}
                </Chip>
                {EXTRAS[side].map((x) => (
                  <Chip key={x.kind} action onClick={() => openExtra(x.kind)} className="inline-flex items-center gap-1">
                    {x.label}
                    <Icon name="forward" size={14} stroke={2.5} />
                  </Chip>
                ))}
              </>
            ) : (
              <ExtraChips
                kind={kind as Extra}
                onBack={backToBase}
                categories={categories.filter((c) => c.type === 'expense' && !c.archived)}
                categoryId={categoryId}
                onCategory={pickCategory}
                target={target}
                onTarget={(id, remaining) => {
                  setTarget(id);
                  if (remaining && amount === 0) setInput(inputFromAmount(remaining));
                }}
                goals={activeGoals.map((g) => ({ id: g.id, name: g.name, sub: formatCompact(goalBalance(g.id, linked)) }))}
                wallets={WALLETS.filter((w) => w.id !== wallet).map((w) => ({ id: w.id, name: w.name }))}
                people={[...new Set(debts.filter((d) => d.direction === (kind === 'lend' ? 'lent' : 'borrowed')).map((d) => d.person))]}
                open={openDebts(statuses)
                  .filter((s) => s.debt.direction === (kind === 'collect' ? 'lent' : 'borrowed'))
                  .map((s) => ({ id: s.debt.id, name: s.debt.person, remaining: s.remaining }))}
                onNew={() => setSheet(kind === 'save' ? 'new-goal' : 'new-debt')}
              />
            )}
          </div>
          {aiNote && (
            <p className="chu-thich mt-2 mb-0 text-chu-phu" role="status" data-testid="ai-note">
              {aiNote}
            </p>
          )}
        </div>

        <div className="relative shrink-0">
          {noteFocus && (parsed || suggestions.length > 0) && (
            <div className="absolute inset-x-0 bottom-full z-10 border-t-2 border-muc bg-giay" data-testid="note-suggestions">
              {parsed && (
                <button
                  type="button"
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setInput(inputFromAmount(parsed.amount));
                    setNote(parsed.note);
                    if (parsed.kind !== side) switchSide(parsed.kind);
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
                    if (amount === 0) setInput(inputFromAmount(s.amount));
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
          <div className="flex h-11 items-center border-b border-muc">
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
          <div className="grid grid-cols-2 border-b border-muc">
            <label className="relative flex h-11 items-center gap-2 text-[15px] font-medium whitespace-nowrap">
              <Icon name="calendar" size={18} stroke={1.8} />
              <span data-testid="add-date">{formatDayShort(date, today)}</span>
              <input
                type="date"
                aria-label="Chọn ngày"
                max={today}
                value={date}
                onClick={(e) => {
                  try {
                    e.currentTarget.showPicker();
                  } catch {
                    /* Safari cũ: chạm vào ô là mở */
                  }
                }}
                onChange={(e) => e.target.value && e.target.value <= today && setDate(e.target.value)}
                className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
            </label>
            <button
              type="button"
              onClick={() => setSheet('wallet')}
              aria-label={`${kind === 'transfer' ? 'Từ ví' : 'Nguồn tiền'}: ${fromGoal ? activeGoals.find((g) => g.id === fromGoal)?.name : walletName(wallet)}`}
              className="flex h-11 min-w-0 items-center gap-2 border-l border-muc pl-3 text-[15px] font-medium whitespace-nowrap"
            >
              <Icon name="wallet" size={18} stroke={1.8} className="shrink-0" />
              <span className="truncate">
                {kind === 'transfer' && 'Từ '}
                {kind === 'expense' && fromGoal ? activeGoals.find((g) => g.id === fromGoal)?.name : walletName(wallet)}
              </span>
            </button>
          </div>
        </div>

        <div className="shrink-0">
          <Keypad onKey={press} />
        </div>
        <div className="flex shrink-0 gap-2">
          {kind === 'expense' && !fromGoal && (
            <Button variant="secondary" onClick={() => setSheet('split')} className="w-24 shrink-0" data-testid="open-split">
              Chia
            </Button>
          )}
          <Button block disabled={!canSave} onClick={() => void save()}>
            {SAVE_LABEL[kind]}
          </Button>
        </div>
      </div>

      {sheet === 'wallet' && (
        <Sheet title={kind === 'transfer' ? 'Từ ví' : 'Nguồn tiền'} onClose={() => setSheet(null)}>
          <ul className="m-0 list-none border-t-2 border-muc p-0">
            {WALLETS.map((w) => (
              <OptionRow
                key={w.id}
                label={w.name}
                selected={!fromGoal && w.id === wallet}
                onClick={() => {
                  // Chuyển ví: chọn ví đi trùng ví đến thì đổi chỗ hai ví.
                  if (kind === 'transfer' && w.id === target) setTarget(wallet);
                  setWalletId(w.id);
                  setFromGoal(null);
                  setSheet(null);
                }}
              />
            ))}
          </ul>
          {kind === 'expense' && activeGoals.length > 0 && (
            <>
              <h3 className="ten-muc mt-4 mb-0 border-b-2 border-muc pb-1.5">Chi từ quỹ</h3>
              <ul className="m-0 list-none p-0">
                {activeGoals.map((g) => (
                  <OptionRow
                    key={g.id}
                    label={g.name}
                    sub={`Số dư ${formatNumber(goalBalance(g.id, linked))} ₫, không trừ vào tiền tiêu`}
                    selected={fromGoal === g.id}
                    onClick={() => {
                      setFromGoal(g.id);
                      setSheet(null);
                    }}
                  />
                ))}
              </ul>
            </>
          )}
        </Sheet>
      )}
      {sheet === 'new-debt' && (
        <NewDebtSheet
          direction={kind === 'lend' ? 'lent' : 'borrowed'}
          amount={amount}
          date={date}
          walletId={wallet}
          onClose={() => setSheet(null)}
          onCreated={() => {
            if (walletId && walletId !== settings?.lastWalletId) void updateSettings({ lastWalletId: walletId });
            onClose();
          }}
        />
      )}
      {sheet === 'sentence' && (
        <ChunkBoundary onClose={() => setSheet(null)}>
          <Suspense fallback={null}>
            <SentenceSheet
              categories={categories}
              history={history}
              people={people}
              loanPeople={loanPeople}
              walletId={wallet}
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
                // Như lưu khoản chi thường: ví vừa dùng thành ví mặc định lần sau.
                if (used !== settings?.lastWalletId) void updateSettings({ lastWalletId: used });
                onClose();
              }}
            />
          </Suspense>
        </ChunkBoundary>
      )}
      {sheet === 'new-goal' && <NewGoalSheet initialSave={amount > 0 ? amount : undefined} onClose={() => setSheet(null)} onCreated={onClose} />}
    </div>
  );
}

function OptionRow({ label, sub, selected, onClick }: { label: string; sub?: string; selected: boolean; onClick: () => void }) {
  return (
    <li className="border-b border-ke-nhat last:border-b-0">
      <button type="button" aria-pressed={selected} onClick={onClick} className="flex min-h-12 w-full items-center justify-between gap-3 py-1.5 text-left">
        <span>
          <span className="block text-[15px] font-semibold">{label}</span>
          {sub && <span className="block text-[12px] leading-4 text-chu-phu">{sub}</span>}
        </span>
        {selected && (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muc text-giay">
            <Icon name="check" size={16} stroke={2.5} />
          </span>
        )}
      </button>
    </li>
  );
}

const EXTRA_LABEL: Record<Extra, string> = {
  save: 'Góp quỹ',
  lend: 'Cho vay',
  repay: 'Trả nợ',
  transfer: 'Chuyển ví',
  refund: 'Hoàn tiền',
  borrow: 'Đi vay',
  collect: 'Thu nợ',
};

/** Tầng chip thứ hai của loại khác: quỹ để góp, người cho vay/vay, khoản nợ đang mở, hoặc danh mục được hoàn. */
function ExtraChips({
  kind,
  onBack,
  categories,
  categoryId,
  onCategory,
  target,
  onTarget,
  goals,
  wallets,
  people,
  open,
  onNew,
}: {
  kind: Extra;
  onBack: () => void;
  categories: Category[];
  categoryId: string | null;
  onCategory: (c: Category) => void;
  target: string | null;
  onTarget: (id: string, remaining?: number) => void;
  goals: { id: string; name: string; sub: string }[];
  wallets: { id: string; name: string }[];
  people: string[];
  open: { id: string; name: string; remaining: number }[];
  onNew: () => void;
}) {
  const back = (
    <Chip selected onClick={onBack} aria-label={`${EXTRA_LABEL[kind]}, chạm để quay lại danh mục`} className="inline-flex items-center gap-1">
      <Icon name="back" size={14} stroke={2.5} />
      {EXTRA_LABEL[kind]}
    </Chip>
  );
  const rule = <span className="w-full" aria-hidden="true" />;
  if (kind === 'refund') {
    return (
      <>
        {back}
        {rule}
        {categories.map((c) => (
          <Chip key={c.id} selected={c.id === categoryId} onClick={() => onCategory(c)}>
            {c.name}
          </Chip>
        ))}
      </>
    );
  }
  if (kind === 'save') {
    return (
      <>
        {back}
        {rule}
        {goals.map((g) => (
          <Chip key={g.id} selected={g.id === target} onClick={() => onTarget(g.id)}>
            {g.name} <span className="font-medium opacity-70">{g.sub}</span>
          </Chip>
        ))}
        <Chip dashed onClick={onNew}>
          Quỹ mới
        </Chip>
      </>
    );
  }
  if (kind === 'transfer') {
    return (
      <>
        {back}
        {rule}
        <span className="flex h-11 items-center pr-1 text-[13px] font-semibold">Đến ví</span>
        {wallets.map((w) => (
          <Chip key={w.id} selected={w.id === target} onClick={() => onTarget(w.id)}>
            {w.name}
          </Chip>
        ))}
      </>
    );
  }
  if (kind === 'lend' || kind === 'borrow') {
    return (
      <>
        {back}
        {rule}
        {people.map((p) => (
          <Chip key={p} selected={p === target} onClick={() => onTarget(p)}>
            {p}
          </Chip>
        ))}
        <Chip dashed onClick={onNew}>
          Người mới
        </Chip>
      </>
    );
  }
  return (
    <>
      {back}
      {rule}
      {open.length === 0 ? (
        <p className="m-0 py-2 text-[14px] text-chu-phu">{kind === 'collect' ? 'Không có khoản cho vay đang mở.' : 'Không có khoản đang nợ.'}</p>
      ) : (
        open.map((d) => (
          <Chip key={d.id} selected={d.id === target} onClick={() => onTarget(d.id, d.remaining)}>
            {d.name} <span className="font-medium opacity-70">còn {formatCompact(d.remaining)}</span>
          </Chip>
        ))
      )}
    </>
  );
}
