/**
 * G-10 Chia tiền nhanh: bảng Chia, mở từ nút "Chia" ở màn Thêm hoặc từ câu "trà sữa 120 chia 3".
 * Chọn người (nhóm, người quen, nhập mới), chia đều hoặc theo phần, ai trả; xem trước phần từng người.
 * Lưu một lần; hoàn tác xóa cả khoản chi phần mình và các khoản vay của lần chia.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { useRecorder } from '../../app/actions';
import { useOnce } from '../../app/once';
import { useDebts, useWallets } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { addDays, formatDayShort } from '../../domain/dates';
import { formatNumber, formatVND } from '../../domain/money';
import { type History, guessCategory } from '../../domain/parseLine';
import { otherCategoryId } from '../../domain/parseSentence';
import { defaultGroupName, groupKey, knownPeople, personKey, splitProblem, splitShares, suggestedGroups } from '../../domain/split';
import { mentionsSplitWord, parseSplitSentence } from '../../domain/splitSentence';
import type { Category, SplitMode } from '../../domain/types';
import { createSplit, deleteSplit, saveSplitGroup } from '../../db/splits';
import { db } from '../../db/schema';
import { AmountSheet } from '../../ui/AmountField';
import { Button, Chip, Segmented, Stepper } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';
import { useChanged } from '../../ui/useChanged';

export interface SplitDraft {
  total: number;
  note: string;
  categoryId: string | null;
  /** Danh mục do người dùng tự chọn ở màn Thêm (không phải chọn sẵn): giữ khi đọc câu chia tiền từ ghi chú. */
  categoryPicked?: boolean;
  date: string;
  walletId: string;
  /** Tổng số người kể cả mình ("chia 3"). */
  count?: number | null;
  people?: string[];
  /** null: mình trả. */
  payer?: string | null;
  /** Tổng đọc từ câu chưa chắc ("lẩu 1.200 chia 4"): hiện viền cam đến khi người dùng sửa tổng (M-23). */
  unsure?: boolean;
}

interface PersonRow {
  key: number;
  name: string;
  parts: number;
}

/** Bản nháp từ một câu chia tiền: đoán danh mục theo ghi chú, ngày theo "hôm qua". */
export function draftFromSentence(
  text: string,
  ctx: { today: string; walletId: string; categories: Category[]; history: History; known?: string[] },
): SplitDraft | null {
  const s = parseSplitSentence(text, { known: ctx.known });
  if (!s) return null;
  const expense = ctx.categories.filter((c) => c.type === 'expense');
  const date = addDays(ctx.today, s.dayOffset);
  return {
    total: s.total,
    note: s.note,
    categoryId: guessCategory(s.note, expense, ctx.history) ?? otherCategoryId(ctx.categories, 'expense'),
    date: date > ctx.today ? ctx.today : date,
    walletId: ctx.walletId,
    count: s.count,
    people: s.people,
    payer: s.payer,
    ...(s.unsure ? { unsure: true } : {}),
  };
}

export function SplitSheet({
  draft,
  categories,
  history,
  people: knownNames = [],
  keepToast,
  onClose,
  onSaved,
}: {
  draft: SplitDraft;
  categories: Category[];
  history: History;
  /** Tên người đã biết, để câu gõ chữ thường vẫn nhận ra tên. */
  people?: string[];
  /** Mở từ Nhập nhanh: màn Thêm còn mở sau khi lưu, thông báo "Hoàn tác" vẫn phải hiện (D-57). */
  keepToast?: boolean;
  onClose: () => void;
  /** Đã lưu: id lần chia và ví đã dùng (màn Thêm nhớ ví này cho lần sau). */
  onSaved: (r: { splitId?: string; walletId: string }) => void;
}) {
  const ui = useUI();
  const { today } = ui;
  const wallets = useWallets();
  const record = useRecorder();
  const debts = useDebts();
  const splits = useLiveQuery(() => db.splits.toArray(), [], []);
  const groups = useLiveQuery(() => db.splitGroups.toArray().then((gs) => gs.sort((a, b) => a.createdAt - b.createdAt)), [], []);
  const expenseCats = categories.filter((c) => c.type === 'expense' && !c.archived).sort((a, b) => a.order - b.order);

  const seq = useRef(0);
  /**
   * Ghi chú ở màn Thêm là câu chia tiền ("trà sữa 120 chia 3", hoặc "trà sữa chia với Minh" kèm số đã gõ): đọc người,
   * số người, người trả từ câu. Số tiền, danh mục, ngày đã chọn ở màn Thêm được giữ.
   */
  function fromNote(): SplitDraft | null {
    if (!draft.note || !mentionsSplitWord(draft.note)) return null;
    const ctx = { today, walletId: draft.walletId, categories, history, known: knownNames };
    const withAmount = draft.note.replace(/(^|\s)(chia)(?=\s|$)/iu, `$1${draft.total}đ $2`);
    const d = draftFromSentence(draft.note, ctx) ?? (draft.total > 0 ? draftFromSentence(withAmount, ctx) : null);
    if (!d) return null;
    return {
      ...d,
      total: draft.total || d.total,
      // Số đã có ở màn Thêm thắng số trong câu, nên cờ chưa chắc chỉ theo khi tổng lấy từ câu.
      unsure: draft.total ? draft.unsure : d.unsure,
      categoryId: draft.categoryPicked && draft.categoryId ? draft.categoryId : d.categoryId,
      // Ngày chọn ở màn Thêm (khác hôm nay) thắng chữ chỉ ngày trong câu.
      date: draft.date !== today ? draft.date : d.date,
    };
  }
  const rowsOf = (d: SplitDraft): { rows: PersonRow[]; payerKey: number | null } => {
    const named = d.people ?? [];
    const n = Math.max(named.length, (d.count ?? 0) - 1, 1);
    const rows = Array.from({ length: n }, (_, i) => ({ key: ++seq.current, name: named[i] ?? '', parts: 1 }));
    const payer = d.payer ? rows.find((r) => personKey(r.name) === personKey(d.payer!)) : undefined;
    return { rows, payerKey: payer?.key ?? null };
  };
  const [first] = useState(() => {
    const start = fromNote() ?? draft;
    return { start, ...rowsOf(start) };
  });
  const { start } = first;

  const [total, setTotal] = useState(start.total);
  const [unsure, setUnsure] = useState(!!start.unsure);
  const [note, setNote] = useState(start.note);
  const [categoryId, setCategoryId] = useState(start.categoryId ?? otherCategoryId(categories, 'expense') ?? '');
  const [date, setDate] = useState(start.date);
  const [walletId, setWalletId] = useState(start.walletId);
  const [mode, setMode] = useState<SplitMode>('equal');
  const [myParts, setMyParts] = useState(1);
  const [rows, setRows] = useState<PersonRow[]>(first.rows);
  const [payerKey, setPayerKey] = useState<number | null>(first.payerKey);
  const [quick, setQuick] = useState('');
  const [quickNote, setQuickNote] = useState<string | null>(null);
  const [editingTotal, setEditingTotal] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  // Chạm hai lần liền không lưu trùng; lỗi thì bảng giữ nguyên, báo "Chưa lưu được. Thử lại." như màn Ghi (v0.16.3).
  const saving = useOnce();
  const [groupBusy, setGroupBusy] = useState(false);
  // v0.16.3: đã gõ, đã thêm người hay đổi gì khác lúc mở thì chạm nhầm ra nền, kéo xuống, Quay lại đều hỏi trước khi bỏ.
  const dirty = useChanged({ total, note, categoryId, date, walletId, mode, myParts, rows, payerKey, quick });
  const inputs = useRef(new Map<number, HTMLInputElement>());
  const [focusKey, setFocusKey] = useState<number | null>(null);
  useEffect(() => {
    if (focusKey === null) return;
    inputs.current.get(focusKey)?.focus();
    setFocusKey(null);
  }, [focusKey]);

  const apply = (d: SplitDraft) => {
    const r = rowsOf(d);
    setTotal(d.total);
    setUnsure(!!d.unsure);
    setNote(d.note);
    if (d.categoryId) setCategoryId(d.categoryId);
    setDate(d.date);
    setRows(r.rows);
    setPayerKey(r.payerKey);
    setMode('equal');
    setMyParts(1);
  };

  const payerName = payerKey === null ? null : (rows.find((r) => r.key === payerKey)?.name.trim() ?? '');
  const input = { total, mode, myParts, others: rows.map((r) => ({ name: r.name, parts: r.parts })), payer: payerName };
  const problem = categoryId ? splitProblem(input) : 'Chọn danh mục.';
  const plan = splitShares(payerName === '' ? { ...input, payer: null } : input);

  const present = new Set(rows.map((r) => personKey(r.name)).filter(Boolean));
  const quickPeople = knownPeople(debts, splits, groups).filter((p) => !present.has(personKey(p)));
  const suggested = suggestedGroups(splits, groups);
  const namedNow = rows.map((r) => r.name.trim()).filter(Boolean);
  const nowKey = namedNow.length >= 2 ? groupKey(namedNow) : null;
  const canName = nowKey !== null && suggested.some((m) => groupKey(m) === nowKey);

  const addPeople = (names: string[]) => {
    setRows((current) => {
      const next = [...current];
      const has = new Set(next.map((r) => personKey(r.name)).filter(Boolean));
      for (const name of names) {
        if (has.has(personKey(name))) continue;
        has.add(personKey(name));
        const empty = next.findIndex((r) => !r.name.trim());
        if (empty >= 0) next[empty] = { ...next[empty]!, name };
        else next.push({ key: ++seq.current, name, parts: 1 });
      }
      return next;
    });
  };
  const addEmpty = () => {
    const key = ++seq.current;
    setRows((r) => [...r, { key, name: '', parts: 1 }]);
    setFocusKey(key);
  };
  const removeRow = (key: number) => {
    setRows((r) => r.filter((x) => x.key !== key));
    if (payerKey === key) setPayerKey(null);
  };
  const updateRow = (key: number, patch: Partial<PersonRow>) => setRows((r) => r.map((x) => (x.key === key ? { ...x, ...patch } : x)));

  const fillFromQuick = () => {
    const d = draftFromSentence(quick, { today, walletId, categories, history, known: [...knownNames, ...knownPeople(debts, splits, groups)] });
    if (!d) {
      setQuickNote('Chưa hiểu câu này. Thử: "trà sữa 120 chia 3", "grab 90 chia với Minh", "Lan trả cơm 150 chia 3".');
      return;
    }
    setQuickNote(null);
    apply(d);
  };

  const save = () => {
    if (problem) return;
    const label = `Chia ${rows.length + 1}${note.trim() ? ` · ${note.trim()}` : ''}`;
    void saving.run(async () => {
      const saved = await record(
        async () =>
          (
            await createSplit({
              date,
              note,
              total,
              categoryId,
              walletId,
              mode,
              myParts,
              others: rows.map((r) => ({ name: r.name, parts: r.parts })),
              payer: payerName,
            })
          ).txs[0]!,
        label,
        async (t) => void (await deleteSplit(t.splitId!)),
        `Đã chia ${formatVND(total)} · phần mình ${formatVND(plan.myShare)}`,
        keepToast,
      );
      onSaved({ splitId: saved.splitId, walletId });
    });
  };

  const owes = (name: string, amount: number) => (
    <li key={name} className="flex h-9 items-center justify-between border-b border-ke-nhat text-[15px] last:border-b-0">
      <span className="truncate">{name}</span>
      <span className="shrink-0 font-semibold tabular">{formatVND(amount)}</span>
    </li>
  );

  return (
    <Sheet
      title="Chia tiền"
      onClose={onClose}
      dirty={dirty}
      footer={
        <Button block disabled={!!problem || saving.busy} onClick={save} data-testid="split-save">
          Lưu chia tiền
        </Button>
      }
    >
      <div className="flex items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[13px] leading-[18px] font-semibold">Gõ nhanh</span>
          <input
            value={quick}
            onChange={(e) => setQuick(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && fillFromQuick()}
            enterKeyHint="done"
            placeholder="trà sữa 120 chia 3"
            aria-label="Gõ nhanh câu chia tiền"
            className="h-11 w-full rounded-none border-0 border-b border-ke-nhat focus:border-muc bg-transparent px-0 text-[16px] text-muc outline-none placeholder:text-chu-phu focus:border-b-2"
          />
        </label>
        <Button variant="secondary" size="md" disabled={!quick.trim()} onClick={fillFromQuick}>
          Điền
        </Button>
      </div>
      {quickNote && (
        <p className="chu-thich mt-1.5 mb-0 text-chu-phu" role="status" data-testid="split-quick-note">
          {quickNote}
        </p>
      )}

      <button
        type="button"
        onClick={() => setEditingTotal(true)}
        className="press mt-3 flex w-full flex-col items-center bg-vang py-2"
        aria-label={`Tổng hóa đơn: ${formatNumber(total)} ₫${unsure ? ', nên kiểm lại' : ''}`}
        data-unsure={unsure || undefined}
      >
        <span className="text-[13px] leading-4 font-semibold">
          Tổng hóa đơn
          {unsure && <b className="font-semibold"> · kiểm lại</b>}
        </span>
        <span className={`flex items-baseline gap-1 ${unsure ? 'rounded-md px-1 outline-2 outline-offset-[3px] outline-nhiet-4 outline-solid' : ''}`}>
          <span className={`so-lon tabular ${total ? '' : 'text-muc/35'}`} data-testid="split-total">
            {formatNumber(total)}
          </span>
          <span className="don-vi">₫</span>
        </span>
      </button>

      <div className="flex h-11 items-center border-b border-ke-nhat">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Ghi chú, ví dụ: trà sữa"
          aria-label="Ghi chú"
          className="h-11 min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] text-muc outline-none placeholder:text-chu-phu"
        />
      </div>
      <div className="grid grid-cols-2 border-b border-ke-nhat text-[15px]">
        <label className="relative flex h-11 min-w-0 items-center gap-1 font-semibold">
          <span className="truncate">{categories.find((c) => c.id === categoryId)?.name ?? 'Chọn danh mục'}</span>
          <Icon name="down" size={14} className="shrink-0" />
          <select value={categoryId} aria-label="Danh mục phần mình" onChange={(e) => setCategoryId(e.target.value)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0">
            {expenseCats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="relative flex h-11 items-center gap-1.5 border-l border-ke-nhat pl-3">
          <Icon name="calendar" size={16} stroke={1.8} />
          <span>{formatDayShort(date, today)}</span>
          <input
            type="date"
            max={today}
            value={date}
            aria-label="Ngày"
            onChange={(e) => e.target.value && e.target.value <= today && setDate(e.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>

      <h3 className="mt-4 mb-0 border-b border-ke-nhat pb-1.5 text-[13px] leading-[18px] font-semibold">Ai trả?</h3>
      <div className="flex flex-wrap gap-2 pt-2.5" role="group" aria-label="Ai trả">
        <Chip selected={payerKey === null} onClick={() => setPayerKey(null)}>
          Mình
        </Chip>
        {rows
          .filter((r) => r.name.trim())
          .map((r) => (
            <Chip key={r.key} selected={payerKey === r.key} onClick={() => setPayerKey(r.key)}>
              {r.name.trim()}
            </Chip>
          ))}
      </div>
      {payerKey === null && (
        <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="Trả từ ví">
          <span className="text-[13px] font-semibold">Trả từ</span>
          {wallets.active.map((w) => (
            <Chip key={w.id} selected={w.id === walletId} onClick={() => setWalletId(w.id)}>
              {w.name}
            </Chip>
          ))}
        </div>
      )}

      <div className="mt-4 flex items-end justify-between border-b border-ke-nhat pb-1.5">
        <h3 className="m-0 text-[13px] leading-[18px] font-semibold">{`${rows.length + 1} người`}</h3>
        <Segmented
          label="Cách chia"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'equal', label: 'Chia đều' },
            { value: 'parts', label: 'Theo phần' },
          ]}
        />
      </div>
      <ul className="m-0 list-none p-0" aria-label="Người cùng chia">
        <li className="flex min-h-12 items-center gap-1 border-b border-ke-nhat" data-testid="split-row-me">
          <span className="min-w-0 flex-1 text-[15px] font-semibold">Mình</span>
          {mode === 'parts' && <Stepper value={myParts} onChange={setMyParts} label="Số phần của mình" />}
          <span className="w-[92px] shrink-0 text-right text-[15px] font-semibold tabular">{formatNumber(plan.myShare)}</span>
          {/* Cùng bề rộng với nút ✕ (44 − 10 lề âm) để cột số tiền thẳng hàng. */}
          <span className="w-[34px] shrink-0" aria-hidden="true" />
        </li>
        {rows.map((r, i) => (
          <li key={r.key} className="flex min-h-12 items-center gap-1 border-b border-ke-nhat" data-testid="split-row">
            <input
              ref={(el) => {
                if (el) inputs.current.set(r.key, el);
                else inputs.current.delete(r.key);
              }}
              value={r.name}
              onChange={(e) => updateRow(r.key, { name: e.target.value })}
              placeholder={`Tên người ${i + 2}`}
              aria-label={`Tên người ${i + 2}`}
              enterKeyHint="done"
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              className="h-11 min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] font-semibold text-muc outline-none placeholder:font-normal placeholder:text-chu-phu"
            />
            {payerKey === r.key && <span className="shrink-0 rounded-full bg-muc/[0.06] px-2 text-[13px] leading-[20px] font-semibold">trả</span>}
            {mode === 'parts' && <Stepper value={r.parts} onChange={(v) => updateRow(r.key, { parts: v })} label={`Số phần của ${r.name.trim() || `người ${i + 2}`}`} />}
            <span className="w-[92px] shrink-0 text-right text-[15px] tabular">{formatNumber(plan.shares[i] ?? 0)}</span>
            <button type="button" onClick={() => removeRow(r.key)} aria-label={`Bỏ ${r.name.trim() || `người ${i + 2}`}`} className="press -mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center">
              <Icon name="close" size={18} />
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2.5 flex flex-wrap gap-2" aria-label="Thêm người">
        <Chip dashed onClick={addEmpty} data-testid="split-add-person">
          + Người mới
        </Chip>
        {groups.map((g) => (
          <Chip key={g.id} action onClick={() => addPeople(g.members)} className="inline-flex items-center gap-1" data-testid="split-group-chip">
            <Icon name="list" size={14} stroke={2.2} />
            {g.name}
          </Chip>
        ))}
        {suggested.map((m) => (
          <Chip key={groupKey(m)} action onClick={() => addPeople(m)} className="inline-flex items-center gap-1" data-testid="split-suggested-chip">
            <Icon name="list" size={14} stroke={2.2} />
            {defaultGroupName(m)}
          </Chip>
        ))}
        {quickPeople.slice(0, 10).map((p) => (
          <Chip key={p} action onClick={() => addPeople([p])}>
            {p}
          </Chip>
        ))}
      </div>
      {canName && naming === null && (
        <p className="chu-thich mt-2 mb-0 flex items-center gap-2 text-chu-phu">
          Nhóm này đã chia chung từ 2 lần.
          <button type="button" className="press h-11 font-semibold text-muc underline underline-offset-4" onClick={() => setNaming(defaultGroupName(namedNow))}>
            Lưu thành nhóm
          </button>
        </p>
      )}
      {naming !== null && (
        <div className="mt-2 flex items-end gap-2">
          <label className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-[13px] leading-[18px] font-semibold">Tên nhóm</span>
            <input
              value={naming}
              autoFocus
              onChange={(e) => setNaming(e.target.value)}
              aria-label="Tên nhóm"
              className="h-11 w-full rounded-none border-0 border-b border-ke-nhat focus:border-muc bg-transparent px-0 text-[16px] text-muc outline-none focus:border-b-2"
            />
          </label>
          <Button
            variant="secondary"
            size="md"
            disabled={groupBusy}
            onClick={async () => {
              if (groupBusy) return;
              setGroupBusy(true); // chạm hai lần không tạo hai nhóm
              await saveSplitGroup({ name: naming, members: namedNow });
              setGroupBusy(false);
              setNaming(null);
              ui.showToast({ text: `Đã lưu nhóm "${naming.trim() || defaultGroupName(namedNow)}"`, keep: true });
            }}
          >
            Lưu nhóm
          </Button>
        </div>
      )}

      <section className="mt-4 flex flex-col" aria-label="Kết quả chia" data-testid="split-summary">
        <h3 className="m-0 border-b border-ke-nhat pb-1.5 text-[13px] leading-[18px] font-semibold">Kết quả</h3>
        <ul className="m-0 list-none p-0">
          <li className="flex h-9 items-center justify-between border-b border-ke-nhat text-[15px]">
            <span className="font-semibold">Phần mình, tính vào chi tiêu</span>
            <span className="shrink-0 font-semibold tabular">{formatVND(plan.myShare)}</span>
          </li>
          {payerKey === null
            ? rows.flatMap((r, i) => (r.name.trim() && (plan.shares[i] ?? 0) > 0 ? [owes(`${r.name.trim()} nợ mình`, plan.shares[i]!)] : []))
            : payerName
              ? [owes(`Mình nợ ${payerName}`, plan.myShare)]
              : []}
        </ul>
        {plan.step === 1_000 && plan.extra > 0 && (
          <p className="chu-thich mt-1.5 mb-0 text-chu-phu" data-testid="split-rounding">
            Làm tròn tới 1.000 ₫, phần lẻ {formatVND(plan.extra)} mình chịu.
          </p>
        )}
        {problem && total > 0 && (
          <p className="chu-thich mt-1.5 mb-0 font-semibold" role="status" data-testid="split-problem">
            {problem}
          </p>
        )}
      </section>

      {editingTotal && (
        <AmountSheet
          title="Tổng hóa đơn"
          initial={total}
          onClose={() => setEditingTotal(false)}
          onDone={(v) => {
            setTotal(v);
            setUnsure(false);
            setEditingTotal(false);
          }}
        />
      )}
    </Sheet>
  );
}
