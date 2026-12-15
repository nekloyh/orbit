/**
 * Kho dữ liệu của tracker Sức khỏe (D-120) và các hook đọc kho.
 *
 * Giao diện chỉ đọc ghi qua `healthStore` (giao diện ở ./storeApi.ts). Từ v0.17.5 (M-32) dữ liệu ở IndexedDB (./dexieStore.ts);
 * lần mở đầu chép một lần dữ liệu cũ từ localStorage (src/db/healthLegacy.ts) rồi mới đọc. `healthStore` là mặt tiền: chưa đọc
 * xong thì bản chụp `ready: false` (useHealthSnapshot treo màn trong Suspense, không thoáng hiện "Chưa có lịch tập"); chép
 * hỏng thì dùng tiếp kho localStorage cũ bên dưới (chỉ trong bản này) kèm lời báo, và thử chép lại lần mở sau.
 * Luật của kho (một lịch đang dùng, một buổi đang tập, cân mỗi ngày một số) nằm ở src/domain/health/storeCore.ts.
 *
 * Kho localStorage (v0.17.0 – v0.17.4): mỗi phần một khóa `orbit.health.<phần>`, giá trị là phong bì `{ v: 1, data }`. Buổi
 * đang tập có khóa riêng (`orbit.health.current`), nên lần ghi mỗi khi tích một hiệp chỉ ghi lại vài kB.
 * Không bao giờ ném lỗi vào lúc vẽ: kho không mở được, dữ liệu hỏng hay bộ nhớ đầy đều thành cờ `storageError`; chỉ lệnh ghi
 * mới trả Promise bị từ chối (để nút Lưu giữ nguyên màn và báo "Chưa lưu được", src/app/once.ts).
 */
import { liveQuery } from 'dexie';
import { use, useMemo, useSyncExternalStore } from 'react';
import { newId } from '../../domain/text';
import * as core from '../../domain/health/storeCore';
import type { HistoryScope } from '../../domain/health/engine';
import { livePlans } from '../../domain/health/library';
import type { HealthData, StoredPlan } from '../../domain/health/storeCore';
import type { BodyMetric, MachineSetup, Plan, Session } from '../../domain/health/types';
import { HEALTH_KEY_PREFIX, UI_KEYS, browserStorage, type StorageLike } from '../../db/healthKeys';
import { ensureHealthMigrated, healthMarkerState, migrationLostData, withHealthLock } from '../../db/healthLegacy';
import { type OrbitDB, db } from '../../db/schema';
import { type DexieHealthStore, createDexieHealthStore } from './dexieStore';
import { HealthMovedError, HealthWriteError, copy, isQuota, type HealthSnapshot, type HealthStorageError, type HealthStore } from './storeApi';

export type { HealthData, HealthExport, PrefsPatch, StoredPlan } from '../../domain/health/storeCore';
export type { HealthSnapshot, HealthStorageError, HealthStore } from './storeApi';
export type { StorageLike } from '../../db/healthKeys';
export { HEALTH_KEY_PREFIX, UI_KEYS } from '../../db/healthKeys';
export { HealthMovedError, HealthWriteError } from './storeApi';
export { HealthDataError } from '../../domain/health/storeCore';

const KEYS = {
  plans: 'orbit.health.plans',
  sessions: 'orbit.health.sessions',
  current: 'orbit.health.current',
  metrics: 'orbit.health.metrics',
  setups: 'orbit.health.setups',
} as const satisfies Record<keyof HealthData, string>;
type Part = keyof typeof KEYS;
const PARTS = Object.keys(KEYS) as Part[];
/**
 * Bản gốc của một khóa đọc không được: `orbit.health.<phần>.hong.<ms>`, giữ trước khi khóa bị ghi đè (để còn cứu bằng tay
 * và để exportAll mang theo). Mỗi phần giữ nhiều nhất BROKEN_MAX bản, bỏ bản cũ nhất; cùng một chữ hỏng thì không giữ lần hai.
 * Bản v0.17.0 giữ một bản ở `orbit.health.<phần>.hong` (không có giờ): vẫn tính là một bản, cũ nhất.
 */
const BROKEN_SUFFIX = '.hong';
const BROKEN_MAX = 3;

const READERS: { [P in Part]: (x: unknown) => core.Read<HealthData[P]> } = {
  plans: core.readPlans,
  sessions: core.readSessions,
  current: core.readCurrent,
  metrics: core.readMetrics,
  setups: core.readSetups,
};

/**
 * Kho trên một Storage (localStorage thật, hoặc Storage giả trong test). `storage` null: trình duyệt chặn lưu trữ, kho rỗng,
 * mọi lệnh ghi bị từ chối. `listen`: nghe sự kiện `storage` để cửa sổ khác ghi thì cửa sổ này đọc lại. `guard`: chạy trước mỗi
 * lệnh ghi, trong khóa chép của trang (withHealthLock, src/db/healthLegacy.ts): việc chép không đọc localStorage giữa chừng một
 * lệnh ghi; `guard` ném thì lệnh không ghi gì (kho dự phòng: dấu chép đã có thì ném HealthMovedError).
 */
export function createLocalHealthStore(
  storage: StorageLike | null,
  opts: { now?: () => number; newId?: () => string; listen?: boolean; guard?: () => Promise<void> } = {},
): HealthStore {
  const now = opts.now ?? Date.now;
  const makeId = opts.newId ?? newId;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());

  /** Các khóa bản gốc hỏng của một phần (hoặc của mọi phần), cũ nhất trước. */
  function brokenKeys(part?: Part): string[] {
    if (!storage) return [];
    const heads = (part ? [part] : PARTS).map((p) => KEYS[p] + BROKEN_SUFFIX);
    const found: { key: string; at: number }[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      const head = key === null ? undefined : heads.find((h) => key === h || key.startsWith(`${h}.`));
      if (key === null || head === undefined) continue;
      const at = key === head ? 0 : Number(key.slice(head.length + 1));
      if (Number.isFinite(at)) found.push({ key, at });
    }
    return found.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key)).map((x) => x.key);
  }

  /** Giữ bản gốc của một khóa hỏng (nhiều nhất BROKEN_MAX bản mỗi phần). Không giữ được thì thôi; phần đọc được vẫn dùng. */
  /** Trả `true` khi đã có một bản giữ đúng chuỗi này (vừa ghi hay có từ trước): chỉ khi đó mới được ghi đè khóa gốc. */
  function keepBroken(part: Part, raw: string): boolean {
    if (!storage) return false;
    try {
      const keys = brokenKeys(part);
      if (keys.some((k) => storage.getItem(k) === raw)) return true;
      let at = now();
      while (keys.includes(`${KEYS[part]}${BROKEN_SUFFIX}.${at}`)) at += 1;
      storage.setItem(`${KEYS[part]}${BROKEN_SUFFIX}.${at}`, raw);
      for (const old of keys.slice(0, Math.max(0, keys.length + 1 - BROKEN_MAX))) storage.removeItem(old);
      return true;
    } catch {
      /* bộ nhớ đầy hay bị chặn: không giữ được bản gốc thì không tự ghi đè phần này */
      return false;
    }
  }

  /** Phần đọc lúc mở kho có chỗ hỏng: lần ghi thành công sau đó ghi lại phần này bằng dữ liệu sạch rồi mới hết cờ `corrupt`. */
  let dirty = new Set<Part>();
  /**
   * Phần hỏng mà chưa giữ được bản gốc (bộ nhớ đầy), cùng chuỗi gốc của nó: không tự ghi đè. Lệnh ghi cần ghi phần đó thì thử
   * giữ bản gốc lần nữa; vẫn không được thì từ chối cả lệnh (rt1 F5: xong buổi từng đè mất các buổi đọc không được).
   */
  let stuck = new Map<Part, string>();

  function load(): HealthSnapshot {
    dirty = new Set();
    stuck = new Map();
    if (!storage) return { ready: true, data: core.EMPTY_HEALTH, storageError: 'unavailable' };
    const data = { ...core.EMPTY_HEALTH } as Record<Part, unknown>;
    for (const part of PARTS) {
      let raw: string | null;
      try {
        raw = storage.getItem(KEYS[part]);
      } catch {
        return { ready: true, data: core.EMPTY_HEALTH, storageError: 'unavailable' };
      }
      const env = core.openEnvelope(raw);
      const read = READERS[part](env.data);
      data[part] = read.value;
      if (env.corrupt || read.dropped > 0) {
        if (raw === null || keepBroken(part, raw)) dirty.add(part);
        else stuck.set(part, raw);
      }
    }
    const corrupt = dirty.size > 0 || stuck.size > 0;
    return { ready: true, data: data as unknown as HealthData, storageError: corrupt ? 'corrupt' : null };
  }

  let snap = load();

  /**
   * Hàng đợi ghi: mỗi lệnh ghi chạy khi lệnh trước đã xong (thành hay hỏng), và đọc dữ liệu lúc tới lượt. Bản localStorage
   * ghi đồng bộ nên hàng đợi chỉ thêm một nhịp microtask; bản Dexie cần nó để hai lệnh ghi liền nhau không đè nhau.
   */
  let queue: Promise<unknown> = Promise.resolve();
  const guard = opts.guard;
  function enqueue<T>(task: () => T): Promise<T> {
    const run = queue.then(
      guard
        ? () =>
            withHealthLock(async () => {
              await guard();
              return task();
            })
        : task,
    );
    queue = run.catch(() => undefined);
    return run;
  }

  /** Ghi các phần đã đổi rồi mới cho giao diện thấy: thứ đang hiện luôn là thứ đã lưu. Hỏng giữa chừng thì ghi lại bản cũ. */
  function commit(next: HealthData, parts: readonly Part[], resetFlags = false): void {
    // Lệnh ghi trong hàng đợi có thể chạy sau khi kho bị xóa hay cửa sổ khác ghi: `next` luôn dựng từ `snap` lúc tới lượt.
    if (!storage) {
      throw new HealthWriteError('unavailable');
    }
    // Phần đã hỏng lúc mở kho thì ghi lại luôn bằng dữ liệu sạch, để lần mở sau không còn hỏng.
    const toWrite = PARTS.filter((p) => (parts.includes(p) || dirty.has(p)) && (next[p] !== snap.data[p] || resetFlags || dirty.has(p)));
    for (const p of toWrite) {
      const raw = stuck.get(p);
      if (raw === undefined) continue;
      // Chưa giữ được bản gốc của phần này: thử lại trước khi ghi đè; không được thì không ghi gì cả.
      if (!keepBroken(p, raw)) {
        snap = { ...snap, storageError: 'full' };
        notify();
        throw new HealthWriteError('full');
      }
      stuck.delete(p);
    }
    const written: Part[] = [];
    try {
      for (const p of toWrite) {
        storage.setItem(KEYS[p], core.sealEnvelope(next[p]));
        written.push(p);
      }
    } catch (e) {
      for (const p of written) {
        try {
          storage.setItem(KEYS[p], core.sealEnvelope(snap.data[p]));
        } catch {
          /* bản cũ cũng không ghi được: lần mở sau đọc phần nào được thì dùng phần đó */
        }
      }
      const reason = isQuota(e) ? 'full' : 'unavailable';
      snap = { ...snap, storageError: reason };
      notify();
      throw new HealthWriteError(reason, e);
    }
    dirty = new Set();
    snap = { ready: true, data: next, storageError: stuck.size > 0 ? 'corrupt' : null };
    notify();
  }

  if (opts.listen && typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key !== null && !e.key.startsWith(HEALTH_KEY_PREFIX)) return;
      snap = load();
      notify();
    });
  }

  const d = () => snap.data;

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: () => snap,

    activePlan: () => core.activePlanOf(d()),
    plans: () => d().plans,
    savePlan(plan, o) {
      const input = copy(plan);
      return enqueue(() => {
        const r = core.savePlan(d(), input, o, makeId(), now());
        commit(r.data, ['plans', 'current', 'setups']);
        return r.stored;
      });
    },
    // Đổi lịch đang dùng có thể bỏ giờ nghỉ đã nhớ (luật lịch thắng), nên ghi cả số chỉnh máy.
    activatePlan: (id) => enqueue(() => commit(core.activatePlan(d(), id), ['plans', 'current', 'setups'])),
    deletePlan: (id) => enqueue(() => commit(core.deletePlan(d(), id), ['plans', 'sessions', 'current', 'setups'])),

    sessions: (planId) => core.sessionsOf(d(), planId),
    currentSession: () => d().current,
    startSession(planId, next, readiness, today) {
      const input = copy({ planId, next, readiness, today });
      return enqueue(() => {
        const r = core.startSession(d(), input, makeId(), now());
        commit(r.data, ['current']);
        return r.session;
      });
    },
    updateSession(session) {
      const input = copy(session);
      return enqueue(() => commit(core.updateSession(d(), input), ['current']));
    },
    updateCurrent(sessionId, fn) {
      return enqueue(() => {
        const cur = d().current;
        if (!cur || cur.id !== sessionId) return null;
        const next = core.updateSession(d(), copy(fn(cur)));
        commit(next, ['current']);
        return next.current;
      });
    },
    finishSession(id, note) {
      return enqueue(() => {
        const r = core.finishSession(d(), id, note, now());
        // Buổi xong ghi trước, rồi mới xóa buổi đang tập: hỏng giữa chừng thì buổi vẫn còn ở một trong hai chỗ.
        commit(r.data, ['sessions', 'current']);
        return r.session;
      });
    },
    discardSession: (id) => enqueue(() => commit(core.discardSession(d(), id), ['current'])),
    deleteSession: (id) => enqueue(() => commit(core.deleteSession(d(), id), ['sessions'])),
    restoreSession(session) {
      const input = copy(session);
      return enqueue(() => {
        const r = core.restoreSession(d(), input);
        if (r.data !== d()) commit(r.data, ['sessions']);
        return r.ok;
      });
    },
    editSession(session) {
      const input = copy(session);
      return enqueue(() => {
        const r = core.editSession(d(), input, now());
        if (r.data !== d()) commit(r.data, ['sessions']);
        return { before: r.before, after: r.after };
      });
    },
    revertEdit(before, editedAt) {
      const input = copy(before);
      return enqueue(() => {
        const r = core.revertEdit(d(), input, editedAt);
        if (r.data !== d()) commit(r.data, ['sessions']);
        return r.ok;
      });
    },

    metrics: () => core.sortedMetrics(d()),
    addMetric(input) {
      const value = copy(input);
      return enqueue(() => {
        const r = core.addMetric(d(), value, makeId());
        commit(r.data, ['metrics']);
        return r.metric;
      });
    },
    deleteMetric: (id) => enqueue(() => commit(core.deleteMetric(d(), id), ['metrics'])),
    setups: () => d().setups,
    saveSetup(exercise, values) {
      const input = copy(values);
      return enqueue(() => commit(core.saveSetup(d(), exercise, input), ['setups']));
    },
    savePrefs(exercise, patch) {
      const input = copy(patch);
      return enqueue(() => {
        const next = core.updatePrefs(d(), exercise, input);
        if (next !== d()) commit(next, ['setups']);
      });
    },

    exportAll() {
      const raw: core.RawBroken[] = [];
      try {
        for (const key of brokenKeys()) {
          const value = storage?.getItem(key);
          if (value != null) raw.push({ key, raw: value });
        }
      } catch {
        /* bị chặn đọc: xuất phần còn lại */
      }
      return core.exportAll(d(), raw);
    },
    importAll(json) {
      // Đọc và kiểm cả file trước khi xếp hàng: file hỏng bị từ chối ngay, kho không đổi.
      let data: HealthData;
      try {
        data = core.importAll(json);
      } catch (e) {
        return Promise.reject(e);
      }
      return enqueue(() => commit(data, PARTS, true));
    },
    clearAll() {
      return enqueue(() => {
        if (storage) {
          try {
            for (const k of [...brokenKeys(), ...PARTS.map((p) => KEYS[p]), ...Object.values(UI_KEYS)]) storage.removeItem(k);
          } catch (e) {
            throw new HealthWriteError('unavailable', e);
          }
        }
        dirty = new Set();
        snap = { ready: true, data: core.EMPTY_HEALTH, storageError: storage ? null : 'unavailable' };
        notify();
      });
    },
  };
}

/**
 * Mặt tiền `healthStore`: chuyển mọi lệnh tới kho thật khi đã mở xong. Trước đó bản chụp `ready: false`, đọc đồng bộ ra rỗng,
 * lệnh ghi chờ kho mở. `notice`: lời báo thêm vào bản chụp khi kho không lỗi gì (chép dữ liệu hỏng, đang dùng kho cũ).
 * Kho báo HealthMovedError (kho localStorage dự phòng mà dấu chép đã có: chép lại được hay vừa xóa sạch; kho IndexedDB mà dấu
 * chưa có) thì mở lại kho (`open` chép lại nếu cần) một lần cho mọi lệnh đang chờ, dùng kho mới, chạy lại lệnh trên đó theo
 * đúng thứ tự. Lệnh ghi không bao giờ rơi vào kho sai chỗ, cũng không bị bỏ mà không báo. Kho mở ra có `watchMoved` (kho
 * localStorage dự phòng) thì mặt tiền nghe nó: dấu chép xuất hiện (chép lại được lúc rảnh, khôi phục, xóa sạch ở cửa sổ khác)
 * là mở lại ngay, không đợi tới lệnh ghi sau, để màn hình không hiện mãi bản cũ (review rv3 N1).
 * Mọi lệnh ghi đi qua MỘT hàng đợi của mặt tiền: lệnh sau chỉ bắt đầu khi lệnh trước đã xong, kể cả phần chạy lại trên kho mới;
 * lệnh gọi ra ngay lúc đổi kho (người nghe được báo trong adopt) vẫn đứng sau các lệnh đã xếp trước nó (review rv3 N4).
 */
export interface OpenedHealthStore {
  store: HealthStore;
  notice?: HealthStorageError;
  /** Nghe tới khi kho này không còn là chỗ được ghi (có dấu chép): gọi `onMoved`. Trả hàm thôi nghe. */
  watchMoved?: (onMoved: () => void) => () => void;
}

export function createHealthFacade(open: () => Promise<OpenedHealthStore>): HealthStore {
  const NOT_READY: HealthSnapshot = { ready: false, data: core.EMPTY_HEALTH, storageError: null };
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((l) => l());
  let impl: HealthStore | null = null;
  let notice: HealthStorageError = null;
  let opened: Promise<HealthStore> | null = null;
  let readyResolve: () => void = () => undefined;
  const ready = new Promise<void>((r) => {
    readyResolve = r;
  });

  let unsubscribe: () => void = () => undefined;
  let stopMoved: () => void = () => undefined;

  /** Mở kho và chờ nó đọc xong (bản IndexedDB): màn hình chỉ thôi treo khi đã có dữ liệu thật. Không bị từ chối. */
  function openStore(): Promise<OpenedHealthStore> {
    return open()
      .catch((e: unknown) => {
        // Không tới đây (mở kho không ném); nếu tới thì kho rỗng báo `unavailable`, lệnh ghi bị từ chối: không ghi vào đâu cả.
        console.error('Orbit: không mở được kho Sức khỏe', e);
        return { store: createLocalHealthStore(null), notice: null };
      })
      .then(async (r) => {
        await r.store.whenReady?.();
        return r;
      });
  }

  /** Dùng kho vừa mở; kho cũ (nếu có) thôi nghe và thôi báo. */
  function adopt(r: OpenedHealthStore): void {
    const old = impl;
    impl = r.store;
    notice = r.notice ?? null;
    unsubscribe();
    unsubscribe = r.store.subscribe(notify);
    stopMoved();
    stopMoved = r.watchMoved?.(() => void reopen(r.store)) ?? (() => undefined);
    (old as Partial<DexieHealthStore> | null)?.close?.();
    notify();
  }

  function start(): Promise<HealthStore> {
    opened ??= openStore().then((r) => {
      adopt(r);
      // React đọc được ngay trạng thái đã xong của Promise này (`use`), không treo thêm một nhịp.
      Object.assign(ready, { status: 'fulfilled', value: undefined });
      readyResolve();
      return r.store;
    });
    return opened;
  }

  let moving: Promise<void> | null = null;
  /** Kho `from` báo không còn được ghi: mở lại một lần cho mọi lệnh đang chờ. Đã đổi kho rồi thì thôi. */
  function reopen(from: HealthStore): Promise<void> {
    if (impl !== from) return Promise.resolve();
    moving ??= openStore().then((r) => {
      moving = null;
      adopt(r);
    });
    return moving;
  }

  let inner: HealthSnapshot | null = null;
  let outer: HealthSnapshot = NOT_READY;
  function snapshot(): HealthSnapshot {
    if (!impl) {
      void start();
      return NOT_READY;
    }
    const s = impl.snapshot();
    if (!notice || s.storageError) return s;
    if (s !== inner) {
      inner = s;
      outer = { ...s, storageError: notice };
    }
    return outer;
  }

  /** Chạy lệnh trên kho `s`; kho đổi chỗ thì chạy lại trên kho mới. */
  async function run<T>(s: HealthStore, f: (s: HealthStore) => Promise<T>): Promise<T> {
    try {
      return await f(s);
    } catch (e) {
      if (!(e instanceof HealthMovedError)) throw e;
      await reopen(s);
      const next = impl;
      if (!next || next === s) throw new HealthWriteError('unavailable', e);
      try {
        return await f(next);
      } catch (e2) {
        // Kho mới cũng không nhận (chép vẫn hỏng, IndexedDB chập chờn): báo "chưa lưu được", lệnh sau sẽ thử lại.
        throw e2 instanceof HealthMovedError ? new HealthWriteError('unavailable', e2) : e2;
      }
    }
  }
  let queue: Promise<unknown> = Promise.resolve();
  /** Xếp lệnh ghi vào hàng đợi của mặt tiền; tới lượt thì chạy trên kho đang dùng lúc đó (chưa mở thì chờ mở). */
  function call<T>(f: (s: HealthStore) => Promise<T>): Promise<T> {
    const job = queue.then(async () => run(impl ?? (await start()), f));
    queue = job.catch(() => undefined);
    return job;
  }

  return {
    subscribe(listener) {
      void start();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot,
    whenReady() {
      void start();
      return ready;
    },
    activePlan: () => impl?.activePlan() ?? null,
    plans: () => impl?.plans() ?? [],
    // Lệnh ghi trước khi kho mở xong: chép đầu vào ngay (nơi gọi có thể sửa tiếp đối tượng của nó trong lúc chờ).
    savePlan: (plan, o) => {
      const input = copy(plan);
      return call((s) => s.savePlan(input, o));
    },
    activatePlan: (id) => call((s) => s.activatePlan(id)),
    deletePlan: (id) => call((s) => s.deletePlan(id)),
    sessions: (planId) => impl?.sessions(planId) ?? [],
    currentSession: () => impl?.currentSession() ?? null,
    startSession: (planId, next, readiness, today) => {
      const input = copy({ next, readiness });
      return call((s) => s.startSession(planId, input.next, input.readiness, today));
    },
    updateSession: (session) => {
      const input = copy(session);
      return call((s) => s.updateSession(input));
    },
    updateCurrent: (sessionId, fn) => call((s) => s.updateCurrent(sessionId, fn)),
    finishSession: (id, note) => call((s) => s.finishSession(id, note)),
    discardSession: (id) => call((s) => s.discardSession(id)),
    deleteSession: (id) => call((s) => s.deleteSession(id)),
    restoreSession: (session) => {
      const input = copy(session);
      return call((s) => s.restoreSession(input));
    },
    editSession: (session) => {
      const input = copy(session);
      return call((s) => s.editSession(input));
    },
    revertEdit: (before, editedAt) => {
      const input = copy(before);
      return call((s) => s.revertEdit(input, editedAt));
    },
    metrics: () => impl?.metrics() ?? [],
    addMetric: (input) => {
      const value = copy(input);
      return call((s) => s.addMetric(value));
    },
    deleteMetric: (id) => call((s) => s.deleteMetric(id)),
    setups: () => impl?.setups() ?? [],
    saveSetup: (exercise, values) => {
      const input = copy(values);
      return call((s) => s.saveSetup(exercise, input));
    },
    savePrefs: (exercise, patch) => {
      const input = copy(patch);
      return call((s) => s.savePrefs(exercise, input));
    },
    exportAll: () => impl?.exportAll() ?? core.exportAll(core.EMPTY_HEALTH),
    importAll: (json) => call((s) => s.importAll(json)),
    clearAll: () => call((s) => s.clearAll()),
  };
}

/**
 * Mở kho: chép dữ liệu cũ (`migrate`, một lần, src/db/healthLegacy.ts) rồi dùng kho IndexedDB. Chép hỏng (IndexedDB lỗi, đầy bộ
 * nhớ) thì không có gì bị ghi (giao dịch quay lui), dữ liệu vẫn nằm nguyên ở localStorage: dùng tiếp kho cũ trên đó, báo cho
 * người dùng, lần mở sau thử lại. Chỉ dùng kho cũ khi đọc được dấu chép và biết chắc chưa có (review F1): có dấu, hay đọc dấu
 * không được, thì dùng kho IndexedDB (báo `unavailable` tới khi đọc được, đọc lại trước mỗi lệnh ghi), vì dữ liệu ghi vào
 * localStorage sau khi đã có dấu không bao giờ được chép nữa. Kho cũ cũng kiểm dấu trước mỗi lệnh ghi (dấu có thể xuất hiện
 * giữa chừng: chép lại được lúc rảnh, Xóa toàn bộ dữ liệu ghi dấu `none`): có dấu thì ném HealthMovedError, mặt tiền chuyển
 * sang kho IndexedDB. Không đọc được localStorage và chưa có dấu: kho IndexedDB chưa có dấu báo `unavailable`, không ghi.
 * `lost()`: lần chép vừa rồi phải bỏ hay sửa một phần dữ liệu cũ (chuỗi gốc ở healthBroken): báo `corrupt` tới khi đóng app.
 */
export async function openHealthStore(
  database: OrbitDB,
  storage: StorageLike | null,
  migrate: () => Promise<unknown>,
  opts: { watch?: boolean; lost?: () => boolean } = {},
): Promise<OpenedHealthStore> {
  try {
    await migrate();
  } catch (e) {
    if ((await healthMarkerState(database)) === 'absent') {
      console.error('Orbit: chưa chuyển được dữ liệu Sức khỏe sang IndexedDB, dùng tiếp localStorage', e);
      const guard = async () => {
        if ((await healthMarkerState(database)) !== 'absent') throw new HealthMovedError();
      };
      // Nghe dấu chép: có dấu là mặt tiền mở lại sang kho IndexedDB ngay (rv3 N1), không chỉ khi có lệnh ghi.
      const watchMoved =
        opts.watch === false
          ? undefined
          : (onMoved: () => void) => {
              const sub = liveQuery(() => database.healthMeta.get('migration')).subscribe({
                next: (m) => {
                  if (m) onMoved();
                },
                error: (err: unknown) => console.error('Orbit: thôi theo dõi dấu chép dữ liệu Sức khỏe', err),
              });
              return () => sub.unsubscribe();
            };
      return { store: createLocalHealthStore(storage, { listen: opts.watch !== false, guard }), notice: 'migration', watchMoved };
    }
    console.error('Orbit: chưa đọc được dấu chép dữ liệu Sức khỏe, không dùng localStorage', e);
  }
  const store = createDexieHealthStore(database, { storage, watch: opts.watch });
  await store.load();
  return opts.lost?.() ? { store, notice: 'corrupt' } : { store };
}

/** Kho mà giao diện dùng: gọi lệnh ghi qua đây (`healthStore.addMetric(…)`). */
export const healthStore: HealthStore = createHealthFacade(() => openHealthStore(db, browserStorage(), ensureHealthMigrated, { lost: migrationLostData }));
// Mở kho ngay khi gói Sức khỏe tải xong (không chờ màn đầu tiên vẽ). Không có cửa sổ (test) thì chỉ mở khi được dùng.
if (typeof window !== 'undefined') void healthStore.whenReady?.();

/** Đọc và kiểm một file xuất của Sức khỏe mà không ghi gì (trang Sao lưu hỏi lại kèm số đếm trước khi nhập). */
export { importAll as readHealthExport, healthCounts } from '../../domain/health/storeCore';

/**
 * Bản chụp của kho. Kho chưa đọc xong thì treo màn (React `use`) trong Suspense đang bọc nó (HealthShell, các trang chồng,
 * mục Sức khỏe của trang Sao lưu đều tải sau nên đã có): không vẽ dữ liệu rỗng trong lúc chờ.
 */
export function useHealthSnapshot(store: HealthStore = healthStore): HealthSnapshot {
  const snap = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  if (!snap.ready && store.whenReady) use(store.whenReady());
  return snap;
}

/** Thứ màn hình cần của lịch đang dùng. Mọi mảng là bản chỉ đọc của kho: không sửa trực tiếp, ghi qua `healthStore`. */
export interface HealthState {
  ready: boolean;
  /** Lịch đang dùng (`plan.plan` là Plan), hoặc null khi chưa nhập lịch nào. */
  plan: StoredPlan | null;
  /** Mọi lịch đã nhập, theo thứ tự nhập. */
  plans: StoredPlan[];
  /** Buổi đã xong của MỌI lịch, theo giờ bắt đầu: đưa cho luật (nextSession, swapTarget…), luật tự lọc theo lịch. */
  history: Session[];
  /** Buổi đang tập dở, bất kể lịch nào. */
  current: Session | null;
  /** Phạm vi cho luật đi kèm `history`: `{ planId: lịch đang dùng, plans }` (rỗng khi chưa có lịch). */
  scope: HistoryScope;
  /**
   * Lịch đang dùng kèm các bài kho mà nhật ký của lịch này đã dùng (library.planWithLibrary), chỉ ở bộ nhớ: đưa cho luật
   * (nextSession, swapTarget…) và màn hình thay cho `plan.plan`, để bài đổi từ kho có tên, hình, đơn vị. Xuất file, nhập file, so
   * lịch thì dùng `plan`, `plans` (lịch gốc). Không có bài kho nào thì là đúng `plan.plan`. null khi chưa có lịch.
   */
  livePlan: Plan | null;
  /** Như `scope`, mỗi lịch là bản kèm bài kho của nó: đi cùng `livePlan`. */
  liveScope: HistoryScope;
  /** Mọi buổi của lịch đang dùng, kể cả buổi đang tập, xếp theo thứ tự buổi. */
  sessions: Session[];
  /** Buổi đang tập dở của lịch đang dùng. */
  activeSession: Session | null;
  /** Cân nặng, mới nhất trước. */
  metrics: BodyMetric[];
  setups: MachineSetup[];
  storageError: HealthStorageError;
}

export function useHealth(store: HealthStore = healthStore): HealthState {
  const snap = useHealthSnapshot(store);
  return useMemo(() => {
    const plan = core.activePlanOf(snap.data);
    const current = snap.data.current;
    // Lịch không có bài kho nào giữ nguyên đối tượng: phần lớn người dùng không đổi bài ra ngoài lịch.
    const all = current ? [...snap.data.sessions, current] : snap.data.sessions;
    const live = livePlans(snap.data.plans, all, snap.data.setups);
    const livePlan = plan ? (live.find((p) => p.id === plan.id)?.plan ?? plan.plan) : null;
    return {
      ready: snap.ready,
      plan,
      plans: snap.data.plans,
      history: [...snap.data.sessions].sort((a, b) => a.startedAt - b.startedAt),
      current,
      scope: plan ? { planId: plan.id, plans: snap.data.plans } : {},
      livePlan,
      liveScope: plan ? { planId: plan.id, plans: live } : {},
      sessions: plan ? core.sessionsOf(snap.data, plan.id) : [],
      activeSession: plan && current?.planId === plan.id ? current : null,
      metrics: core.sortedMetrics(snap.data),
      setups: snap.data.setups,
      storageError: snap.storageError,
    };
  }, [snap]);
}
