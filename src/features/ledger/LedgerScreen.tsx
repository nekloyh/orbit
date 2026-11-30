/** Sổ giao dịch (F-10, F-11, F-12, F-42, N-01): nhóm theo ngày, cuộn ảo, vuốt để nhân bản/xóa, tìm kiếm. */
import { useVirtualizer } from '@tanstack/react-virtual';
import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useCategories, useDebts, useGoals } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { addMonths, formatDayLabel, formatMonthLabel, monthEnd, monthOf, monthStart } from '../../domain/dates';
import { formatVND } from '../../domain/money';
import { normalizeText } from '../../domain/text';
import type { Transaction } from '../../domain/types';
import { deleteTransaction, duplicateTransaction, restoreTransaction } from '../../db/repo';
import { db } from '../../db/schema';
import { Icon } from '../../ui/Icon';
import { INFLOW_KINDS, type TxLookup, txIcon, txSubtitle, txTitle } from './txDisplay';

type LedgerRow =
  | { type: 'day'; date: string; out: number; in: number; noSpend: boolean }
  | { type: 'tx'; tx: Transaction };

const DAY_H = 40;
const TX_H = 60;
const ACTION_W = 168;

function buildRows(txs: Transaction[], noSpendDays: string[]): LedgerRow[] {
  const byDay = new Map<string, Transaction[]>();
  for (const t of txs) {
    const list = byDay.get(t.date) ?? [];
    list.push(t);
    byDay.set(t.date, list);
  }
  for (const d of noSpendDays) if (!byDay.has(d)) byDay.set(d, []);
  const rows: LedgerRow[] = [];
  for (const date of [...byDay.keys()].sort().reverse()) {
    const list = byDay.get(date)!.sort((a, b) => b.createdAt - a.createdAt);
    let out = 0;
    let inflow = 0;
    for (const t of list) {
      if (t.kind === 'expense') out += t.amount;
      else if (t.kind === 'refund') out -= t.amount;
      else if (t.kind === 'income') inflow += t.amount;
    }
    rows.push({ type: 'day', date, out, in: inflow, noSpend: list.length === 0 });
    for (const tx of list) rows.push({ type: 'tx', tx });
  }
  return rows;
}

export function LedgerScreen() {
  const ui = useUI();
  const { today } = ui;
  const [month, setMonth] = useState(monthOf(today));
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<string | null>(null);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const categories = useCategories();
  const goals = useGoals();
  const debts = useDebts();
  const lookup: TxLookup = useMemo(
    () => ({
      categories: new Map(categories.map((c) => [c.id, c])),
      goals: new Map(goals.map((g) => [g.id, g])),
      debts: new Map(debts.map((d) => [d.id, d])),
    }),
    [categories, goals, debts],
  );

  const filtering = searching && (query.trim() !== '' || catFilter !== null);
  const data = useLiveQuery(async () => {
    if (filtering) return { txs: await db.transactions.toArray(), marks: [] as string[] };
    const [txs, marks] = await Promise.all([
      db.transactions.where('date').between(monthStart(month), monthEnd(month), true, true).toArray(),
      db.dayMarks.where('date').between(monthStart(month), monthEnd(month), true, true).toArray(),
    ]);
    return { txs, marks: marks.map((m) => m.date) };
  }, [filtering, month]);

  const q = normalizeText(query);
  const txs = useMemo(() => {
    const all = data?.txs ?? [];
    if (!filtering) return all;
    return all.filter((t) => (!catFilter || t.categoryId === catFilter) && (!q || normalizeText(t.note).includes(q)));
  }, [data, filtering, catFilter, q]);
  const rows = useMemo(() => buildRows(txs, data?.marks ?? []), [txs, data]);
  const totals = useMemo(() => {
    let out = 0;
    let inflow = 0;
    for (const t of txs) {
      if (t.kind === 'expense') out += t.amount;
      else if (t.kind === 'refund') out -= t.amount;
      else if (t.kind === 'income') inflow += t.amount;
    }
    return { out, in: inflow };
  }, [txs]);

  const parentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: (i) => (rows[i]?.type === 'day' ? DAY_H : TX_H),
    overscan: 12,
  });
  useEffect(() => {
    parentRef.current?.scrollTo({ top: 0 });
  }, [month, filtering]);

  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const canNext = month < monthOf(today);

  const remove = async (t: Transaction) => {
    await deleteTransaction(t.id);
    ui.showToast({ text: `Đã xóa ${formatVND(t.amount)}`, undo: () => restoreTransaction(t) });
  };
  const duplicate = async (t: Transaction) => {
    const copy = await duplicateTransaction(t.id, today);
    if (copy) ui.showToast({ text: `Đã nhân bản ${formatVND(copy.amount)} sang hôm nay`, undo: () => deleteTransaction(copy.id) });
  };

  return (
    <div className="pt-safe flex h-full flex-col">
      <header className="px-4 pt-3">
        <div className="flex items-center justify-between">
          <h1 className="text-[26px] font-bold">Sổ</h1>
          <button
            type="button"
            aria-label={searching ? 'Đóng tìm kiếm' : 'Tìm kiếm'}
            onClick={() => {
              setSearching((s) => !s);
              setQuery('');
              setCatFilter(null);
            }}
            className="rounded-full p-2 text-primary active:bg-surface-2"
          >
            <Icon name={searching ? 'close' : 'search'} />
          </button>
        </div>

        {searching ? (
          <div className="mt-1 space-y-2">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm theo ghi chú…"
              aria-label="Tìm theo ghi chú"
              className="h-10 w-full rounded-xl bg-surface px-3 text-[16px] outline-none focus:ring-2 focus:ring-primary"
            />
            <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none]">
              {categories.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCatFilter((f) => (f === c.id ? null : c.id))}
                  className={`h-8 shrink-0 rounded-full px-3 text-[13px] font-medium ${catFilter === c.id ? 'bg-primary text-on-primary' : 'bg-surface'} ${c.archived ? 'opacity-60' : ''}`}
                >
                  {c.icon} {c.name}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div
            className="mt-1 flex items-center justify-between"
            onTouchStart={(e) => {
              const t = e.touches[0];
              if (t) swipeStart.current = { x: t.clientX, y: t.clientY };
            }}
            onTouchEnd={(e) => {
              const s = swipeStart.current;
              const t = e.changedTouches[0];
              swipeStart.current = null;
              if (!s || !t) return;
              const dx = t.clientX - s.x;
              if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(t.clientY - s.y)) return;
              if (dx > 0) setMonth((m) => addMonths(m, -1));
              else if (canNext) setMonth((m) => addMonths(m, 1));
            }}
          >
            <button type="button" aria-label="Tháng trước" onClick={() => setMonth((m) => addMonths(m, -1))} className="rounded-full p-2 text-primary">
              <Icon name="back" />
            </button>
            <span className="text-[16px] font-semibold" data-testid="ledger-month">
              {formatMonthLabel(month)}
            </span>
            <button
              type="button"
              aria-label="Tháng sau"
              disabled={!canNext}
              onClick={() => setMonth((m) => addMonths(m, 1))}
              className="rounded-full p-2 text-primary disabled:opacity-30"
            >
              <Icon name="forward" />
            </button>
          </div>
        )}
        <div className="tabular flex justify-between border-b border-line pb-2 text-[13px] text-muted">
          <span>{filtering ? `${txs.length} giao dịch` : `${txs.length} giao dịch trong tháng`}</span>
          <span>
            Thu <b className="text-good">{formatVND(totals.in)}</b> · Chi <b className="text-ink">{formatVND(totals.out)}</b>
          </span>
        </div>
      </header>

      <div ref={parentRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="ledger-list">
        {data && rows.length === 0 && (
          <p className="px-6 py-12 text-center text-[15px] text-muted">
            {filtering ? 'Không có giao dịch khớp.' : 'Chưa có giao dịch trong tháng này.'}
          </p>
        )}
        <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((v) => {
            const row = rows[v.index]!;
            return (
              <div
                key={row.type === 'day' ? `d${row.date}` : row.tx.id}
                className="absolute top-0 left-0 w-full"
                style={{ height: v.size, transform: `translateY(${v.start}px)` }}
              >
                {row.type === 'day' ? (
                  <div className="flex h-full items-end justify-between bg-bg px-4 pb-1.5 text-[13px] font-semibold text-muted">
                    <span>{formatDayLabel(row.date, today)}</span>
                    <span className="tabular">
                      {row.noSpend ? (
                        <span className="text-good">Không tiêu gì ✓</span>
                      ) : (
                        <>
                          {row.in > 0 && <span className="mr-2 text-good">+{formatVND(row.in)}</span>}
                          {row.out !== 0 && <span>−{formatVND(row.out)}</span>}
                        </>
                      )}
                    </span>
                  </div>
                ) : (
                  <SwipeRow
                    id={row.tx.id}
                    openId={openRow}
                    setOpenId={setOpenRow}
                    onTap={() => ui.openSheet({ name: 'edit-tx', txId: row.tx.id })}
                    actions={[
                      { label: 'Nhân bản', tone: 'primary', run: () => void duplicate(row.tx) },
                      { label: 'Xóa', tone: 'bad', run: () => void remove(row.tx) },
                    ]}
                  >
                    <TxRow tx={row.tx} lookup={lookup} />
                  </SwipeRow>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function TxRow({ tx, lookup }: { tx: Transaction; lookup: TxLookup }) {
  const inflow = INFLOW_KINDS.has(tx.kind);
  const sub = txSubtitle(tx, lookup);
  return (
    <div className="flex h-full items-center gap-3 px-4">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface text-[20px]">{txIcon(tx, lookup)}</span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-medium">{txTitle(tx, lookup)}</div>
        {sub && <div className="truncate text-[13px] text-muted">{sub}</div>}
      </div>
      <span className={`tabular shrink-0 text-[15px] font-semibold ${inflow ? 'text-good' : 'text-ink'}`}>
        {inflow ? '+' : '−'}
        {formatVND(tx.amount)}
      </span>
    </div>
  );
}

interface SwipeAction {
  label: string;
  tone: 'primary' | 'bad';
  run: () => void;
}

/** Vuốt trái để hiện Nhân bản (F-42) và Xóa (F-11); chạm để sửa. */
function SwipeRow({
  id,
  openId,
  setOpenId,
  onTap,
  actions,
  children,
}: {
  id: string;
  openId: string | null;
  setOpenId: (id: string | null) => void;
  onTap: () => void;
  actions: SwipeAction[];
  children: ReactNode;
}) {
  const open = openId === id;
  const [dx, setDx] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ x: number; y: number; base: number; mode: 'undecided' | 'h' | 'v' } | null>(null);
  const suppressClick = useRef(false);

  useEffect(() => {
    if (!open) setDx(0);
  }, [open]);

  return (
    <div className="relative h-full overflow-hidden">
      <div className="absolute inset-y-0 right-0 flex" style={{ width: ACTION_W }} aria-hidden={!open}>
        {actions.map((a) => (
          <button
            key={a.label}
            type="button"
            tabIndex={open ? 0 : -1}
            onClick={() => {
              setOpenId(null);
              a.run();
            }}
            className={`flex-1 text-[14px] font-semibold text-white ${a.tone === 'bad' ? 'bg-bad' : 'bg-primary'}`}
          >
            {a.label}
          </button>
        ))}
      </div>
      <div
        role="button"
        tabIndex={0}
        data-testid="tx-row"
        onKeyDown={(e) => e.key === 'Enter' && onTap()}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, base: open ? -ACTION_W : 0, mode: 'undecided' };
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const mx = e.clientX - d.x;
          const my = e.clientY - d.y;
          if (d.mode === 'undecided') {
            if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my)) {
              d.mode = 'h';
              setDragging(true);
              e.currentTarget.setPointerCapture(e.pointerId);
            } else if (Math.abs(my) > 8) d.mode = 'v';
          }
          if (d.mode === 'h') setDx(Math.max(-ACTION_W, Math.min(0, d.base + mx)));
        }}
        onPointerUp={() => {
          const d = drag.current;
          drag.current = null;
          setDragging(false);
          if (d?.mode !== 'h') return;
          suppressClick.current = true;
          const shouldOpen = dx < -ACTION_W / 3;
          setDx(shouldOpen ? -ACTION_W : 0);
          setOpenId(shouldOpen ? id : open ? null : openId);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDragging(false);
          setDx(open ? -ACTION_W : 0);
        }}
        onClick={() => {
          if (suppressClick.current) {
            suppressClick.current = false;
            return;
          }
          if (open) setOpenId(null);
          else if (openId) setOpenId(null);
          else onTap();
        }}
        className="relative h-full touch-pan-y bg-bg active:bg-surface-2"
        style={{ transform: `translateX(${open && !dragging ? -ACTION_W : dx}px)`, transition: dragging ? 'none' : 'transform 180ms ease-out' }}
      >
        {children}
      </div>
    </div>
  );
}
