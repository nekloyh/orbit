import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import type { StorageLike } from '../db/healthKeys';
import { ensureSeed, getSettings, wipeAllData } from '../db/repo';
import { db } from '../db/schema';
import {
  LEGACY_HEALTH_FLAG,
  SWITCH_NAME_MS,
  activeTrackerOf,
  chooseTracker,
  endTrackerName,
  leaveHealth,
  markTrackerSwitch,
  promoteLegacyHealthFlag,
  trackerNameLeft,
} from './tracker';

/** localStorage giả; `log` ghi lại thứ tự lần xóa cờ so với cài đặt lúc đó. */
class FakeStorage implements StorageLike {
  map = new Map<string, string>();
  log: string[] = [];
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.map.set(k, v);
  }
  removeItem(k: string) {
    this.log.push(`xóa ${k}`);
    this.map.delete(k);
  }
  get length() {
    return this.map.size;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
}

beforeEach(async () => {
  await wipeAllData(null);
  await ensureSeed();
});

describe('M-32: lựa chọn Sức khỏe chuyển từ cờ localStorage vào cài đặt', () => {
  it('cờ cũ còn thì là Sức khỏe, đè lên cài đặt; không có cờ thì theo cài đặt', () => {
    expect(activeTrackerOf({ activeTracker: 'habits' }, true)).toBe('health');
    expect(activeTrackerOf({ activeTracker: 'health' }, false)).toBe('health');
    expect(activeTrackerOf({ activeTracker: 'habits' }, false)).toBe('habits');
    expect(activeTrackerOf(undefined, false)).toBe('finance');
  });

  it('mở app: ghi cài đặt Sức khỏe rồi mới bỏ cờ; không có cờ thì không đổi gì', async () => {
    const storage = new FakeStorage();
    await promoteLegacyHealthFlag(storage);
    expect((await getSettings()).activeTracker).toBeUndefined();

    storage.map.set(LEGACY_HEALTH_FLAG, '1');
    storage.map.set('orbit.khac', 'x');
    await promoteLegacyHealthFlag(storage);
    expect((await getSettings()).activeTracker).toBe('health');
    expect([...storage.map.keys()]).toEqual(['orbit.khac']);
    expect(storage.log).toEqual([`xóa ${LEGACY_HEALTH_FLAG}`]);
  });

  it('ghi cài đặt hỏng: giữ cờ (vẫn là Sức khỏe), không ném; lần mở sau chuyển được', async () => {
    const storage = new FakeStorage();
    storage.map.set(LEGACY_HEALTH_FLAG, '1');
    db.close();
    await expect(promoteLegacyHealthFlag(storage)).resolves.toBeUndefined();
    expect(storage.map.get(LEGACY_HEALTH_FLAG)).toBe('1');
    await db.open();
    await promoteLegacyHealthFlag(storage);
    expect((await getSettings()).activeTracker).toBe('health');
    expect(storage.map.has(LEGACY_HEALTH_FLAG)).toBe(false);
  });

  it('chọn tracker luôn ghi cài đặt và bỏ cờ cũ; ghi cài đặt hỏng thì ném và cờ còn nguyên', async () => {
    const storage = new FakeStorage();
    storage.map.set(LEGACY_HEALTH_FLAG, '1');
    await chooseTracker('habits', storage);
    expect((await getSettings()).activeTracker).toBe('habits');
    expect(storage.map.has(LEGACY_HEALTH_FLAG)).toBe(false);
    await chooseTracker('health', storage);
    expect((await getSettings()).activeTracker).toBe('health');
    expect(storage.map.size).toBe(0);

    storage.map.set(LEGACY_HEALTH_FLAG, '1');
    db.close();
    await expect(chooseTracker('finance', storage)).rejects.toBeDefined();
    expect(storage.map.get(LEGACY_HEALTH_FLAG)).toBe('1');
    await db.open();
  });

  it('Xóa toàn bộ dữ liệu: cài đặt mới không có Sức khỏe, cờ cũ bị bỏ', async () => {
    const storage = new FakeStorage();
    storage.map.set(LEGACY_HEALTH_FLAG, '1');
    await chooseTracker('health', new FakeStorage());
    await wipeAllData(storage);
    leaveHealth(storage);
    await ensureSeed();
    expect(activeTrackerOf(await getSettings(), false)).toBe('finance');
    expect(storage.map.size).toBe(0);
  });
});

describe('Tên tracker vừa mở bằng vòng nhỏ (D-129)', () => {
  it('đếm 1,2 giây từ lúc hàng đầu của tracker mới hỏi lần đầu; hỏi lại trả phần còn lại; hết giờ thì thôi', () => {
    markTrackerSwitch('habits');
    expect(trackerNameLeft('finance', 1_000)).toBe(0);
    expect(trackerNameLeft('habits', 5_000)).toBe(SWITCH_NAME_MS);
    expect(trackerNameLeft('habits', 5_400)).toBe(SWITCH_NAME_MS - 400);
    expect(trackerNameLeft('habits', 5_000 + SWITCH_NAME_MS)).toBe(0);
    // Đã hết: lần mở sau (không chạm vòng) không hiện lại.
    expect(trackerNameLeft('habits', 5_100)).toBe(0);
  });

  it('đổi không thành (ghi cài đặt hỏng): bỏ lượt chờ', () => {
    markTrackerSwitch('health');
    markTrackerSwitch(null);
    expect(trackerNameLeft('health', 1_000)).toBe(0);
  });

  it('tên đã tan (hết giờ ở hàng đầu): không hiện lại dù đồng hồ đứng yên; chỉ bỏ lượt của đúng tracker', () => {
    markTrackerSwitch('habits');
    expect(trackerNameLeft('habits', 1_000)).toBe(SWITCH_NAME_MS);
    endTrackerName('health');
    expect(trackerNameLeft('habits', 1_000)).toBe(SWITCH_NAME_MS);
    endTrackerName('habits');
    expect(trackerNameLeft('habits', 1_000)).toBe(0);
  });
});
