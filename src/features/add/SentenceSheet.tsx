/**
 * A-03 nhập bằng câu: gõ một câu nhiều khoản, bấm Tách, xem lại và sửa từng khoản, "Lưu N khoản" có hoàn tác.
 * Luôn tách trên máy trước để thấy kết quả ngay; có AI thì thay bằng kết quả AI (D-11). Câu có vay nợ không gửi lên AI.
 * G-10: phần "… chia 3", "… chia với Minh", "Lan trả … chia 3" tách riêng thành dòng Chia tiền (mở bảng Chia);
 * câu có phần chia tiền chỉ tách trên máy (D-48).
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { useUI } from '../../app/ui';
import { askAI } from '../../ai/client';
import { acceptParse, mentionsDebt, mentionsSplit, parseRequest } from '../../ai/features';
import { FAIL_TEXT } from '../../ai/openai';
import { addDays, formatDayShort } from '../../domain/dates';
import { formatNumber, formatVND } from '../../domain/money';
import { otherCategoryId, parseSentence, type SentenceItem } from '../../domain/parseSentence';
import { extractSplits } from '../../domain/splitSentence';
import type { Category, Transaction } from '../../domain/types';
import { addTransactions, deleteTransactions } from '../../db/repo';
import { db } from '../../db/schema';
import { AmountSheet } from '../../ui/AmountField';
import { Button } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';
import { type SplitDraft, SplitSheet, draftFromSentence } from '../split/SplitSheet';

type Source = { by: 'device' } | { by: 'ai'; model: string; tokens: number; cached: boolean };

export function SentenceSheet({
  categories,
  history,
  people,
  loanPeople,
  walletId,
  onClose,
  onSaved,
}: {
  categories: Category[];
  history: Transaction[];
  /** Tên người trong sổ (vay nợ, chia tiền, nhóm): câu có tên này thì không gửi lên AI. */
  people: string[];
  /** Tên người của khoản vay thường (không phải chia tiền): khoản nhắc tên này không lưu thành khoản chi (D-27). */
  loanPeople: string[];
  walletId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const ui = useUI();
  const { today } = ui;
  const [text, setText] = useState('');
  const [items, setItems] = useState<SentenceItem[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [source, setSource] = useState<Source>({ by: 'device' });
  const [note, setNote] = useState<string | null>(null); // vì sao không dùng AI
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  // Dòng chia tiền; splitId là lần chia đã lưu. "Đã chia" đọc từ dữ liệu nên hoàn tác thì dòng mở lại.
  const [splits, setSplits] = useState<{ text: string; draft: SplitDraft; splitId?: string }[]>([]);
  const [splitting, setSplitting] = useState<number | null>(null);
  const [savedItems, setSavedItems] = useState(false);
  const savedIds = splits.flatMap((x) => (x.splitId ? [x.splitId] : []));
  const existing = useLiveQuery(async () => new Set((await db.splits.bulkGet(savedIds)).flatMap((x) => (x ? [x.id] : []))), [savedIds.join(',')]);
  const isDone = (x: { splitId?: string }) => !!x.splitId && !!existing?.has(x.splitId);
  const run = useRef(0);
  const savingRef = useRef(false);
  const active = categories.filter((c) => !c.archived).sort((a, b) => a.order - b.order);

  const split = async () => {
    const id = ++run.current;
    const { rest, clauses, skipped: notSplit } = extractSplits(text, { known: people });
    const found = clauses.flatMap((c) => {
      const draft = draftFromSentence(c.text, { today, walletId, categories, history, known: people });
      if (!draft) return [];
      const date = addDays(today, c.dayOffset);
      return [{ text: c.text, draft: { ...draft, date: date > today ? today : date } }];
    });
    setSplits(found);
    const local = parseSentence(rest, categories, history, today);
    const withCategory = local.items.map((i) => ({ ...i, categoryId: i.categoryId ?? otherCategoryId(categories, i.kind) }));
    setItems(withCategory);
    setSkipped([...local.skipped, ...notSplit]);
    setSource({ by: 'device' });
    setNote(null);
    const hasSplit = clauses.length > 0 || mentionsSplit(text);
    if (hasSplit || mentionsDebt(text, people)) {
      // Phần nói về khoản vay thường không lưu thành khoản chi: vay nợ làm đổi số dư ví theo chiều khác (SPEC §4, D-27).
      // Tên người chỉ có trong chia tiền, nhóm thì vẫn lưu thành khoản chi, chỉ không gửi lên AI (D-48).
      const debt = withCategory.filter((i) => mentionsDebt(i.note, loanPeople));
      setItems(withCategory.filter((i) => !mentionsDebt(i.note, loanPeople)));
      const loanText = debt.length ? ` Chưa lưu ở đây: ${debt.map((d) => d.note).join('; ')}. Ghi ở chip Cho vay, Đi vay.` : '';
      setNote(
        hasSplit
          ? `Câu có chia tiền nên chỉ tách trên máy (không gửi tên người lên AI).${loanText}`
          : mentionsDebt(text, loanPeople)
            ? `Câu có vay nợ nên chỉ tách trên máy (không gửi tên người lên AI).${loanText || ' Khoản vay nợ ghi ở chip Cho vay, Đi vay.'}`
            : 'Câu có tên người trong sổ nên chỉ tách trên máy (không gửi lên AI).',
      );
      return;
    }
    setBusy(true);
    const r = await askAI({ feature: 'parse', ...parseRequest(text, categories, today), accept: (d) => acceptParse(d, categories, today) });
    if (id !== run.current) return;
    setBusy(false);
    if (r.ok) {
      setItems(r.data);
      setSkipped([]);
      setSource({ by: 'ai', model: r.model, tokens: r.tokens, cached: r.cached });
    } else if (r.reason !== 'no-key' && r.reason !== 'off') {
      setNote(FAIL_TEXT[r.reason]);
    }
  };

  const update = (i: number, patch: Partial<SentenceItem>) => setItems((xs) => xs && xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const remove = (i: number) => setItems((xs) => xs && xs.filter((_, j) => j !== i));
  const valid = !!items && items.length > 0 && items.every((x) => x.amount > 0 && x.categoryId);
  const pending = splits.filter((x) => !isDone(x)).length;
  // Đã lưu một phần của câu (khoản thường hoặc một lần chia): không cho tách lại, để không lưu trùng.
  const locked = savedItems || splits.some((x) => x.splitId);

  const save = async () => {
    if (!items || !valid || savingRef.current) return;
    savingRef.current = true; // chạm hai lần liền không lưu trùng
    setSaving(true);
    let saved;
    try {
      saved = await addTransactions(
        items.map((x) => ({ kind: x.kind, amount: x.amount, categoryId: x.categoryId, note: x.note, date: x.date, walletId })),
      );
    } catch {
      savingRef.current = false;
      setSaving(false);
      ui.showToast({ text: 'Chưa lưu được, thử lại.', keep: true });
      return;
    }
    const total = saved.reduce((s, t) => s + (t.kind === 'income' ? 0 : t.amount), 0);
    if (pending > 0) {
      // Còn dòng chia tiền chưa chia: giữ bảng mở để không mất các dòng đó.
      setItems([]);
      setSavedItems(true);
      savingRef.current = false;
      setSaving(false);
    } else onSaved();
    ui.showToast({
      text: `Đã lưu ${saved.length} khoản${total ? `, chi ${formatVND(total)}` : ''}`,
      undo: () => deleteTransactions(saved.map((t) => t.id)),
      keep: pending > 0, // bảng còn mở trên màn Thêm
    });
  };

  return (
    <Sheet
      title="Nhập bằng câu"
      onClose={onClose}
      footer={
        items && items.length === 0 && splits.length > 0 ? (
          <Button block disabled={pending > 0} onClick={onSaved} data-testid="sentence-save">
            {pending > 0 ? `Còn ${pending} dòng chia tiền chưa chia` : 'Xong'}
          </Button>
        ) : (
          <Button block disabled={!valid || busy || saving} onClick={() => void save()} data-testid="sentence-save">
            {items && items.length > 0 ? `Lưu ${items.length} khoản` : 'Lưu'}
          </Button>
        )
      }
    >
      <label className="flex flex-col gap-0.5">
        <span className="text-[13px] leading-[18px] font-semibold">Gõ một câu, nhiều khoản</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          readOnly={locked}
          rows={2}
          placeholder="sáng phở 45, grab 60, tối siêu thị 320"
          className="min-h-[68px] w-full resize-none rounded-none border-0 border-b border-ke-nhat focus:border-muc bg-transparent px-0 py-2 text-[16px] leading-6 text-muc outline-none placeholder:text-chu-phu focus:border-b-2"
        />
      </label>
      <div className="mt-3 flex items-center gap-3">
        <Button variant="secondary" size="md" disabled={!text.trim() || busy || locked} onClick={() => void split()}>
          {busy ? 'AI đang tách…' : items ? 'Tách lại' : 'Tách'}
        </Button>
        {items && (
          <span className="chu-thich text-chu-phu" data-testid="sentence-source">
            {source.by === 'ai' ? `Tách bằng AI · ${source.model} · ${formatNumber(source.tokens)} token${source.cached ? ' (đã lưu)' : ''}` : 'Tách trên máy'}
          </span>
        )}
      </div>
      {locked && (
        <p className="chu-thich mt-2 mb-0 text-chu-phu" data-testid="sentence-locked">
          Đã lưu một phần của câu nên không tách lại được. Muốn sửa câu thì đóng bảng rồi mở lại.
        </p>
      )}
      {note && (
        <p className="chu-thich mt-2 mb-0 text-chu-phu" role="status" data-testid="sentence-note">
          {note}
        </p>
      )}

      {splits.length > 0 && (
        <section className="mt-4 flex flex-col" aria-label="Chia tiền">
          <h3 className="m-0 border-b border-ke-nhat pb-1.5 text-[13px] leading-[18px] font-semibold">Chia tiền</h3>
          {splits.map((x, i) => (
            <div key={`${i}:${x.text}`} className="flex min-h-14 items-center gap-2 border-b border-ke-nhat py-1.5" data-testid="sentence-split">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">{x.draft.note || 'Chia tiền'}</span>
                <span className="block truncate text-[13px] text-chu-phu">
                  {formatNumber(x.draft.total)} ₫ · {x.draft.count ? `${x.draft.count} người` : 'chưa rõ số người'}
                  {x.draft.payer ? ` · ${x.draft.payer} trả` : ''}
                </span>
              </span>
              {isDone(x) ? (
                <span className="shrink-0 text-[15px] font-semibold">Đã chia</span>
              ) : (
                <Button variant="secondary" size="md" onClick={() => setSplitting(i)}>
                  Chia
                </Button>
              )}
            </div>
          ))}
        </section>
      )}

      {items && (items.length > 0 || splits.length === 0) && (
        <section className={`mt-4 flex flex-col ${busy ? 'opacity-50' : ''}`} aria-label="Các khoản đã tách" aria-busy={busy}>
          <h3 className="m-0 border-b border-ke-nhat pb-1.5 text-[13px] leading-[18px] font-semibold">{items.length === 0 ? 'Chưa tách được khoản nào' : `${items.length} khoản`}</h3>
          {items.map((x, i) => (
            <div key={i} className="flex flex-col gap-1 border-b border-ke-nhat py-2" data-testid="sentence-item">
              <div className="flex items-center gap-2">
                <input
                  value={x.note}
                  onChange={(e) => update(i, { note: e.target.value })}
                  aria-label={`Ghi chú khoản ${i + 1}`}
                  placeholder="Ghi chú"
                  disabled={busy}
                  className="h-11 min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] font-semibold text-muc outline-none placeholder:text-chu-phu"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditing(i)}
                  aria-label={`Số tiền khoản ${i + 1}: ${formatNumber(x.amount)} ₫`}
                  className={`press h-11 shrink-0 text-[15px] font-semibold tabular ${x.kind === 'income' ? 'text-thu' : ''}`}
                >
                  {x.kind === 'income' ? '+' : '−'}
                  {formatNumber(x.amount)}
                </button>
                <button type="button" disabled={busy} onClick={() => remove(i)} aria-label={`Bỏ khoản ${i + 1}`} className="press -mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center">
                  <Icon name="close" size={18} />
                </button>
              </div>
              <div className="flex items-center gap-3 text-[13px]">
                <label className="relative flex h-9 min-w-0 flex-1 items-center gap-1 font-semibold">
                  <span className="truncate">{(x.kind === 'income' ? 'Thu · ' : 'Chi · ') + (categories.find((c) => c.id === x.categoryId)?.name ?? 'Chọn danh mục')}</span>
                  <Icon name="down" size={14} className="shrink-0" />
                  <select
                    value={x.categoryId ?? ''}
                    disabled={busy}
                    aria-label={`Danh mục khoản ${i + 1}`}
                    onChange={(e) => {
                      const c = categories.find((y) => y.id === e.target.value);
                      if (c) update(i, { categoryId: c.id, kind: c.type });
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  >
                    <optgroup label="Chi">
                      {active.filter((c) => c.type === 'expense').map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Thu">
                      {active.filter((c) => c.type === 'income').map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>
                <label className="relative flex h-9 shrink-0 items-center gap-1 text-chu-phu">
                  <Icon name="calendar" size={14} />
                  <span>{formatDayShort(x.date, today)}</span>
                  <input
                    type="date"
                    max={today}
                    value={x.date}
                    disabled={busy}
                    aria-label={`Ngày khoản ${i + 1}`}
                    onChange={(e) => e.target.value && e.target.value <= today && update(i, { date: e.target.value })}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
              </div>
            </div>
          ))}
        </section>
      )}
      {skipped.length > 0 && (
        <p className="chu-thich mt-2 mb-0 text-chu-phu" data-testid="sentence-skipped">
          Chưa đọc được số tiền: {skipped.join('; ')}
        </p>
      )}

      {splitting !== null && splits[splitting] && (
        <SplitSheet
          draft={splits[splitting].draft}
          categories={categories}
          history={history}
          people={people}
          keepToast
          onClose={() => setSplitting(null)}
          onSaved={({ splitId }) => {
            const done = splitting;
            setSplits((xs) => xs.map((x, j) => (j === done ? { ...x, splitId } : x)));
            setSplitting(null);
          }}
        />
      )}
      {editing !== null && items?.[editing] && (
        <AmountSheet
          title={`Số tiền: ${items[editing].note || `khoản ${editing + 1}`}`}
          initial={items[editing].amount}
          onClose={() => setEditing(null)}
          onDone={(v) => {
            update(editing, { amount: v });
            setEditing(null);
          }}
        />
      )}
    </Sheet>
  );
}
