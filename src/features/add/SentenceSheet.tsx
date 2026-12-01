/**
 * A-03 nhập bằng câu: gõ một câu nhiều khoản, bấm Tách, xem lại và sửa từng khoản, "Lưu N khoản" có hoàn tác.
 * Luôn tách trên máy trước để thấy kết quả ngay; có AI thì thay bằng kết quả AI (D-11). Câu có vay nợ không gửi lên AI.
 */
import { useRef, useState } from 'react';
import { useUI } from '../../app/ui';
import { askAI } from '../../ai/client';
import { acceptParse, mentionsDebt, parseRequest } from '../../ai/features';
import { FAIL_TEXT } from '../../ai/openai';
import { formatDayShort } from '../../domain/dates';
import { formatNumber, formatVND } from '../../domain/money';
import { otherCategoryId, parseSentence, type SentenceItem } from '../../domain/parseSentence';
import type { Category, Transaction } from '../../domain/types';
import { addTransactions, deleteTransactions } from '../../db/repo';
import { AmountSheet } from '../../ui/AmountField';
import { Button } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';

type Source = { by: 'device' } | { by: 'ai'; model: string; tokens: number; cached: boolean };

export function SentenceSheet({
  categories,
  history,
  people,
  walletId,
  onClose,
  onSaved,
}: {
  categories: Category[];
  history: Transaction[];
  /** Tên người trong sổ vay nợ: câu có tên này thì không gửi lên AI. */
  people: string[];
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
  const run = useRef(0);
  const savingRef = useRef(false);
  const active = categories.filter((c) => !c.archived).sort((a, b) => a.order - b.order);

  const split = async () => {
    const id = ++run.current;
    const local = parseSentence(text, categories, history, today);
    const withCategory = local.items.map((i) => ({ ...i, categoryId: i.categoryId ?? otherCategoryId(categories, i.kind) }));
    setItems(withCategory);
    setSkipped(local.skipped);
    setSource({ by: 'device' });
    setNote(null);
    if (mentionsDebt(text, people)) {
      // Phần nói về vay nợ không lưu thành khoản chi thường: vay nợ làm đổi số dư ví theo chiều khác (SPEC §4).
      const debt = withCategory.filter((i) => mentionsDebt(i.note, people));
      setItems(withCategory.filter((i) => !mentionsDebt(i.note, people)));
      setNote(
        'Câu có vay nợ nên chỉ tách trên máy (không gửi tên người lên AI).' +
          (debt.length ? ` Chưa lưu ở đây: ${debt.map((d) => d.note).join('; ')}. Ghi ở chip Cho vay, Đi vay.` : ' Khoản vay nợ ghi ở chip Cho vay, Đi vay.'),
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
      ui.showToast({ text: 'Chưa lưu được, thử lại.' });
      return;
    }
    const total = saved.reduce((s, t) => s + (t.kind === 'income' ? 0 : t.amount), 0);
    onSaved();
    ui.showToast({
      text: `Đã lưu ${saved.length} khoản${total ? `, chi ${formatVND(total)}` : ''}`,
      undo: () => deleteTransactions(saved.map((t) => t.id)),
    });
  };

  return (
    <Sheet
      title="Nhập bằng câu"
      onClose={onClose}
      footer={
        <Button block disabled={!valid || busy || saving} onClick={() => void save()} data-testid="sentence-save">
          {items && items.length > 0 ? `Lưu ${items.length} khoản` : 'Lưu'}
        </Button>
      }
    >
      <label className="flex flex-col gap-0.5">
        <span className="text-[13px] leading-[18px] font-semibold">Gõ một câu, nhiều khoản</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          placeholder="sáng phở 45, grab 60, tối siêu thị 320"
          className="min-h-[68px] w-full resize-none rounded-none border-0 border-b border-muc bg-transparent px-0 py-2 text-[16px] leading-6 text-muc outline-none placeholder:text-chu-phu focus:border-b-2"
        />
      </label>
      <div className="mt-3 flex items-center gap-3">
        <Button variant="secondary" size="md" disabled={!text.trim() || busy} onClick={() => void split()}>
          {busy ? 'AI đang tách…' : items ? 'Tách lại' : 'Tách'}
        </Button>
        {items && (
          <span className="chu-thich text-chu-phu" data-testid="sentence-source">
            {source.by === 'ai' ? `Tách bằng AI · ${source.model} · ${formatNumber(source.tokens)} token${source.cached ? ' (đã lưu)' : ''}` : 'Tách trên máy'}
          </span>
        )}
      </div>
      {note && (
        <p className="chu-thich mt-2 mb-0 text-chu-phu" role="status" data-testid="sentence-note">
          {note}
        </p>
      )}

      {items && (
        <section className={`mt-4 flex flex-col ${busy ? 'opacity-50' : ''}`} aria-label="Các khoản đã tách" aria-busy={busy}>
          <h3 className="ten-muc m-0 border-b-2 border-muc pb-1.5">{items.length === 0 ? 'Chưa tách được khoản nào' : `${items.length} khoản`}</h3>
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
                  className={`press h-11 shrink-0 text-[16px] font-bold tabular ${x.kind === 'income' ? 'text-thu' : ''}`}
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
          {skipped.length > 0 && (
            <p className="chu-thich mt-2 mb-0 text-chu-phu" data-testid="sentence-skipped">
              Chưa đọc được số tiền: {skipped.join('; ')}
            </p>
          )}
        </section>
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
