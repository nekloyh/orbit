/**
 * Bảng ledgerSums (schema version 5, v0.15): số liệu suy ra từ dữ liệu, giữ sẵn để lúc mở app và lúc lưu không phải đọc
 * cả bảng transactions. Không vào file sao lưu.
 *
 * - `w:<ví>`: tổng thay đổi của ví qua mọi giao dịch (= `walletNets` ở src/domain/wallets.ts). Chưa có dòng = 0.
 * - `g:<quỹ>`: số dư quỹ (= `goalBalance`); `dp:<khoản vay>`: gốc, `dd:<khoản vay>`: đã trả (= `debtStatuses`). Cùng một
 *   quy tắc `linkedDelta` ở src/domain/ledgers.ts. Chưa có dòng = 0.
 * - `rev`: bộ đếm, tăng 1 mỗi lần có ghi vào transactions, dayMarks hoặc monthPlans (đệm Kỷ lục dựa vào nó).
 * - `epoch`: giá trị `rev` lúc bảng transactions bị xóa hết lần gần nhất (khôi phục file sao lưu, xóa toàn bộ dữ liệu):
 *   dữ liệu đã được thay cả, đệm Kỷ lục của hôm nay không còn dùng được.
 * - `n`: số dòng của transactions. So với `count()` (đếm sẵn của IndexedDB, không đọc dòng nào) để phát hiện lệch do một
 *   kết nối không qua middleware (thẻ hay bản cache còn chạy v0.14: Dexie vẫn mở được cơ sở dữ liệu đã lên version 5).
 *   Chưa có dòng = chưa biết (không tự tạo từ chênh lệch); bước nâng cấp, `clear()` và verifyLedgerSums ghi giá trị đúng.
 *
 * Cập nhật bằng một middleware DBCore, nên mọi đường ghi (add, bulkPut, update, where().delete(), clear()...) đều cập
 * nhật tổng trong CÙNG giao dịch IndexedDB: giao dịch hủy thì tổng cũng quay lui. Middleware ở mức mặc định (10), nằm trên
 * Observability và Cache của Dexie (mức 0), nên ghi vào ledgerSums qua tầng dưới vẫn báo cho liveQuery.
 */
import type { DBCore, DBCoreKeyRange, DBCoreMutateRequest, DBCoreMutateResponse, DBCoreTable, DBCoreTransaction, Middleware } from 'dexie';
import { type LinkedPart, type LinkedSums, addLinkedPart, emptyLinkedSums, linkedDelta } from '../domain/ledgers';
import type { Transaction } from '../domain/types';
import { walletDelta } from '../domain/wallets';

export interface LedgerSum {
  id: string;
  value: number;
}

export const LEDGER_SUMS = 'ledgerSums';
export const REV_ID = 'rev';
export const EPOCH_ID = 'epoch';
export const COUNT_ID = 'n';
export const WALLET_PREFIX = 'w:';
/** Khoảng khóa của mọi dòng `w:*` (để đọc số dư mà dòng `rev` đổi không làm chạy lại). */
export const WALLET_LOWER = WALLET_PREFIX;
export const WALLET_UPPER = WALLET_PREFIX + '￿';
export const GOAL_PREFIX = 'g:';
export const DEBT_PRINCIPAL_PREFIX = 'dp:';
export const DEBT_PAID_PREFIX = 'dd:';
const LINKED_PREFIX: Record<LinkedPart, string> = { goal: GOAL_PREFIX, principal: DEBT_PRINCIPAL_PREFIX, paid: DEBT_PAID_PREFIX };
/** Mọi tiền tố của dòng tổng suy ra từ giao dịch (không gồm `rev`, `epoch`, `n`). */
export const SUM_PREFIXES = [WALLET_PREFIX, GOAL_PREFIX, DEBT_PRINCIPAL_PREFIX, DEBT_PAID_PREFIX] as const;
/** Khoảng khóa [lower, upper] của các dòng mang một tiền tố. */
export const prefixBounds = (prefix: string): [string, string] => [prefix, prefix + '￿'];

/** Bảng mà ghi vào thì tăng `rev`. */
const WATCHED = new Set(['transactions', 'dayMarks', 'monthPlans']);

// DBCoreRangeType là const enum, không dùng được với isolatedModules.
const RANGE = 2;
const ANY = 3;
const NEVER = 4;
const SUM_RANGES: DBCoreKeyRange[] = SUM_PREFIXES.map((p) => {
  const [lower, upper] = prefixBounds(p);
  return { type: RANGE, lower, lowerOpen: false, upper, upperOpen: false };
});

/** Đổi các dòng `w:*` thành { ví: tổng }. */
export function netsFromRows(rows: readonly LedgerSum[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of rows) if (r.id.startsWith(WALLET_PREFIX)) out[r.id.slice(WALLET_PREFIX.length)] = r.value;
  return out;
}

/** Đổi các dòng `g:`, `dp:`, `dd:` thành LinkedSums. */
export function linkedSumsFromRows(rows: readonly LedgerSum[]): LinkedSums {
  const out = emptyLinkedSums();
  for (const r of rows) {
    for (const [part, prefix] of Object.entries(LINKED_PREFIX) as [LinkedPart, string][]) {
      if (r.id.startsWith(prefix)) addLinkedPart(out, part, r.id.slice(prefix.length), r.value);
    }
  }
  return out;
}

/** Phần một giao dịch góp vào từng dòng tổng: ví (walletDelta), quỹ và khoản vay (linkedDelta). */
export function sumDeltas(t: Transaction): [string, number][] {
  const out: [string, number][] = walletDelta(t).map(([w, v]) => [WALLET_PREFIX + w, v]);
  for (const d of linkedDelta(t)) out.push([LINKED_PREFIX[d.part] + d.id, d.amount]);
  return out;
}

/** Mọi dòng tổng tính lại từ cả bảng (bước nâng cấp, verifyLedgerSums, bộ gieo dữ liệu đo hiệu năng). */
export function sumRowsOf(txs: readonly Transaction[]): Record<string, number> {
  const out: Record<string, number> = Object.create(null);
  for (const t of txs) for (const [k, v] of sumDeltas(t)) out[k] = (out[k] ?? 0) + v;
  return out;
}

function addDelta(out: Map<string, number>, t: Transaction | undefined, sign: 1 | -1): void {
  if (!t) return;
  for (const [k, v] of sumDeltas(t)) out.set(k, (out.get(k) ?? 0) + sign * v);
}

/** Một dòng transactions đổi: thêm (chỉ `new`), sửa (cả hai), xóa (chỉ `old`). */
export interface TxChange {
  old?: Transaction;
  new?: Transaction;
}

/**
 * Một giao dịch IndexedDB đã hoàn tất có ghi vào transactions, dayMarks hoặc monthPlans. `from`: `rev` ngay trước giao
 * dịch này, `rev`: giá trị mới (`from` khác `rev` mình đang biết = có thẻ khác đã ghi xen vào).
 * `cleared`: bảng transactions bị xóa hết (`clear()`) trong giao dịch này, trước các thay đổi trong `changes`.
 * Ghi chỉ vào dayMarks/monthPlans thì `changes` rỗng (vẫn báo để người nghe theo kịp `rev`).
 */
export interface TxChangeBatch {
  from: number;
  rev: number;
  cleared: boolean;
  changes: TxChange[];
}

type TxChangeListener = (batch: TxChangeBatch) => void;
const listeners = new Set<TxChangeListener>();

/**
 * Nghe các thay đổi của transactions qua kết nối này, phát khi giao dịch IndexedDB HOÀN TẤT (giao dịch hủy thì không
 * phát). Thay đổi từ thẻ khác không đi qua đây: so `rev` để biết. Trả hàm hủy nghe.
 */
export function onTransactionsChanged(listener: TxChangeListener): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function emit(batch: TxChangeBatch): void {
  for (const l of [...listeners]) {
    try {
      l(batch);
    } catch (e) {
      console.error(e);
    }
  }
}

function failed(res: DBCoreMutateResponse, i: number): boolean {
  return res.failures[i] != null;
}

export const ledgerSumsMiddleware: Middleware<DBCore> = {
  stack: 'dbcore',
  name: 'LedgerSums',
  create(down: DBCore): Partial<DBCore> {
    // Cơ sở dữ liệu chưa có bảng (đang nâng cấp từ bản cũ): không làm gì.
    if (!down.schema.tables.some((t) => t.name === LEDGER_SUMS)) return down;

    // Cập nhật tổng là đọc–sửa–ghi: xếp hàng mọi lệnh ghi của cùng một giao dịch IndexedDB, để hai lệnh chạy song song
    // (Promise.all) không làm mất cập nhật của nhau, và giá trị cũ đọc trước khi ghi không bị lệnh khác chen vào.
    // Không dùng async/await: chuỗi .then trên promise của Dexie giữ được vùng giao dịch (PSD) mà tầng dưới cần.
    const queues = new WeakMap<DBCoreTransaction, Promise<unknown>>();

    // Luồng thay đổi: gom theo giao dịch IndexedDB, phát ở sự kiện `complete` (chỉ có khi giao dịch đã ghi xong).
    const batches = new WeakMap<DBCoreTransaction, TxChangeBatch>();
    function batchOf(trans: DBCoreTransaction): TxChangeBatch {
      let b = batches.get(trans);
      if (!b) {
        const batch: TxChangeBatch = { from: -1, rev: 0, cleared: false, changes: [] };
        batches.set(trans, (b = batch));
        (trans as unknown as IDBTransaction).addEventListener('complete', () => emit(batch));
      }
      return b;
    }
    function serial<T>(trans: DBCoreTransaction, job: () => Promise<T>): Promise<T> {
      const prev = queues.get(trans);
      const next = prev ? prev.then(job) : job();
      queues.set(
        trans,
        next.then(
          () => undefined,
          () => undefined,
        ),
      );
      return next;
    }

    /**
     * Cộng chênh lệch vào các dòng tổng (`w:`, `g:`, `dp:`, `dd:`; khóa đầy đủ), tăng `rev`, cộng `count` vào `n` (nếu đã
     * có dòng `n`). `clearSums` (bảng transactions vừa bị xóa hết): xóa mọi dòng tổng trước, đặt `n` = 0 và ghi `epoch`.
     */
    function write(trans: DBCoreTransaction, deltas: Map<string, number>, count = 0, clearSums = false): Promise<void> {
      const sums = down.table(LEDGER_SUMS);
      const ids = [REV_ID, COUNT_ID];
      const adds = [1, count];
      for (const [k, v] of deltas) {
        if (v === 0) continue;
        ids.push(k);
        adds.push(v);
      }
      const update = () =>
        sums
          .getMany({ trans, keys: ids })
          .then((rows: (LedgerSum | undefined)[]) => {
            const rev = (rows[0]?.value ?? 0) + 1;
            const batch = batchOf(trans);
            if (batch.from < 0) batch.from = rev - 1;
            batch.rev = rev;
            const values: LedgerSum[] = [{ id: REV_ID, value: rev }];
            if (clearSums) values.push({ id: COUNT_ID, value: count }, { id: EPOCH_ID, value: rev });
            else if (rows[1] && count !== 0) values.push({ id: COUNT_ID, value: rows[1].value + count });
            for (let i = 2; i < ids.length; i++) values.push({ id: ids[i]!, value: (rows[i]?.value ?? 0) + adds[i]! });
            return sums.mutate({ trans, type: 'put', values });
          })
          .then((res) => {
            if (res.numFailures) throw Object.values(res.failures)[0];
          });
      if (!clearSums) return update();
      // Nối tiếp bằng .then (không Promise.all): giữ vùng giao dịch của Dexie như phần còn lại của file.
      const clearFrom = (i: number): Promise<void> =>
        i < SUM_RANGES.length ? sums.mutate({ trans, type: 'deleteRange', range: SUM_RANGES[i]! }).then(() => clearFrom(i + 1)) : update();
      return clearFrom(0);
    }

    function mutateTransactions(table: DBCoreTable, req: DBCoreMutateRequest): Promise<DBCoreMutateResponse> {
      const { trans } = req;
      const pk = table.schema.primaryKey;
      const after = (res: DBCoreMutateResponse, deltas: Map<string, number>, count = 0, clearSums = false) =>
        write(trans, deltas, count, clearSums).then(() => res);

      if (req.type === 'add') {
        return table.mutate(req).then((res) => {
          const d = new Map<string, number>();
          const changes = batchOf(trans).changes;
          let added = 0;
          req.values.forEach((v, i) => {
            if (failed(res, i)) return;
            addDelta(d, v as Transaction, 1);
            changes.push({ new: v as Transaction });
            added++;
          });
          return after(res, d, added);
        });
      }

      if (req.type === 'put' || req.type === 'delete') {
        const keys: unknown[] = req.type === 'delete' ? req.keys : (req.keys ?? req.values.map((v) => pk.extractKey!(v)));
        return table.getMany({ trans, keys }).then((olds: (Transaction | undefined)[]) =>
          table.mutate(req).then((res) => {
            // Theo thứ tự lệnh, nhớ giá trị hiện tại của từng khóa: một khóa xuất hiện hai lần vẫn tính đúng.
            const current = new Map<unknown, Transaction | undefined>();
            keys.forEach((k, i) => current.has(k) || current.set(k, olds[i]));
            const d = new Map<string, number>();
            const changes = batchOf(trans).changes;
            let count = 0;
            keys.forEach((k, i) => {
              if (failed(res, i)) return;
              const prev = current.get(k);
              const next = req.type === 'put' ? (req.values[i] as Transaction) : undefined;
              addDelta(d, prev, -1);
              addDelta(d, next, 1);
              count += (next ? 1 : 0) - (prev ? 1 : 0);
              if (prev || next) changes.push({ ...(prev ? { old: prev } : {}), ...(next ? { new: next } : {}) });
              current.set(k, next);
            });
            return after(res, d, count);
          }),
        );
      }

      // deleteRange
      if (req.range.type === ANY)
        return table.mutate(req).then((res) => {
          if (res.numFailures === 0) {
            const b = batchOf(trans);
            b.cleared = true;
            b.changes.length = 0;
          }
          return after(res, new Map(), 0, res.numFailures === 0);
        });
      if (req.range.type === NEVER) return table.mutate(req).then((res) => after(res, new Map()));
      return table.query({ trans, values: true, query: { index: pk, range: req.range } }).then(({ result }) =>
        table.mutate(req).then((res) => {
          const d = new Map<string, number>();
          if (res.numFailures > 0) return after(res, d);
          const changes = batchOf(trans).changes;
          for (const t of result as Transaction[]) {
            addDelta(d, t, -1);
            changes.push({ old: t });
          }
          return after(res, d, -result.length);
        }),
      );
    }

    return {
      ...down,
      transaction(stores, mode, options) {
        // Mọi giao dịch ghi vào bảng được theo dõi đều gồm cả ledgerSums, không cần sửa từng db.transaction('rw', …).
        if (mode === 'readwrite' && !stores.includes(LEDGER_SUMS) && stores.some((s) => WATCHED.has(s))) stores = [...stores, LEDGER_SUMS];
        return down.transaction(stores, mode, options);
      },
      table(name) {
        const table = down.table(name);
        if (!WATCHED.has(name)) return table;
        return {
          ...table,
          mutate: (req) =>
            serial(req.trans, () =>
              name === 'transactions' ? mutateTransactions(table, req) : table.mutate(req).then((res) => write(req.trans, new Map()).then(() => res)),
            ),
        };
      },
    };
  },
};
