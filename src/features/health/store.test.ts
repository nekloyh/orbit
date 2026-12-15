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
  get length() {
    return this.map.size;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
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
    const kept = [...storage.map.keys()].filter((k) => k.startsWith(`${HEALTH_KEY_PREFIX}metrics.hong.`));
    expect(kept.map((k) => storage.map.get(k))).toEqual(['{hỏng']);
  });

  it('bản gốc hỏng: giữ tối đa 3 bản có giờ, bỏ bản cũ nhất, cùng chữ hỏng không giữ lần hai; xuất kèm rawBroken', async () => {
    const storage = new FakeStorage();
    storage.map.set(`${HEALTH_KEY_PREFIX}metrics.hong`, 'bản v0.17.0');
    let t = 5_000;
    const open = () => createLocalHealthStore(storage, { now: () => ++t });
    for (const raw of ['{h1', '{h1', '{h2', '{h3', '{h4']) {
      storage.map.set(`${HEALTH_KEY_PREFIX}metrics`, raw);
      open();
    }
    const kept = [...storage.map.keys()].filter((k) => k.startsWith(`${HEALTH_KEY_PREFIX}metrics.hong`));
    expect(kept.map((k) => storage.map.get(k)).sort()).toEqual(['{h2', '{h3', '{h4']);
    expect(kept.every((k) => /\.hong\.\d+$/.test(k))).toBe(true);
    const out = open().exportAll();
    expect(out.rawBroken?.map((x) => x.raw)).toEqual(['{h2', '{h3', '{h4']);
    expect(out.rawBroken?.[0].key).toMatch(/^orbit\.health\.metrics\.hong\.\d+$/);
  });

  it('không giữ được bản gốc (bộ nhớ đầy lúc mở) thì lần ghi phần khác không đè phần hỏng, cờ corrupt còn', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    storage.map.set(`${HEALTH_KEY_PREFIX}sessions`, '{hỏng');
    storage.full = true;
    const reopened = createLocalHealthStore(storage);
    storage.full = false;
    expect([...storage.map.keys()].some((k) => k.includes('.hong'))).toBe(false);
    await reopened.addMetric({ date: TODAY, kg: 70 });
    expect(storage.map.get(`${HEALTH_KEY_PREFIX}sessions`)).toBe('{hỏng');
    expect(reopened.snapshot().storageError).toBe('corrupt');
  });

  it('cờ corrupt hết sau lần ghi thành công đầu tiên, và phần hỏng được ghi lại bằng dữ liệu sạch', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    storage.map.set(`${HEALTH_KEY_PREFIX}metrics`, '{hỏng');
    const reopened = createLocalHealthStore(storage, { now: () => 9_000 });
    expect(reopened.snapshot().storageError).toBe('corrupt');
    await reopened.saveSetup('dap-dui-may', { ghế: '6' });
    expect(reopened.snapshot().storageError).toBeNull();
    expect(storage.map.get(`${HEALTH_KEY_PREFIX}metrics`)).toBe('{"v":1,"data":[]}');
    expect(createLocalHealthStore(storage).snapshot().storageError).toBeNull();
    // Bản gốc vẫn còn để cứu.
    expect(createLocalHealthStore(storage).exportAll().rawBroken?.map((x) => x.raw)).toEqual(['{hỏng']);
  });

  it('lịch có một bài hỏng: chỉ bỏ bài đó và các dòng của nó, giữ lịch; báo corrupt và giữ bản gốc', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    const key = `${HEALTH_KEY_PREFIX}plans`;
    const env = JSON.parse(storage.map.get(key)!);
    env.data[0].plan.exercises.find((e: { id: string }) => e.id === 'hit-dat').unit = 'lạ';
    storage.map.set(key, JSON.stringify(env));
    const reopened = createLocalHealthStore(storage);
    expect(reopened.snapshot().storageError).toBe('corrupt');
    const plan = reopened.activePlan()!.plan;
    expect(plan.exercises.some((e) => e.id === 'hit-dat')).toBe(false);
    expect(plan.days.map((d) => d.items.length)).toEqual([6, 5, 6]);
    expect(plan.exercises.find((e) => e.id === 'day-tay-sau-cap')!.alternatives).toEqual([]);
    expect([...storage.map.keys()].some((k) => k.startsWith(`${key}.hong.`))).toBe(true);
  });

  it('hàng đợi ghi: hai lần sửa buổi đang tập liền nhau (không chờ) đều được giữ', async () => {
    const { store } = setup();
    await seedDemo(TODAY, store);
    const plan = store.activePlan()!;
    const next = nextSession(plan.plan, store.sessions(plan.id), { kind: 'khỏe' }, TODAY);
    const s = await store.startSession(plan.id, next, { kind: 'khỏe' }, TODAY);
    const tick = (j: number) => (cur: typeof s) => ({ ...cur, exercises: cur.exercises.map((l, i) => (i === 0 ? { ...l, sets: l.sets.map((x, k) => (k === j ? { ...x, done: true } : x)) } : l)) });
    const a = store.updateCurrent(s.id, tick(0));
    const b = store.updateCurrent(s.id, tick(1));
    await Promise.all([a, b]);
    expect(store.currentSession()!.exercises[0].sets.map((x) => x.done)).toEqual([true, true, false]);
    // Buổi không còn đang tập: không ghi gì, trả null.
    await store.discardSession(s.id);
    expect(await store.updateCurrent(s.id, tick(2))).toBeNull();
    expect(store.currentSession()).toBeNull();
  });

  it('chạm "Dùng lịch này" hai lần: lịch giống hệt trong vài giây không thêm bản thứ hai', async () => {
    const { store } = setup();
    const p = demoData(TODAY).plans[0].plan;
    const [x, y] = await Promise.all([store.savePlan(p, { activate: true }), store.savePlan(p, { activate: true })]);
    expect(y.id).toBe(x.id);
    expect(store.plans()).toHaveLength(1);
  });

  it('xuất rồi nhập cả kho (có hình SVG và buổi đang tập) ra đúng dữ liệu; file hỏng thì kho giữ nguyên', async () => {
    const { store } = setup();
    await seedDemo(TODAY, store);
    const p = demoData(TODAY).plans[0].plan;
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>';
    const withSvg = { ...p, title: 'Có hình', exercises: p.exercises.map((e, i) => (i === 0 ? { ...e, image: { kind: 'svg' as const, svg } } : e)) };
    const stored = await store.savePlan(withSvg, { activate: true });
    expect(stored.plan.exercises[0].image).toEqual({ kind: 'svg', svg: expect.stringContaining('<circle') });
    const next = nextSession(stored.plan, [], { kind: 'mệt' }, TODAY);
    await store.startSession(stored.id, next, { kind: 'mệt' }, TODAY);
    const file = JSON.stringify(store.exportAll());

    const other = setup().store;
    await other.addMetric({ date: TODAY, kg: 60 });
    await other.importAll(file);
    expect(other.exportAll()).toEqual(store.exportAll());
    expect(other.currentSession()?.planId).toBe(stored.id);

    const before = other.exportAll();
    const broken = JSON.parse(file);
    broken.sessions[0].date = 'hôm qua';
    await expect(other.importAll(broken)).rejects.toBeInstanceOf(HealthDataError);
    await expect(other.importAll('{không phải json')).rejects.toBeInstanceOf(HealthDataError);
    expect(other.exportAll()).toEqual(before);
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

  it('hoàn tác xóa buổi: đưa lại đúng buổi đó, chỉ ghi khóa các buổi đã xong; chạm hai lần không thêm bản sao', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    const plan = store.activePlan()!;
    const exported = store.exportAll();
    const gone = store.sessions(plan.id)[1];
    await store.deleteSession(gone.id);
    storage.writes.clear();
    // Hai lệnh liền nhau đi qua hàng đợi ghi: lệnh sau thấy buổi đã có, không ghi gì.
    const [a, b] = await Promise.all([store.restoreSession(gone), store.restoreSession(gone)]);
    expect([a, b]).toEqual([true, true]);
    expect([...storage.writes.keys()]).toEqual([`${HEALTH_KEY_PREFIX}sessions`]);
    expect(store.exportAll()).toEqual(exported);
    expect(createLocalHealthStore(storage).exportAll()).toEqual(exported);
  });

  it('hoàn tác xóa buổi cuối sau khi buổi kế tiếp đã bắt đầu ở đúng chỗ đó: không đưa lại, không ghi gì', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    const plan = store.activePlan()!;
    const last = store.sessions(plan.id).at(-1)!;
    await store.deleteSession(last.id);
    const h = store.sessions(plan.id);
    await store.startSession(plan.id, nextSession(plan.plan, h, { kind: 'khỏe' }, TODAY), { kind: 'khỏe' }, TODAY);
    expect(store.currentSession()?.index).toBe(last.index);
    storage.writes.clear();
    expect(await store.restoreSession(last)).toBe(false);
    expect(storage.writes.size).toBe(0);
    expect(store.sessions(plan.id).filter((s) => s.index === last.index)).toHaveLength(1);
  });

  it('xóa sạch', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    storage.setItem('orbit.healthEarly', `${TODAY}|5`);
    storage.setItem('orbit.healthPainLater', `${TODAY}|gối`);
    storage.setItem('orbit.healthRest', JSON.stringify({ sessionId: 's', endsAt: 1, total: 60 }));
    await store.clearAll();
    expect(storage.map.size).toBe(0);
    expect(store.plans()).toEqual([]);
  });
});

describe('dữ liệu mẫu', () => {
  it('mẫu 1a đọc được; 4 buổi đã tập nên buổi sau là buổi 5 (Buổi B), có lý do giữ mức vì bước lớn (5 kg trên 30 kg); chỉ gieo khi kho trống', async () => {
    const d = demoData(TODAY);
    expect(d.sessions).toHaveLength(4);
    const next = nextSession(d.plans[0].plan, d.sessions, { kind: 'khỏe' }, TODAY);
    expect(next.index).toBe(4);
    expect(next.total).toBe(18);
    expect(next.day.name).toBe('Buổi B');
    expect(next.targets[0].reasons.map((r) => r.kind)).toEqual(['bước lớn']);
    const { store } = setup();
    expect(await seedDemo(TODAY, store)).toBe(true);
    expect(await seedDemo(TODAY, store)).toBe(false);
  });
});
