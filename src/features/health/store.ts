/**
 * Kho dữ liệu của tracker Sức khỏe (D-120) và các hook đọc kho.
 *
 * Giao diện chỉ đọc ghi qua `HealthStore`. Bản hiện tại (`localHealthStore`) lưu ở localStorage vì lược đồ Dexie và file sao
 * lưu chỉ được đổi trên máy chính (src/db/schema.ts, src/db/backup.ts). Máy chính thay bằng bản Dexie cùng giao diện: đọc đồng
 * bộ từ bản sao trong bộ nhớ, ghi trả Promise; chuyển dữ liệu cũ bằng `exportAll()` → `importAll()`.
 * Luật của kho (một lịch đang dùng, một buổi đang tập, cân mỗi ngày một số) nằm ở src/domain/health/storeCore.ts.
 *
 * localStorage: mỗi phần một khóa `orbit.health.<phần>`, giá trị là phong bì `{ v: 1, data }`. Buổi đang tập có khóa riêng
 * (`orbit.health.current`), nên lần ghi mỗi khi tích một hiệp chỉ ghi lại vài kB, không ghi lại cả lịch (có thể có hình SVG).
 * Không bao giờ ném lỗi vào lúc vẽ: kho không mở được, dữ liệu hỏng hay bộ nhớ đầy đều thành cờ `storageError`; chỉ lệnh ghi
 * mới trả Promise bị từ chối (để nút Lưu giữ nguyên màn và báo "Chưa lưu được", src/app/once.ts).
 */
import { useMemo, useSyncExternalStore } from 'react';
import { newId } from '../../domain/text';
import * as core from '../../domain/health/storeCore';
import type { HistoryScope } from '../../domain/health/engine';
import type { HealthData, HealthExport, StoredPlan } from '../../domain/health/storeCore';
import type { BodyMetric, MachineSetup, NextSession, Plan, Readiness, Session } from '../../domain/health/types';

export type { HealthData, HealthExport, StoredPlan } from '../../domain/health/storeCore';

export const HEALTH_KEY_PREFIX = 'orbit.health.';
const KEYS = {
  plans: 'orbit.health.plans',
  sessions: 'orbit.health.sessions',
  current: 'orbit.health.current',
  metrics: 'orbit.health.metrics',
  setups: 'orbit.health.setups',
} as const satisfies Record<keyof HealthData, string>;
/**
 * Cờ giao diện, ngoài kho Sức khỏe (không đặt dưới `orbit.health.` để kho không coi là dữ liệu, không vào file xuất):
 * "Tập sớm" (`ngày|số buổi`) và "Để sau" của thẻ đau (`ngày|vùng`) của màn Hôm nay; lần nghỉ đang chạy của màn Đang tập
 * (`{ sessionId, endsAt, total }`, session/useRestTimer.ts), để tải lại trang giữa giờ nghỉ không mất đồng hồ.
 * Xóa toàn bộ dữ liệu thì xóa cả ba.
 */
export const UI_KEYS = { early: 'orbit.healthEarly', painLater: 'orbit.healthPainLater', rest: 'orbit.healthRest' } as const;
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

/** `key` và `length` để tìm các bản gốc của khóa hỏng. */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/**
 * `unavailable`: trình duyệt chặn lưu trữ (chế độ riêng tư, quyền); `full`: lần ghi gần nhất không vừa bộ nhớ;
 * `corrupt`: lúc mở kho có phần đọc không được và đã bị bỏ qua (bản gốc giữ ở khóa `.hong`).
 */
export type HealthStorageError = 'unavailable' | 'full' | 'corrupt' | null;

export interface HealthSnapshot {
  /** Đã đọc xong kho. Bản localStorage đọc đồng bộ nên luôn true; bản Dexie sẽ có lúc false. */
  ready: boolean;
  data: HealthData;
  storageError: HealthStorageError;
}

/** Lệnh ghi không thành vì bộ nhớ (không phải vì dữ liệu sai: lỗi đó là `HealthDataError`). */
export class HealthWriteError extends Error {
  readonly reason: 'full' | 'unavailable';
  constructor(reason: 'full' | 'unavailable', cause?: unknown) {
    super(reason === 'full' ? 'Bộ nhớ của trình duyệt đã đầy' : 'Trình duyệt không cho lưu', { cause });
    this.reason = reason;
  }
}
export { HealthDataError } from '../../domain/health/storeCore';

export interface HealthStore {
  /** Cho useSyncExternalStore: báo mỗi khi dữ liệu hay cờ lỗi đổi. */
  subscribe(listener: () => void): () => void;
  /** Ảnh chụp hiện tại; cùng một đối tượng cho tới lần đổi sau. */
  snapshot(): HealthSnapshot;

  /** Lịch đang dùng (đúng một khi có lịch). */
  activePlan(): StoredPlan | null;
  /** Mọi lịch đã nhập, theo thứ tự nhập. */
  plans(): StoredPlan[];
  /** Lưu lịch vừa nhập (không sửa `plan`); `activate` hoặc chưa có lịch thì thành lịch đang dùng. Lịch cũ vẫn giữ. */
  savePlan(plan: Plan, opts: { activate: boolean }): Promise<StoredPlan>;
  activatePlan(id: string): Promise<void>;
  /** Xóa lịch cùng các buổi của nó. */
  deletePlan(id: string): Promise<void>;

  /** Mọi buổi của một lịch, kể cả buổi đang tập; lọc `status === 'xong'` khi đếm. */
  sessions(planId: string): Session[];
  /** Buổi đang tập dở (bất kể lịch nào), hoặc null. */
  currentSession(): Session | null;
  /**
   * Bắt đầu buổi `next` (kết quả của nextSession với cùng `readiness`, `today`). Nhật ký điền sẵn: mỗi hiệp lấy số lần của
   * hiệp đó lần trước, chưa có thì đáy khoảng lần; mức tạ theo đề bài; chưa hiệp nào xong. Đã có buổi đang tập của lịch này
   * thì trả lại buổi đó.
   */
  startSession(planId: string, next: NextSession, readiness: Readiness, today: string): Promise<Session>;
  /** Ghi lại buổi đang tập; gọi mỗi lần tích một hiệp (chỉ ghi khóa của buổi đang tập). */
  updateSession(session: Session): Promise<void>;
  /**
   * Sửa buổi đang tập bằng `fn` áp lên bản MỚI NHẤT trong kho lúc tới lượt ghi (không phải bản chụp lúc vẽ): các lệnh ghi
   * xếp hàng nối tiếp, nên hai cú chạm liền nhau không lệnh nào đè mất lệnh kia, kể cả khi kho ghi bất đồng bộ (Dexie, M-32).
   * Buổi `sessionId` không còn đang tập thì không ghi gì và trả null. Màn Đang tập sửa buổi qua lệnh này.
   */
  updateCurrent(sessionId: string, fn: (s: Session) => Session): Promise<Session | null>;
  finishSession(id: string, note?: string): Promise<Session>;
  discardSession(id: string): Promise<void>;
  /** Xóa một buổi đã xong (Nhật ký buổi → Xóa buổi này). Buổi đang tập thì dùng discardSession. */
  deleteSession(id: string): Promise<void>;
  /**
   * Hoàn tác deleteSession: đưa lại đúng buổi đã xóa (luật ở storeCore.restoreSession). Trả true khi buổi có trong kho sau lệnh
   * (vừa đưa lại, hay vốn còn đó); false khi không đưa lại được: lịch đã bị xóa, hay chỗ của buổi đã có một buổi khác.
   */
  restoreSession(session: Session): Promise<boolean>;

  /** Cân nặng, mới nhất trước. */
  metrics(): BodyMetric[];
  /** Ghi cân một ngày (20–300 kg); ngày đã có số thì thay số đó, giữ id. */
  addMetric(input: { date: string; kg: number }): Promise<BodyMetric>;
  deleteMetric(id: string): Promise<void>;
  setups(): MachineSetup[];
  /** Nhớ số chỉnh máy của một bài ({ ghế: '5' }); ô trống bị bỏ. */
  saveSetup(exercise: string, values: Record<string, string>): Promise<void>;

  /** Toàn bộ kho thành một đối tượng JSON (bản sao), kèm bản gốc các khóa hỏng còn giữ (`rawBroken`). */
  exportAll(): HealthExport;
  /** Thay toàn bộ kho bằng file của exportAll. File có mục hỏng thì từ chối cả file (HealthDataError), kho giữ nguyên. */
  importAll(json: unknown): Promise<void>;
  /** Xóa sạch (Cài đặt → Xóa toàn bộ dữ liệu). */
  clearAll(): Promise<void>;
}

function isQuota(e: unknown): boolean {
  if (!(e instanceof Error) && !(typeof DOMException !== 'undefined' && e instanceof DOMException)) return false;
  const x = e as { name?: string; code?: number };
  return x.name === 'QuotaExceededError' || x.name === 'NS_ERROR_DOM_QUOTA_REACHED' || x.code === 22 || x.code === 1014;
}

/** Bản sao sâu của thứ nơi gọi đưa vào: nơi gọi sửa tiếp đối tượng của nó cũng không đổi dữ liệu đang hiện. */
const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/**
 * Kho trên một Storage (localStorage thật, hoặc Storage giả trong test). `storage` null: trình duyệt chặn lưu trữ, kho rỗng,
 * mọi lệnh ghi bị từ chối. `listen`: nghe sự kiện `storage` để cửa sổ khác ghi thì cửa sổ này đọc lại.
 */
export function createLocalHealthStore(
  storage: StorageLike | null,
  opts: { now?: () => number; newId?: () => string; listen?: boolean } = {},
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
  /** Phần hỏng mà chưa giữ được bản gốc (bộ nhớ đầy): không tự ghi đè, cờ `corrupt` còn tới khi chính phần đó được ghi. */
  let stuck = new Set<Part>();

  function load(): HealthSnapshot {
    dirty = new Set();
    stuck = new Set();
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
        else stuck.add(part);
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
  function enqueue<T>(task: () => T): Promise<T> {
    const run = queue.then(task);
    queue = run.catch(() => undefined);
    return run;
  }

  /** Ghi các phần đã đổi rồi mới cho giao diện thấy: thứ đang hiện luôn là thứ đã lưu. Hỏng giữa chừng thì ghi lại bản cũ. */
  function commit(next: HealthData, parts: readonly Part[], resetFlags = false): void {
    // Lệnh ghi trong hàng đợi có thể chạy sau khi kho bị xóa hay cửa sổ khác ghi: `next` luôn dựng từ `snap` lúc tới lượt.
    if (!storage) {
      throw new HealthWriteError('unavailable');
    }
    const written: Part[] = [];
    try {
      for (const p of PARTS) {
        // Phần đã hỏng lúc mở kho thì ghi lại luôn bằng dữ liệu sạch, để lần mở sau không còn hỏng.
        if (!parts.includes(p) && !dirty.has(p)) continue;
        if (next[p] === snap.data[p] && !resetFlags && !dirty.has(p)) continue;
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
    for (const p of written) stuck.delete(p);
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
        commit(r.data, ['plans', 'current']);
        return r.stored;
      });
    },
    activatePlan: (id) => enqueue(() => commit(core.activatePlan(d(), id), ['plans', 'current'])),
    deletePlan: (id) => enqueue(() => commit(core.deletePlan(d(), id), ['plans', 'sessions', 'current'])),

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

/** localStorage nếu trình duyệt cho đọc; null nếu chặn (Safari riêng tư đời cũ, tắt cookie) hoặc không có cửa sổ (test). */
function browserStorage(): StorageLike | null {
  try {
    const s = window.localStorage;
    s.getItem(KEYS.plans);
    return s;
  } catch {
    return null;
  }
}

/** Kho dùng trong app cho tới khi máy chính có bản Dexie. */
export const localHealthStore: HealthStore = createLocalHealthStore(browserStorage(), { listen: true });
/** Kho mà giao diện dùng: gọi lệnh ghi qua đây (`healthStore.addMetric(…)`). */
export const healthStore: HealthStore = localHealthStore;

/** Đọc và kiểm một file xuất của Sức khỏe mà không ghi gì (trang Sao lưu hỏi lại kèm số đếm trước khi nhập). */
export { importAll as readHealthExport, healthCounts } from '../../domain/health/storeCore';

export function useHealthSnapshot(store: HealthStore = healthStore): HealthSnapshot {
  return useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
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
    return {
      ready: snap.ready,
      plan,
      plans: snap.data.plans,
      history: [...snap.data.sessions].sort((a, b) => a.startedAt - b.startedAt),
      current,
      scope: plan ? { planId: plan.id, plans: snap.data.plans } : {},
      sessions: plan ? core.sessionsOf(snap.data, plan.id) : [],
      activeSession: plan && current?.planId === plan.id ? current : null,
      metrics: core.sortedMetrics(snap.data),
      setups: snap.data.setups,
      storageError: snap.storageError,
    };
  }, [snap]);
}
