/**
 * Cho test (không nằm trong app): một OrbitDB riêng trên fake-indexeddb, có middleware ghi lại các lần ghi và bắt lỗi theo ý:
 * đầy bộ nhớ, mất kết nối (như iOS cắt IndexedDB khi app nằm nền), hỏng ở một bảng, đọc sai dữ liệu.
 * File test phải nhập 'fake-indexeddb/auto' trước.
 */
import Dexie, { type DBCore, type DBCoreTable, type Middleware } from 'dexie';
import { OrbitDB } from '../schema';

export interface DbControl {
  /** Mọi lần ghi bảng (trừ ledgerSums) báo QuotaExceededError. */
  full: boolean;
  /** Số lần ghi tới sẽ báo UnknownError (mất kết nối). */
  lost: number;
  /** Mở giao dịch báo UnknownError (kho không đọc được). */
  down: boolean;
  /** Ghi vào bảng này báo QuotaExceededError. */
  failTable: string | null;
  /** Sửa dòng đọc ra của một bảng (giả lập đọc lại không khớp). */
  tamper: { table: string; fn: (row: Record<string, unknown>) => Record<string, unknown> } | null;
  /** `bảng:loại` của mọi lần ghi đã chạy. */
  mutations: string[];
}

let seq = 0;
const opened: OrbitDB[] = [];

export function testDb(name = `orbit-thu-${Date.now()}-${++seq}`): { database: OrbitDB; ctl: DbControl; name: string } {
  const ctl: DbControl = { full: false, lost: 0, down: false, failTable: null, tamper: null, mutations: [] };
  const database = new OrbitDB(name);
  const fail = (n: string) => Promise.reject(new DOMException(n === 'UnknownError' ? 'Mất kết nối' : 'Đầy', n));
  const middleware: Middleware<DBCore> = {
    stack: 'dbcore',
    name: 'thu-loi',
    create(down) {
      return {
        ...down,
        transaction(stores, mode, options) {
          if (ctl.down) throw new DOMException('Không mở được', 'UnknownError');
          return down.transaction(stores, mode, options);
        },
        table(tableName) {
          const t = down.table(tableName);
          const tamper = (rows: unknown[]) =>
            ctl.tamper && ctl.tamper.table === tableName ? rows.map((r) => (r && typeof r === 'object' ? ctl.tamper!.fn(r as Record<string, unknown>) : r)) : rows;
          const out: DBCoreTable = {
            ...t,
            mutate(req) {
              if (tableName !== 'ledgerSums') {
                if (ctl.lost > 0) {
                  ctl.lost -= 1;
                  return fail('UnknownError');
                }
                if (ctl.full || ctl.failTable === tableName) return fail('QuotaExceededError');
                ctl.mutations.push(`${tableName}:${req.type}`);
              }
              return t.mutate(req);
            },
            async query(req) {
              const r = await t.query(req);
              return req.values ? { ...r, result: tamper(r.result) } : r;
            },
          };
          return out;
        },
      };
    },
  };
  database.use(middleware);
  opened.push(database);
  return { database, ctl, name };
}

/** Đóng và xóa mọi cơ sở dữ liệu thử đã mở (afterEach). */
export async function dropTestDbs(): Promise<void> {
  for (const d of opened.splice(0)) {
    d.close();
    await Dexie.delete(d.name);
  }
}
