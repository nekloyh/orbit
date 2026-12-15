/**
 * Kho Sức khỏe trên IndexedDB (M-32, từ v0.17.5): bảy bảng của lược đồ 6 (src/db/schema.ts). Cùng giao diện với kho
 * localStorage cũ (./storeApi.ts) và cùng luật (src/domain/health/storeCore.ts).
 *
 * - Đọc: cả kho đọc một lần vào bộ nhớ (vài trăm buổi chỉ vài trăm kB); màn hình đọc đồng bộ từ bản chụp đó. Mỗi dòng qua
 *   bộ đọc của storeCore; dòng hỏng hay bị bộ đọc sửa thì chuỗi gốc vào healthBroken rồi mới xóa hay ghi lại dòng đó, trong
 *   cùng một giao dịch (như bản `.hong` của kho cũ): không có gì bị ghi đè mà không còn bản gốc.
 * - Ghi: mọi lệnh ghi xếp hàng nối tiếp và đọc dữ liệu lúc tới lượt. Lệnh ghi so bản mới với bản chụp theo khóa và theo đúng
 *   đối tượng (luật giữ nguyên đối tượng không đổi), rồi ghi đúng các dòng đã đổi cùng dòng `rev` trong MỘT giao dịch; giao
 *   dịch xong mới đổi bản chụp và báo màn hình: thứ đang hiện luôn là thứ đã lưu. Tích một hiệp là một lần ghi nhỏ vào
 *   healthCurrent; xong buổi là thêm vào workouts và xóa khỏi healthCurrent trong cùng giao dịch.
 * - Thay đổi từ ngoài (khôi phục sao lưu, Hoàn tác, xóa sạch, cửa sổ khác): `rev` khác lần đọc hay ghi gần nhất thì đọc lại.
 *   Lệnh ghi cũng kiểm `rev` ngay trong giao dịch của nó: khác thì không ghi, đọc lại rồi chạy lại lệnh trên dữ liệu mới.
 * - Chỉ đọc và ghi khi đã có dấu chép (healthMeta 'migration'), kiểm ngay trong giao dịch: chưa có dấu thì dữ liệu thật còn ở
 *   localStorage, bảng trống không được hiện như "chưa có gì" và lệnh ghi không được làm bảng có dữ liệu (lần chép sau sẽ
 *   thành `skipped`, dữ liệu cũ không bao giờ hiện, review F4). Khi đó kho báo `unavailable`, lệnh ghi ném HealthMovedError.
 * - iOS hay cắt kết nối IndexedDB khi app nằm nền: lỗi UnknownError, DatabaseClosedError, InvalidStateError thì mở lại kho và
 *   thử lại một lần rồi mới báo lỗi. Kho đóng vì cửa sổ khác mở bản mới hơn (`access === 'stale'`) thì không mở lại.
 */
import { type IndexableType, liveQuery } from 'dexie';
import * as core from '../../domain/health/storeCore';
import type { HealthData } from '../../domain/health/storeCore';
import type { HealthMeta, RawBroken, Session } from '../../domain/health/types';
import { newId } from '../../domain/text';
import { keepMigrationMarker, removeHealthKeys, type StorageLike } from '../../db/healthKeys';
import type { OrbitDB } from '../../db/schema';
import { HealthMovedError, HealthWriteError, copy, errorNames, isQuota, type HealthSnapshot, type HealthStore } from './storeApi';

type Rev = Extract<HealthMeta, { key: 'rev' }>;
type Part = keyof HealthData;
type Row = Record<string, unknown>;

const PARTS: readonly Part[] = ['plans', 'sessions', 'current', 'metrics', 'setups'];
const TABLE = {
  plans: 'healthPlans',
  sessions: 'workouts',
  current: 'healthCurrent',
  metrics: 'bodyMetrics',
  setups: 'exercisePrefs',
} as const satisfies Record<Part, string>;
const KEY_FIELD: Record<Part, 'id' | 'exercise'> = { plans: 'id', sessions: 'id', current: 'id', metrics: 'id', setups: 'exercise' };
const keyOf = (p: Part, row: object): string => String((row as Row)[KEY_FIELD[p]]);
const rowsOf = (d: HealthData, p: Part): object[] => (p === 'current' ? (d.current ? [d.current] : []) : d[p]);

/** Lệnh ghi thấy `rev` khác lần đọc: dữ liệu đã đổi từ ngoài. Không ra ngoài kho: hàng đợi đọc lại rồi chạy lại lệnh. */
class StaleError extends Error {}

const sameRev = (a: Rev | undefined, b: Rev | undefined): boolean => (a?.by ?? null) === (b?.by ?? null) && (a?.at ?? null) === (b?.at ?? null);

/** Lỗi do mất kết nối với IndexedDB (iOS cắt khi app nằm nền), không do dữ liệu hay bộ nhớ: mở lại kho rồi thử lại được. */
function connectionLost(e: unknown): boolean {
  const n = errorNames(e);
  return n.has('UnknownError') || n.has('DatabaseClosedError') || n.has('InvalidStateError');
}

/** Một thay đổi của một bảng: `clear` (thay cả bảng), xóa các khóa, ghi các dòng. */
interface Op {
  part: Part;
  clear: boolean;
  /** Khóa chính đúng như trong bảng (dòng ghi từ ngoài có thể có khóa không phải chữ). */
  dels: IndexableType[];
  puts: object[];
}

/** Bản đọc của cả kho, sau bộ đọc; `fix`: những gì phải ghi để bảng khớp bản đọc (dòng hỏng, dòng bị bộ đọc sửa). */
interface Read {
  data: HealthData;
  broken: RawBroken[];
  rev: Rev | undefined;
  /** Có dòng hỏng hay bị bộ đọc sửa (cờ `corrupt`). */
  corrupt: boolean;
  /** Có dòng hỏng mà không giữ được chuỗi gốc: dòng đó chỉ không hiện, vẫn nằm nguyên trong bảng. */
  unkept: boolean;
  fix: { ops: Op[]; broken: RawBroken[] } | null;
}

export interface DexieHealthStore extends HealthStore {
  /**
   * Đọc kho lần đầu. Không ném: đọc không được (hay chưa có dấu chép) thì sẵn sàng với cờ `unavailable`, lệnh ghi sau sẽ thử
   * đọc lại.
   */
  load(): Promise<void>;
  /** Thôi nghe thay đổi từ ngoài (test). */
  close(): void;
}

export function createDexieHealthStore(
  database: OrbitDB,
  opts: { now?: () => number; newId?: () => string; storage?: StorageLike | null; watch?: boolean; storeId?: string } = {},
): DexieHealthStore {
  const now = opts.now ?? Date.now;
  const makeId = opts.newId ?? newId;
  /** Mã của cửa sổ này trong dòng `rev`. */
  const storeId = opts.storeId ?? `w-${newId()}`;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());

  let snap: HealthSnapshot = { ready: false, data: core.EMPTY_HEALTH, storageError: null };
  let broken: RawBroken[] = [];
  /** `rev` của lần đọc hay lần ghi gần nhất của kho này. */
  let seenRev: Rev | undefined;
  let lastAt = 0;
  /** Đã đọc được kho. false: lần đọc gần nhất hỏng, lệnh ghi không được chạy trên bản chụp rỗng (sẽ thành ghi đè). */
  let loaded = false;
  /** Có dòng hỏng chưa giữ được bản gốc nên chưa xóa khỏi bảng: cờ `corrupt` còn tới lần đọc sau. */
  let stuck = false;
  /**
   * Lần sửa lúc đọc (giữ bản gốc dòng hỏng rồi xóa hay ghi lại) chưa ghi được: lệnh ghi sau mang nó theo trong cùng giao dịch,
   * để không lệnh nào ghi đè một dòng đã sửa trong bộ nhớ mà bản gốc của nó chưa nằm ở healthBroken.
   */
  let pendingFix: { ops: Op[]; broken: RawBroken[] } | null = null;
  let readyResolve: () => void = () => undefined;
  const ready = new Promise<void>((r) => {
    readyResolve = r;
  });

  const tables = (parts: readonly Part[]) => parts.map((p) => database.table(TABLE[p]));
  const nextRev = (): Rev => {
    lastAt = Math.max(now(), lastAt + 1);
    return { key: 'rev', by: storeId, at: lastAt };
  };

  async function withReopen<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (!connectionLost(e) || database.access === 'stale') throw e;
      try {
        database.close({ disableAutoOpen: false });
        await database.open();
      } catch {
        throw e;
      }
      return fn();
    }
  }

  // ───────── Đọc ─────────

  /** Chuỗi gốc của một dòng để giữ ở healthBroken; khóa trùng với bản khác thì thêm `~2`, `~3` (như readLegacy). */
  function keepRaw(list: RawBroken[], taken: RawBroken[], key: string, row: unknown): boolean {
    let raw: string | undefined;
    try {
      raw = JSON.stringify(row);
    } catch {
      return false;
    }
    if (typeof raw !== 'string') return false;
    const all = [...taken, ...list];
    if (all.some((b) => b.key === key && b.raw === raw) || all.some((b) => b.raw === raw && b.key.startsWith(`${key}~`))) return true;
    let k = key;
    for (let n = 2; all.some((b) => b.key === k); n += 1) k = `${key}~${n}`;
    list.push({ key: k, raw });
    return true;
  }

  function validate(rows: Record<Part, Row[]>, oldBroken: RawBroken[], rev: Rev | undefined): Read {
    const newBroken: RawBroken[] = [];
    const ops: Op[] = [];
    let unkept = false;
    /**
     * Dòng qua bộ đọc. Dòng hỏng (`null`), hay dòng bộ đọc phải sửa (ghi bởi thứ khác ngoài kho này: bản app ghi luôn ra dữ liệu
     * bộ đọc nhận nguyên vẹn), thì giữ chuỗi gốc rồi mới xóa hay ghi lại. Không giữ được thì không đụng tới dòng đó.
     */
    const out = <T extends object>(p: Part, read: (row: Row) => T | null): T[] => {
      const dels: IndexableType[] = [];
      const puts: object[] = [];
      const value: T[] = [];
      for (const row of rows[p]) {
        const v = read(row);
        if (v !== null && core.stableJson(v) === core.stableJson(row)) {
          value.push(v);
          continue;
        }
        if (!keepRaw(newBroken, oldBroken, `${TABLE[p]}/${keyOf(p, row)}`, row)) {
          unkept = true;
          continue;
        }
        if (v === null) dels.push(row[KEY_FIELD[p]] as IndexableType);
        else {
          value.push(v);
          puts.push(v);
        }
      }
      if (dels.length > 0 || puts.length > 0) ops.push({ part: p, clear: false, dels, puts });
      return value;
    };
    const byStart = (a: Session, b: Session) => a.startedAt - b.startedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    const plans = out('plans', (r) => core.readStoredPlan(r)?.value ?? null).sort((a, b) => a.importedAt - b.importedAt || (a.id < b.id ? -1 : 1));
    const sessions = out('sessions', (r) => {
      const s = core.readSession(r);
      return s && s.status === 'xong' ? s : null;
    }).sort(byStart);
    // Nhiều nhất một buổi đang tập (bắt đầu sau cùng), và không trùng mã một buổi đã xong: dòng thừa coi như dòng hỏng.
    const finished = new Set(sessions.map((s) => s.id));
    const valid = rows.current.map((r) => core.readSession(r)).filter((s): s is Session => s !== null && s.status === 'đang tập' && !finished.has(s.id));
    const latest = valid.sort(byStart).at(-1);
    const currents = out('current', (r) => {
      const s = core.readSession(r);
      return s && latest && s.id === latest.id ? s : null;
    });
    const metrics = out('metrics', (r) => core.readMetric(r));
    const setups = out('setups', (r) => core.readSetup(r));
    const corrupt = newBroken.length > 0 || unkept;
    // Đúng một lịch đang dùng: sửa trong bản đọc và ghi lại các lịch đổi cờ (không phải dữ liệu hỏng, không cần giữ bản gốc).
    const fixed = core.oneActive(plans);
    const flipped = fixed.filter((p, i) => p !== plans[i]);
    if (flipped.length > 0) ops.push({ part: 'plans', clear: false, dels: [], puts: flipped });
    const data: HealthData = { plans: fixed, sessions, current: currents[0] ?? null, metrics, setups };
    return { data, broken: oldBroken, rev, unkept, corrupt, fix: ops.length > 0 ? { ops, broken: newBroken } : null };
  }

  async function readOnce(): Promise<Read> {
    const raw = await withReopen(() =>
      database.transaction('r', [...tables(PARTS), database.healthBroken, database.healthMeta], async () => {
        const rows = {} as Record<Part, Row[]>;
        if (!(await database.healthMeta.get('migration'))) throw new HealthMovedError();
        for (const p of PARTS) rows[p] = (await database.table(TABLE[p]).toArray()) as Row[];
        return { rows, broken: await database.healthBroken.toArray(), rev: (await database.healthMeta.get('rev')) as Rev | undefined };
      }),
    );
    return validate(raw.rows, raw.broken, raw.rev);
  }

  /** Ghi các thay đổi của một bảng (bên trong giao dịch). */
  async function apply(op: Op): Promise<void> {
    const t = database.table(TABLE[op.part]);
    if (op.clear) await t.clear();
    if (op.dels.length > 0) await t.bulkDelete(op.dels);
    if (op.puts.length > 0) await t.bulkPut(op.puts);
  }

  /** Một giao dịch ghi: kiểm `rev` (dữ liệu chưa đổi từ ngoài từ lần đọc), ghi các bảng, ghi `rev` mới. */
  async function write(ops: Op[], extraBroken: RawBroken[]): Promise<Rev> {
    const rev = nextRev();
    const parts = [...new Set(ops.map((o) => o.part))];
    await withReopen(() =>
      database.transaction('rw', [...tables(parts), database.healthBroken, database.healthMeta], async () => {
        if (!(await database.healthMeta.get('migration'))) throw new HealthMovedError();
        const cur = (await database.healthMeta.get('rev')) as Rev | undefined;
        // `rev` là chính lần ghi này: lần thử trước đã ghi xong mà mất kết nối trước khi báo về. Ghi lại y hệt là vô hại.
        if (!sameRev(cur, seenRev) && !sameRev(cur, rev)) throw new StaleError();
        if (extraBroken.length > 0) await database.healthBroken.bulkPut(extraBroken);
        for (const op of ops) await apply(op);
        await database.healthMeta.put(rev);
      }),
    );
    return rev;
  }

  /** Đọc lại cả kho rồi báo màn hình. Có dòng phải sửa thì sửa luôn (giữ bản gốc trong cùng giao dịch). */
  async function reload(): Promise<void> {
    for (let attempt = 0; ; attempt += 1) {
      const r = await readOnce();
      let rev = r.rev;
      let all = r.broken;
      stuck = r.unkept;
      pendingFix = null;
      if (r.fix) {
        seenRev = r.rev;
        try {
          rev = await write(r.fix.ops, r.fix.broken);
          all = [...r.broken, ...r.fix.broken];
        } catch (e) {
          if (e instanceof StaleError && attempt < 2) continue;
          if (e instanceof HealthMovedError) throw e;
          // Chưa sửa được: bảng chưa đổi gì; lệnh ghi sau mang lần sửa này theo (pendingFix), lần đọc sau cũng thử lại.
          console.error('Orbit: chưa giữ được bản gốc của dòng Sức khỏe hỏng', e);
          pendingFix = r.fix;
        }
      }
      seenRev = rev;
      broken = all;
      loaded = true;
      snap = { ready: true, data: r.data, storageError: r.corrupt || stuck ? 'corrupt' : null };
      notify();
      return;
    }
  }

  // ───────── Ghi ─────────

  let queue: Promise<unknown> = Promise.resolve();
  /**
   * Hàng đợi ghi: mỗi lệnh chạy khi lệnh trước đã xong (thành hay hỏng) và dựng bản mới từ bản chụp lúc tới lượt. Lệnh thấy
   * dữ liệu đã đổi từ ngoài (StaleError) thì kho đọc lại và lệnh chạy lại một lần trên dữ liệu mới. `needsData`: lệnh dựng bản
   * mới từ bản chụp, nên kho phải đọc được trước (xóa sạch thì không cần).
   */
  function enqueue<T>(task: () => Promise<T> | T, needsData = true): Promise<T> {
    const run = queue.then(async () => {
      if (needsData && !loaded) {
        try {
          await reload();
        } catch (e) {
          throw e instanceof HealthMovedError ? e : new HealthWriteError('unavailable', e);
        }
      }
      for (let attempt = 0; ; attempt += 1) {
        try {
          return await task();
        } catch (e) {
          if (!(e instanceof StaleError)) throw e;
          if (attempt >= 2) throw new HealthWriteError('unavailable', e);
          try {
            await reload();
          } catch (e2) {
            throw e2 instanceof HealthMovedError ? e2 : new HealthWriteError('unavailable', e2);
          }
        }
      }
    });
    queue = run.catch(() => undefined);
    return run;
  }

  function failed(e: unknown): never {
    if (e instanceof StaleError || e instanceof HealthMovedError) throw e;
    const reason = isQuota(e) ? 'full' : 'unavailable';
    snap = { ...snap, storageError: reason };
    notify();
    throw new HealthWriteError(reason, e);
  }

  /** Thay đổi từ `prev` sang `next` theo khóa và theo đối tượng; `replace`: thay cả bảng (nhập cả kho). */
  function diff(prev: HealthData, next: HealthData, replace: boolean): Op[] {
    const ops: Op[] = [];
    for (const p of PARTS) {
      const after = rowsOf(next, p);
      if (replace) {
        ops.push({ part: p, clear: true, dels: [], puts: after });
        continue;
      }
      if (prev[p] === next[p]) continue;
      const before = new Map(rowsOf(prev, p).map((r) => [keyOf(p, r), r]));
      const keep = new Set(after.map((r) => keyOf(p, r)));
      const puts = after.filter((r) => before.get(keyOf(p, r)) !== r);
      const dels = [...before.keys()].filter((k) => !keep.has(k));
      if (puts.length > 0 || dels.length > 0) ops.push({ part: p, clear: false, dels, puts });
    }
    return ops;
  }

  /** Ghi bản mới rồi mới cho màn hình thấy. Hỏng thì bản chụp giữ nguyên, cờ lỗi đổi, lệnh bị từ chối (HealthWriteError). */
  async function commit(next: HealthData, replace = false): Promise<void> {
    const ops = diff(snap.data, next, replace);
    if (ops.length === 0) return;
    const fix = pendingFix;
    let rev: Rev;
    try {
      rev = await write([...(fix?.ops ?? []), ...ops], fix?.broken ?? []);
    } catch (e) {
      failed(e);
    }
    if (fix) {
      broken = [...broken, ...fix.broken];
      pendingFix = null;
    }
    seenRev = rev;
    snap = { ready: true, data: next, storageError: stuck ? 'corrupt' : null };
    notify();
  }

  let watching: { unsubscribe(): void } | null = null;
  /**
   * Nghe dòng `rev`. Dexie báo sau MỌI lần ghi dòng đó, kể cả khi giá trị y hệt (hai lần khôi phục liền nhau): báo nào không
   * phải của chính kho này là một thay đổi từ ngoài, đọc lại. Lần báo đầu là giá trị lúc bắt đầu nghe: chỉ đọc lại khi nó khác
   * lần đọc (có ai ghi giữa lúc đọc và lúc nghe).
   */
  function watch(): void {
    if (watching || opts.watch === false) return;
    let initial = true;
    watching = liveQuery(() => database.healthMeta.get('rev')).subscribe({
      next: (row) => {
        const rev = row as Rev | undefined;
        const own = initial ? sameRev(rev, seenRev) : rev?.by === storeId;
        initial = false;
        if (own) return;
        void enqueue(() => reload(), false).catch((e: unknown) => console.error('Orbit: chưa đọc lại được dữ liệu Sức khỏe', e));
      },
      error: (e: unknown) => console.error('Orbit: thôi theo dõi thay đổi Sức khỏe', e),
    });
  }

  let loading: Promise<void> | null = null;
  function load(): Promise<void> {
    loading ??= enqueue(async () => {
      try {
        await reload();
      } catch (e) {
        console.error('Orbit: không đọc được dữ liệu Sức khỏe', e);
        loaded = false;
        snap = { ready: true, data: core.EMPTY_HEALTH, storageError: 'unavailable' };
        notify();
      }
      watch();
      readyResolve();
    }, false);
    return loading;
  }

  const d = () => snap.data;

  return {
    load,
    close() {
      watching?.unsubscribe();
      watching = null;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: () => snap,
    whenReady: () => ready,

    activePlan: () => core.activePlanOf(d()),
    plans: () => d().plans,
    savePlan(plan, o) {
      const input = copy(plan);
      return enqueue(async () => {
        const r = core.savePlan(d(), input, o, makeId(), now());
        await commit(r.data);
        return r.stored;
      });
    },
    activatePlan: (id) => enqueue(() => commit(core.activatePlan(d(), id))),
    deletePlan: (id) => enqueue(() => commit(core.deletePlan(d(), id))),

    sessions: (planId) => core.sessionsOf(d(), planId),
    currentSession: () => d().current,
    startSession(planId, next, readiness, today) {
      const input = copy({ planId, next, readiness, today });
      return enqueue(async () => {
        const r = core.startSession(d(), input, makeId(), now());
        await commit(r.data);
        return r.session;
      });
    },
    updateSession(session) {
      const input = copy(session);
      return enqueue(() => commit(core.updateSession(d(), input)));
    },
    updateCurrent(sessionId, fn) {
      return enqueue(async () => {
        const cur = d().current;
        if (!cur || cur.id !== sessionId) return null;
        const next = core.updateSession(d(), copy(fn(cur)));
        await commit(next);
        return next.current;
      });
    },
    finishSession(id, note) {
      return enqueue(async () => {
        const r = core.finishSession(d(), id, note, now());
        // Một giao dịch: buổi vào workouts và rời healthCurrent cùng lúc, không bao giờ mất hay thành hai bản.
        await commit(r.data);
        return r.session;
      });
    },
    discardSession: (id) => enqueue(() => commit(core.discardSession(d(), id))),
    deleteSession: (id) => enqueue(() => commit(core.deleteSession(d(), id))),
    restoreSession(session) {
      const input = copy(session);
      return enqueue(async () => {
        const r = core.restoreSession(d(), input);
        if (r.data !== d()) await commit(r.data);
        return r.ok;
      });
    },
    editSession(session) {
      const input = copy(session);
      return enqueue(async () => {
        // Một giao dịch, kiểm `rev`: chỉ dòng của buổi đã sửa trong workouts và dòng rev.
        const r = core.editSession(d(), input, now());
        if (r.data !== d()) await commit(r.data);
        return { before: r.before, after: r.after };
      });
    },
    revertEdit(before, editedAt) {
      const input = copy(before);
      return enqueue(async () => {
        const r = core.revertEdit(d(), input, editedAt);
        if (r.data !== d()) await commit(r.data);
        return r.ok;
      });
    },

    metrics: () => core.sortedMetrics(d()),
    addMetric(input) {
      const value = copy(input);
      return enqueue(async () => {
        const r = core.addMetric(d(), value, makeId());
        await commit(r.data);
        return r.metric;
      });
    },
    deleteMetric: (id) => enqueue(() => commit(core.deleteMetric(d(), id))),
    setups: () => d().setups,
    saveSetup(exercise, values) {
      const input = copy(values);
      return enqueue(() => commit(core.saveSetup(d(), exercise, input)));
    },
    savePrefs(exercise, patch) {
      const input = copy(patch);
      return enqueue(() => commit(core.updatePrefs(d(), exercise, input)));
    },

    exportAll: () => core.exportAll(d(), broken),
    importAll(json) {
      // Đọc và kiểm cả file trước khi xếp hàng: file hỏng bị từ chối ngay, kho không đổi. Bản gốc phần hỏng (healthBroken) giữ.
      let data: HealthData;
      try {
        data = core.importAll(json);
      } catch (e) {
        return Promise.reject(e);
      }
      return enqueue(() => commit(data, true));
    },
    clearAll() {
      return enqueue(async () => {
        let rev: Rev;
        try {
          rev = await withReopen(() =>
            database.transaction('rw', [...tables(PARTS), database.healthBroken, database.healthMeta], async () => {
              for (const t of [...tables(PARTS), database.healthBroken]) await t.clear();
              return keepMigrationMarker(database, now());
            }),
          );
        } catch (e) {
          failed(e);
        }
        // Khóa localStorage cũ: dấu chuyển dữ liệu đã chặn việc chép lại, nên xóa không được cũng không sao.
        removeHealthKeys(opts.storage ?? null);
        // `rev` mới của lần xóa (`by: 'wipe'`): cửa sổ khác thấy nó đổi mà đọc lại; kho này thì đã biết.
        seenRev = rev;
        broken = [];
        stuck = false;
        pendingFix = null;
        loaded = true;
        snap = { ready: true, data: core.EMPTY_HEALTH, storageError: null };
        notify();
      }, false);
    },
  };
}
