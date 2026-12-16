/**
 * Giao dịch (thiết kế "Transactions"; F-10, F-11, F-12, F-42, N-01): mọi tháng, nhóm theo ngày, cuộn ảo,
 * chip lọc (Tất cả, Chi tiêu, Thu nhập, danh mục), tìm theo ghi chú, lọc theo tháng, vuốt để nhân bản/xóa.
 * D-66 (bản final v0.7): tiêu đề ngày như Tổng quan (tên ngày đậm, ngày tháng và tổng chữ 13 phụ), dòng 56 có emoji danh mục.
 * v0.15: không đọc cả bảng nữa; phần cần đọc do `ledgerQuery` (domain/ledgerWindow.ts) chọn, cuộn gần hết thì nạp thêm.
 */
import { useVirtualizer } from '@tanstack/react-virtual';
import { useLiveQuery } from 'dexie-react-hooks';
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBackClose } from '../../app/backStack';
import { useCategories, useTxLookup } from '../../app/hooks';
import { useSaveFailed } from '../../app/once';
import { useUI } from '../../app/ui';
import { dayNet } from '../../domain/calendar';
import { addDays, dayHeadingParts, formatMonthLabel, monthOf } from '../../domain/dates';
import { ledgerQuery, ledgerQueryKey, ledgerWindowStart, nextLedgerWindow } from '../../domain/ledgerWindow';
import { formatNumber, formatSigned, formatVND } from '../../domain/money';
import { categoriesByUsage } from '../../domain/suggest';
import { normalizeText } from '../../domain/text';
import { createTextSearch } from '../../domain/textSearch';
import { canDuplicate, mayDeleteMore } from '../../domain/txLinks';
import type { Transaction } from '../../domain/types';
import { deleteTransaction, duplicateTransaction, restoreTransaction } from '../../db/repo';
import { db } from '../../db/schema';
import { ChunkBoundary } from '../../ui/ChunkBoundary';
import { Button, Chip, IconButton } from '../../ui/controls';
import { NavSpacer } from '../../ui/BottomNav';
import { Icon } from '../../ui/Icon';
import { GroupHeader, Paper, RowBody } from '../../ui/List';
import { SwipeRow } from '../../ui/SwipeRow';
import { Sheet } from '../../ui/Sheet';
import { TrackerHeader } from '../common/TrackerHeader';
import { GAIN_KINDS, type TxLookup, txGlyph, txHiddenLabel, txName, txSign, txSub } from '../ledger/txDisplay';

const DeleteLinkedSheet = lazy(() => import('./DeleteLinkedSheet').then((m) => ({ default: m.DeleteLinkedSheet })));

type Row = { type: 'day'; date: string; net: number; noSpend: boolean } | { type: 'tx'; tx: Transaction; first: boolean };
type Filter = 'all' | 'expense' | 'income' | string;

/** Tiêu đề nhóm (GroupHeader): 18 trên + 18 chữ + 6 dưới. Dòng: 56 như mọi danh sách v0.7. */
const DAY_H = 42;
const TX_H = 56;
/** Nạp thêm khi dòng cuối đã dựng (đã gồm 12 dòng overscan) cách cuối danh sách không quá ngần này dòng. */
const LOAD_AHEAD = 12;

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
    rows.push({ type: 'day', date, net: dayNet(list, date), noSpend: list.length === 0 });
    list.forEach((tx, i) => rows.push({ type: 'tx', tx, first: i === 0 }));
  }
  return rows;
}

export function TransactionsScreen({ staleLedgerSeq = 0 }: { staleLedgerSeq?: number }) {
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
  const closeSearch = () => {
    setSearching(false);
    setQuery('');
  };
  // v0.16.3: ô tìm đang mở là một lớp: Quay lại của Android đóng ô tìm trước, lần sau mới về Tổng quan. Chỉ khi đang ở tab
  // này (tab giữ nguyên khi chuyển đi, ô tìm còn mở ở tab khác thì Quay lại không được đóng nó ngầm).
  useBackClose(closeSearch, searching && ui.tab === 'transactions');

  // B-04: Thống kê yêu cầu mở danh sách đã lọc danh mục và tháng. Tab này chỉ dựng khi mở lần đầu (v0.14), có khi chính
  // là do một yêu cầu lọc, nên yêu cầu có sẵn lúc dựng cũng áp dụng. Yêu cầu có từ trước khi khung app gắn lại
  // (sau khi xóa dữ liệu) là cũ: khung truyền số thứ tự của nó vào `staleLedgerSeq` để bỏ qua.
  const handledLedger = useRef(staleLedgerSeq);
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

  const q = normalizeText(query);
  const narrowed = filter !== 'all' || q !== '' || month !== null;

  // Khoảng nạp gắn với bộ lọc đang chọn: đổi lọc, tìm hay tháng thì trở lại 3 tháng đầu (danh sách cũng cuộn lên đầu).
  const session = `${filter}|${q}|${month ?? ''}`;
  const [win, setWin] = useState<{ session: string; from: string } | null>(null);
  const from = win?.session === session ? win.from : ledgerWindowStart(today);
  const lq = ledgerQuery({ filter, month, searching: q !== '', from });
  const key = ledgerQueryKey(lq);
  const data = useLiveQuery(async () => {
    const txs =
      lq.kind === 'all'
        ? db.transactions.toArray()
        : lq.kind === 'month'
          ? db.transactions.where('date').between(lq.from, lq.to, true, true).toArray()
          : lq.kind === 'category'
            ? db.transactions.where('categoryId').equals(lq.categoryId).toArray()
            : lq.kind === 'income'
              ? db.transactions.where('kind').equals('income').toArray()
              : db.transactions.where('date').aboveOrEqual(lq.from).toArray();
    // Ngày "không tiêu gì" chỉ hiện khi không lọc (xem `marks` dưới), và chỉ trong khoảng đã nạp.
    const marks =
      lq.kind === 'since'
        ? db.dayMarks.where('date').aboveOrEqual(lq.from).primaryKeys()
        : lq.kind === 'month'
          ? db.dayMarks.where('date').between(lq.from, lq.to, true, true).primaryKeys()
          : [];
    return { key, txs: await txs, marks: (await marks) as string[] };
    // `key` mã hóa đủ truy vấn `lq` (ledgerQueryKey): cùng khóa là cùng truy vấn.
  }, [key]);
  /** Dữ liệu đang có đúng là của truy vấn hiện tại (lúc vừa đổi lọc, dữ liệu cũ vẫn hiện, lọc lại trong bộ nhớ). */
  const ready = data?.key === key;
  /** Đầu khoảng ngày đang nạp; null khi truy vấn không theo khoảng ngày (theo tháng, danh mục, thu nhập, cả bảng). */
  const sinceFrom = lq.kind === 'since' ? lq.from : null;
  // Mục mới nhất còn cũ hơn đầu khoảng (giao dịch hoặc ngày không tiêu), chỉ đọc khóa chỉ mục: biết còn gì để nạp
  // thêm và nạp thêm tới đâu. Chỉ cần khi đang nạp theo khoảng ngày.
  const older = useLiveQuery(async () => {
    if (sinceFrom === null) return { from: null, date: null };
    const [t, m] = await Promise.all([
      db.transactions.where('date').below(sinceFrom).reverse().limit(1).keys(),
      db.dayMarks.where('date').below(sinceFrom).reverse().limit(1).primaryKeys(),
    ]);
    const dates = [...t, ...m].map(String).sort();
    return { from: sinceFrom, date: dates[dates.length - 1] ?? null };
  }, [sinceFrom]);
  /** Đầu khoảng kế tiếp khi nạp thêm; `null` khi đã nạp hết hoặc chưa biết. */
  const olderKnown = older?.from === sinceFrom;
  const nextFrom = sinceFrom !== null && olderKnown ? nextLedgerWindow(sinceFrom, older.date) : null;

  // Thứ tự chip theo giao dịch 30 ngày gần đây; giữ nguyên trong phiên, chỉ tính lại khi danh mục đổi.
  // Đọc một lần (không theo dõi), nên lưu một khoản không làm đọc lại.
  const [recent, setRecent] = useState<Transaction[]>([]);
  useEffect(() => {
    let live = true;
    void db.transactions
      .where('date')
      .aboveOrEqual(addDays(today, -30))
      .toArray()
      .then((list) => live && setRecent(list));
    return () => {
      live = false;
    };
  }, [categories, today]);
  // `recent` đọc lại mỗi khi danh mục hay ngày đổi, nên thứ tự chỉ đổi theo các lần đó, không theo từng khoản vừa lưu.
  const chipCats = useMemo(
    () => [...categoriesByUsage(categories, recent, 'expense', today), ...categoriesByUsage(categories, recent, 'income', today)],
    [categories, recent, today],
  );

  // Ô tìm: chuẩn hóa "ghi chú + tên hiển thị" một lần cho mỗi lần nạp; mỗi phím chỉ so trên các chuỗi khác nhau.
  // Dựng lại khi bật/tắt tìm hay khi nạp lại, không theo từng chữ gõ thêm.
  const hasQuery = q !== '';
  const searchIndex = useMemo(
    () => (hasQuery && data ? createTextSearch(data.txs, (t) => `${t.note} ${txName(t, lookup)}`) : null),
    [data, lookup, hasQuery],
  );
  const txs = useMemo(() => {
    const all = data?.txs ?? [];
    const hit = q && searchIndex ? searchIndex.match(q) : null;
    return all.filter((t, i) => {
      if (sinceFrom !== null && t.date < sinceFrom) return false;
      if (month && monthOf(t.date) !== month) return false;
      if (filter === 'expense' && t.kind !== 'expense' && t.kind !== 'refund') return false;
      if (filter === 'income' && t.kind !== 'income') return false;
      if (filter !== 'all' && filter !== 'expense' && filter !== 'income' && t.categoryId !== filter) return false;
      if (hit && !hit(i)) return false;
      return true;
    });
  }, [data, filter, q, month, searchIndex, sinceFrom]);
  const marks = useMemo(
    () =>
      (narrowed && filter !== 'all') || q
        ? []
        : (data?.marks ?? []).filter((d) => (!month || monthOf(d) === month) && (sinceFrom === null || d >= sinceFrom)),
    [data, narrowed, filter, q, month, sinceFrom],
  );
  const rows = useMemo(() => buildRows(txs, marks), [txs, marks]);
  // Bảng chọn tháng: lấy các ngày có giao dịch từ khóa chỉ mục `date` (không đọc dòng), chỉ khi bảng đang mở.
  const dateKeys = useLiveQuery(async () => (filterSheet ? db.transactions.orderBy('date').uniqueKeys() : null), [filterSheet]);
  const months = useMemo(() => [...new Set((dateKeys ?? []).map((d) => monthOf(String(d))))].reverse(), [dateKeys]);

  const parentRef = useRef<HTMLDivElement>(null);
  // Khóa theo danh tính dòng: tiêu đề ngày (42) và dòng giao dịch (56) cao khác nhau, nên khi lọc hay sửa ngày mà số dòng
  // giữ nguyên, bộ cuộn ảo phải tính lại chiều cao theo dòng mới thay vì giữ kích thước cũ theo chỉ số.
  const getItemKey = useCallback((i: number) => {
    const r = rows[i];
    return r ? (r.type === 'day' ? `d${r.date}` : r.tx.id) : i;
  }, [rows]);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getItemKey,
    getScrollElement: () => parentRef.current,
    estimateSize: (i) => (rows[i]?.type === 'day' ? DAY_H : TX_H),
    overscan: 12,
  });
  // Nạp thêm khi cuộn gần hết, hoặc khi danh sách (sau lọc) chưa đầy màn hình: khi đó dòng cuối đã dựng chính là dòng
  // cuối danh sách. Khoảng mới nhảy thẳng tới khối 3 tháng chứa mục cũ kế tiếp, nên các tháng trống không tốn bước nào.
  // Dòng cũ hơn chỉ nối vào cuối nên vị trí cuộn không đổi. Chạy lại mỗi khi khoảng mới nạp xong (`more` đổi), nên
  // danh sách sau lọc còn ngắn cũng không dừng giữa chừng.
  const more = ready && nextFrom !== null;
  const items = virtualizer.getVirtualItems();
  const lastRendered = items.length > 0 ? items[items.length - 1]!.index : -1;
  useEffect(() => {
    if (more && nextFrom && lastRendered >= rows.length - 1 - LOAD_AHEAD) setWin({ session, from: nextFrom });
  }, [more, nextFrom, lastRendered, rows.length, session]);
  useEffect(() => {
    parentRef.current?.scrollTo({ top: 0 });
  }, [filter, q, month]);

  // Khoản của lần chia, khoản gốc của khoản vay: xóa kéo theo giao dịch khác nên hỏi lại trước (v0.16.3).
  const [confirmDelete, setConfirmDelete] = useState<Transaction | null>(null);
  const failed = useSaveFailed();
  const remove = async (t: Transaction) => {
    if (mayDeleteMore(t)) return setConfirmDelete(t);
    try {
      const removed = await deleteTransaction(t.id);
      if (removed) ui.showToast({ text: `Đã xóa ${formatVND(removed.amount)}`, undo: () => restoreTransaction(removed) });
    } catch (e) {
      failed(e);
    }
  };
  const duplicate = async (t: Transaction) => {
    try {
      const copy = await duplicateTransaction(t.id, today);
      if (copy) ui.showToast({ text: `Đã nhân bản ${formatVND(copy.amount)} sang hôm nay`, undo: () => deleteTransaction(copy.id) });
    } catch (e) {
      failed(e);
    }
  };

  return (
    // D-69: tên màn và nhãn lọc nằm trong khối Trăng bo đáy; danh sách cuộn trên nền đất bên dưới.
    <div className="band-top-vang flex h-full flex-col bg-nen">
      <div className="hero relative z-[1] shrink-0" data-testid="tab-band">
      <div className="px-4">
        <TrackerHeader />
        {/* Tên màn và hai nút của màn ở hàng dưới hàng đầu chung (D-129); đang tìm thì hàng này là ô tìm. */}
        <div className="mt-1 flex h-11 items-center justify-between gap-2">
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
                // Vùng chạm 48 × 48 (D-108): bên trái chỉ nới 6px vì sát ô tìm, phần còn lại nới sang mép phải.
                className="press relative h-11 text-[15px] font-semibold before:absolute before:-inset-y-0.5 before:-right-[13px] before:-left-1.5"
                onClick={closeSearch}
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
        </div>
      </div>
      <div ref={chipsRef} className="mt-1 flex gap-2 overflow-x-auto px-4 pt-1 pb-6 [scrollbar-width:none]" role="group" aria-label="Lọc giao dịch">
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
      </div>
      <Paper className="min-h-0 overflow-hidden" testId="tab-paper">
        {month && (
          <div className="flex shrink-0 items-center justify-between px-5 pt-2 text-[13px]">
            <span className="font-semibold">{formatMonthLabel(month)}</span>
            <button
              type="button"
              className="press relative h-9 font-semibold underline underline-offset-4 before:absolute before:inset-x-0 before:-top-3 before:bottom-0"
              onClick={() => setMonth(null)}
            >
              Xem mọi tháng
            </button>
          </div>
        )}

        <div ref={parentRef} className="scroll-pb-nav min-h-0 flex-1 overflow-y-auto overscroll-contain" data-testid="ledger-list">
          {ready && (sinceFrom === null || olderKnown) && !more && rows.length === 0 && (
            <section className="mt-3 flex flex-col items-start gap-2.5 px-5 pt-3">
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
                    <DayHeader date={row.date} today={today} net={row.net} noSpend={row.noSpend} />
                  ) : (
                    <SwipeRow
                      id={row.tx.id}
                      // F-42: khoản gắn khoản vay hay lần chia không nhân bản được, chỉ còn nút Xóa.
                      width={canDuplicate(row.tx) ? 168 : 84}
                      first={row.first}
                      openId={openRow}
                      setOpenId={setOpenRow}
                      onTap={() => ui.openAdd({ edit: row.tx.id })}
                      actions={[
                        ...(canDuplicate(row.tx) ? [{ label: 'Nhân bản', tone: 'ink' as const, run: () => void duplicate(row.tx) }] : []),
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
          <NavSpacer />
        </div>
      </Paper>

      {confirmDelete && (
        <ChunkBoundary onClose={() => setConfirmDelete(null)}>
          <Suspense fallback={null}>
            <DeleteLinkedSheet tx={confirmDelete} onClose={() => setConfirmDelete(null)} onDeleted={() => setConfirmDelete(null)} />
          </Suspense>
        </ChunkBoundary>
      )}

      {filterSheet && dateKeys && (
        <Sheet title="Bộ lọc" onClose={() => setFilterSheet(false)}>
          {/* D-133: tên nhóm trên thẻ, các tháng là một nhóm dòng trong thẻ trắng bo 20, không kẻ. */}
          <h3 className="m-0 px-4 pb-1.5 text-[13px] leading-[18px] font-semibold">Tháng</h3>
          <ul className="card m-0 flex list-none flex-col rounded-[20px] px-0 py-1">
            {[null, ...months].map((m) => (
              <li key={m ?? 'all'}>
                <button
                  type="button"
                  aria-pressed={month === m}
                  onClick={() => {
                    setMonth(m);
                    setFilterSheet(false);
                  }}
                  className="flex h-12 w-full items-center justify-between pr-3.5 pl-4 text-left text-[15px] font-semibold text-muc active:bg-muc/[0.05]"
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

/** Tiêu đề ngày (bản final): tên ngày đậm màu Đêm, ngày tháng và tổng là chữ 13 màu phụ; ngày đánh dấu thì "Không tiêu gì". */
function DayHeader({ date, today, net, noSpend }: { date: string; today: string; net: number; noSpend: boolean }) {
  const { title, detail } = dayHeadingParts(date, today);
  return (
    <div className="flex h-full flex-col justify-end" data-testid="day-header">
      <GroupHeader title={title} detail={detail} total={noSpend ? 'Không tiêu gì' : net === 0 ? '0' : formatSigned(net)} />
    </div>
  );
}

function TxRow({ tx, lookup }: { tx: Transaction; lookup: TxLookup }) {
  // D-61: giờ ghi không cần cho việc đọc sổ; dòng phụ chỉ còn khi có quỹ, định kỳ, chia tiền, hoàn tiền.
  return (
    <RowBody
      glyph={txGlyph(tx, lookup)}
      label={txHiddenLabel(tx, lookup)}
      title={txName(tx, lookup)}
      sub={txSub(tx, lookup) || undefined}
      value={`${txSign(tx)}${formatNumber(tx.amount)}`}
      valueTone={GAIN_KINDS.has(tx.kind) ? 'in' : 'plain'}
    />
  );
}
