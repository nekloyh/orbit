/**
 * Chép dữ liệu Sức khỏe cũ từ localStorage sang IndexedDB (M-32, v0.17.5), một lần cho mỗi máy. Tải sau (không nằm trong gói
 * chính): kho Sức khỏe gọi khi mở, file sao lưu gọi trước khi xuất hay khôi phục, App gọi lúc rảnh sau khi mở kho.
 *
 * Luật an toàn (dữ liệu tập thật của chủ dự án nằm ở localStorage của app đã cài trên iPhone):
 * - Việc chép không bao giờ ghi hay xóa localStorage. Khóa cũ chỉ bị xóa ở cleanupLegacyHealth (từ v0.18.0, D-134), khi dấu là
 *   `done` VÀ chính máy này đã xuất một file sao lưu có dữ liệu đã chép (`backedUpAt`, noteHealthBackup). Không dùng
 *   `settings.lastBackupAt`: khôi phục file cũng nâng nó lên, kể cả file của máy khác.
 * - Một giao dịch duy nhất cho bảy bảng: kiểm lại dấu (hai cửa sổ cùng chép thì cửa sổ sau thấy dấu và thôi), bảng đã có dữ
 *   liệu thì không chép (dấu `skipped`), chép, đọc lại ngay trong giao dịch và so số dòng cùng JSON từng dòng với bản đọc từ
 *   localStorage; lệch một chỗ là ném lỗi, giao dịch quay lui, không có gì được ghi, kể cả dấu. Dấu ghi sau cùng.
 * - Hỏng (IndexedDB lỗi, đầy bộ nhớ) thì Promise bị từ chối. Kho Sức khỏe khi đó không đọc không ghi gì (báo `migration`);
 *   lần gọi sau thử chép lại.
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

/** Khóa của một mục healthBroken lấy từ năm phần dữ liệu (cả phần, hay một mục `#<vị trí>`), không phải bản `.hong` hay khóa lạ. */
const DATA_PART = /^orbit\.health\.(plans|sessions|current|metrics|setups)(#\d+)?(~\d+)?$/;

/** Số phần dữ liệu cũ bị bỏ hay bị sửa lúc chép (không tính các bản `.hong` có từ trước: chúng đã được báo ở bản cũ). */
export function lostOnCopy(broken: readonly RawBroken[]): number {
  return broken.filter((b) => DATA_PART.test(b.key)).length;
}

/**
 * Chép một lần (không ghi nhớ; app gọi qua ensureHealthMigrated). Trả dấu đã có hay vừa ghi; null khi không đọc được
 * localStorage (không chép, không ghi dấu). Ném khi IndexedDB hỏng: không có gì được ghi.
 * `onCopied(lost)`: gọi đúng một lần, sau khi giao dịch chép đã xong, chỉ khi chính lần gọi này chép (dấu `done`); `lost` là
 * số phần dữ liệu cũ bị bỏ hay bị sửa (lostOnCopy), để kho Sức khỏe báo cho người dùng.
 */
export async function migrateHealth(
  database: OrbitDB,
  storage: StorageLike | null,
  opts: { now?: () => number; appVersion?: string; onCopied?: (lost: number) => void } = {},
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

  /** Lần thử (giao dịch) gần nhất đã chép: số phần bị bỏ hay bị sửa; null khi không chép. */
  let copied: number | null = null;
  const marker = await withReopen(database, () =>
    database.transaction('rw', [...tables, database.healthMeta], async (): Promise<MigrationMarker> => {
      copied = null;
      // Cửa sổ khác vừa chép xong (hai cửa sổ cùng mở): thôi.
      const again = await database.healthMeta.get('migration');
      if (again?.key === 'migration') return again;
      const at = now();
      // Dấu và một `rev` đầu tiên ghi cùng lúc: kho nào mở sau đó đều có `rev` để so (xóa sạch ở cửa sổ khác đổi được nó).
      const mark = async (m: MigrationMarker): Promise<MigrationMarker> => {
        await database.healthMeta.put(m);
        await database.healthMeta.put({ key: 'rev', by: 'migration', at });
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
      copied = lostOnCopy(legacy.broken);
      return mark({ key: 'migration', state: 'done', at, appVersion, counts: tally, broken: legacy.broken.length });
    }),
  );
  if (copied !== null) opts.onCopied?.(copied);
  return marker;
}

/**
 * Khóa trong một trang: hai lần chép không chạy chồng nhau, và việc dọn khóa cũ không chen vào giữa lúc chép đọc localStorage
 * và lúc ghi dấu. (Đến v0.17.x khóa này còn giữ các lệnh ghi của kho localStorage dự phòng; bản của kho đó trong test vẫn dùng nó.)
 */
let lock: Promise<unknown> = Promise.resolve();
export function withHealthLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = lock.then(fn);
  lock = run.catch(() => undefined);
  return run;
}

/**
 * Trạng thái dấu chép: `absent` (chắc chắn chưa có: chép hỏng thật, kho báo `migration`), `present`, hay `unknown` (đọc không
 * được).
 */
export async function healthMarkerState(database: OrbitDB): Promise<'absent' | 'present' | 'unknown'> {
  try {
    return (await withReopen(database, () => database.healthMeta.get('migration'))) ? 'present' : 'absent';
  } catch {
    return 'unknown';
  }
}

/** Lần chép trong lần mở app này đã bỏ hay sửa một phần dữ liệu cũ (lostOnCopy > 0): kho Sức khỏe báo cho người dùng. */
let lostThisOpen = false;
export function migrationLostData(): boolean {
  return lostThisOpen;
}

/**
 * Nhớ kết quả của `run` (một lần chép) theo luật của ensureHealthMigrated; tách riêng để test. Đang chạy thì gọi lại trả đúng
 * Promise đó; xong mà có dấu thì nhớ cho cả lần mở app; bị từ chối (IndexedDB lỗi thoáng qua) hay trả null (chưa đọc được
 * localStorage) thì lần gọi sau chạy lại, ngay trong lần mở app này (review F1).
 */
export function rememberMigration(run: () => Promise<MigrationMarker | null>): () => Promise<MigrationMarker | null> {
  let running: Promise<MigrationMarker | null> | null = null;
  return () => {
    if (running) return running;
    const p = withHealthLock(run);
    running = p;
    const forget = () => {
      if (running === p) running = null;
    };
    // Bắt luôn lỗi ở đây (nơi gọi vẫn nhận Promise bị từ chối): trình duyệt không báo "bị từ chối mà không ai bắt".
    p.then((m) => {
      if (m === null) forget();
    }, forget);
    return p;
  };
}

/**
 * Chép dữ liệu cũ nếu chưa chép, qua khóa trong trang (rememberMigration). Nơi gọi bắt lỗi: bị từ chối nghĩa là IndexedDB chưa
 * có dữ liệu Sức khỏe chép từ localStorage.
 */
export const ensureHealthMigrated = rememberMigration(() =>
  migrateHealth(db, browserStorage(), { onCopied: (lost) => (lostThisOpen = lost > 0) }),
);

/**
 * Ghi nhận một file sao lưu vừa xuất xong (trang Sao lưu, sau khi gửi hay tải file). `exportedAt` là giờ của bản chụp trong
 * file. Chỉ ghi `backedUpAt` khi dấu là `done` và đã có trước bản chụp (`at <= exportedAt`): file đó chắc chắn mang dữ liệu đã
 * chép. Chép xong ngay trong lúc chuẩn bị file thì dấu mới hơn bản chụp: không ghi, lần sao lưu sau sẽ ghi. Ghi rồi thì giữ lần
 * đầu. Trả dấu sau khi ghi (null: chưa có dấu).
 */
export async function noteHealthBackup(database: OrbitDB, exportedAt: number): Promise<MigrationMarker | null> {
  return withReopen(database, () =>
    database.transaction('rw', database.healthMeta, async () => {
      const m = await database.healthMeta.get('migration');
      if (m?.key !== 'migration') return null;
      if (m.state !== 'done' || m.at > exportedAt || m.backedUpAt !== undefined) return m;
      const next: MigrationMarker = { ...m, backedUpAt: exportedAt };
      await database.healthMeta.put(next);
      return next;
    }),
  );
}

/**
 * Xóa các khóa `orbit.health.*` cũ (dữ liệu v0.17.0 – v0.17.4, bản `.hong`, khóa lạ) khi đủ hai điều kiện (M-32, D-134): dấu
 * chép là `done` (mọi thứ đã vào IndexedDB, chuỗi hỏng vào healthBroken) và máy này đã xuất một file sao lưu sau lúc chép
 * (`backedUpAt`). Dấu `skipped` (IndexedDB đã có dữ liệu từ file khôi phục, dữ liệu cũ KHÔNG được chép) và `none` thì không
 * xóa gì. Năm cờ giao diện (UI_KEYS) không nằm dưới tiền tố nên giữ nguyên. Không ném: localStorage bị chặn thì thôi, lần sau
 * thử lại. Trả số khóa đã xóa.
 */
export async function cleanupLegacyHealth(
  database: OrbitDB,
  storage: StorageLike | null,
  now: () => number = Date.now,
): Promise<number> {
  if (!storage) return 0;
  return withHealthLock(async () => {
    try {
      const m = await withReopen(database, () => database.healthMeta.get('migration'));
      if (m?.key !== 'migration' || m.state !== 'done' || m.backedUpAt === undefined) return 0;
      const keys: string[] = [];
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (k !== null && k.startsWith(HEALTH_KEY_PREFIX)) keys.push(k);
      }
      for (const k of keys) storage.removeItem(k);
      if (m.cleanedAt === undefined) {
        await database.transaction('rw', database.healthMeta, async () => {
          const cur = await database.healthMeta.get('migration');
          if (cur?.key === 'migration' && cur.state === 'done' && cur.cleanedAt === undefined) {
            await database.healthMeta.put({ ...cur, cleanedAt: now() });
          }
        });
      }
      return keys.length;
    } catch (e) {
      console.warn('Orbit: chưa xóa được dữ liệu Sức khỏe cũ ở localStorage', e);
      return 0;
    }
  });
}

/** Dọn khóa cũ trên máy thật (localStorage của trình duyệt); app gọi lúc rảnh, sau khi chép. */
export const cleanupHealthKeys = (): Promise<number> => cleanupLegacyHealth(db, browserStorage());

/** Trang Sao lưu gọi sau khi gửi hay tải xong file có bản chụp lúc `exportedAt`: ghi nhận rồi dọn khóa cũ nếu đủ điều kiện. */
export async function afterBackupExported(exportedAt: number): Promise<void> {
  await noteHealthBackup(db, exportedAt);
  await cleanupHealthKeys();
}
