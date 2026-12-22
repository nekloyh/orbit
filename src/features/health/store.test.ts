import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { nextSession } from '../../domain/health/engine';
import { EMPTY_HEALTH, HealthDataError, readLegacy, sealEnvelope, type HealthExport } from '../../domain/health/storeCore';
import type { Session } from '../../domain/health/types';
import { dropTestDbs, testDb, type DbControl } from '../../db/fixtures/healthTestDb';
import { keepMigrationMarker } from '../../db/healthKeys';
import type { OrbitDB } from '../../db/schema';
import { demoData, seedDemo } from './devSeed';
import { createDexieHealthStore, type DexieHealthStore } from './dexieStore';
import { canExportHealth } from './storeApi';
import { createLocalHealthStore } from './fixtures/legacyStore';
import { HEALTH_KEY_PREFIX, HealthWriteError, createHealthFacade, openHealthStore, type HealthStore, type StorageLike } from './store';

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

afterEach(async () => {
  await dropTestDbs();
});

/** Chờ tới khi điều kiện đúng (kho IndexedDB đọc lại sau một thay đổi từ ngoài). */
async function until(cond: () => boolean, ms = 2000): Promise<void> {
  const end = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > end) throw new Error('Hết giờ chờ');
    await new Promise((r) => setTimeout(r, 5));
  }
}

/** File xuất xếp theo khóa: kho IndexedDB đọc lại theo thứ tự của bảng, không theo thứ tự ghi. */
function norm(x: HealthExport): HealthExport {
  const by = <T>(key: (v: T) => string | number) => (a: T, b: T) => {
    const ka = key(a);
    const kb = key(b);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  };
  return {
    ...x,
    plans: [...x.plans].sort(by((p) => `${String(p.importedAt).padStart(15, '0')}|${p.id}`)),
    sessions: [...x.sessions].sort(by((s) => `${String(s.startedAt).padStart(15, '0')}|${s.id}`)),
    metrics: [...x.metrics].sort(by((m) => m.id)),
    setups: [...x.setups].sort(by((s) => s.exercise)),
    ...(x.rawBroken ? { rawBroken: [...x.rawBroken].sort(by((b) => b.key)) } : {}),
  };
}

/** Kho IndexedDB trên một cơ sở dữ liệu đã qua bước chép (có dấu, như trong app: kho chỉ đọc ghi khi đã có dấu). */
async function openDexie(database: OrbitDB, opts: Parameters<typeof createDexieHealthStore>[1] = {}): Promise<DexieHealthStore> {
  if (!(await database.healthMeta.get('migration'))) await database.healthMeta.put({ key: 'migration', state: 'none', at: 0 });
  const store = createDexieHealthStore(database, { watch: false, ...opts });
  await store.load();
  return store;
}

/** Một kho thử của một loại, cùng các cách chạm vào nơi lưu bên dưới. */
interface Kit {
  store: HealthStore;
  /** Mở lại kho trên cùng nơi lưu (như mở lại app). */
  reopen(): Promise<HealthStore>;
  setFull(on: boolean): void;
  /** Nơi lưu chưa có lần ghi dữ liệu nào. */
  untouched(): Promise<boolean>;
  /** Kho khác cùng loại, nơi lưu riêng. */
  another(): Promise<HealthStore>;
}

async function localKit(): Promise<Kit> {
  const { storage, store } = setup();
  return {
    store,
    reopen: async () => createLocalHealthStore(storage),
    setFull: (on) => {
      storage.full = on;
    },
    untouched: async () => storage.map.size === 0,
    another: async () => setup().store,
  };
}

async function dexieKit(): Promise<Kit & { database: OrbitDB; ctl: DbControl }> {
  const { database, ctl } = testDb();
  let t = 1_000;
  let n = 0;
  const store = await openDexie(database, { now: () => ++t, newId: () => `id-${++n}` });
  ctl.mutations.length = 0;
  return {
    database,
    ctl,
    store,
    reopen: () => openDexie(database),
    setFull: (on) => {
      ctl.full = on;
    },
    untouched: async () => ctl.mutations.length === 0,
    another: () => openDexie(testDb().database),
  };
}

const tickSet = (j: number) => (cur: Session): Session => ({
  ...cur,
  exercises: cur.exercises.map((l, i) => (i === 0 ? { ...l, sets: l.sets.map((x, k) => (k === j ? { ...x, done: true } : x)) } : l)),
});

async function begin(store: HealthStore): Promise<Session> {
  const plan = store.activePlan()!;
  return store.startSession(plan.id, nextSession(plan.plan, store.sessions(plan.id), { kind: 'khỏe' }, TODAY), { kind: 'khỏe' }, TODAY);
}

describe.each([
  ['localStorage, bản của v0.17.4 chỉ còn trong test', localKit],
  ['IndexedDB', dexieKit],
] as const)('hợp đồng của kho (%s)', (_name, makeKit) => {
  it('mở lại ra đúng dữ liệu, không cờ lỗi', async () => {
    const kit = await makeKit();
    await seedDemo(TODAY, kit.store);
    const again = await kit.reopen();
    expect(norm(again.exportAll())).toEqual(norm(kit.store.exportAll()));
    expect(again.snapshot()).toMatchObject({ ready: true, storageError: null });
  });

  it('ảnh chụp giữ nguyên đối tượng cho tới lần đổi sau, và báo người nghe', async () => {
    const { store } = await makeKit();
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

  it('tích hiệp rồi xong buổi: màn chỉ thấy thứ đã lưu, nơi gọi sửa tiếp đối tượng của nó không đổi kho, mở lại vẫn vậy', async () => {
    const kit = await makeKit();
    const { store } = kit;
    await seedDemo(TODAY, store);
    const s = await begin(store);
    s.exercises[0].sets[0].done = true;
    await store.updateSession(s);
    expect(store.currentSession()?.exercises[0].sets[0].done).toBe(true);
    s.exercises[0].sets[1].done = true;
    expect(store.currentSession()?.exercises[0].sets[1].done).toBe(false);
    expect((await kit.reopen()).currentSession()?.exercises[0].sets.map((x) => x.done)).toEqual([true, false, false]);

    await store.finishSession(s.id, 'ổn');
    expect(store.currentSession()).toBeNull();
    const plan = store.activePlan()!;
    expect(store.sessions(plan.id).filter((x) => x.status === 'xong')).toHaveLength(5);
    const again = await kit.reopen();
    expect(again.currentSession()).toBeNull();
    expect(again.sessions(plan.id).find((x) => x.id === s.id)).toMatchObject({ status: 'xong', note: 'ổn' });
  });

  it('hai lần tích liền nhau không chờ nhau đều được lưu; buổi không còn đang tập thì không ghi gì, trả null', async () => {
    const kit = await makeKit();
    const { store } = kit;
    await seedDemo(TODAY, store);
    const s = await begin(store);
    const a = store.updateCurrent(s.id, tickSet(0));
    const b = store.updateCurrent(s.id, tickSet(1));
    await Promise.all([a, b]);
    expect(store.currentSession()!.exercises[0].sets.map((x) => x.done)).toEqual([true, true, false]);
    expect((await kit.reopen()).currentSession()!.exercises[0].sets.map((x) => x.done)).toEqual([true, true, false]);
    await store.discardSession(s.id);
    expect(await store.updateCurrent(s.id, tickSet(2))).toBeNull();
    expect(store.currentSession()).toBeNull();
    expect((await kit.reopen()).currentSession()).toBeNull();
  });

  it('bộ nhớ đầy: lệnh ghi bị từ chối, dữ liệu đang hiện giữ nguyên, cờ full; ghi được lại thì hết cờ', async () => {
    const kit = await makeKit();
    const { store } = kit;
    await store.addMetric({ date: TODAY, kg: 70 });
    const before = store.snapshot().data;
    kit.setFull(true);
    const err = await store.addMetric({ date: '2026-12-15', kg: 71 }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HealthWriteError);
    expect((err as HealthWriteError).reason).toBe('full');
    expect(store.snapshot().data).toBe(before);
    expect(store.snapshot().storageError).toBe('full');
    expect((await kit.reopen()).metrics().map((m) => m.kg)).toEqual([70]);
    kit.setFull(false);
    await store.addMetric({ date: '2026-12-15', kg: 71 });
    expect(store.snapshot().storageError).toBeNull();
    expect(store.metrics().map((m) => m.kg)).toEqual([70, 71]);
  });

  it('dữ liệu sai bị từ chối bằng HealthDataError, không ghi gì', async () => {
    const kit = await makeKit();
    await expect(kit.store.addMetric({ date: TODAY, kg: 5 })).rejects.toBeInstanceOf(HealthDataError);
    await expect(kit.store.importAll({ format: 'khac' })).rejects.toBeInstanceOf(HealthDataError);
    expect(await kit.untouched()).toBe(true);
  });

  it('chạm "Dùng lịch này" hai lần: lịch giống hệt trong vài giây không thêm bản thứ hai', async () => {
    const kit = await makeKit();
    const p = demoData(TODAY).plans[0].plan;
    const [x, y] = await Promise.all([kit.store.savePlan(p, { activate: true }), kit.store.savePlan(p, { activate: true })]);
    expect(y.id).toBe(x.id);
    expect(kit.store.plans()).toHaveLength(1);
    expect((await kit.reopen()).plans()).toHaveLength(1);
  });

  it('xuất rồi nhập cả kho (có hình SVG và buổi đang tập) ra đúng dữ liệu; file hỏng hay có mục trùng mã thì kho giữ nguyên', async () => {
    const kit = await makeKit();
    const { store } = kit;
    await seedDemo(TODAY, store);
    const p = demoData(TODAY).plans[0].plan;
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>';
    const withSvg = { ...p, title: 'Có hình', exercises: p.exercises.map((e, i) => (i === 0 ? { ...e, image: { kind: 'svg' as const, svg } } : e)) };
    const stored = await store.savePlan(withSvg, { activate: true });
    expect(stored.plan.exercises[0].image).toEqual({ kind: 'svg', svg: expect.stringContaining('<circle') });
    const next = nextSession(stored.plan, [], { kind: 'mệt' }, TODAY);
    await store.startSession(stored.id, next, { kind: 'mệt' }, TODAY);
    const file = JSON.stringify(store.exportAll());

    const other = await kit.another();
    await other.addMetric({ date: TODAY, kg: 60 });
    await other.importAll(file);
    expect(other.exportAll()).toEqual(store.exportAll());
    expect(other.currentSession()?.planId).toBe(stored.id);

    const before = norm(other.exportAll());
    const broken = JSON.parse(file);
    broken.sessions[0].date = 'hôm qua';
    await expect(other.importAll(broken)).rejects.toBeInstanceOf(HealthDataError);
    await expect(other.importAll('{không phải json')).rejects.toBeInstanceOf(HealthDataError);
    // rt1 F6: hai buổi cùng mã thì xóa một là mất cả hai; từ chối cả file.
    const twin = JSON.parse(file);
    twin.sessions.push({ ...twin.sessions[0], index: 9 });
    await expect(other.importAll(twin)).rejects.toThrow(/trùng mã/);
    expect(norm(other.exportAll())).toEqual(before);
  });

  it('xóa một buổi đã xong rồi Hoàn tác (chạm hai lần): kho y như trước, mở lại cũng vậy', async () => {
    const kit = await makeKit();
    const { store } = kit;
    await seedDemo(TODAY, store);
    const plan = store.activePlan()!;
    const exported = norm(store.exportAll());
    const gone = store.sessions(plan.id)[1];
    await store.deleteSession(gone.id);
    expect((await kit.reopen()).sessions(plan.id).map((s) => s.id)).not.toContain(gone.id);
    const [a, b] = await Promise.all([store.restoreSession(gone), store.restoreSession(gone)]);
    expect([a, b]).toEqual([true, true]);
    expect(norm(store.exportAll())).toEqual(exported);
    expect(norm((await kit.reopen()).exportAll())).toEqual(exported);
  });

  it('hoàn tác xóa buổi cuối sau khi buổi kế tiếp đã bắt đầu ở đúng chỗ đó: không đưa lại', async () => {
    const kit = await makeKit();
    const { store } = kit;
    await seedDemo(TODAY, store);
    const plan = store.activePlan()!;
    const last = store.sessions(plan.id).at(-1)!;
    await store.deleteSession(last.id);
    await begin(store);
    expect(store.currentSession()?.index).toBe(last.index);
    expect(await store.restoreSession(last)).toBe(false);
    expect(store.sessions(plan.id).filter((s) => s.index === last.index)).toHaveLength(1);
    expect((await kit.reopen()).sessions(plan.id).filter((s) => s.index === last.index)).toHaveLength(1);
  });

  it('xóa sạch: kho rỗng, mở lại vẫn rỗng', async () => {
    const kit = await makeKit();
    await seedDemo(TODAY, kit.store);
    await kit.store.clearAll();
    expect(kit.store.plans()).toEqual([]);
    const again = await kit.reopen();
    expect([again.plans(), again.metrics(), again.currentSession()]).toEqual([[], [], null]);
  });

  it('lựa chọn riêng của bài (savePrefs): ghi, mở lại vẫn còn; saveSetup giữ các lựa chọn khác; số sai bị từ chối, không ghi gì', async () => {
    const kit = await makeKit();
    const { store } = kit;
    await store.savePrefs('keo-mat-cap', { unit: 'nấc', step: 1, restSec: 75, note: '  Hạ tới ngang cằm  ' });
    await store.saveSetup('keo-mat-cap', { ròng: '2' });
    const want = { exercise: 'keo-mat-cap', values: { ròng: '2' }, unit: 'nấc', step: 1, restSec: 75, note: 'Hạ tới ngang cằm' };
    expect(store.setups()).toEqual([want]);
    expect((await kit.reopen()).setups()).toEqual([want]);
    const before = store.snapshot().data;
    await expect(store.savePrefs('keo-mat-cap', { restSec: 9999 })).rejects.toBeInstanceOf(HealthDataError);
    // Không đổi gì: không ghi, ảnh chụp giữ nguyên.
    await store.savePrefs('keo-mat-cap', { restSec: 75 });
    expect(store.snapshot().data).toBe(before);
    await store.savePrefs('keo-mat-cap', { values: null, unit: null, step: null, restSec: null, note: null });
    expect(store.setups()).toEqual([]);
    expect((await kit.reopen()).setups()).toEqual([]);
  });

  it('đổi lịch đang dùng bỏ giờ nghỉ đã nhớ theo luật lịch thắng; mở lại vẫn vậy', async () => {
    const kit = await makeKit();
    const { store } = kit;
    await seedDemo(TODAY, store);
    const p = store.activePlan()!.plan;
    const first = p.days[0].items[0];
    await store.savePrefs(first.exercise, { restSec: 200, values: { ghế: '4' } });
    const next = { ...p, title: 'Chu kỳ 2', days: p.days.map((d, i) => (i === 0 ? { ...d, items: d.items.map((it, k) => (k === 0 ? { ...it, restSec: it.restSec + 30 } : it)) } : d)) };
    await store.savePlan(next, { activate: true });
    const want = { exercise: first.exercise, values: { ghế: '4' } };
    expect(store.setups().find((x) => x.exercise === first.exercise)).toEqual(want);
    expect((await kit.reopen()).setups().find((x) => x.exercise === first.exercise)).toEqual(want);
  });

  it('sửa buổi đã lưu rồi Hoàn tác (chạm hai lần): mở lại vẫn đúng; đang tập dở thì từ chối, không ghi gì', async () => {
    const kit = await makeKit();
    const { store } = kit;
    await seedDemo(TODAY, store);
    const plan = store.activePlan()!;
    const exported = norm(store.exportAll());
    const s = store.sessions(plan.id)[1];
    const edit: Session = { ...s, exercises: s.exercises.map((l, i) => (i === 0 ? { ...l, sets: [...l.sets, { reps: 6, load: l.sets[0]?.load ?? null, done: true, extra: true }] } : l)) };
    const { before, after } = await store.editSession(edit);
    expect(before).toEqual(s);
    expect(after.editedAt).toBeGreaterThan(0);
    expect(after.exercises[0].sets.at(-1)).toMatchObject({ reps: 6, extra: true, done: true });
    const reopened = await kit.reopen();
    expect(reopened.sessions(plan.id).find((x) => x.id === s.id)).toEqual(after);

    const [a, b] = await Promise.all([store.revertEdit(before, after.editedAt!), store.revertEdit(before, after.editedAt!)]);
    expect([a, b]).toEqual([true, true]);
    expect(norm(store.exportAll())).toEqual(exported);
    expect(norm((await kit.reopen()).exportAll())).toEqual(exported);

    await begin(store);
    const busy = norm(store.exportAll());
    await expect(store.editSession(edit)).rejects.toThrow(/Xong buổi đang tập rồi sửa/);
    expect(norm((await kit.reopen()).exportAll())).toEqual(busy);
  });

  it('trường dành sẵn (loại hiệp, hiệp thêm, buổi tự do, vòng eo, nghỉ, ghi chú): ghi, mở lại, dùng tiếp, xuất rồi nhập vẫn còn đủ', async () => {
    const kit = await makeKit();
    const { store } = kit;
    await seedDemo(TODAY, store);
    await begin(store);
    const file = store.exportAll();
    const mark = (x: Session): Session => ({
      ...x,
      kind: 'tự do',
      editedAt: 77,
      // Hiệp thêm đã sửa số (`entered`): xong buổi giữ lại dù chưa tích; hiệp thêm còn nguyên thì bị bỏ (kiểm ở dưới).
      exercises: x.exercises.map((l, i) => (i === 0 ? { ...l, extra: true, group: 'A', note: 'Tay cầm rộng', sets: l.sets.map((t, k) => (k === 0 ? { ...t, kind: 'khởi động' as const, extra: true, entered: true } : t)) } : l)),
    });
    file.sessions = file.sessions.map((x, i) => (i === 0 ? mark(x) : x));
    file.current = mark(file.current!);
    file.metrics = file.metrics.map((m, i) => (i === 0 ? { ...m, waistCm: 84 } : m));
    file.setups = file.setups.map((x, i) => (i === 0 ? { ...x, unit: 'nấc' as const, step: 1, restSec: 120, note: 'Máy cạnh cửa' } : x));
    await store.importAll(file);
    expect(store.exportAll()).toEqual(file);
    const reopened = await kit.reopen();
    expect(norm(reopened.exportAll())).toEqual(norm(file));

    const cur = reopened.currentSession()!;
    const untouched = { reps: 8, load: 20, done: false, extra: true };
    await reopened.updateCurrent(cur.id, (x) => ({
      ...x,
      exercises: x.exercises.map((l, i) => (i === 0 ? { ...l, sets: [...l.sets.map((t, k) => (k === 1 ? { ...t, done: true } : t)), untouched] } : l)),
    }));
    expect(reopened.currentSession()!.exercises[0].sets).toHaveLength(4);
    const m0 = file.metrics[0];
    await reopened.addMetric({ date: m0.date, kg: 70 });
    await reopened.saveSetup(file.setups[0].exercise, { ghế: '7' });
    const finished = await reopened.finishSession(cur.id);

    const again = await kit.reopen();
    const out = again.exportAll();
    expect(again.snapshot().storageError).toBeNull();
    const done = out.sessions.find((x) => x.id === finished.id)!;
    expect(done).toMatchObject({ kind: 'tự do', editedAt: 77, status: 'xong' });
    expect(done.exercises[0]).toMatchObject({ extra: true, group: 'A', note: 'Tay cầm rộng' });
    expect(done.exercises[0].sets.map((t) => [t.kind, t.extra, t.done, t.entered])).toEqual([
      ['khởi động', true, false, true],
      [undefined, undefined, true, undefined],
      [undefined, undefined, false, undefined],
    ]);
    expect(out.sessions.find((x) => x.id === file.sessions[0].id)).toEqual(file.sessions[0]);
    expect(out.metrics.find((m) => m.id === m0.id)).toEqual({ ...m0, kg: 70, waistCm: 84 });
    expect(out.setups.find((x) => x.exercise === file.setups[0].exercise)).toEqual({ ...file.setups[0], values: { ghế: '7' } });

    const other = await kit.another();
    await other.importAll(JSON.stringify(out));
    expect(norm(other.exportAll())).toEqual(norm(out));
  });
});

describe('kho localStorage của v0.17.4 (chỉ còn trong test: viết ra đúng dữ liệu cũ cho bước chép)', () => {
  it('ghi theo phong bì có phiên bản; tích một hiệp chỉ ghi lại khóa của buổi đang tập', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    expect(storage.map.get(`${HEALTH_KEY_PREFIX}plans`)).toMatch(/^\{"v":1,"data":\[/);
    const s = await begin(store);
    storage.writes.clear();
    await store.updateCurrent(s.id, tickSet(0));
    expect([...storage.writes.keys()]).toEqual([`${HEALTH_KEY_PREFIX}current`]);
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

  it('rt1 F5: phần hỏng chưa giữ được bản gốc lúc mở; xong buổi phải ghi phần đó: giữ bản gốc trước, không được thì không ghi gì', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    const good = store.exportAll().sessions;
    const raw = sealEnvelope([...good, { ...good[0], id: 'hong', index: -1 }]); // một buổi đọc không được
    storage.map.set(`${HEALTH_KEY_PREFIX}sessions`, raw);
    storage.full = true;
    const reopened = createLocalHealthStore(storage, { now: () => 5_000, newId: () => 'n1' });
    storage.full = false;
    expect(reopened.snapshot().storageError).toBe('corrupt');
    const s = await begin(reopened);

    // Vẫn đầy lúc xong buổi: từ chối, khóa các buổi giữ nguyên chuỗi gốc, buổi vẫn đang tập (không mất hiệp nào).
    storage.full = true;
    const err = await reopened.finishSession(s.id).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HealthWriteError);
    expect(storage.map.get(`${HEALTH_KEY_PREFIX}sessions`)).toBe(raw);
    expect(reopened.currentSession()?.id).toBe(s.id);

    // Hết đầy: giữ bản gốc ở .hong rồi mới ghi.
    storage.full = false;
    await reopened.finishSession(s.id);
    expect([...storage.map.values()]).toContain(raw);
    expect([...storage.map.keys()].some((k) => k.startsWith(`${HEALTH_KEY_PREFIX}sessions.hong.`))).toBe(true);
    expect(createLocalHealthStore(storage).sessions(s.planId).filter((x) => x.status === 'xong')).toHaveLength(good.length + 1);
  });

  it('rt1 F6: hai buổi cùng mã trong localStorage lúc mở: giữ bản đứng sau, bản gốc vào .hong, cờ corrupt', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    const good = store.exportAll().sessions;
    storage.map.set(`${HEALTH_KEY_PREFIX}sessions`, sealEnvelope([...good, { ...good[0], note: 'bản sau' }]));
    const reopened = createLocalHealthStore(storage, { now: () => 6_000 });
    expect(reopened.snapshot().storageError).toBe('corrupt');
    expect(reopened.exportAll().sessions.filter((x) => x.id === good[0].id)).toEqual([{ ...good[0], note: 'bản sau' }]);
    expect(storage.map.has(`${HEALTH_KEY_PREFIX}sessions.hong.6000`)).toBe(true);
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

  it('trình duyệt chặn lưu trữ: kho rỗng, cờ unavailable, ghi bị từ chối, không ném lúc đọc', async () => {
    const storage = new FakeStorage();
    storage.blocked = true;
    const store = createLocalHealthStore(storage);
    expect(store.snapshot().storageError).toBe('unavailable');
    expect(store.activePlan()).toBeNull();
    const none = createLocalHealthStore(null);
    await expect(none.addMetric({ date: TODAY, kg: 70 })).rejects.toBeInstanceOf(HealthWriteError);
  });

  it('xóa và hoàn tác một buổi chỉ ghi lại khóa các buổi đã xong; hoàn tác bị chặn thì không ghi gì', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    const plan = store.activePlan()!;
    const gone = store.sessions(plan.id).at(-1)!;
    storage.writes.clear();
    await store.deleteSession(gone.id);
    await store.restoreSession(gone);
    expect([...storage.writes.keys()]).toEqual([`${HEALTH_KEY_PREFIX}sessions`]);
    await store.deleteSession(gone.id);
    await begin(store);
    storage.writes.clear();
    expect(await store.restoreSession(gone)).toBe(false);
    expect(storage.writes.size).toBe(0);
  });

  it('xóa sạch xóa cả bản gốc .hong và các cờ giao diện (cả cờ đã xem Hết vòng chu kỳ, D-131)', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    storage.setItem(`${HEALTH_KEY_PREFIX}metrics.hong.5`, '{hỏng');
    storage.setItem('orbit.healthEarly', `${TODAY}|5`);
    storage.setItem('orbit.healthPainLater', `${TODAY}|gối`);
    storage.setItem('orbit.healthRest', JSON.stringify({ sessionId: 's', endsAt: 1, total: 60 }));
    storage.setItem('orbit.healthCycleEnd', 'p1');
    await store.clearAll();
    expect(storage.map.size).toBe(0);
  });

  it('readLegacy đọc đúng các khóa kho ghi: dữ liệu thật (lịch có hình, buổi đã xong, buổi đang tập, cân, số chỉnh máy) ra đủ, broken rỗng', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    await begin(store);
    // Bộ đọc lọc hình lần nữa: hình đã lọc lúc nhập phải ra y nguyên, không bị coi là đã sửa.
    const p = demoData(TODAY).plans[0].plan;
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>';
    await store.savePlan({ ...p, title: 'Có hình', exercises: p.exercises.map((e, i) => (i === 0 ? { ...e, image: { kind: 'svg' as const, svg } } : e)) }, { activate: false });
    expect(store.plans()[1].plan.exercises[0].image).toMatchObject({ kind: 'svg' });
    const entries = [...storage.map].map(([key, raw]) => ({ key, raw }));
    expect(entries.map((e) => e.key).sort()).toEqual(['current', 'metrics', 'plans', 'sessions', 'setups'].map((x) => `${HEALTH_KEY_PREFIX}${x}`));
    const r = readLegacy(entries);
    const { format: _f, version: _v, ...data } = store.exportAll();
    expect(r).toEqual({ state: 'found', data, broken: [] });
    await store.clearAll();
    expect(readLegacy([...storage.map].map(([key, raw]) => ({ key, raw }))).state).toBe('none');
  });

  it('readLegacy sau khi kho đã giữ bản gốc hỏng: bản .hong và chuỗi hỏng hiện tại đều vào broken', async () => {
    const { storage, store } = setup();
    await seedDemo(TODAY, store);
    storage.map.set(`${HEALTH_KEY_PREFIX}metrics`, '{hỏng');
    createLocalHealthStore(storage, { now: () => 5_000 }); // mở lại: kho giữ bản gốc ở .hong.<ms>
    const r = readLegacy([...storage.map].map(([key, raw]) => ({ key, raw })));
    expect(r.data.metrics).toEqual([]);
    expect(r.data.sessions).toEqual(store.exportAll().sessions);
    expect(r.broken).toEqual([
      { key: `${HEALTH_KEY_PREFIX}metrics`, raw: '{hỏng' },
      { key: `${HEALTH_KEY_PREFIX}metrics.hong.5000`, raw: '{hỏng' },
    ]);
  });
});

describe('kho IndexedDB (M-32)', () => {
  it('tích một hiệp là một lần ghi nhỏ vào healthCurrent (cùng dòng rev); xong buổi ghi workouts và xóa healthCurrent trong một giao dịch', async () => {
    const kit = await dexieKit();
    await seedDemo(TODAY, kit.store);
    const s = await begin(kit.store);
    kit.ctl.mutations.length = 0;
    await kit.store.updateCurrent(s.id, tickSet(0));
    expect(kit.ctl.mutations).toEqual(['healthCurrent:put', 'healthMeta:put']);
    kit.ctl.mutations.length = 0;
    await kit.store.finishSession(s.id);
    expect(kit.ctl.mutations.sort()).toEqual(['healthCurrent:delete', 'healthMeta:put', 'workouts:put']);
    expect(await kit.database.healthMeta.get('rev')).toMatchObject({ key: 'rev', by: expect.stringMatching(/^w-/) });
  });

  it('sửa buổi đã lưu là một giao dịch nhỏ: một dòng workouts và dòng rev; lưu lựa chọn của bài: một dòng exercisePrefs và dòng rev', async () => {
    const kit = await dexieKit();
    await seedDemo(TODAY, kit.store);
    const s = kit.store.sessions(kit.store.activePlan()!.id)[0];
    kit.ctl.mutations.length = 0;
    await kit.store.editSession({ ...s, exercises: s.exercises.map((l, i) => (i === 0 ? { ...l, effort: 0 as const } : l)) });
    expect(kit.ctl.mutations.sort()).toEqual(['healthMeta:put', 'workouts:put']);
    kit.ctl.mutations.length = 0;
    await kit.store.savePrefs('keo-mat-cap', { note: 'Máy cạnh cửa' });
    expect(kit.ctl.mutations.sort()).toEqual(['exercisePrefs:put', 'healthMeta:put']);
    // Sửa hỏng giữa chừng: kho và màn giữ nguyên.
    const before = kit.store.snapshot().data;
    kit.ctl.failTable = 'workouts';
    await expect(kit.store.editSession({ ...s, exercises: s.exercises.map((l, i) => (i === 0 ? { ...l, effort: 2 as const } : l)) })).rejects.toBeInstanceOf(HealthWriteError);
    kit.ctl.failTable = null;
    expect(kit.store.snapshot().data).toBe(before);
    expect((await kit.reopen()).sessions(s.planId).find((x) => x.id === s.id)?.exercises[0].effort).toBe(0);
  });

  it('xong buổi nguyên tử: xóa healthCurrent hỏng thì buổi không vào workouts, vẫn là buổi đang tập với đủ hiệp', async () => {
    const kit = await dexieKit();
    await seedDemo(TODAY, kit.store);
    const s = await begin(kit.store);
    await kit.store.updateCurrent(s.id, tickSet(0));
    const before = kit.store.snapshot();
    kit.ctl.failTable = 'healthCurrent';
    await expect(kit.store.finishSession(s.id)).rejects.toBeInstanceOf(HealthWriteError);
    expect(kit.store.snapshot().data).toBe(before.data);
    kit.ctl.failTable = null;
    expect(await kit.database.workouts.get(s.id)).toBeUndefined();
    const again = await kit.reopen();
    expect(again.currentSession()?.exercises[0].sets[0].done).toBe(true);
    await again.finishSession(s.id);
    expect(await kit.database.workouts.get(s.id)).toMatchObject({ status: 'xong' });
    expect(await kit.database.healthCurrent.count()).toBe(0);
  });

  it('iOS cắt kết nối: mở lại kho và thử lại một lần thì lưu được; hỏng cả lần thử lại thì báo lỗi, màn giữ nguyên', async () => {
    const kit = await dexieKit();
    await seedDemo(TODAY, kit.store);
    const s = await begin(kit.store);
    kit.ctl.lost = 1;
    await kit.store.updateCurrent(s.id, tickSet(0));
    expect((await kit.reopen()).currentSession()!.exercises[0].sets[0].done).toBe(true);
    kit.ctl.lost = 2;
    const before = kit.store.snapshot().data;
    const err = await kit.store.updateCurrent(s.id, tickSet(1)).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HealthWriteError);
    expect((err as HealthWriteError).reason).toBe('unavailable');
    expect(kit.store.snapshot().data).toBe(before);
    expect(kit.store.snapshot().storageError).toBe('unavailable');
    // Lần chạm sau (kết nối đã về) lưu bình thường, hết cờ.
    await kit.store.updateCurrent(s.id, tickSet(1));
    expect(kit.store.snapshot().storageError).toBeNull();
    expect((await kit.reopen()).currentSession()!.exercises[0].sets.map((x) => x.done)).toEqual([true, true, false]);
  });

  it('thay đổi từ ngoài (khôi phục sao lưu ghi rev "backup"): kho đọc lại; xóa sạch (rev mới "wipe"): kho về rỗng', async () => {
    const { database } = testDb();
    const store = await openDexie(database, { watch: true });
    await store.addMetric({ date: TODAY, kg: 70 });
    await database.transaction('rw', database.bodyMetrics, database.healthMeta, async () => {
      await database.bodyMetrics.put({ id: 'ngoai', date: '2026-12-01', kg: 80 });
      await database.healthMeta.put({ key: 'rev', by: 'backup', at: 1 });
    });
    await until(() => store.metrics().length === 2);
    await database.transaction('rw', database.bodyMetrics, database.healthMeta, async () => {
      await database.bodyMetrics.clear();
      await keepMigrationMarker(database, 5);
    });
    await until(() => store.metrics().length === 0);
    // Khôi phục rồi Hoàn tác: hai lần ghi rev y hệt ({ by: 'backup' }) vẫn là hai thay đổi, kho đọc lại cả hai lần.
    const restore = async (kg: number) =>
      database.transaction('rw', database.bodyMetrics, database.healthMeta, async () => {
        await database.bodyMetrics.clear();
        await database.bodyMetrics.put({ id: 'ngoai', date: '2026-12-01', kg });
        await database.healthMeta.put({ key: 'rev', by: 'backup' });
      });
    await restore(81);
    await until(() => store.metrics()[0]?.kg === 81);
    await restore(82);
    await until(() => store.metrics()[0]?.kg === 82);
    store.close();
  });

  it('lệnh ghi chạy sau một thay đổi từ ngoài mà kho chưa kịp đọc lại: không ghi đè, đọc lại rồi chạy lệnh trên dữ liệu mới', async () => {
    const kit = await dexieKit();
    await seedDemo(TODAY, kit.store);
    const s = await begin(kit.store);
    // Khôi phục một bản không có buổi đang tập, thêm một lần cân (kho này không nghe: watch false).
    await kit.database.transaction('rw', kit.database.healthCurrent, kit.database.bodyMetrics, kit.database.healthMeta, async () => {
      await kit.database.healthCurrent.clear();
      await kit.database.bodyMetrics.put({ id: 'ngoai', date: '2026-12-01', kg: 80 });
      await kit.database.healthMeta.put({ key: 'rev', by: 'backup', at: 2 });
    });
    // Buổi đã không còn: lần tích không được làm buổi sống lại.
    expect(await kit.store.updateCurrent(s.id, tickSet(0))).toBeNull();
    expect(await kit.database.healthCurrent.count()).toBe(0);
    expect(kit.store.currentSession()).toBeNull();
    await kit.store.addMetric({ date: TODAY, kg: 71 });
    expect(kit.store.metrics().map((m) => m.id)).toContain('ngoai');
    expect(await kit.database.bodyMetrics.get('ngoai')).toBeDefined();
  });

  it('dòng hỏng trong bảng: chuỗi gốc vào healthBroken rồi mới xóa (cùng giao dịch), cờ corrupt, xuất kèm rawBroken; mở lần sau sạch', async () => {
    const kit = await dexieKit();
    await seedDemo(TODAY, kit.store);
    const bad = { id: 'hong', date: 'hôm qua', kg: 70 };
    await kit.database.bodyMetrics.put(bad);
    await kit.database.workouts.put({ ...kit.store.exportAll().sessions[0], id: 'tho', lạ: 1 } as unknown as Session);
    const again = await kit.reopen();
    expect(again.snapshot().storageError).toBe('corrupt');
    expect(again.metrics().map((m) => m.id)).not.toContain('hong');
    expect(again.exportAll().sessions.find((x) => x.id === 'tho')).not.toHaveProperty('lạ');
    expect(await kit.database.bodyMetrics.get('hong')).toBeUndefined();
    const kept = await kit.database.healthBroken.toArray();
    expect(kept.map((b) => b.key).sort()).toEqual(['bodyMetrics/hong', 'workouts/tho']);
    expect(JSON.parse(kept.find((b) => b.key === 'bodyMetrics/hong')!.raw)).toEqual(bad);
    expect(again.exportAll().rawBroken?.map((b) => b.key).sort()).toEqual(['bodyMetrics/hong', 'workouts/tho']);
    const third = await kit.reopen();
    expect(third.snapshot().storageError).toBeNull();
    expect(await kit.database.healthBroken.count()).toBe(2);
  });

  it('sửa lúc đọc không ghi được (đầy): dòng sửa trong bộ nhớ không bị ghi đè khi chưa có bản gốc; lệnh ghi sau mang bản gốc theo', async () => {
    const kit = await dexieKit();
    await seedDemo(TODAY, kit.store);
    const plan = kit.store.exportAll().plans[0];
    const odd = { ...plan, lạ: 'trường lạ' };
    await kit.database.healthPlans.put(odd as typeof plan);
    kit.ctl.full = true;
    const again = await kit.reopen();
    expect(again.snapshot().storageError).toBe('corrupt');
    await expect(again.activatePlan(plan.id)).resolves.toBeUndefined(); // không đổi gì: không ghi
    await expect(again.addMetric({ date: '2026-12-02', kg: 70 })).rejects.toBeInstanceOf(HealthWriteError);
    expect(await kit.database.healthBroken.count()).toBe(0);
    expect(await kit.database.healthPlans.get(plan.id)).toEqual(odd);
    kit.ctl.full = false;
    await again.addMetric({ date: '2026-12-02', kg: 70 });
    expect((await kit.database.healthBroken.toArray()).map((b) => [b.key, JSON.parse(b.raw)])).toEqual([[`healthPlans/${plan.id}`, odd]]);
    expect(await kit.database.healthPlans.get(plan.id)).toEqual(plan);
    expect(again.snapshot().storageError).toBeNull();
    expect(again.exportAll().rawBroken).toHaveLength(1);
  });

  it('hai buổi đang tập trong healthCurrent, hay buổi đang tập trùng mã buổi đã xong: giữ một, bản thừa vào healthBroken', async () => {
    const kit = await dexieKit();
    await seedDemo(TODAY, kit.store);
    const s = await begin(kit.store);
    const done = kit.store.exportAll().sessions[0];
    await kit.database.healthCurrent.bulkPut([
      { ...s, id: 'cu', startedAt: s.startedAt - 10 },
      { ...done, status: 'đang tập' },
    ]);
    const again = await kit.reopen();
    expect(again.currentSession()?.id).toBe(s.id);
    expect((await kit.database.healthCurrent.toArray()).map((x) => x.id)).toEqual([s.id]);
    expect((await kit.database.healthBroken.toArray()).map((b) => b.key).sort()).toEqual([`healthCurrent/${done.id}`, 'healthCurrent/cu'].sort());
  });

  it('kho không đọc được lúc mở: sẵn sàng với cờ unavailable và dữ liệu rỗng; lệnh ghi đọc lại trước, không ghi trên bản rỗng', async () => {
    const kit = await dexieKit();
    await seedDemo(TODAY, kit.store);
    kit.ctl.down = true;
    const store = createDexieHealthStore(kit.database, { watch: false });
    await store.load();
    expect(store.snapshot()).toMatchObject({ ready: true, storageError: 'unavailable' });
    await expect(store.addMetric({ date: TODAY, kg: 70 })).rejects.toBeInstanceOf(HealthWriteError);
    kit.ctl.down = false;
    await store.activatePlan(store.plans()[0]?.id ?? 'chua-doc');
    expect(store.plans()).toHaveLength(1);
    await store.addMetric({ date: '2026-12-01', kg: 70 });
    expect(store.metrics()).toHaveLength(4);
  });

  it('xóa sạch: xóa bảng, giữ dấu chuyển dữ liệu, ghi rev mới (wipe), xóa khóa localStorage cũ', async () => {
    const { database } = testDb();
    const storage = new FakeStorage();
    storage.map.set(`${HEALTH_KEY_PREFIX}sessions`, '{hỏng');
    storage.map.set('orbit.healthRest', '{}');
    storage.map.set('orbit.khac', 'giữ');
    const store = await openDexie(database, { storage });
    await seedDemo(TODAY, store);
    await database.healthBroken.put({ key: 'x', raw: 'y' });
    await store.clearAll();
    expect(await Promise.all([database.healthPlans.count(), database.workouts.count(), database.bodyMetrics.count(), database.healthBroken.count()])).toEqual([0, 0, 0, 0]);
    expect(await database.healthMeta.toArray()).toEqual([
      { key: 'migration', state: 'none', at: 0 },
      { key: 'rev', by: 'wipe', at: expect.any(Number) },
    ]);
    expect([...storage.map.keys()]).toEqual(['orbit.khac']);
    expect(store.exportAll()).not.toHaveProperty('rawBroken');
  });
});

describe('mặt tiền healthStore', () => {
  function deferred<T>() {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((r) => {
      resolve = r;
    });
    return { promise, resolve };
  }

  it('chưa mở xong: ready false, đọc ra rỗng, lệnh ghi chờ; mở xong thì Promise sẵn sàng đã ở trạng thái xong và lệnh ghi đã vào kho', async () => {
    const gate = deferred<{ store: HealthStore }>();
    const facade = createHealthFacade(() => gate.promise);
    expect(facade.snapshot()).toMatchObject({ ready: false });
    expect(facade.snapshot()).toBe(facade.snapshot());
    expect([facade.plans(), facade.currentSession(), facade.exportAll().sessions]).toEqual([[], null, []]);
    const ready = facade.whenReady!();
    expect(facade.whenReady!()).toBe(ready);
    const input = { date: TODAY, kg: 70 };
    const write = facade.addMetric(input);
    input.kg = 99; // nơi gọi sửa tiếp đối tượng của nó trong lúc chờ
    let notified = 0;
    facade.subscribe(() => notified++);
    gate.resolve({ store: setup().store });
    await ready;
    expect((ready as Promise<void> & { status?: string }).status).toBe('fulfilled');
    await write;
    expect(facade.snapshot().ready).toBe(true);
    expect(facade.metrics().map((m) => m.kg)).toEqual([70]);
    expect(notified).toBeGreaterThan(0);
  });

  it('D-134: chép hỏng thì không dùng localStorage: cờ migration (không phải unavailable), không ghi vào đâu, khóa cũ nguyên vẹn; lệnh ghi sau thử chép lại, chép được thì lưu vào IndexedDB', async () => {
    const { storage, store: old } = setup();
    await seedDemo(TODAY, old);
    const before = new Map(storage.map);
    const { database } = testDb();
    let broken = true;
    let tries = 0;
    const migrate = async () => {
      tries += 1;
      if (broken) throw new Error('IndexedDB hỏng');
      await database.healthMeta.put({ key: 'migration', state: 'done', at: 1 });
    };
    const facade = createHealthFacade(() => openHealthStore(database, storage, migrate, { watch: false }));
    await facade.whenReady!();
    expect(facade.snapshot()).toMatchObject({ ready: true, storageError: 'migration' });
    expect(facade.snapshot()).toBe(facade.snapshot());
    expect(facade.plans()).toEqual([]);
    await expect(facade.addMetric({ date: TODAY, kg: 70 })).rejects.toBeInstanceOf(HealthWriteError);
    expect(tries).toBe(2);
    expect(storage.map).toEqual(before);
    expect(await database.bodyMetrics.count()).toBe(0);
    broken = false;
    await facade.addMetric({ date: TODAY, kg: 70 });
    expect(facade.snapshot().storageError).toBeNull();
    expect(await database.bodyMetrics.count()).toBe(1);
    expect(storage.map).toEqual(before);
  });

  it('savePrefs, editSession, revertEdit đi qua hàng đợi của mặt tiền và chép đầu vào trước khi chờ', async () => {
    const gate = deferred<{ store: HealthStore }>();
    const facade = createHealthFacade(() => gate.promise);
    const patch = { restSec: 60 };
    const write = facade.savePrefs('keo-mat-cap', patch);
    patch.restSec = 999;
    const inner = setup().store;
    await seedDemo(TODAY, inner);
    gate.resolve({ store: inner });
    await write;
    expect(facade.setups().find((x) => x.exercise === 'keo-mat-cap')).toEqual({ exercise: 'keo-mat-cap', values: {}, restSec: 60 });
    const s = facade.sessions(facade.activePlan()!.id)[0];
    const edit = { ...s, exercises: s.exercises.map((l, i) => (i === 0 ? { ...l, effort: 0 as const } : l)) };
    const pending = facade.editSession(edit);
    edit.exercises = [];
    const { before, after } = await pending;
    expect(after.exercises[0].effort).toBe(0);
    expect(await facade.revertEdit(before, after.editedAt!)).toBe(true);
    expect(facade.sessions(s.planId)[0]).toEqual(s);
  });

  it('mở kho ném lỗi (không xảy ra): vẫn sẵn sàng, cờ unavailable, lệnh ghi bị từ chối, không ghi vào đâu', async () => {
    const facade = createHealthFacade(() => Promise.reject(new Error('hỏng')));
    await facade.whenReady!();
    expect(facade.snapshot()).toMatchObject({ ready: true, storageError: 'unavailable' });
    await expect(facade.addMetric({ date: TODAY, kg: 70 })).rejects.toBeInstanceOf(HealthWriteError);
  });
});

describe('xuất file Sức khỏe riêng (trang Sao lưu)', () => {
  it('rv3 N3: kho không đọc được, chưa đọc xong hay chưa có gì thì không mời xuất (file sẽ rỗng); có dữ liệu thì xuất được, kể cả khi có phần hỏng', () => {
    const data = demoData(TODAY);
    expect(canExportHealth({ ready: true, data, storageError: null })).toBe(true);
    expect(canExportHealth({ ready: true, data, storageError: 'corrupt' })).toBe(true);
    expect(canExportHealth({ ready: true, data, storageError: 'migration' })).toBe(true);
    expect(canExportHealth({ ready: true, data: { ...EMPTY_HEALTH, current: null }, storageError: null })).toBe(false);
    expect(canExportHealth({ ready: true, data: EMPTY_HEALTH, storageError: 'unavailable' })).toBe(false);
    expect(canExportHealth({ ready: true, data, storageError: 'unavailable' })).toBe(false);
    expect(canExportHealth({ ready: false, data: EMPTY_HEALTH, storageError: null })).toBe(false);
    expect(canExportHealth({ ready: true, data: { ...EMPTY_HEALTH, metrics: [{ id: 'm', date: TODAY, kg: 70 }] }, storageError: null })).toBe(true);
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
