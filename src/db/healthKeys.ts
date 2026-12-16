/**
 * Các khóa localStorage của tracker Sức khỏe và dấu chuyển dữ liệu (M-32). File nhỏ, không nhập gì của tính năng Sức khỏe,
 * vì "Xóa toàn bộ dữ liệu" (repo.ts, gói chính) cũng cần nó.
 *
 * v0.17.0 – v0.17.4 lưu Sức khỏe ở localStorage, mỗi phần một khóa `orbit.health.<phần>` (bản gốc phần hỏng ở `.hong`); từ
 * v0.17.5 dữ liệu ở IndexedDB, chép sang một lần (src/db/healthLegacy.ts). Bản này không xóa khóa cũ (để còn đường lui); chỉ
 * "Xóa toàn bộ dữ liệu" mới xóa, như trước.
 */
import type { HealthMeta } from '../domain/health/types';
import type { OrbitDB } from './schema';

export type HealthRev = Extract<HealthMeta, { key: 'rev' }>;

export const HEALTH_KEY_PREFIX = 'orbit.health.';
/**
 * Cờ giao diện, ngoài kho Sức khỏe (không đặt dưới `orbit.health.` để kho không coi là dữ liệu, không vào file xuất):
 * "Tập sớm" (`ngày|số buổi`) và "Để sau" của thẻ đau (`ngày|vùng`) của màn Hôm nay; lần nghỉ đang chạy của màn Đang tập
 * (`{ sessionId, endsAt, total }`, session/useRestTimer.ts), để tải lại trang giữa giờ nghỉ không mất đồng hồ; tượng cơ thể ở
 * Tiến bộ đã xoay vòng lần đầu và đã lên màu tới buổi nào (giờ xong buổi, D-130; không có là chưa xoay lần nào); "Hết vòng chu
 * kỳ" đã xem cho lịch nào (mã lịch, D-131: mỗi chu kỳ hiện một lần).
 * Xóa toàn bộ dữ liệu thì xóa cả năm.
 */
export const UI_KEYS = {
  early: 'orbit.healthEarly',
  painLater: 'orbit.healthPainLater',
  rest: 'orbit.healthRest',
  figure: 'orbit.healthFigure',
  cycleEnd: 'orbit.healthCycleEnd',
} as const;

/** `key` và `length` để tìm mọi khóa dưới tiền tố. */
export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem' | 'key' | 'length'>;

/** localStorage nếu trình duyệt cho đọc; null nếu chặn (Safari riêng tư đời cũ, tắt cookie) hoặc không có cửa sổ (test). */
export function browserStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined') return null;
    const s = window.localStorage;
    s.getItem(HEALTH_KEY_PREFIX);
    return s;
  } catch {
    return null;
  }
}

/** Mọi khóa của Sức khỏe đang có: dưới `orbit.health.` (dữ liệu, bản gốc phần hỏng, khóa lạ) và năm cờ giao diện. */
export function healthKeysOf(storage: StorageLike): string[] {
  const out: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const k = storage.key(i);
    if (k !== null && (k.startsWith(HEALTH_KEY_PREFIX) || (Object.values(UI_KEYS) as string[]).includes(k))) out.push(k);
  }
  return out;
}

/**
 * Xóa mọi khóa của Sức khỏe (Xóa toàn bộ dữ liệu). Không ném: dấu chuyển dữ liệu (keepMigrationMarker) đã chặn việc chép lại,
 * nên khóa nào không xóa được cũng không quay về thành dữ liệu.
 */
export function removeHealthKeys(storage: StorageLike | null): void {
  if (!storage) return;
  try {
    for (const k of healthKeysOf(storage)) storage.removeItem(k);
  } catch {
    /* bị chặn: dữ liệu cũ không chép lại được vì đã có dấu */
  }
}

/**
 * Phần healthMeta của "xóa sạch": giữ dấu `migration`, thay mọi dòng khác bằng một `rev` MỚI (`by: 'wipe'`, `at` không trùng):
 * kho Sức khỏe đang mở ở cửa sổ khác thấy `rev` đổi mà đọc lại, và lệnh ghi đang chờ của nó thấy dữ liệu đã đổi nên không ghi
 * đè (xóa hẳn `rev` thì kho chưa từng thấy `rev` nào không phân biệt được). Chưa có dấu (chưa chép xong, hay đang dùng bản
 * localStorage dự phòng) thì ghi dấu `none`: sau khi xóa, dữ liệu cũ ở localStorage không bao giờ được chép lại, kể cả khi xóa
 * khóa cũ hỏng, và kho dự phòng thôi ghi vào localStorage. Gọi bên trong giao dịch rw có healthMeta; trả `rev` vừa ghi.
 */
let lastWipeAt = 0;
export async function keepMigrationMarker(database: OrbitDB, now: number): Promise<HealthRev> {
  await database.healthMeta.filter((m) => m.key !== 'migration').delete();
  if (!(await database.healthMeta.get('migration'))) await database.healthMeta.put({ key: 'migration', state: 'none', at: now });
  lastWipeAt = Math.max(now, lastWipeAt + 1);
  const rev: HealthRev = { key: 'rev', by: 'wipe', at: lastWipeAt };
  await database.healthMeta.put(rev);
  return rev;
}
