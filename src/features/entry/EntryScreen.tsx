/**
 * Màn Nhập (F-01…F-08, F-40…F-44, F-63, N-03, N-08, N-09).
 * Luồng chính: gõ số trên bàn phím trong app → chạm danh mục là lưu (≤ 3 chạm) → "Đã lưu · Hoàn tác".
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRecorder } from '../../app/actions';
import { useCategories, useDayMark, useDebts, useGoals, useLinkedTxs, useQuickAdds, useTxsSince } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { addDays, formatDM, formatDayLabel } from '../../domain/dates';
import { KIND_LABELS } from '../../domain/exportFormats';
import { debtStatuses, goalBalance, openDebts } from '../../domain/ledgers';
import {
  EMPTY_AMOUNT,
  type KeypadKey,
  amountFromInput,
  formatCompact,
  formatInput,
  formatVND,
  inputFromAmount,
  pressKey,
} from '../../domain/money';
import { type ParsedLine, guessCategory, parseLine } from '../../domain/parseLine';
import { type NoteSuggestion, categoriesByUsage, noteSuggestions } from '../../domain/suggest';
import type { Category, DebtDirection, QuickAdd, TxKind } from '../../domain/types';
import {
  addTransaction,
  createDebt,
  deleteDebt,
  markNoSpend,
  recordDebtPayment,
  saveToGoal,
  unmarkNoSpend,
} from '../../db/repo';
import { db } from '../../db/schema';
import { Icon } from '../../ui/Icon';
import { Keypad } from '../../ui/Keypad';
import { Sheet } from '../../ui/Sheet';
import { NewDebtSheet } from '../debts/NewDebtSheet';
import { NewGoalSheet } from '../goals/NewGoalSheet';
import { CardSlot } from '../insights/CardSlot';
import { PaceStrip } from './PaceStrip';

const BASIC_KINDS: TxKind[] = ['expense', 'income', 'refund'];
const EXTRA_KINDS: { kind: TxKind; hint: string }[] = [
  { kind: 'save', hint: 'Đưa tiền vào quỹ mục tiêu' },
  { kind: 'lend', hint: 'Cho người khác vay' },
  { kind: 'borrow', hint: 'Vay của người khác' },
  { kind: 'repay', hint: 'Trả khoản đang nợ' },
  { kind: 'collect', hint: 'Nhận lại tiền đã cho vay' },
];
const POSITIVE_KINDS = new Set<TxKind>(['income', 'refund', 'borrow', 'collect']);
const KIND_HINTS: Record<TxKind, string> = {
  expense: 'Gõ số tiền rồi chạm danh mục',
  income: 'Khoản thu · chạm danh mục để lưu',
  refund: 'Tiền được hoàn · trừ vào chi của danh mục',
  save: 'Chạm quỹ để góp',
  lend: 'Chạm người vay để lưu',
  borrow: 'Chạm người cho vay để lưu',
  repay: 'Để trống số tiền = trả hết',
  collect: 'Để trống số tiền = thu hết',
};
const GRID_MAX = 10;
const TILE_H = 'h-[clamp(50px,7.2dvh,64px)]';

interface Tile {
  key: string;
  icon: string;
  label: string;
  sub?: string;
  onTap: () => void;
}

type LocalSheet = null | 'kinds' | 'more' | 'new-debt' | 'new-goal' | 'source';

const chip = (active: boolean) =>
  `no-select relative inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-[14px] font-medium ${active ? 'bg-primary text-on-primary' : 'bg-surface text-ink'}`;

export function EntryScreen() {
  const ui = useUI();
  const { today, entryDate, setEntryDate } = ui;
  const categories = useCategories();
  const recent = useTxsSince(addDays(today, -30));
  const quickAdds = useQuickAdds();
  const goals = useGoals();
  const debts = useDebts();
  const linked = useLinkedTxs();
  const marked = useDayMark(entryDate);
  const dayTxs = useLiveQuery(() => db.transactions.where('date').equals(entryDate).toArray(), [entryDate]);
  const record = useRecorder();

  // F-44 (sửa 01/12/2026): luôn bắt đầu ở Chi; lưu xong khoản Thu, Hoàn tiền, vay nợ hay góp quỹ thì tự quay về Chi.
  const [kind, setKind] = useState<TxKind>('expense');

  const [input, setInput] = useState(EMPTY_AMOUNT);
  const [note, setNote] = useState('');
  const [noteFocus, setNoteFocus] = useState(false);
  const [fromGoal, setFromGoal] = useState<string | null>(null);
  const [nudge, setNudge] = useState(0);
  const [sheet, setSheet] = useState<LocalSheet>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const amount = amountFromInput(input);
  const yesterday = addDays(today, -1);
  const activeGoals = goals.filter((g) => !g.archived);
  const statuses = useMemo(() => debtStatuses(debts, linked, today), [debts, linked, today]);
  const allTxs = useLiveQuery(async () => (noteFocus ? db.transactions.toArray() : undefined), [noteFocus]);

  // F-40: xếp danh mục theo số lần dùng, nhưng chỉ xếp lại khi mở lại app, sang ngày mới hoặc sửa danh mục —
  // không xếp lại ngay sau mỗi lần lưu, để ô không đổi chỗ dưới ngón tay.
  const [session, setSession] = useState(0);
  useEffect(() => {
    const onVisible = () => document.visibilityState === 'visible' && setSession((s) => s + 1);
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);
  const catType = kind === 'income' ? 'income' : 'expense';
  const catSignature = categories.map((c) => `${c.id}:${c.order}:${c.archived ? 1 : 0}`).join(',');
  const recentLoaded = recent !== undefined;
  const orderedIds = useMemo(
    () => categoriesByUsage(categories, recent ?? [], catType, today).map((c) => c.id),
    // cố ý không phụ thuộc `recent`
    [catType, today, session, catSignature, recentLoaded],
  );
  const orderedCats = orderedIds.flatMap((id) => categories.find((c) => c.id === id) ?? []);

  // Bàn phím vật lý khi dùng thử trên máy tính.
  const { tab, pages, sheet: globalSheet } = ui;
  useEffect(() => {
    if (tab !== 'entry' || pages.length || globalSheet || sheet) return;
    const map: Record<string, KeypadKey> = { Backspace: 'back', Escape: 'clear', ',': ',', '.': ',', k: 'k', t: 'tr' };
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
      const key = /^[0-9]$/.test(e.key) ? (e.key as KeypadKey) : map[e.key.toLowerCase() === 'k' ? 'k' : e.key.toLowerCase() === 't' ? 't' : e.key];
      if (!key) return;
      e.preventDefault();
      setInput((i) => pressKey(i, key));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab, pages.length, globalSheet, sheet]);

  const reset = () => {
    setInput(EMPTY_AMOUNT);
    setNote('');
    setFromGoal(null);
    setKind('expense');
    noteRef.current?.blur();
  };
  const missingAmount = () => {
    if (amount > 0) return false;
    setNudge((n) => n + 1);
    return true;
  };

  const saveCategory = async (c: Category) => {
    if (missingAmount()) return;
    const k = kind;
    const goalId = k === 'expense' && fromGoal ? fromGoal : undefined;
    const tx = { kind: k, amount, categoryId: c.id, date: entryDate, note, goalId };
    reset();
    await record(() => addTransaction(tx), k === 'refund' ? `Hoàn tiền ${c.name}` : goalId ? `${c.name} (chi từ quỹ)` : c.name);
  };
  const saveGoal = async (goalId: string, name: string) => {
    if (missingAmount()) return;
    const [a, d] = [amount, entryDate];
    reset();
    await record(() => saveToGoal(goalId, a, d), `Góp ${name}`);
  };
  const lendTo = async (person: string) => {
    if (missingAmount()) return;
    const [a, d, n] = [amount, entryDate, note];
    const direction: DebtDirection = kind === 'lend' ? 'lent' : 'borrowed';
    const label = `${KIND_LABELS[kind]} ${person}`;
    reset();
    await record(async () => (await createDebt({ person, direction, note: n }, a, d)).tx, label, async (t) => deleteDebt(t.debtId!));
  };
  const payDebt = async (debtId: string, person: string, remaining: number) => {
    const [a, d, label] = [amount > 0 ? amount : remaining, entryDate, `${KIND_LABELS[kind]} ${person}`];
    reset();
    await record(() => recordDebtPayment(debtId, a, d), label);
  };
  const quickAdd = async (q: QuickAdd) => {
    await record(
      () => addTransaction({ kind: 'expense', amount: q.amount, categoryId: q.categoryId, note: q.note, date: entryDate }),
      q.label,
    );
  };
  const pickSuggestion = async (s: NoteSuggestion) => {
    const [a, d] = [amount > 0 ? amount : s.amount, entryDate];
    const name = categories.find((c) => c.id === s.categoryId)?.name ?? '';
    reset();
    await record(() => addTransaction({ kind: s.kind, amount: a, categoryId: s.categoryId, note: s.note, date: d }), name);
  };
  const pickParsed = async (p: ParsedLine) => {
    if (!p.categoryId) {
      setInput(inputFromAmount(p.amount));
      setNote(p.note);
      setKind(p.kind);
      noteRef.current?.blur();
      return;
    }
    const name = categories.find((c) => c.id === p.categoryId)?.name ?? '';
    const d = entryDate;
    reset();
    await record(() => addTransaction({ kind: p.kind, amount: p.amount, categoryId: p.categoryId, note: p.note, date: d }), name);
  };

  let tiles: Tile[] = [];
  let emptyText = '';
  if (kind === 'expense' || kind === 'refund' || kind === 'income') {
    tiles = orderedCats.map((c) => ({
      key: c.id,
      icon: c.icon,
      label: c.name,
      onTap: () => void saveCategory(c),
    }));
  } else if (kind === 'save') {
    tiles = [
      ...activeGoals.map((g) => ({
        key: g.id,
        icon: g.template === 'tet' ? '🧧' : g.template === 'emergency' ? '🛟' : '🎯',
        label: g.name,
        sub: formatCompact(goalBalance(g.id, linked)),
        onTap: () => void saveGoal(g.id, g.name),
      })),
      { key: 'new', icon: '＋', label: 'Quỹ mới', onTap: () => setSheet('new-goal') },
    ];
  } else if (kind === 'lend' || kind === 'borrow') {
    const dir: DebtDirection = kind === 'lend' ? 'lent' : 'borrowed';
    const people = [...new Set(debts.filter((d) => d.direction === dir).map((d) => d.person))].slice(0, GRID_MAX - 1);
    tiles = [
      ...people.map((p) => ({ key: p, icon: '👤', label: p, onTap: () => void lendTo(p) })),
      { key: 'new', icon: '＋', label: 'Người mới', onTap: () => setSheet('new-debt') },
    ];
  } else {
    const dir: DebtDirection = kind === 'collect' ? 'lent' : 'borrowed';
    tiles = openDebts(statuses)
      .filter((s) => s.debt.direction === dir)
      .map((s) => ({
        key: s.debt.id,
        icon: '👤',
        label: s.debt.person,
        sub: `còn ${formatCompact(s.remaining)}`,
        onTap: () => void payDebt(s.debt.id, s.debt.person, s.remaining),
      }));
    emptyText = kind === 'collect' ? 'Không có khoản cho vay đang mở' : 'Không có khoản đang nợ';
  }
  const shownTiles =
    tiles.length > GRID_MAX
      ? [...tiles.slice(0, GRID_MAX - 1), { key: 'more', icon: '⋯', label: 'Thêm', onTap: () => setSheet('more') }]
      : tiles;

  const history = allTxs ?? recent ?? [];
  const canSuggest = noteFocus && (kind === 'expense' || kind === 'income');
  const guessed = canSuggest && amount > 0 && note.trim() ? guessCategory(note, categories, history) : null;
  const saveTargets =
    canSuggest && amount > 0 && note.trim()
      ? [...orderedCats.filter((c) => c.id === guessed), ...orderedCats.filter((c) => c.id !== guessed)].slice(0, 6)
      : [];
  const suggestions = canSuggest ? noteSuggestions(note, history, categories, saveTargets.length ? 2 : 4) : [];
  const parsed = canSuggest && amount === 0 && note.trim() ? parseLine(note, categories, history) : null;
  const hasExpenseOnDay = dayTxs?.some((t) => t.kind === 'expense') ?? true;
  const dayWord = entryDate === today ? 'Hôm nay' : formatDayLabel(entryDate, today);
  const sourceGoal = activeGoals.find((g) => g.id === fromGoal);

  return (
    <div className="pt-safe flex h-full flex-col">
      {/* Khi thẻ thông báo dài, vùng này co lại và tự cuộn; phần nhập bên dưới luôn đủ chỗ. */}
      <div className="min-h-0 shrink space-y-2 overflow-y-auto overscroll-contain px-3 pt-2" data-testid="entry-top">
        <PaceStrip />
        <CardSlot />
      </div>

      <div className="flex flex-1 shrink-0 flex-col justify-end gap-1.5 px-3 pt-1.5 pb-2">
        {entryDate !== today && (
          <div className="flex items-center justify-between rounded-xl bg-warn-soft px-3 py-1.5 text-[13px] text-warn" data-testid="backfill-banner">
            <span>
              Đang ghi cho <b>{formatDayLabel(entryDate, today)}</b>
            </span>
            <button type="button" onClick={() => setEntryDate(today)} className="font-semibold">
              Về hôm nay
            </button>
          </div>
        )}

        <div className="flex rounded-xl bg-surface-2 p-1" role="radiogroup" aria-label="Loại giao dịch">
          {BASIC_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => {
                setKind(k);
                setFromGoal(null);
              }}
              className={`no-select h-8 flex-1 rounded-lg text-[14px] font-semibold ${kind === k ? 'bg-surface text-ink shadow-sm' : 'text-muted'}`}
            >
              {KIND_LABELS[k]}
            </button>
          ))}
          <button
            type="button"
            role="radio"
            aria-checked={!BASIC_KINDS.includes(kind)}
            onClick={() => setSheet('kinds')}
            className={`no-select h-8 flex-1 rounded-lg text-[14px] font-semibold ${!BASIC_KINDS.includes(kind) ? 'bg-surface text-ink shadow-sm' : 'text-muted'}`}
          >
            {BASIC_KINDS.includes(kind) ? 'Khác' : KIND_LABELS[kind]} ▾
          </button>
        </div>

        <div key={nudge} className={`text-center ${nudge ? 'anim-shake' : ''}`}>
          <div className="h-4 text-[12px] leading-4 text-muted">{input.digits ? formatInput(input) : KIND_HINTS[kind]}</div>
          <div
            data-testid="amount-preview"
            className={`tabular text-[clamp(28px,4.6dvh,40px)] leading-tight font-bold ${amount ? (POSITIVE_KINDS.has(kind) ? 'text-good' : 'text-ink') : 'text-muted/50'}`}
          >
            {formatVND(amount)}
          </div>
          <div className="flex h-5 items-center justify-center text-[13px]">
            {nudge > 0 && amount === 0 && kind !== 'repay' && kind !== 'collect' ? (
              <span className="text-warn">Gõ số tiền trước rồi chạm danh mục</span>
            ) : amount === 0 && kind === 'expense' && !hasExpenseOnDay ? (
              marked ? (
                <button type="button" onClick={() => void unmarkNoSpend(entryDate)} className="text-good">
                  ✓ {dayWord} không tiêu gì · <span className="text-muted">Bỏ đánh dấu</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="font-medium text-primary"
                  onClick={async () => {
                    const d = entryDate;
                    await markNoSpend(d);
                    ui.showToast({ text: `Đã đánh dấu ${formatDM(d)} không tiêu gì`, undo: () => unmarkNoSpend(d) });
                  }}
                >
                  {dayWord} không tiêu gì
                </button>
              )
            ) : kind === 'expense' && activeGoals.length > 0 ? (
              <button type="button" onClick={() => setSheet('source')} className={sourceGoal ? 'font-medium text-primary' : 'text-muted'}>
                Nguồn: {sourceGoal ? sourceGoal.name : 'Tiền linh hoạt'} ▾
              </button>
            ) : null}
          </div>
        </div>

        <div className="relative flex items-center gap-1.5">
          <button type="button" className={chip(entryDate === today)} onClick={() => setEntryDate(today)}>
            Hôm nay
          </button>
          <button type="button" className={chip(entryDate === yesterday)} onClick={() => setEntryDate(yesterday)}>
            Hôm qua
          </button>
          <label className={chip(entryDate !== today && entryDate !== yesterday)}>
            <Icon name="calendar" size={15} />
            {entryDate !== today && entryDate !== yesterday ? formatDM(entryDate) : 'Ngày'}
            <input
              type="date"
              aria-label="Chọn ngày"
              max={today}
              value={entryDate}
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker();
                } catch {
                  /* Safari cũ: chạm vào ô là mở */
                }
              }}
              onChange={(e) => e.target.value && e.target.value <= today && setEntryDate(e.target.value)}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
          <input
            ref={noteRef}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onFocus={() => setNoteFocus(true)}
            onBlur={() => window.setTimeout(() => setNoteFocus(false), 150)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            enterKeyHint="done"
            placeholder="Ghi chú…"
            aria-label="Ghi chú"
            className="h-9 min-w-0 flex-1 rounded-full bg-surface px-3 text-[16px] outline-none placeholder:text-muted focus:ring-2 focus:ring-primary"
          />
          {noteFocus && (parsed || suggestions.length > 0 || saveTargets.length > 0) && (
            <div className="absolute inset-x-0 top-full z-20 mt-1 overflow-hidden rounded-2xl border border-line bg-surface shadow-xl" data-testid="note-suggestions">
              {saveTargets.length > 0 && (
                <div className="border-b border-line px-3 py-2">
                  <div className="mb-1.5 text-[12px] text-muted">
                    Lưu <b className="tabular text-ink">{formatVND(amount)}</b> vào
                  </div>
                  <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none]" data-testid="note-save-targets">
                    {saveTargets.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onPointerDown={(e) => e.preventDefault()}
                        onClick={() => void saveCategory(c)}
                        className={`no-select h-9 shrink-0 rounded-full px-3 text-[14px] font-medium ${c.id === guessed ? 'bg-primary text-on-primary' : 'bg-surface-2 text-ink'}`}
                      >
                        {c.icon} {c.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {parsed && (
                <button
                  type="button"
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => void pickParsed(parsed)}
                  className="flex w-full items-center gap-2 border-b border-line bg-primary-soft px-3 py-2.5 text-left"
                >
                  <span className="text-[13px] font-semibold text-primary">{parsed.categoryId ? 'Lưu' : 'Điền'}</span>
                  <span className="min-w-0 flex-1 truncate text-[14px]">
                    {parsed.note || 'Không ghi chú'} · <b className="tabular">{formatVND(parsed.amount)}</b>
                    {parsed.categoryId
                      ? ` · ${categories.find((c) => c.id === parsed.categoryId)?.name}`
                      : ' · chọn danh mục'}
                  </span>
                </button>
              )}
              {suggestions.map((s) => (
                <button
                  key={s.note + s.categoryId}
                  type="button"
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => void pickSuggestion(s)}
                  className="flex w-full items-center gap-2 border-b border-line px-3 py-2.5 text-left last:border-b-0 active:bg-surface-2"
                >
                  <span className="text-[18px]">{categories.find((c) => c.id === s.categoryId)?.icon}</span>
                  <span className="min-w-0 flex-1 truncate text-[14px]">
                    {s.note} · <span className="text-muted">{categories.find((c) => c.id === s.categoryId)?.name}</span>
                  </span>
                  <span className="tabular text-[14px] font-semibold">{formatCompact(amount > 0 ? amount : s.amount)}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {kind === 'expense' && quickAdds.length > 0 && (
          <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none]" aria-label="Ghi nhanh">
            {quickAdds.map((q) => (
              <button
                key={q.id}
                type="button"
                onClick={() => void quickAdd(q)}
                className="no-select h-9 shrink-0 rounded-full border border-line bg-surface px-3 text-[14px] font-medium active:bg-primary-soft"
              >
                {categories.find((c) => c.id === q.categoryId)?.icon} {q.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => ui.push({ name: 'quickadds' })}
              className="h-9 shrink-0 rounded-full px-3 text-[14px] text-muted"
              aria-label="Sửa nút ghi nhanh"
            >
              Sửa
            </button>
          </div>
        )}

        <div className="min-h-[calc(2*clamp(50px,7.2dvh,64px)_+_6px)]">
          {shownTiles.length === 0 ? (
            <div className="flex h-full min-h-[inherit] items-center justify-center rounded-xl bg-surface text-[14px] text-muted">
              {emptyText}
            </div>
          ) : (
            <div className="grid grid-cols-5 gap-1.5" data-testid="tile-grid">
              {shownTiles.map((t) => (
                <TileButton key={t.key} tile={t} />
              ))}
            </div>
          )}
        </div>

        <Keypad onKey={(k) => setInput((i) => pressKey(i, k))} />
      </div>

      {sheet === 'kinds' && (
        <Sheet title="Loại giao dịch khác" onClose={() => setSheet(null)}>
          <div className="space-y-1.5">
            {EXTRA_KINDS.map(({ kind: k, hint }) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k);
                  setFromGoal(null);
                  setSheet(null);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-4 py-3 text-left ${kind === k ? 'bg-primary-soft' : 'bg-surface'}`}
              >
                <span className="text-[16px] font-semibold">{KIND_LABELS[k]}</span>
                <span className="text-[13px] text-muted">{hint}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {sheet === 'more' && (
        <Sheet title="Chọn để lưu" onClose={() => setSheet(null)}>
          <div className="grid grid-cols-4 gap-1.5">
            {tiles.map((t) => (
              <TileButton
                key={t.key}
                tile={{
                  ...t,
                  onTap: () => {
                    setSheet(null);
                    t.onTap();
                  },
                }}
              />
            ))}
          </div>
        </Sheet>
      )}
      {sheet === 'source' && (
        <Sheet title="Chi từ đâu?" onClose={() => setSheet(null)}>
          <div className="space-y-1.5">
            {[{ id: null, name: 'Tiền linh hoạt', sub: 'Mặc định' }, ...activeGoals.map((g) => ({ id: g.id, name: g.name, sub: `Số dư ${formatVND(goalBalance(g.id, linked))} · không trừ tiền linh hoạt` }))].map((o) => (
              <button
                key={o.id ?? 'flex'}
                type="button"
                onClick={() => {
                  setFromGoal(o.id);
                  setSheet(null);
                }}
                className={`flex w-full flex-col rounded-xl px-4 py-3 text-left ${fromGoal === o.id ? 'bg-primary-soft' : 'bg-surface'}`}
              >
                <span className="text-[16px] font-semibold">{o.name}</span>
                <span className="text-[13px] text-muted">{o.sub}</span>
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {sheet === 'new-debt' && (
        <NewDebtSheet
          direction={kind === 'lend' ? 'lent' : 'borrowed'}
          amount={amount}
          date={entryDate}
          onClose={() => setSheet(null)}
          onCreated={reset}
        />
      )}
      {sheet === 'new-goal' && (
        <NewGoalSheet initialSave={amount > 0 ? amount : undefined} onClose={() => setSheet(null)} onCreated={reset} />
      )}
    </div>
  );
}

function TileButton({ tile }: { tile: Tile }) {
  return (
    <button
      type="button"
      onClick={tile.onTap}
      aria-label={tile.label}
      className={`no-select flex ${TILE_H} min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl bg-surface px-0.5 active:scale-[0.97] active:bg-primary-soft`}
    >
      <span className="text-[22px] leading-none">{tile.icon}</span>
      <span className="line-clamp-1 w-full text-center text-[11px] leading-tight text-muted">{tile.label}</span>
      {tile.sub && <span className="tabular w-full truncate text-center text-[10px] leading-none text-muted">{tile.sub}</span>}
    </button>
  );
}
