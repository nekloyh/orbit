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
type Part = keyof typeof KEYS;
const PARTS = Object.keys(KEYS) as Part[];
/** Bản gốc của một khóa đọc không được, giữ lại một lần trước khi bị ghi đè (để còn cứu bằng tay). */
const BROKEN_SUFFIX = '.hong';

const READERS: { [P in Part]: (x: unknown) => core.Read<HealthData[P]> } = {
  plans: core.readPlans,
  sessions: core.readSessions,
  current: core.readCurrent,
  metrics: core.readMetrics,
  setups: core.readSetups,
};

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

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
  finishSession(id: string, note?: string): Promise<Session>;
  discardSession(id: string): Promise<void>;
  /** Xóa một buổi đã xong (Nhật ký buổi → Xóa buổi này). Buổi đang tập thì dùng discardSession. */
  deleteSession(id: string): Promise<void>;

  /** Cân nặng, mới nhất trước. */
  metrics(): BodyMetric[];
  /** Ghi cân một ngày (20–300 kg); ngày đã có số thì thay số đó, giữ id. */
  addMetric(input: { date: string; kg: number }): Promise<BodyMetric>;
  deleteMetric(id: string): Promise<void>;
  setups(): MachineSetup[];
  /** Nhớ số chỉnh máy của một bài ({ ghế: '5' }); ô trống bị bỏ. */
  saveSetup(exercise: string, values: Record<string, string>): Promise<void>;

  /** Toàn bộ kho thành một đối tượng JSON (bản sao). */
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

  function load(): HealthSnapshot {
    if (!storage) return { ready: true, data: core.EMPTY_HEALTH, storageError: 'unavailable' };
    let corrupt = false;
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
        corrupt = true;
        try {
          if (raw !== null && storage.getItem(KEYS[part] + BROKEN_SUFFIX) === null) storage.setItem(KEYS[part] + BROKEN_SUFFIX, raw);
        } catch {
          /* không giữ được bản gốc thì thôi; phần đọc được vẫn dùng */
        }
      }
    }
    return { ready: true, data: data as unknown as HealthData, storageError: corrupt ? 'corrupt' : null };
  }

  let snap = load();

  /** Ghi các phần đã đổi rồi mới cho giao diện thấy: thứ đang hiện luôn là thứ đã lưu. Hỏng giữa chừng thì ghi lại bản cũ. */
  function commit(next: HealthData, parts: readonly Part[], resetFlags = false): void {
    if (!storage) {
      throw new HealthWriteError('unavailable');
    }
    const written: Part[] = [];
    try {
      for (const p of parts) {
        if (next[p] === snap.data[p] && !resetFlags) continue;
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
    snap = { ready: true, data: next, storageError: !resetFlags && snap.storageError === 'corrupt' ? 'corrupt' : null };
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
    async savePlan(plan, o) {
      const r = core.savePlan(d(), copy(plan), o, makeId(), now());
      commit(r.data, ['plans', 'current']);
      return r.stored;
    },
    async activatePlan(id) {
      commit(core.activatePlan(d(), id), ['plans', 'current']);
    },
    async deletePlan(id) {
      commit(core.deletePlan(d(), id), ['plans', 'sessions', 'current']);
    },

    sessions: (planId) => core.sessionsOf(d(), planId),
    currentSession: () => d().current,
    async startSession(planId, next, readiness, today) {
      const r = core.startSession(d(), { planId, next, readiness, today }, makeId(), now());
      commit(r.data, ['current']);
      return r.session;
    },
    async updateSession(session) {
      commit(core.updateSession(d(), copy(session)), ['current']);
    },
    async finishSession(id, note) {
      const r = core.finishSession(d(), id, note, now());
      // Buổi xong ghi trước, rồi mới xóa buổi đang tập: hỏng giữa chừng thì buổi vẫn còn ở một trong hai chỗ.
      commit(r.data, ['sessions', 'current']);
      return r.session;
    },
    async discardSession(id) {
      commit(core.discardSession(d(), id), ['current']);
    },
    async deleteSession(id) {
      commit(core.deleteSession(d(), id), ['sessions']);
    },

    metrics: () => core.sortedMetrics(d()),
    async addMetric(input) {
      const r = core.addMetric(d(), input, makeId());
      commit(r.data, ['metrics']);
      return r.metric;
    },
    async deleteMetric(id) {
      commit(core.deleteMetric(d(), id), ['metrics']);
    },
    setups: () => d().setups,
    async saveSetup(exercise, values) {
      commit(core.saveSetup(d(), exercise, values), ['setups']);
    },

    exportAll: () => core.exportAll(d()),
    async importAll(json) {
      commit(core.importAll(json), PARTS, true);
    },
    async clearAll() {
      if (storage) {
        try {
          for (const p of PARTS) {
            storage.removeItem(KEYS[p]);
            storage.removeItem(KEYS[p] + BROKEN_SUFFIX);
          }
        } catch (e) {
          throw new HealthWriteError('unavailable', e);
        }
      }
      snap = { ready: true, data: core.EMPTY_HEALTH, storageError: storage ? null : 'unavailable' };
      notify();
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

export function useHealthSnapshot(store: HealthStore = healthStore): HealthSnapshot {
  return useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
}

/** Thứ màn hình cần của lịch đang dùng. Mọi mảng là bản chỉ đọc của kho: không sửa trực tiếp, ghi qua `healthStore`. */
export interface HealthState {
  ready: boolean;
  /** Lịch đang dùng (`plan.plan` là Plan), hoặc null khi chưa nhập lịch nào. */
  plan: StoredPlan | null;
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
      sessions: plan ? core.sessionsOf(snap.data, plan.id) : [],
      activeSession: plan && current?.planId === plan.id ? current : null,
      metrics: core.sortedMetrics(snap.data),
      setups: snap.data.setups,
      storageError: snap.storageError,
    };
  }, [snap]);
}
