import { describe, expect, it } from 'vitest';
import { nextSession } from '../../domain/health/engine';
import { HealthDataError } from '../../domain/health/storeCore';
import { demoData, seedDemo } from './devSeed';
import { HEALTH_KEY_PREFIX, HealthWriteError, createLocalHealthStore, type StorageLike } from './store';

/** Storage giả: đếm số lần ghi từng khóa, có thể bắt đầy bộ nhớ hay chặn hẳn. */
class FakeStorage implements StorageLike {
  map = new Map<string, string>();
  writes = new Map<string, number>();
  full = false;
  blocked = false;
  getItem(k: string) {
    if (this.blocked) throw new DOMException('chặn', 'SecurityError');
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.full) throw new DOMException('đầy', 'QuotaExceededError');
    this.map.set(k, v);
    this.writes.set(k, (this.writes.get(k) ?? 0) + 1);
  }
  removeItem(k: string) {
    this.map.delete(k);
  }
}

const TODAY = '2026-12-16';

function setup() {
  const storage = new FakeStorage();
  let t = 1_000;
  let n = 0;
  const store = createLocalHealthStore(storage, { now: () => ++t, newId: () => `id-${++n}` });
  return { storage, store };
}

describe('kho localStorage', () => {
  it('ghi theo phong bì có phiên bản, mở lại ra đúng dữ liệu', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    expect(storage.map.get(`${HEALTH_KEY_PREFIX}plans`)).toMatch(/^\{"v":1,"data":\[/);
    const again = createLocalHealthStore(storage);
    expect(again.exportAll()).toEqual(store.exportAll());
    expect(again.snapshot().storageError).toBeNull();
  });

  it('ảnh chụp giữ nguyên đối tượng cho tới lần đổi sau, và báo người nghe', async () => {
    const { store } = setup();
    const a = store.snapshot();
    expect(store.snapshot()).toBe(a);
    let calls = 0;
    const off = store.subscribe(() => calls++);
    await store.addMetric({ date: TODAY, kg: 70 });
    expect(calls).toBe(1);
    expect(store.snapshot()).not.toBe(a);
    off();
    await store.addMetric({ date: '2026-12-15', kg: 70 });
    expect(calls).toBe(1);
  });

  it('tích một hiệp chỉ ghi lại khóa của buổi đang tập', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    const plan = store.activePlan()!;
    const next = nextSession(plan.plan, store.sessions(plan.id), { kind: 'khỏe' }, TODAY);
    const s = await store.startSession(plan.id, next, { kind: 'khỏe' }, TODAY);
    storage.writes.clear();
    s.exercises[0].sets[0].done = true;
    await store.updateSession(s);
    expect([...storage.writes.keys()]).toEqual([`${HEALTH_KEY_PREFIX}current`]);
    expect(store.currentSession()?.exercises[0].sets[0].done).toBe(true);
    // Nơi gọi sửa tiếp đối tượng của nó thì dữ liệu đang hiện không đổi theo.
    s.exercises[0].sets[1].done = true;
    expect(store.currentSession()?.exercises[0].sets[1].done).toBe(false);

    await store.finishSession(s.id, 'ổn');
    expect(store.currentSession()).toBeNull();
    expect(store.sessions(plan.id).filter((x) => x.status === 'xong')).toHaveLength(5);
  });

  it('bộ nhớ đầy: lệnh ghi bị từ chối, dữ liệu đang hiện giữ nguyên, cờ full; ghi được lại thì hết cờ', async () => {
    const { storage, store } = setup();
    await store.addMetric({ date: TODAY, kg: 70 });
    const before = store.snapshot().data;
    storage.full = true;
    await expect(store.addMetric({ date: '2026-12-15', kg: 71 })).rejects.toBeInstanceOf(HealthWriteError);
    expect(store.snapshot().data).toBe(before);
    expect(store.snapshot().storageError).toBe('full');
    storage.full = false;
    await store.addMetric({ date: '2026-12-15', kg: 71 });
    expect(store.snapshot().storageError).toBeNull();
    expect(store.metrics().map((m) => m.kg)).toEqual([70, 71]);
  });

  it('dữ liệu sai bị từ chối bằng HealthDataError, không ghi gì', async () => {
    const { storage, store } = setup();
    await expect(store.addMetric({ date: TODAY, kg: 5 })).rejects.toBeInstanceOf(HealthDataError);
    await expect(store.importAll({ format: 'khac' })).rejects.toBeInstanceOf(HealthDataError);
    expect(storage.map.size).toBe(0);
  });

  it('phần hỏng: bỏ qua, giữ bản gốc ở khóa .hong, cờ corrupt; phần khác vẫn đọc được', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    storage.map.set(`${HEALTH_KEY_PREFIX}metrics`, '{hỏng');
    const reopened = createLocalHealthStore(storage);
    expect(reopened.snapshot().storageError).toBe('corrupt');
    expect(reopened.metrics()).toEqual([]);
    expect(reopened.plans()).toHaveLength(1);
    expect(storage.map.get(`${HEALTH_KEY_PREFIX}metrics.hong`)).toBe('{hỏng');
  });

  it('trình duyệt chặn lưu trữ: kho rỗng, cờ unavailable, ghi bị từ chối, không ném lúc đọc', async () => {
    const storage = new FakeStorage();
    storage.blocked = true;
    const store = createLocalHealthStore(storage);
    expect(store.snapshot().storageError).toBe('unavailable');
    expect(store.activePlan()).toBeNull();
    const none = createLocalHealthStore(null);
    await expect(none.addMetric({ date: TODAY, kg: 70 })).rejects.toBeInstanceOf(HealthWriteError);
  });

  it('xóa một buổi đã xong chỉ ghi lại khóa các buổi đã xong; mở lại không còn buổi đó', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    const plan = store.activePlan()!;
    const before = store.sessions(plan.id);
    storage.writes.clear();
    await store.deleteSession(before[before.length - 1].id);
    expect([...storage.writes.keys()]).toEqual([`${HEALTH_KEY_PREFIX}sessions`]);
    expect(createLocalHealthStore(storage).sessions(plan.id).map((s) => s.id)).toEqual(before.slice(0, -1).map((s) => s.id));
  });

  it('xóa sạch', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    await store.clearAll();
    expect(storage.map.size).toBe(0);
    expect(store.plans()).toEqual([]);
  });
});

describe('dữ liệu mẫu', () => {
  it('mẫu 1a đọc được; 4 buổi đã tập nên buổi sau là buổi 5 (Buổi B), có lý do tăng tạ; chỉ gieo khi kho trống', async () => {
    const d = demoData(TODAY);
    expect(d.sessions).toHaveLength(4);
    const next = nextSession(d.plans[0].plan, d.sessions, { kind: 'khỏe' }, TODAY);
    expect(next.index).toBe(4);
    expect(next.total).toBe(18);
    expect(next.day.name).toBe('Buổi B');
    expect(next.targets[0].reasons.map((r) => r.kind)).toEqual(['tăng']);
    const { store } = setup();
    expect(await seedDemo(TODAY, store)).toBe(true);
    expect(await seedDemo(TODAY, store)).toBe(false);
  });
});
