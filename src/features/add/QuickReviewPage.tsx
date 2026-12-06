/**
 * Trang Kiểm tra N khoản (D-81): kết quả Nhập nhanh từ hai khoản trở lên. Thay cho bảng Nhập nhanh cũ.
 * Chia theo ngày, tổng ở trên. Chạm núm để đổi danh mục, chạm dòng để sửa khoản đó bằng chính màn Ghi, vuốt trái để xóa
 * (có Hoàn tác, khoản về đúng chỗ cũ). Còn khoản chưa lưu thì Quay lại hỏi "Bỏ N khoản chưa lưu?" (v0.16.3).
 * Khoản chưa chắc có viền cam. Lúc AI còn đang tách thì bản nháp trên máy hiện mờ, chưa lưu được.
 * Dòng chia tiền (G-10) mở bảng Chia như trước; còn dòng chưa chia thì lưu xong vẫn giữ trang để không mất dòng đó.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { Suspense, lazy, useState } from 'react';
import { useBackClose } from '../../app/backStack';
import { useOnce } from '../../app/once';
import { useUI } from '../../app/ui';
import { formatDayShort } from '../../domain/dates';
import { formatNumber, formatVND } from '../../domain/money';
import { groupByDay, type QuickItem, quickTotals } from '../../domain/quick';
import type { History } from '../../domain/parseLine';
import type { Category } from '../../domain/types';
import { addTransactions, deleteTransactions } from '../../db/repo';
import { db } from '../../db/schema';
import { Button } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { useAskClose } from '../../ui/Sheet';
import { GlyphMark } from '../../ui/List';
import { SwipeRow } from '../../ui/SwipeRow';
import { glyphOf } from '../ledger/txDisplay';
import { type QuickBill, type QuickSource, type SplitLine, sourceText } from './quickRead';

const CategorySheet = lazy(() => import('./CategorySheet').then((m) => ({ default: m.CategorySheet })));
const SplitSheet = lazy(() => import('../split/SplitSheet').then((m) => ({ default: m.SplitSheet })));

export interface ReviewState {
  text: string | null;
  /** AI đang tách: danh sách là bản nháp trên máy. */
  pending: boolean;
  items: QuickItem[];
  splits: SplitLine[];
  skipped: string[];
  note: string | null;
  source: QuickSource | null;
}


export function QuickReviewPage({
  state,
  setState,
  categories,
  history,
  people,
  walletId,
  bills,
  onEdit,
  onAdd,
  onRetype,
  onBack,
  onSaved,
}: {
  state: ReviewState;
  setState: (f: (s: ReviewState) => ReviewState) => void;
  categories: Category[];
  history: History;
  people: string[];
  walletId: string;
  bills: QuickBill[];
  onEdit: (index: number) => void;
  onAdd: () => void;
  onRetype: (text: string) => void;
  onBack: () => void;
  onSaved: () => void;
}) {
  const ui = useUI();
  const { today } = ui;
  const { items, splits, pending } = state;
  const [open, setOpen] = useState<string | null>(null); // dòng đang vuốt mở
  const [picking, setPicking] = useState<number | null>(null);
  const [splitting, setSplitting] = useState<number | null>(null);
  // Chạm hai lần không lưu trùng; lỗi thì trang giữ nguyên, báo như màn Ghi (useOnce). Lưu xong mà còn dòng chia tiền thì
  // trang ở lại nhưng không còn khoản nào để lưu nữa (danh sách rỗng, "Thêm khoản" ẩn), nên khóa giữ nguyên cũng không sao.
  const saving = useOnce();
  const [savedItems, setSavedItems] = useState(false);
  const savedIds = splits.flatMap((x) => (x.splitId ? [x.splitId] : []));
  const existing = useLiveQuery(async () => new Set((await db.splits.bulkGet(savedIds)).flatMap((x) => (x ? [x.id] : []))), [savedIds.join(',')]);
  const isDone = (x: SplitLine) => !!x.splitId && !!existing?.has(x.splitId);
  const pendingSplits = splits.filter((x) => !isDone(x)).length;
  const unsaved = items.length + pendingSplits;
  const [back, ask] = useAskClose(unsaved > 0, onBack, `Bỏ ${unsaved} khoản chưa lưu?`);
  useBackClose(back);
  const locked = savedItems || splits.some((x) => x.splitId);
  const valid = items.length > 0 && items.every((x) => x.amount > 0 && x.categoryId);
  const totals = quickTotals(items);
  const catOf = (id: string | null) => categories.find((c) => c.id === id);
  const update = (i: number, patch: Partial<QuickItem>) => setState((s) => ({ ...s, items: s.items.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const remove = (i: number) => {
    const item = items[i]!;
    setState((s) => ({ ...s, items: s.items.filter((_, j) => j !== i) }));
    ui.showToast({
      text: `Đã xóa ${item.note || 'khoản'} ${formatVND(item.amount)}`,
      keep: true,
      undo: () => setState((s) => ({ ...s, items: [...s.items.slice(0, i), item, ...s.items.slice(i)] })),
    });
  };
  const title = pending ? 'Đang tách…' : items.length ? `Kiểm tra ${items.length} khoản` : 'Kiểm tra';

  const save = () => {
    if (!valid || pending) return;
    void saving.run(async () => {
      const saved = await addTransactions(
        items.map((x) => ({ kind: x.kind, amount: x.amount, categoryId: x.categoryId, note: x.note, date: x.date, walletId: x.walletId ?? walletId, fixedItemId: x.fixedItemId })),
      );
      const spent = saved.reduce((s, t) => s + (t.kind === 'income' ? 0 : t.amount), 0);
      if (pendingSplits > 0) {
        // Còn dòng chia tiền chưa chia: giữ trang để không mất các dòng đó.
        setState((s) => ({ ...s, items: [] }));
        setSavedItems(true);
      } else onSaved();
      ui.showToast({
        text: `Đã lưu ${saved.length} khoản${spent ? `, chi ${formatVND(spent)}` : ''}`,
        undo: () => deleteTransactions(saved.map((t) => t.id)),
        keep: pendingSplits > 0,
      });
    });
  };

  const pickCat = picking !== null ? items[picking] : undefined;
  return (
    <div className="anim-sheet-in fixed inset-0 z-[36] flex flex-col bg-nen" role="dialog" aria-modal="true" aria-label={title} data-testid="review">
      <section className="hero pt-safe relative z-[2] shrink-0 px-4 pb-4">
        <header className="flex h-11 items-center gap-1">
          <button type="button" aria-label="Quay lại màn Ghi" onClick={back} className="press -ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center text-muc">
            <Icon name="back" size={24} />
          </button>
          <h1 className="m-0 min-w-0 truncate text-[15px] leading-5 font-semibold" data-testid="review-title">
            {title}
          </h1>
        </header>
        <p className={`so-lon m-0 tabular ${pending ? 'text-muc/35' : ''}`} data-testid="review-total">
          {formatNumber(totals.expense)}
          <span className="sr-only"> đồng</span>
        </p>
        {totals.income > 0 && <p className="m-0 text-[15px] leading-[22px] font-semibold text-thu tabular">+{formatNumber(totals.income)} tiền vào</p>}
        {state.text && (
          <p className="m-0 mt-1 flex min-w-0 items-baseline gap-1.5 text-[13px] leading-[18px]">
            <span className="min-w-0 truncate text-chu-phu" data-testid="review-heard">
              “{state.text}”
            </span>
            {!locked && (
              <button type="button" onClick={() => onRetype(state.text!)} className="press relative z-[1] shrink-0 font-semibold underline underline-offset-4 before:absolute before:-inset-x-3 before:-inset-y-[15px]"
                data-testid="review-retype">
                sửa câu
              </button>
            )}
          </p>
        )}
        <p className="chu-thich m-0 mt-1 text-chu-phu" role="status" data-testid="review-source">
          {pending ? 'AI đang kiểm từng khoản…' : state.source ? sourceText(state.source) : ''}
        </p>
      </section>

      <div className="-mt-9 flex min-h-0 flex-1 flex-col bg-nen pt-9">
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-3" aria-busy={pending}>
          {state.note && (
            <p className="chu-thich m-0 mt-3 px-5 text-chu-phu" role="status" data-testid="review-note">
              {state.note}
            </p>
          )}
          {splits.length > 0 && (
            <section className="mt-2 flex flex-col" aria-label="Chia tiền">
              <h2 className="m-0 px-5 pt-3 pb-1.5 text-[13px] leading-[18px] font-semibold">Chia tiền</h2>
              {splits.map((x, i) => (
                <div key={`${i}:${x.text}`} className="flex min-h-14 items-center gap-3 px-5" data-testid="review-split">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] leading-5">{x.draft.note || 'Chia tiền'}</span>
                    <span className="block truncate text-[13px] leading-[17px] text-chu-phu">
                      {formatNumber(x.draft.total)} ₫ · {x.draft.count ? `${x.draft.count} người` : 'chưa rõ số người'}
                      {x.draft.payer ? ` · ${x.draft.payer} trả` : ''}
                      {x.draft.unsure && <b className="font-semibold text-muc"> · kiểm lại</b>}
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
          <div className={pending ? 'pointer-events-none opacity-45' : ''}>
            {groupByDay(items).map((g) => (
              <section key={g.date} aria-label={formatDayShort(g.date, today)}>
                <h2 className="m-0 px-5 pt-[18px] pb-1.5 text-[13px] leading-[18px] font-semibold">{formatDayShort(g.date, today)}</h2>
                {g.rows.map(({ item: x, index: i }) => {
                  const cat = catOf(x.categoryId);
                  const bill = x.fixedItemId ? bills.find((b) => b.id === x.fixedItemId) : undefined;
                  const sub = `${x.kind === 'income' ? 'Thu · ' : ''}${cat?.name ?? 'Chọn danh mục'}${bill ? ` · trả "${bill.name}"` : ''}`;
                  return (
                    <div key={i} className="h-14" data-unsure={x.unsure || undefined}>
                      <SwipeRow
                        id={String(i)}
                        width={88}
                        testId="review-item"
                        label={`${x.note || cat?.name || 'Khoản'}, ${formatNumber(x.amount)} đồng${x.unsure ? ', nên kiểm lại' : ''}. Chạm để sửa`}
                        openId={open}
                        setOpenId={setOpen}
                        onTap={() => onEdit(i)}
                        actions={[{ label: 'Xóa', tone: 'bad', run: () => remove(i) }]}
                      >
                        <button
                          type="button"
                          aria-label={`Danh mục: ${cat?.name ?? 'chưa chọn'}, chạm để đổi`}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setPicking(i);
                          }}
                          className={`press knob relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muc ${x.unsure ? 'outline-2 outline-offset-[3px] outline-nhiet-4 outline-solid' : ''}`}
                          data-testid="review-knob"
                        >
                          <GlyphMark char={cat ? glyphOf(cat.icon, cat.name) : '?'} />
                        </button>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-[15px] leading-5">{x.note || cat?.name || 'Không ghi chú'}</span>
                          <span className="truncate text-[13px] leading-[17px] text-chu-phu">
                            {sub}
                            {x.unsure && <b className="font-semibold text-muc"> · kiểm lại</b>}
                          </span>
                        </span>
                        {x.thumb && <img src={x.thumb} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />}
                        <span className={`shrink-0 text-right text-[15px] leading-5 whitespace-nowrap tabular ${x.kind === 'income' ? 'text-thu' : ''}`}>
                          {x.kind === 'income' ? '+' : ''}
                          {formatNumber(x.amount)}
                        </span>
                      </SwipeRow>
                    </div>
                  );
                })}
              </section>
            ))}
            {items.length === 0 && !savedItems && splits.length === 0 && <p className="chu m-0 mt-6 px-5 text-chu-phu">Chưa có khoản nào.</p>}
            {!locked && (
              <button type="button" onClick={onAdd} className="press mt-2 flex h-12 items-center gap-2 px-5 text-[15px] font-semibold" data-testid="review-add">
                <Icon name="plus" size={20} /> Thêm khoản
              </button>
            )}
          </div>
          {state.skipped.length > 0 && (
            <p className="chu-thich m-0 mt-2 px-5 text-chu-phu" data-testid="review-skipped">
              Chưa đọc được số tiền: {state.skipped.join('; ')}
            </p>
          )}
        </div>
        <div className="shrink-0 px-4 pt-2" style={{ paddingBottom: 'max(12px, var(--home))' }}>
          {items.length === 0 && splits.length > 0 ? (
            <Button block disabled={pendingSplits > 0} onClick={onSaved} data-testid="review-save">
              {pendingSplits > 0 ? `Còn ${pendingSplits} dòng chia tiền chưa chia` : 'Xong'}
            </Button>
          ) : (
            <Button block disabled={!valid || pending || saving.busy} onClick={save} data-testid="review-save">
              {items.length > 0 ? `Lưu ${items.length} khoản` : 'Lưu'}
            </Button>
          )}
        </div>
      </div>

      {pickCat && (
        <Suspense fallback={null}>
          <CategorySheet
            cats={categories.filter((c) => !c.archived && c.type === pickCat.kind).sort((a, b) => a.order - b.order)}
            selected={pickCat.categoryId}
            onPick={(c) => {
              update(picking!, { categoryId: c.id, kind: c.type, unsure: false });
              setPicking(null);
            }}
            bills={[]}
            billId={null}
            onBill={() => undefined}
            quick={[]}
            onQuick={() => undefined}
            addLabel={null}
            onAdd={() => undefined}
            onClose={() => setPicking(null)}
          />
        </Suspense>
      )}
      {splitting !== null && splits[splitting] && (
        <Suspense fallback={null}>
          <SplitSheet
            draft={splits[splitting].draft}
            categories={categories}
            history={history}
            people={people}
            keepToast
            onClose={() => setSplitting(null)}
            onSaved={({ splitId }) => {
              const done = splitting;
              setState((s) => ({ ...s, splits: s.splits.map((x, j) => (j === done ? { ...x, splitId } : x)) }));
              setSplitting(null);
            }}
          />
        </Suspense>
      )}
      {ask}
    </div>
  );
}
