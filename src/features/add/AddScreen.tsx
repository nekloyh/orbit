/**
 * Màn Ghi v0.8 (D-71): màn một việc — gõ số, chạm danh mục, Lưu.
 * Khối Trăng: đóng, nhập bằng câu; loại khoản "Chi ⌄" (5 loại và Chia tiền trong một thẻ chọn); số 64 căn trái, không ₫;
 * dòng "Hôm nay · Tiền mặt" luôn hiện và chạm được (ngày, ví); ghi chú. Nền đất: bốn núm danh mục hay dùng và "Khác"
 * (mọi danh mục, hóa đơn chưa trả, ghi nhanh), bàn phím v0.7, nút Lưu Đêm. Thay màn Nhập cũ (F-01…F-08, F-40…F-44, N-03).
 * D-81 Nhập nhanh: có key thì lúc chưa gõ số, chỗ nút Lưu là nút Nói, núm Ảnh bên trái; đang nghe chỉ có một vòng tròn trên
 * khối Trăng. Một khoản điền vào chính màn này (nhãn "AI điền"), nhiều khoản sang trang Kiểm tra; "Gõ câu" ở góc trên.
 * Màn này cũng là chỗ sửa một khoản của trang Kiểm tra (`draft`): ‹ quay lại, "Khoản 3 / 4", nút Xong, không ghi vào sổ.
 * Đợt 6 (v0.16.3): trạng thái biểu mẫu là một reducer thuần (domain/addForm.ts); màn này đọc dữ liệu, gửi việc và ghi.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useEffectEvent, useMemo, useReducer, useRef, useState } from 'react';
import { useRecorder } from '../../app/actions';
import { useBackClose } from '../../app/backStack';
import { useCategories, useDebts, useGoals, useLinkedSums, useMonthTxs, usePeopleNames, usePlan, useQuickAdds, useSettings, useWallets } from '../../app/hooks';
import { useOnce } from '../../app/once';
import { type AddRoute, useUI } from '../../app/ui';
import { addFormReducer, defaultWallet, editTabs, formMissing, hasCategory, okDate } from '../../domain/addForm';
import { billsOf, computeBudget, fixedIdsOf, incomeStatus } from '../../domain/budget';
import { addDays, monthOf, toISODate } from '../../domain/dates';
import { KIND_LABELS } from '../../domain/kindLabels';
import { type Words, dailyRate, tryWords } from '../../domain/forecast';
import { debtStatusesFrom, goalBalanceFrom, openDebts } from '../../domain/ledgers';
import { type KeypadKey, formatCompact, formatVND } from '../../domain/money';
import { categoriesByUsage } from '../../domain/suggest';
import { canDuplicate, mayDeleteMore } from '../../domain/txLinks';
import type { Transaction, TxKind } from '../../domain/types';
import { usableWallet } from '../../domain/wallets';
import { addTransaction, deleteTransaction, duplicateTransaction, restoreTransaction, updateSettings } from '../../db/repo';
import { db } from '../../db/schema';
import { entryView } from '../../ui/AmountParts';
import { ChiPanel, ChipNotes, ThuPanel } from './AddChips';
import { AddHeader, AmountLine, TypeMenu } from './AddHero';
import { type DraftEdit, draftOf, firstForm, incomeAction, startOf, useTxsSinceOnce } from './addSetup';
import { CategoryKnobs } from './CategoryKnobs';
import { DateWalletRow } from './DateWalletRow';
import { CategorySheet, ConsentSheet, DebtPanel, DeleteLinkedSheet, GoalPanel, Layer, QuickHero, QuickReviewPage, SplitSheet, TransferPanel, TypePage } from './lazyParts';
import { NoteRow } from './NoteRow';
import { SaveBar, saveLabel } from './SaveBar';
import { useNoteAssist } from './useNoteAssist';
import { useQuickInput } from './useQuickInput';
import { writeForm } from './writeForm';
const AI_KEY_ID = 'openai'; // cùng id với src/ai/client.ts; đọc thẳng để gói chính không mang phần AI
const ALL_TABS = ['chi', 'thu', 'chuyen', 'quy', 'no'] as const;

export function AddScreen({ route, onClose, draft }: { route: AddRoute; onClose: () => void; draft?: DraftEdit }) {
  const ui = useUI();
  useBackClose(onClose); // D-75: Quay lại của Android đóng màn Ghi (thẻ chọn, bảng đang mở bên trong đóng trước)
  const drafting = draft !== undefined;
  const { today } = ui;
  const settings = useSettings();
  const categories = useCategories();
  const recent = useTxsSinceOnce(addDays(today, -30));
  const quickAdds = useQuickAdds();
  const goals = useGoals();
  const debts = useDebts();
  const linked = useLinkedSums();
  const record = useRecorder();
  // v0.16.3: lưu, xóa, nhân bản ghi xong mới đóng màn; trong lúc ghi mọi đường lưu đều khóa; lỗi thì màn giữ nguyên.
  const saving = useOnce();
  const editing = route.edit !== undefined;
  const editTx = useLiveQuery(async () => (route.edit ? ((await db.transactions.get(route.edit)) ?? null) : undefined), [route.edit]);
  const [form, act] = useReducer(addFormReducer, null, () => firstForm(route, draft, today, ui.addDate));
  const { tab, kind, target, categoryId, picked, note, date, bill, incomeFor, walletId } = form;
  const { amount, fresh, alt } = entryView(form.entry, () => act({ type: 'alt' }));
  // Mở cho hôm nay thì bỏ ngày ghi bù cũ (D-55).
  const dropSticky = useEffectEvent(() => {
    if (route.date === today && ui.addDate) ui.setAddDate(null);
  });
  useEffect(() => dropSticky(), []);
  /** Ngày ghi bù sống tới hết phiên (D-55); sửa giao dịch hay một khoản của trang Kiểm tra thì không đổi nó. */
  const stickDate = (d: string) => {
    if (okDate(d, today) && !editing && !drafting) ui.setAddDate(d === today ? null : d);
  };
  const [sheet, setSheet] = useState<null | 'split' | 'cats'>(null);
  // D-71: thẻ chọn loại khoản ("Chi ⌄") và thẻ chọn ngày, mở ngay dưới chỗ chạm.
  const [typeMenu, setTypeMenu] = useState(false);
  const [dateMenu, setDateMenu] = useState(false);
  const [noteFocus, setNoteFocus] = useState(false);
  const noteRef = useRef<HTMLInputElement>(null);

  const plan = usePlan(monthOf(date));
  const monthTxs = useMonthTxs(monthOf(date));
  const wallets = useWallets();
  // Sửa giao dịch của ví đã ẩn: ví đó vẫn hiện để thấy đang chọn gì.
  const WALLETS = wallets.all.filter((w) => !w.archived || w.id === editTx?.walletId || w.id === editTx?.toWalletId);
  const lastWallet = usableWallet(settings?.lastWalletId, wallets.all);
  const walletFor = (cat: string | null, k: TxKind) =>
    defaultWallet(cat, k, { incomeFor, recent, wallets: wallets.all, incomeWallet: plan?.incomeWalletId, last: lastWallet });
  const wallet = walletId ?? (draft ? draft.walletId : walletFor(categoryId, kind));
  const otherWallet = (from: string) => (WALLETS.find((w) => w.id !== from) ?? WALLETS[0]!).id;
  // Mở thẳng Chuyển ví (từ trang Ví): chọn sẵn ví đến khác ví đi, khi danh sách ví đã đọc xong.
  if (kind === 'transfer' && target === null && settings) act({ type: 'target', target: otherWallet(wallet) });
  const activeGoals = goals.filter((g) => !g.archived);
  const statuses = useMemo(() => debtStatusesFrom(debts, linked, today), [debts, linked, today]);
  const loanPeople = useMemo(() => debts.filter((d) => !d.split).map((d) => d.person), [debts]);
  const people = usePeopleNames();
  const [newPeople, setNewPeople] = useState<string[]>([]);

  // F-40: xếp danh mục theo số lần dùng. Lịch sử 30 ngày đọc một lần khi mở màn, nên chip không đổi chỗ dưới ngón tay.
  const catType = kind === 'income' ? 'income' : 'expense';
  const orderedIds = useMemo(() => categoriesByUsage(categories, recent ?? [], catType, today).map((c) => c.id), [categories, recent, catType, today]);
  const usedCats = orderedIds.flatMap((id) => categories.find((c) => c.id === id) ?? []);
  // Đang sửa: giữ chip danh mục đã lưu trữ của giao dịch, để thấy danh mục đang có (như bảng Sửa cũ).
  const editCat = editTx ? categories.find((c) => c.id === editTx.categoryId && c.archived && c.type === catType) : undefined;
  const orderedCats = editCat ? [...usedCats, editCat] : usedCats;

  // Mở màn với việc cụ thể (D-58): điền sẵn một lần, ngay lần vẽ có đủ dữ liệu.
  const start = form.started ? null : startOf(route, draft, { editTx, plan, categories, statuses });
  if (start) act(start);
  const gone = useEffectEvent(() => {
    onClose();
    ui.showToast({ text: 'Giao dịch không còn tồn tại' });
  });
  const missingTx = editing && editTx === null && !form.started;
  useEffect(() => {
    if (missingTx) gone();
  }, [missingTx]);
  // Chọn sẵn danh mục dùng nhiều nhất mỗi khi loại, danh sách danh mục hay việc tự chọn đổi (addForm.ts, 'auto').
  const catSignature = categories.map((c) => `${c.id}:${c.order}:${c.archived ? 1 : 0}`).join(',');
  const autoKey = `${kind}|${today}|${catSignature}|${recent !== undefined}|${picked}`;
  if (form.autoKey !== autoKey) act({ type: 'auto', key: autoKey, first: orderedIds[0] ?? null });
  // v0.16.3: danh mục vừa thêm từ bảng "Tất cả" được chọn sẵn, khi danh sách đã có nó (sau lần chọn sẵn ở trên).
  const [addedCat, setAddedCat] = useState<string | null>(null);
  if (addedCat && categories.some((c) => c.id === addedCat)) {
    setAddedCat(null);
    act({ type: 'category', id: addedCat });
  }

  // v0.16.3: một luật cho nút Lưu sáng hay xám và câu nói còn thiếu gì (hiện ngay trên nút).
  const missing = formMissing(form, { wallet, goals: activeGoals.length, wallets: WALLETS.length });
  const canSave = missing === null;
  const unpaid = !editing && !drafting && plan && monthTxs ? billsOf(plan, monthTxs, today).filter((b) => b.status !== 'paid') : [];
  const assist = useNoteAssist({ form, act, amount, fresh, focus: noteFocus, categories, recent, editTx, people });
  const { history } = assist;

  /** catOverride: danh mục đoán từ ghi chú khi lưu từ nút trong hàng ghi chú (N9), lúc ô ghi chú chưa mất tiêu điểm. */
  const save = (catOverride?: string | null) => {
    if (!canSave) return;
    const cat = catOverride ?? categoryId;
    if (draft) {
      const k = kind === 'income' ? 'income' : 'expense';
      const sameBill = draft.item.fixedItemId && k === 'expense' && cat === draft.item.categoryId;
      const fixedItemId = sameBill ? draft.item.fixedItemId : undefined;
      return draft.onDone({ ...draft.item, kind: k, amount, categoryId: cat, date, note: note.trim(), walletId: walletId ?? undefined, fixedItemId, unsure: false });
    }
    const goal = activeGoals.find((g) => g.id === target);
    const debt = statuses.find((x) => x.debt.id === target);
    void saving.run(async () => {
      await writeForm({ form, amount, cat, wallet, editTx, plan, categories, goal, debt, record, ui });
      // D-55: chỉ khoản chi tự chọn ví mới đổi ví mặc định (ghi lương vào Ngân hàng không làm khoản cà phê sau thành Ngân hàng).
      if (!editTx && kind === 'expense' && walletId && walletId !== settings?.lastWalletId) void updateSettings({ lastWalletId: walletId });
      onClose();
    });
  };

  // Khoản của lần chia, khoản gốc của khoản vay: xóa kéo theo giao dịch khác nên hỏi lại trước (DeleteLinkedSheet).
  const [confirmDelete, setConfirmDelete] = useState<Transaction | null>(null);
  const remove = () => {
    if (!editTx || saving.busy) return;
    if (mayDeleteMore(editTx)) return setConfirmDelete(editTx);
    void saving.run(async () => {
      const removed = await deleteTransaction(editTx.id);
      onClose();
      if (removed) ui.showToast({ text: `Đã xóa ${formatVND(removed.amount)}`, undo: () => restoreTransaction(removed) });
    });
  };
  const duplicate = () => {
    if (!editTx) return;
    void saving.run(async () => {
      const copy = await duplicateTransaction(editTx.id, today);
      onClose();
      if (copy) ui.showToast({ text: 'Đã nhân bản sang hôm nay', undo: () => deleteTransaction(copy.id) });
    });
  };

  // ---------- D-81 Nhập nhanh ----------
  const hasKey = useLiveQuery(async () => !!(await db.secrets.get(AI_KEY_ID))?.value, [], false);
  const quickBills = unpaid.map((b) => ({ id: b.item.id, name: b.item.name, amount: b.remaining, categoryId: b.item.categoryId }));
  const quick = useQuickInput({
    ctx: () => ({ categories, history, people, loanPeople, today, walletId: wallet, bills: quickBills }),
    fill: (item, out, said) => {
      act({ type: 'fill', item, today, filled: { heard: said ? out.text : null, unsure: item.unsure, ai: out.source.by !== 'device' }, aiNote: out.note });
      stickDate(item.date);
    },
    allowed: (what) => !!settings?.ai?.features[what],
    onStart: () => act({ type: 'unfill' }),
  });
  const { busy, review, typing, consent, itemEdit, setTyping, setReview, setItemEdit, setConsent, photoRef } = quick;
  // Chỉ khoản chi, khoản thu mới; có key; chưa gõ số. Gõ chữ số đầu tiên thì nút về Lưu như cũ.
  const quickOn = !editing && !drafting && !!hasKey && (tab === 'chi' || (tab === 'thu' && kind === 'income')) && amount === 0 && !bill && !incomeFor;

  // Bàn phím vật lý khi dùng thử trên máy tính; tắt khi có thẻ chọn, bảng hay trang khác đang mở trên màn.
  const blocked = !!(sheet || ui.sheet || typeMenu || dateMenu || form.walletMenu || busy || review || typing || itemEdit !== null || consent || confirmDelete);
  const onKey = useEffectEvent((e: KeyboardEvent) => {
    const t = e.target;
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
    if (e.key === 'Escape') return onClose();
    if (e.key === 'Enter') return save();
    const key: KeypadKey | null = /^[0-9]$/.test(e.key) ? (e.key as KeypadKey) : e.key === 'Backspace' ? 'back' : null;
    if (!key) return;
    e.preventDefault();
    act({ type: 'key', key });
  });
  useEffect(() => {
    if (blocked) return;
    const listen = (e: KeyboardEvent) => onKey(e);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [blocked]);

  // Ghi là thử (D-76): khoản chi thường ghi cho hôm nay, tháng có kế hoạch. Sửa giao dịch, trả khoản cố định thì không.
  let tryLine: Words[] | null = null;
  if (tab === 'chi' && kind === 'expense' && !editing && !drafting && !bill && date === today && amount > 0 && plan && monthTxs && recent && settings) {
    const b = computeBudget(plan, monthTxs, today);
    const begin = recent.reduce((min, t) => (t.date < min ? t.date : min), toISODate(new Date(settings.installedAt)));
    tryLine = tryWords(b, dailyRate(recent, today, fixedIdsOf([plan]), begin), today, amount);
  }

  if (editing && !form.started) return null;
  // Cùng mốc ngày bắt đầu dùng với Ngân sách và "Cần làm" (D-40).
  const startDate = settings ? toISODate(new Date(settings.installedAt)) : undefined;
  const income = !editing && !drafting && plan && monthTxs ? incomeStatus(plan, monthTxs, today, startDate) : null;
  // D-40: tháng đã có khoản thu thì nói rõ, để không ghi trùng thu nhập dự kiến.
  const incomeAlready = incomeFor !== null && kind === 'income' && income && income.recorded > 0 ? income : null;
  const billItem = bill ? plan?.fixedItems.find((f) => f.id === bill.fixedItemId) : undefined;
  const barCat = categories.find((c) => c.id === (assist.barGuess ?? categoryId));
  const firstGoal = activeGoals[0]?.id ?? null;
  const knobs = <CategoryKnobs cats={orderedCats} selected={categoryId} onPick={(c) => act({ type: 'category', id: c.id })} onMore={() => setSheet('cats')} aiGuess={form.aiGuess} />;
  return (
    <div
      className={`anim-sheet-in fixed inset-0 flex flex-col bg-nen ${drafting ? 'z-[37]' : 'z-[35]'}`}
      role="dialog"
      aria-modal="true"
      aria-label={editing ? 'Sửa giao dịch' : drafting ? 'Sửa khoản' : 'Thêm giao dịch'}
    >
      {/* Khối Trăng (D-71): con số là tiêu điểm; ngày, ví và ghi chú luôn thấy để không lưu sai mà không ai biết. */}
      <section className="hero pt-safe relative z-[2] shrink-0 px-4 pb-4" data-testid="add-hero">
        <AddHeader
          back={drafting}
          busy={!!busy}
          title={editing ? 'Sửa giao dịch' : draft ? (draft.isNew ? 'Khoản mới' : `Khoản ${draft.index} / ${draft.total}`) : null}
          right={drafting || busy || (editing && !(editTx && canDuplicate(editTx))) ? null : editing ? 'copy' : 'type'}
          copying={saving.busy}
          onClose={onClose}
          onCancel={quick.cancel}
          onCopy={duplicate}
          onType={() => setTyping({ text: '', note: null })}
        />
        {busy ? (
          // Lúc chờ tải: khung cao bằng khối Trăng, màn không nhảy.
          <Layer onClose={quick.cancel} fallback={<div className="min-h-[184px]" />}>
            <QuickHero busy={busy} />
          </Layer>
        ) : (
          <>
            <TypeMenu
              tab={tab}
              tabs={editTx ? editTabs(editTx) : drafting ? ['chi', 'thu'] : [...ALL_TABS]}
              fixed={editing && !(editTx && editTabs(editTx).length > 1)}
              open={typeMenu}
              onToggle={() => {
                act({ type: 'walletMenu', open: false });
                setTypeMenu((v) => !v);
              }}
              onClose={() => setTypeMenu(false)}
              onPick={(t) => act({ type: 'tab', tab: t, goal: firstGoal, to: otherWallet(walletId ?? lastWallet), editKind: editTx?.kind })}
              // Khoản cố định đang chọn: bảng Chia không giữ liên kết khoản cố định, nên không chia (bỏ chọn chip để chia).
              split={!editing && !drafting && tab === 'chi' && !bill ? { can: amount > 0 || assist.splitNote, onOpen: () => setSheet('split') } : null}
            />
            <AmountLine amount={amount} fresh={fresh} alt={alt} cursor={!noteFocus} filled={form.filled} />
            <DateWalletRow
              date={date}
              today={today}
              dateMenu={dateMenu}
              setDateMenu={setDateMenu}
              onDate={(d) => {
                act({ type: 'date', date: d, today });
                stickDate(d);
              }}
              wallets={kind === 'transfer' ? null : WALLETS}
              wallet={wallet}
              walletMenu={form.walletMenu}
              act={act}
            />
            <NoteRow
              note={note}
              onNote={(v) => act({ type: 'note', note: v })}
              inputRef={noteRef}
              focus={noteFocus}
              setFocus={setNoteFocus}
              onLeave={assist.leave}
              bar={{
                text: canSave ? `Lưu ${formatCompact(amount)}${hasCategory(kind) && barCat ? ` · ${barCat.name}` : ''}` : null,
                busy: saving.busy,
                onSave: () => save(assist.barGuess),
              }}
              parsed={assist.parsed}
              suggestions={assist.suggestions}
              catName={(id) => categories.find((c) => c.id === id)?.name}
              onParsed={(p) => act({ type: 'parsed', amount: p.amount, note: p.note, kind: p.kind, categoryId: p.categoryId })}
              onSuggest={(s) => act({ type: 'suggest', amount: s.amount, note: s.note, categoryId: s.categoryId })}
            />
          </>
        )}
      </section>

      {/* Nền đất chạy lên sau khối Trăng 36 pt (như các tab, D-69). */}
      <div className="-mt-9 flex min-h-0 flex-1 flex-col gap-3 bg-nen px-4 pt-12" style={{ paddingBottom: 'max(12px, var(--home))' }} data-testid="add-paper">
        <div className="-mx-4 min-h-[80px] flex-1 overflow-y-auto overscroll-contain px-4 pt-1 pb-2" data-testid="add-chips">
          {tab === 'chi' && <ChiPanel bill={billItem} knobs={knobs} tryLine={form.aiNote ? null : tryLine} act={act} />}
          {tab === 'thu' && (
            <ThuPanel
              form={form}
              act={act}
              plan={income && plan && (incomeFor !== null || !income.covered) ? { month: plan.month, expected: plan.expectedIncome, onPick: () => act(incomeAction(plan.month, plan.expectedIncome, categories)) } : null}
              already={incomeAlready}
              knobs={knobs}
            />
          )}
          {tab === 'no' && editTx && (
            // Sửa khoản vay nợ: người và chiều vay giữ nguyên, chỉ sửa số tiền, ngày, ví, ghi chú.
            <p className="m-0 text-[15px] leading-[22px]" data-testid="edit-debt">
              <b>{KIND_LABELS[kind]}</b> · {debts.find((d) => d.id === target)?.person ?? ''}
            </p>
          )}
          {(tab === 'chuyen' || tab === 'quy' || (tab === 'no' && !editTx)) && (
            <Layer onClose={onClose}>
              {tab === 'chuyen' && <TransferPanel wallets={WALLETS} wallet={wallet} target={target} act={act} other={otherWallet} />}
              {tab === 'quy' && (
                <GoalPanel
                  form={form}
                  act={act}
                  goals={goals.filter((g) => !g.archived || g.id === editTx?.goalId)}
                  balance={(id) => goalBalanceFrom(linked, id)}
                  goal={firstGoal}
                  editKind={editTx?.kind}
                  knobs={knobs}
                />
              )}
              {tab === 'no' && (
                <DebtPanel
                  form={form}
                  act={act}
                  open={openDebts(statuses)}
                  people={[...new Set([...loanPeople, ...newPeople])]}
                  today={today}
                  onNewPerson={(name) => {
                    setNewPeople((ps) => (ps.includes(name) ? ps : [...ps, name]));
                    act({ type: 'person', name });
                  }}
                />
              )}
            </Layer>
          )}
          <ChipNotes aiNote={form.aiNote} tx={editTx} busy={saving.busy} onRemove={remove} />
        </div>

        <SaveBar
          busy={busy}
          quick={quickOn}
          missing={missing}
          onKey={(key) => act({ type: 'key', key })}
          onStop={quick.stop}
          onWant={quick.want}
          left={
            editing && !editTx?.splitId ? { label: 'Xóa', onClick: remove, disabled: saving.busy } : draft ? { label: draft.isNew ? 'Bỏ' : 'Xóa', onClick: draft.onRemove, testId: 'draft-remove' } : null
          }
          save={{
            label: saveLabel({ drafting, editing, kind, bill: !!bill, incomeFor: !!incomeFor, incomeAlready: !!incomeAlready }),
            disabled: !canSave || saving.busy,
            onSave: () => save(),
          }}
        />
        {hasKey && !editing && !drafting && (
          <input
            ref={photoRef}
            type="file"
            accept="image/*"
            multiple
            hidden
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = ''; // chọn lại đúng ảnh đó vẫn chạy
              if (files.length) void quick.readFiles(files);
            }}
            data-testid="quick-photo-input"
          />
        )}
      </div>

      {/* "Tất cả danh mục" (tải khi mở): với khoản chi mới thì có cả hóa đơn chưa trả và ghi nhanh (D-71). */}
      {sheet === 'cats' && (
        <Layer onClose={() => setSheet(null)}>
          <CategorySheet
            cats={orderedCats}
            selected={categoryId}
            onPick={(c) => {
              act({ type: 'category', id: c.id });
              setSheet(null);
            }}
            bills={tab === 'chi' && !editing ? quickBills : []}
            billId={bill?.fixedItemId ?? null}
            onBill={(id) => {
              const b = unpaid.find((x) => x.item.id === id);
              if (b) act({ type: 'bill', item: b.item, month: plan!.month, due: b.remaining });
              setSheet(null);
            }}
            quick={tab === 'chi' && !editing ? quickAdds.map((x) => ({ id: x.id, name: x.label, amount: x.amount })) : []}
            onQuick={(id) => {
              const x = quickAdds.find((a) => a.id === id);
              setSheet(null);
              if (!x) return;
              void saving.run(async () => {
                const w = walletId ?? walletFor(x.categoryId, 'expense');
                await record(() => addTransaction({ kind: 'expense', amount: x.amount, categoryId: x.categoryId, note: x.note, date, walletId: w }), x.label);
                onClose();
              });
            }}
            addLabel={kind === 'income' ? 'Thêm nguồn thu' : kind === 'expense' ? 'Thêm danh mục' : null}
            onAdd={() => {
              setSheet(null);
              ui.openSheet({ name: 'category-edit', type: kind === 'income' ? 'income' : 'expense', onAdded: (c) => setAddedCat(c.id) });
            }}
            onClose={() => setSheet(null)}
          />
        </Layer>
      )}
      {consent && (
        <Layer onClose={() => setConsent(null)}>
          <ConsentSheet what={consent} onAllow={quick.allow} onClose={() => setConsent(null)} />
        </Layer>
      )}
      {typing && (
        <Layer onClose={() => setTyping(null)}>
          <TypePage initial={typing.text} note={typing.note} onSubmit={(t) => void quick.runText(t)} onClose={() => setTyping(null)} />
        </Layer>
      )}
      {review && (
        <Layer onClose={() => setReview(null)}>
          <QuickReviewPage
            state={review}
            setState={(f) => setReview((r) => (r ? f(r) : r))}
            categories={categories}
            history={history}
            people={people}
            walletId={wallet}
            bills={quickBills}
            onEdit={setItemEdit}
            onAdd={() => setItemEdit(review.items.length)}
            onRetype={(text) => quick.leaveReview(text)}
            onBack={() => quick.leaveReview()}
            onSaved={onClose}
          />
        </Layer>
      )}
      {review && itemEdit !== null && (
        <AddScreen
          key={itemEdit}
          route={{}}
          onClose={() => setItemEdit(null)}
          draft={draftOf(review.items, itemEdit, today, wallet, (change) => {
            setReview((r) => (r ? { ...r, items: change(r.items) } : r));
            setItemEdit(null);
          })}
        />
      )}
      {confirmDelete && (
        <Layer onClose={() => setConfirmDelete(null)}>
          <DeleteLinkedSheet tx={confirmDelete} onClose={() => setConfirmDelete(null)} onDeleted={onClose} />
        </Layer>
      )}
      {sheet === 'split' && (
        <Layer onClose={() => setSheet(null)}>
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
        </Layer>
      )}
    </div>
  );
}
