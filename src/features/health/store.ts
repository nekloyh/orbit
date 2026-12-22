/**
 * Kho dữ liệu của tracker Sức khỏe (D-120) và các hook đọc kho.
 *
 * Giao diện chỉ đọc ghi qua `healthStore` (giao diện ở ./storeApi.ts). Từ v0.17.5 (M-32) dữ liệu ở IndexedDB (./dexieStore.ts);
 * lần mở đầu chép một lần dữ liệu cũ từ localStorage (src/db/healthLegacy.ts) rồi mới đọc. `healthStore` là mặt tiền: chưa đọc
 * xong thì bản chụp `ready: false` (useHealthSnapshot treo màn trong Suspense, không thoáng hiện "Chưa có lịch tập"); chép
 * hỏng thì báo `migration`, không đọc không ghi gì, dữ liệu cũ nằm nguyên ở localStorage và lần mở sau (hay lệnh ghi sau) thử
 * chép lại. Từ v0.18.0 (M-32, D-134) không còn kho localStorage dự phòng; mã của nó chỉ còn trong test (fixtures/legacyStore.ts).
 * Luật của kho (một lịch đang dùng, một buổi đang tập, cân mỗi ngày một số) nằm ở src/domain/health/storeCore.ts.
 *
 * Không bao giờ ném lỗi vào lúc vẽ: kho không mở được, dữ liệu hỏng hay bộ nhớ đầy đều thành cờ `storageError`; chỉ lệnh ghi
 * mới trả Promise bị từ chối (để nút Lưu giữ nguyên màn và báo "Chưa lưu được", src/app/once.ts).
 */
import { liveQuery } from 'dexie';
import { use, useMemo, useSyncExternalStore } from 'react';
import * as core from '../../domain/health/storeCore';
import type { HistoryScope } from '../../domain/health/engine';
import { livePlans } from '../../domain/health/library';
import type { StoredPlan } from '../../domain/health/storeCore';
import type { BodyMetric, MachineSetup, Plan, Session } from '../../domain/health/types';
import { browserStorage, type StorageLike } from '../../db/healthKeys';
import { ensureHealthMigrated, healthMarkerState, migrationLostData } from '../../db/healthLegacy';
import { type OrbitDB, db } from '../../db/schema';
import { type DexieHealthStore, createDexieHealthStore } from './dexieStore';
import { HealthMovedError, HealthWriteError, copy, type HealthSnapshot, type HealthStorageError, type HealthStore } from './storeApi';

export type { HealthData, HealthExport, PrefsPatch, StoredPlan } from '../../domain/health/storeCore';
export type { HealthSnapshot, HealthStorageError, HealthStore } from './storeApi';
export type { StorageLike } from '../../db/healthKeys';
export { HEALTH_KEY_PREFIX, UI_KEYS } from '../../db/healthKeys';
export { HealthMovedError, HealthWriteError } from './storeApi';
export { HealthDataError } from '../../domain/health/storeCore';


/**
 * Mặt tiền `healthStore`: chuyển mọi lệnh tới kho thật khi đã mở xong. Trước đó bản chụp `ready: false`, đọc đồng bộ ra rỗng,
 * lệnh ghi chờ kho mở. `notice`: lời báo thêm vào bản chụp khi kho không lỗi gì (chép dữ liệu hỏng, đang dùng kho cũ).
 * Kho báo HealthMovedError (kho IndexedDB mà dấu chép chưa có) thì mở lại kho (`open` chép lại nếu cần) một lần cho mọi lệnh
 * đang chờ, dùng kho mới, chạy lại lệnh trên đó theo đúng thứ tự. Lệnh ghi không bao giờ rơi vào kho sai chỗ, cũng không bị bỏ
 * mà không báo. Kho mở ra có `watchMoved` (mở lúc chép hỏng) thì mặt tiền nghe nó: dấu chép xuất hiện (chép lại được lúc rảnh,
 * xóa sạch ở cửa sổ khác) là mở lại ngay, không đợi tới lệnh ghi sau, để lời báo `migration` không treo mãi (review rv3 N1).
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
        return { store: unavailableHealthStore(), notice: null };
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
    // Chép hỏng: kho IndexedDB chưa có dấu nên báo `unavailable`; lời báo `migration` nói đúng hơn (dữ liệu còn ở chỗ cũ). Kho
    // đọc được rồi (dấu đã có, kể cả khi chưa mở lại) thì thôi báo.
    if (!notice || (notice === 'migration' ? s.storageError !== 'unavailable' : s.storageError)) return s;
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
 * Kho rỗng báo `unavailable`, mọi lệnh ghi bị từ chối (HealthWriteError): dùng khi mở kho ném lỗi (không xảy ra), để không ghi
 * vào đâu cả mà màn hình vẫn vẽ được.
 */
export function unavailableHealthStore(): HealthStore {
  const snap: HealthSnapshot = { ready: true, data: core.EMPTY_HEALTH, storageError: 'unavailable' };
  const no = (): Promise<never> => Promise.reject(new HealthWriteError('unavailable'));
  return {
    subscribe: () => () => undefined,
    snapshot: () => snap,
    activePlan: () => null,
    plans: () => [],
    savePlan: no,
    activatePlan: no,
    deletePlan: no,
    sessions: () => [],
    currentSession: () => null,
    startSession: no,
    updateSession: no,
    updateCurrent: no,
    finishSession: no,
    discardSession: no,
    deleteSession: no,
    restoreSession: no,
    editSession: no,
    revertEdit: no,
    metrics: () => [],
    addMetric: no,
    deleteMetric: no,
    setups: () => [],
    saveSetup: no,
    savePrefs: no,
    exportAll: () => core.exportAll(core.EMPTY_HEALTH),
    importAll: no,
    clearAll: no,
  };
}

/**
 * Mở kho: chép dữ liệu cũ (`migrate`, một lần, src/db/healthLegacy.ts) rồi dùng kho IndexedDB. Chép hỏng (IndexedDB lỗi, đầy bộ
 * nhớ) thì không có gì bị ghi (giao dịch quay lui) và dữ liệu vẫn nằm nguyên ở localStorage. Khi đó vẫn mở kho IndexedDB: chưa
 * có dấu nên nó không đọc không ghi (báo `unavailable`, lệnh ghi ném HealthMovedError và mặt tiền mở lại, tức là thử chép lại),
 * kèm lời báo `migration` và `watchMoved` để dấu xuất hiện (chép lại được lúc rảnh) là mở lại ngay. Từ v0.18.0 không còn kho
 * localStorage dự phòng (D-134): dữ liệu tập không bao giờ được ghi vào chỗ sẽ bị xóa. Đọc dấu không được: kho IndexedDB, như
 * trên nhưng không lời báo riêng.
 * `lost()`: lần chép vừa rồi phải bỏ hay sửa một phần dữ liệu cũ (chuỗi gốc ở healthBroken): báo `corrupt` tới khi đóng app.
 */
export async function openHealthStore(
  database: OrbitDB,
  storage: StorageLike | null,
  migrate: () => Promise<unknown>,
  opts: { watch?: boolean; lost?: () => boolean } = {},
): Promise<OpenedHealthStore> {
  let failed = false;
  try {
    await migrate();
  } catch (e) {
    failed = (await healthMarkerState(database)) === 'absent';
    console.error(
      failed ? 'Orbit: chưa chuyển được dữ liệu Sức khỏe sang IndexedDB, dữ liệu cũ vẫn ở localStorage' : 'Orbit: chưa đọc được dấu chép dữ liệu Sức khỏe',
      e,
    );
  }
  const store = createDexieHealthStore(database, { storage, watch: opts.watch });
  await store.load();
  if (failed) {
    // Nghe dấu chép: có dấu là mặt tiền mở lại ngay (rv3 N1), không chỉ khi có lệnh ghi.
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
    return { store, notice: 'migration', watchMoved };
  }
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
