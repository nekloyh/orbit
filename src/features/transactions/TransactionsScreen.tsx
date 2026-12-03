/**
 * Giao dịch (thiết kế "Transactions"; F-10, F-11, F-12, F-42, N-01): mọi tháng, nhóm theo ngày, cuộn ảo,
 * chip lọc (Tất cả, Chi tiêu, Thu nhập, danh mục), tìm theo ghi chú, lọc theo tháng, vuốt để nhân bản/xóa.
 */
import { useVirtualizer } from '@tanstack/react-virtual';
import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useCategories, useTxLookup } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { dayNet } from '../../domain/calendar';
import { addDays, formatDayHeading, formatMonthLabel, monthOf } from '../../domain/dates';
import { formatNumber, formatSigned, formatVND } from '../../domain/money';
import { categoriesByUsage } from '../../domain/suggest';
import { normalizeText } from '../../domain/text';
import type { Transaction } from '../../domain/types';
import { deleteTransaction, duplicateTransaction, restoreTransaction } from '../../db/repo';
import { db } from '../../db/schema';
import { Button, Chip, IconButton } from '../../ui/controls';
import { NavSpacer } from '../../ui/BottomNav';
import { Icon } from '../../ui/Icon';
import { Paper } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';
import { GAIN_KINDS, type TxLookup, txDetail, txName, txSign } from '../ledger/txDisplay';

type Row = { type: 'day'; date: string; net: number; noSpend: boolean; first: boolean } | { type: 'tx'; tx: Transaction; last: boolean };
type Filter = 'all' | 'expense' | 'income' | string;

const DAY_H = 36;
const GAP_FIRST = 8;
const GAP = 12;
const TX_H = 48;
const ACTION_W = 168;

function buildRows(txs: Transaction[], noSpendDays: string[]): Row[] {
  const byDay = new Map<string, Transaction[]>();
  for (const t of txs) {
    const list = byDay.get(t.date) ?? [];
    list.push(t);
    byDay.set(t.date, list);
  }
  for (const d of noSpendDays) if (!byDay.has(d)) byDay.set(d, []);
  const rows: Row[] = [];
  for (const date of [...byDay.keys()].sort().reverse()) {
    const list = byDay.get(date)!.sort((a, b) => b.createdAt - a.createdAt);
    rows.push({ type: 'day', date, net: dayNet(list, date), noSpend: list.length === 0, first: rows.length === 0 });
    list.forEach((tx, i) => rows.push({ type: 'tx', tx, last: i === list.length - 1 }));
  }
  return rows;
}

export function TransactionsScreen() {
  const ui = useUI();
  const { today } = ui;
  const categories = useCategories();
  const lookup = useTxLookup();
  const [filter, setFilter] = useState<Filter>('all');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [month, setMonth] = useState<string | null>(null);
  const [filterSheet, setFilterSheet] = useState(false);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const chipsRef = useRef<HTMLDivElement>(null);

  // B-04: Thống kê yêu cầu mở danh sách đã lọc danh mục và tháng. Màn này luôn được gắn trong Main, nên mọi yêu cầu
  // thật đến sau khi gắn; yêu cầu có sẵn lúc gắn (Main gắn lại sau khi xóa dữ liệu) là cũ, bỏ qua.
  const handledLedger = useRef(ui.ledger?.seq ?? 0);
  useEffect(() => {
    if (!ui.ledger || ui.ledger.seq <= handledLedger.current) return;
    handledLedger.current = ui.ledger.seq;
    setFilter(ui.ledger.categoryId);
    setMonth(ui.ledger.month);
    setSearching(false);
    setQuery('');
    setOpenRow(null);
    requestAnimationFrame(() => chipsRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' }));
  }, [ui.ledger]);

  const data = useLiveQuery(async () => {
    const [txs, marks] = await Promise.all([db.transactions.toArray(), db.dayMarks.toArray()]);
    return { txs, marks: marks.map((m) => m.date) };
  });
  const recent = useMemo(() => (data?.txs ?? []).filter((t) => t.date >= addDays(today, -30)), [data, today]);
  const chipCats = useMemo(
    () => [...categoriesByUsage(categories, recent, 'expense', today), ...categoriesByUsage(categories, recent, 'income', today)],
    // thứ tự chip giữ nguyên trong phiên, chỉ đổi khi danh mục đổi
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [categories, today, data === undefined],
  );

  const q = normalizeText(query);
  const narrowed = filter !== 'all' || q !== '' || month !== null;
  const txs = useMemo(() => {
    const all = data?.txs ?? [];
    return all.filter((t) => {
      if (month && monthOf(t.date) !== month) return false;
      if (filter === 'expense' && t.kind !== 'expense' && t.kind !== 'refund') return false;
      if (filter === 'income' && t.kind !== 'income') return false;
      if (filter !== 'all' && filter !== 'expense' && filter !== 'income' && t.categoryId !== filter) return false;
      if (q && !normalizeText(`${t.note} ${txName(t, lookup)}`).includes(q)) return false;
      return true;
    });
  }, [data, filter, q, month, lookup]);
  const marks = useMemo(() => (narrowed && filter !== 'all') || q ? [] : (data?.marks ?? []).filter((d) => !month || monthOf(d) === month), [data, narrowed, filter, q, month]);
  const rows = useMemo(() => buildRows(txs, marks), [txs, marks]);
  const months = useMemo(() => [...new Set((data?.txs ?? []).map((t) => monthOf(t.date)))].sort().reverse(), [data]);

  const parentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: (i) => {
      const r = rows[i];
      return r?.type === 'day' ? DAY_H + (r.first ? GAP_FIRST : GAP) : TX_H;
    },
    overscan: 12,
  });
  useEffect(() => {
    parentRef.current?.scrollTo({ top: 0 });
  }, [filter, q, month]);

  const remove = async (t: Transaction) => {
    await deleteTransaction(t.id);
    ui.showToast({ text: `Đã xóa ${formatVND(t.amount)}`, undo: () => restoreTransaction(t) });
  };
  const duplicate = async (t: Transaction) => {
    const copy = await duplicateTransaction(t.id, today);
    if (copy) ui.showToast({ text: `Đã nhân bản ${formatVND(copy.amount)} sang hôm nay`, undo: () => deleteTransaction(copy.id) });
  };

  return (
    // D-63: tên màn và nhãn lọc nằm trên dải Trăng; danh sách cuộn trong tờ giấy bên dưới.
    <div className="band-top-vang flex h-full flex-col bg-vang">
      <div className="shrink-0 px-4">
        <header className="flex h-11 items-center justify-between gap-2">
          {searching ? (
            <>
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm theo ghi chú"
                aria-label="Tìm theo ghi chú"
                enterKeyHint="search"
                className="h-11 min-w-0 flex-1 border-0 border-b border-ke-nhat focus:border-muc bg-transparent p-0 text-[16px] outline-none placeholder:text-chu-phu"
              />
              <button
                type="button"
                className="press h-11 text-[15px] font-semibold"
                onClick={() => {
                  setSearching(false);
                  setQuery('');
                }}
              >
                Hủy
              </button>
            </>
          ) : (
            <>
              <h1 className="ten-man m-0">Giao dịch</h1>
              <div className="flex items-center">
                <IconButton icon="search" label="Tìm giao dịch" onClick={() => setSearching(true)} />
                <span className="relative -mr-2.5">
                  <IconButton icon="filter" label={month ? `Bộ lọc, đang lọc ${formatMonthLabel(month)}` : 'Bộ lọc'} onClick={() => setFilterSheet(true)} />
                  {month && <span className="pointer-events-none absolute top-2 right-2 h-2 w-2 rounded-full bg-cham-bao" />}
                </span>
              </div>
            </>
          )}
        </header>
      </div>
      <div ref={chipsRef} className="mt-1 flex shrink-0 gap-2 overflow-x-auto px-4 pt-1 pb-10 [scrollbar-width:none]" role="group" aria-label="Lọc giao dịch">
        {[
          { id: 'all', name: 'Tất cả' },
          { id: 'expense', name: 'Chi tiêu' },
          { id: 'income', name: 'Thu nhập' },
          ...chipCats.map((c) => ({ id: c.id, name: c.name })),
          // Danh mục đã ẩn nhưng được mở từ Thống kê vẫn có chip để thấy đang lọc gì.
          ...(filter !== 'all' && filter !== 'expense' && filter !== 'income' && !chipCats.some((c) => c.id === filter)
            ? [{ id: filter, name: categories.find((c) => c.id === filter)?.name ?? 'Danh mục đã xóa' }]
            : []),
        ].map((c) => (
          <Chip key={c.id} selected={filter === c.id} onClick={() => setFilter(filter === c.id && c.id !== 'all' ? 'all' : c.id)} className={`!px-4 ${filter === c.id ? '' : 'bg-giay/70!'}`}>
            {c.name}
          </Chip>
        ))}
      </div>
      <Paper className="min-h-0 overflow-hidden" testId="tab-paper">
        {month && (
          <div className="flex shrink-0 items-center justify-between px-4 pt-2 text-[13px]">
            <span className="font-semibold">{formatMonthLabel(month)}</span>
            <button type="button" className="press h-9 font-semibold underline underline-offset-4" onClick={() => setMonth(null)}>
              Xem mọi tháng
            </button>
          </div>
        )}

        <div ref={parentRef} className="scroll-pb-nav min-h-0 flex-1 overflow-y-auto overscroll-contain px-4" data-testid="ledger-list">
          {data && rows.length === 0 && (
            <section className="mt-4 flex flex-col items-start gap-2.5 border-t border-ke-nhat pt-4">
              <h2 className="m-0 text-[15px] leading-[22px] font-semibold">{narrowed ? 'Không có giao dịch khớp' : 'Chưa có giao dịch nào'}</h2>
              <p className="m-0 text-[13px] leading-5 text-chu-phu">{narrowed ? 'Thử bỏ bớt bộ lọc hoặc từ tìm kiếm.' : 'Khoản đầu tiên bạn ghi sẽ hiện ở đây, nhóm theo ngày.'}</p>
              {!narrowed && (
                <Button variant="secondary" size="md" onClick={() => ui.openAdd()}>
                  Thêm giao dịch
                </Button>
              )}
            </section>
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
                    <div className="flex h-full items-end">
                      <div className="flex h-9 w-full items-center justify-between border-b border-ke-nhat" data-testid="day-header">
                        <h2 className="chu m-0 font-semibold">{formatDayHeading(row.date, today)}</h2>
                        {row.noSpend ? (
                          <span className="text-[13px] font-semibold text-chu-phu">Không tiêu gì</span>
                        ) : (
                          <span className={`ten-muc tabular ${row.net > 0 ? 'text-thu' : ''}`}>{row.net === 0 ? '0' : formatSigned(row.net)}</span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <SwipeRow
                      id={row.tx.id}
                      openId={openRow}
                      setOpenId={setOpenRow}
                      onTap={() => ui.openAdd({ edit: row.tx.id })}
                      actions={[
                        { label: 'Nhân bản', tone: 'ink', run: () => void duplicate(row.tx) },
                        { label: 'Xóa', tone: 'bad', run: () => void remove(row.tx) },
                      ]}
                    >
                      <TxRow tx={row.tx} lookup={lookup} last={row.last} />
                    </SwipeRow>
                  )}
                </div>
              );
            })}
          </div>
          <NavSpacer />
        </div>
      </Paper>

      {filterSheet && (
        <Sheet title="Bộ lọc" onClose={() => setFilterSheet(false)}>
          <h3 className="m-0 border-b border-ke-nhat pb-1.5 text-[13px] leading-[18px] font-semibold">Tháng</h3>
          <ul className="m-0 list-none p-0">
            {[null, ...months].map((m) => (
              <li key={m ?? 'all'} className="border-b border-ke-nhat last:border-b-0">
                <button
                  type="button"
                  aria-pressed={month === m}
                  onClick={() => {
                    setMonth(m);
                    setFilterSheet(false);
                  }}
                  className="flex h-12 w-full items-center justify-between text-left text-[15px] font-semibold"
                >
                  {m ? formatMonthLabel(m) : 'Mọi tháng'}
                  {month === m && (
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-muc text-giay">
                      <Icon name="check" size={16} stroke={2.5} />
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </div>
  );
}

function TxRow({ tx, lookup, last }: { tx: Transaction; lookup: TxLookup; last: boolean }) {
  const detail = txDetail(tx, lookup);
  return (
    <div className={`flex h-full items-center justify-between gap-3 ${last ? '' : 'border-b border-ke-nhat'}`}>
      <div className="min-w-0">
        <div className="truncate text-[15px] leading-[22px] font-semibold">{txName(tx, lookup)}</div>
        {/* D-61: giờ ghi không cần cho việc đọc sổ; dòng phụ chỉ còn khi có ghi chú, quỹ, định kỳ, chia tiền. */}
        {detail && <div className="truncate text-[13px] leading-4 text-chu-phu">{detail}</div>}
      </div>
      <span className={`shrink-0 text-[15px] font-semibold tabular ${GAIN_KINDS.has(tx.kind) ? 'text-thu' : ''}`}>
        {txSign(tx)}
        {formatNumber(tx.amount)}
      </span>
    </div>
  );
}

interface SwipeAction {
  label: string;
  tone: 'ink' | 'bad';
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
    <div className="relative -mx-4 h-full overflow-hidden">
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
            className={`flex-1 text-[15px] font-semibold text-giay ${a.tone === 'bad' ? 'bg-vuot' : 'bg-muc'}`}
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
        className="relative h-full touch-pan-y bg-giay px-4 active:bg-nen-phim"
        style={{ transform: `translateX(${open && !dragging ? -ACTION_W : dx}px)`, transition: dragging ? 'none' : 'transform 180ms ease-out' }}
      >
        {children}
      </div>
    </div>
  );
}
