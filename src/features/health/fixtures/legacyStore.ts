/**
 * CHỈ DÙNG TRONG TEST. Kho Sức khỏe trên localStorage của v0.17.0 – v0.17.4, giữ nguyên mã đã chạy ở các bản đó, để test viết
 * ra đúng các khóa `orbit.health.*` mà máy thật còn giữ (phong bì `{ v: 1, data }`, bản gốc hỏng `.hong.<ms>`), rồi kiểm bước
 * chép sang IndexedDB (src/db/healthLegacy.ts). Từ v0.18.0 (M-32, D-134) app không còn dùng kho này làm đường lui; không nhập
 * file này từ mã của app.
 */
import { newId } from '../../../domain/text';
import * as core from '../../../domain/health/storeCore';
import type { HealthData } from '../../../domain/health/storeCore';
import { HEALTH_KEY_PREFIX, UI_KEYS, type StorageLike } from '../../../db/healthKeys';
import { withHealthLock } from '../../../db/healthLegacy';
import { HealthWriteError, copy, isQuota, type HealthSnapshot, type HealthStore } from '../storeApi';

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
