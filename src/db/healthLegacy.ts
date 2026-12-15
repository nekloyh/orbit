/**
 * Chép dữ liệu Sức khỏe cũ từ localStorage sang IndexedDB (M-32, v0.17.5), một lần cho mỗi máy. Tải sau (không nằm trong gói
 * chính): kho Sức khỏe gọi khi mở, file sao lưu gọi trước khi xuất hay khôi phục, App gọi lúc rảnh sau khi mở kho.
 *
 * Luật an toàn (dữ liệu tập thật của chủ dự án nằm ở localStorage của app đã cài trên iPhone):
 * - Không bao giờ ghi hay xóa localStorage. Khóa cũ ở nguyên; một bản sau mới xóa, khi đã chép xong VÀ đã có bản sao lưu sau
 *   lúc chép (`settings.lastBackupAt > migration.at`).
 * - Một giao dịch duy nhất cho bảy bảng: kiểm lại dấu (hai cửa sổ cùng chép thì cửa sổ sau thấy dấu và thôi), bảng đã có dữ
 *   liệu thì không chép (dấu `skipped`), chép, đọc lại ngay trong giao dịch và so số dòng cùng JSON từng dòng với bản đọc từ
 *   localStorage; lệch một chỗ là ném lỗi, giao dịch quay lui, không có gì được ghi, kể cả dấu. Dấu ghi sau cùng.
 * - Hỏng (IndexedDB lỗi, đầy bộ nhớ) thì Promise bị từ chối: kho Sức khỏe dùng tiếp localStorage và báo, lần mở sau thử lại.
 * - Phần nào không vào bảng nguyên vẹn (hỏng, trùng mã, bị bộ đọc sửa, bản `.hong`) thì chuỗi gốc vào healthBroken.
 * Phần đọc thuần (không ném, không đụng gì) là `readLegacy` của src/domain/health/storeCore.ts.
 */
import { APP_VERSION } from '../app/env';
import type { HealthMeta, RawBroken } from '../domain/health/types';
import { HEALTH_KEY_PREFIX, browserStorage, type StorageLike } from './healthKeys';
import { type OrbitDB, db } from './schema';

export type MigrationMarker = Extract<HealthMeta, { key: 'migration' }>;

/** Bảng nhận dữ liệu cũ và khóa chính của mỗi bảng. */
const TARGETS = [
  ['healthPlans', 'id'],
  ['workouts', 'id'],
  ['healthCurrent', 'id'],
  ['bodyMetrics', 'id'],
  ['exercisePrefs', 'exercise'],
  ['healthBroken', 'key'],
] as const;
type Target = (typeof TARGETS)[number][0];

/** Lỗi do mất kết nối với IndexedDB (iOS cắt khi app nằm nền): mở lại kho rồi thử lại một lần được. */
function connectionLost(e: unknown): boolean {
  const seen = new Set<unknown>();
  const hit = (x: unknown): boolean => {
    if (typeof x !== 'object' || x === null || seen.has(x)) return false;
    seen.add(x);
    const err = x as { name?: unknown; inner?: unknown; failures?: unknown };
    if (err.name === 'UnknownError' || err.name === 'DatabaseClosedError' || err.name === 'InvalidStateError') return true;
    return hit(err.inner) || (Array.isArray(err.failures) && err.failures.some(hit));
  };
  return hit(e);
}

async function withReopen<T>(database: OrbitDB, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    // Kho đóng vì cửa sổ khác mở bản mới hơn: không mở lại (mã cũ không được ghi vào lược đồ mới).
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

/**
 * Chuỗi gốc của mọi khóa dưới `orbit.health.` (năm phần, bản `.hong`, khóa lạ). null: trình duyệt không cho đọc localStorage,
 * nên không biết có dữ liệu cũ hay không (khi đó không ghi dấu, lần mở sau đọc lại).
 */
function readEntries(storage: StorageLike | null): { key: string; raw: string | null }[] | null {
  if (!storage) return null;
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i);
      if (k !== null && k.startsWith(HEALTH_KEY_PREFIX)) keys.push(k);
    }
    return keys.map((key) => ({ key, raw: storage.getItem(key) }));
  } catch {
    return null;
  }
}

/**
 * Chép một lần (không ghi nhớ; app gọi qua ensureHealthMigrated). Trả dấu đã có hay vừa ghi; null khi không đọc được
 * localStorage (không chép, không ghi dấu). Ném khi IndexedDB hỏng: không có gì được ghi.
 */
export async function migrateHealth(
  database: OrbitDB,
  storage: StorageLike | null,
  opts: { now?: () => number; appVersion?: string } = {},
): Promise<MigrationMarker | null> {
  const now = opts.now ?? Date.now;
  const appVersion = opts.appVersion ?? APP_VERSION;
  const existing = await withReopen(database, () => database.healthMeta.get('migration'));
  if (existing?.key === 'migration') return existing;
  const entries = readEntries(storage);
  if (!entries) return null;
  // Bộ đọc của storeCore kéo theo bộ lọc hình và luật: chỉ tải khi thật sự phải chép (máy đã có dấu thì không bao giờ tải).
  const { readLegacy, stableJson } = await import('../domain/health/storeCore');
  const legacy = readLegacy(entries);
  const rows: Record<Target, object[]> = {
    healthPlans: legacy.data.plans,
    workouts: legacy.data.sessions,
    healthCurrent: legacy.data.current ? [legacy.data.current] : [],
    bodyMetrics: legacy.data.metrics,
    exercisePrefs: legacy.data.setups,
    healthBroken: legacy.broken satisfies RawBroken[],
  };
  const tables = TARGETS.map(([name]) => database.table(name));

  return withReopen(database, () =>
    database.transaction('rw', [...tables, database.healthMeta], async (): Promise<MigrationMarker> => {
      // Cửa sổ khác vừa chép xong (hai cửa sổ cùng mở): thôi.
      const again = await database.healthMeta.get('migration');
      if (again?.key === 'migration') return again;
      const at = now();
      const mark = async (m: MigrationMarker): Promise<MigrationMarker> => {
        await database.healthMeta.put(m);
        return m;
      };
      // Bảng đã có dữ liệu (khôi phục sao lưu bản 4 trước khi chép được): không trộn, không đè. Khóa cũ vẫn ở nguyên.
      const counts = await Promise.all(tables.map((t) => t.count()));
      if (counts.some((n) => n > 0)) return mark({ key: 'migration', state: 'skipped', at, appVersion });
      if (legacy.state === 'none') return mark({ key: 'migration', state: 'none', at, appVersion });

      for (const [name] of TARGETS) if (rows[name].length > 0) await database.table(name).bulkAdd(rows[name]);
      // Đọc lại trong cùng giao dịch và so với bản đọc từ localStorage: số dòng, rồi JSON từng dòng theo khóa chính.
      for (const [name, key] of TARGETS) {
        const back = (await database.table(name).toArray()) as Record<string, unknown>[];
        const want = new Map(rows[name].map((r) => [String((r as Record<string, unknown>)[key]), stableJson(r)]));
        const same = back.length === rows[name].length && want.size === back.length && back.every((r) => want.get(String(r[key])) === stableJson(r));
        if (!same) throw new Error(`Bản chép sang IndexedDB không khớp dữ liệu cũ (bảng ${name})`);
      }
      const tally = Object.fromEntries(TARGETS.map(([name]) => [name, rows[name].length]));
      return mark({ key: 'migration', state: 'done', at, appVersion, counts: tally, broken: legacy.broken.length });
    }),
  );
}

let running: Promise<MigrationMarker | null> | null = null;

/**
 * Chép dữ liệu cũ nếu chưa chép: chạy nhiều nhất một lần mỗi lần mở app (gọi lại thì trả cùng kết quả, kể cả khi hỏng: kho
 * đã chọn dùng localStorage cho lần mở này thì không được chép giữa chừng, dữ liệu ghi sau lúc chép sẽ không vào IndexedDB).
 * Nơi gọi bắt lỗi: bị từ chối nghĩa là IndexedDB chưa có dữ liệu Sức khỏe, dữ liệu thật vẫn ở localStorage.
 */
export function ensureHealthMigrated(): Promise<MigrationMarker | null> {
  if (!running) {
    running = migrateHealth(db, browserStorage());
    // Lỗi đã được nơi gọi xử lý; dòng này chỉ để trình duyệt không báo "Promise bị từ chối mà không ai bắt".
    running.catch(() => undefined);
  }
  return running;
}
