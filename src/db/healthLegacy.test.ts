import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { nextSession } from '../domain/health/engine';
import { sealEnvelope, type HealthExport } from '../domain/health/storeCore';
import type { Session } from '../domain/health/types';
import { seedDemo } from '../features/health/devSeed';
import { createDexieHealthStore } from '../features/health/dexieStore';
import { createLocalHealthStore, openHealthStore, type HealthStore } from '../features/health/store';
import { dropTestDbs, testDb } from './fixtures/healthTestDb';
import { HEALTH_KEY_PREFIX, type StorageLike } from './healthKeys';
import { ensureHealthMigrated, migrateHealth } from './healthLegacy';
import { wipeAllData } from './repo';
import { OrbitDB, db } from './schema';

const TODAY = '2026-12-16';
const P = HEALTH_KEY_PREFIX;
const DATA_TABLES = ['healthPlans', 'workouts', 'healthCurrent', 'bodyMetrics', 'exercisePrefs', 'healthBroken'] as const;

/** localStorage giả. `readOnly`: ghi hay xóa là ném (chứng minh việc chép không bao giờ ghi localStorage). */
class FakeStorage implements StorageLike {
  map = new Map<string, string>();
  readOnly = false;
  getItem(k: string) {
    return this.map.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    if (this.readOnly) throw new DOMException('đầy', 'QuotaExceededError');
    this.map.set(k, v);
  }
  removeItem(k: string) {
    if (this.readOnly) throw new DOMException('chặn', 'SecurityError');
    this.map.delete(k);
  }
  get length() {
    return this.map.size;
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null;
  }
}

afterEach(async () => {
  await dropTestDbs();
});

/** File xuất xếp theo khóa: kho IndexedDB đọc theo thứ tự của bảng. */
function norm(x: HealthExport): Omit<HealthExport, 'format' | 'version'> {
  const { format: _f, version: _v, ...rest } = x;
  const by = <T>(key: (v: T) => string) => (a: T, b: T) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0);
  return {
    ...rest,
    plans: [...x.plans].sort(by((p) => `${String(p.importedAt).padStart(15, '0')}|${p.id}`)),
    sessions: [...x.sessions].sort(by((s) => `${String(s.startedAt).padStart(15, '0')}|${s.id}`)),
    metrics: [...x.metrics].sort(by((m) => m.id)),
    setups: [...x.setups].sort(by((s) => s.exercise)),
    ...(x.rawBroken ? { rawBroken: [...x.rawBroken].sort(by((b) => b.key)) } : {}),
  };
}

/**
 * Dữ liệu cũ đúng như v0.17.4 ghi: kho localStorage với lịch, 4 buổi đã xong, buổi đang tập dở có hiệp đã tích, cân, số chỉnh
 * máy, và các trường dành sẵn. Trả kho cũ (để so) cùng Storage.
 */
async function legacyStorage(): Promise<{ storage: FakeStorage; old: HealthStore }> {
  const storage = new FakeStorage();
  let t = 1_000;
  let n = 0;
  const old = createLocalHealthStore(storage, { now: () => ++t, newId: () => `id-${++n}` });
  await seedDemo(TODAY, old);
  const plan = old.activePlan()!;
  const s = await old.startSession(plan.id, nextSession(plan.plan, old.sessions(plan.id), { kind: 'khỏe' }, TODAY), { kind: 'khỏe' }, TODAY);
  await old.updateCurrent(s.id, (x) => ({ ...x, exercises: x.exercises.map((l, i) => (i === 0 ? { ...l, sets: l.sets.map((y, k) => (k === 0 ? { ...y, done: true } : y)) } : l)) }));
  await old.saveSetup('keo-xo-may', { ghế: '4' });
  const file = old.exportAll();
  file.sessions = file.sessions.map((x, i): Session => (i === 0 ? { ...x, kind: 'tự do', editedAt: 5 } : x));
  file.metrics = file.metrics.map((m, i) => (i === 0 ? { ...m, waistCm: 82 } : m));
  await old.importAll(file);
  return { storage, old };
}

const counts = (d: OrbitDB) => Promise.all(DATA_TABLES.map((t) => d.table(t).count()));
const snapshotOf = (s: FakeStorage) => [...s.map].sort();

async function dexieOf(d: OrbitDB): Promise<HealthStore> {
  const store = createDexieHealthStore(d, { watch: false });
  await store.load();
  return store;
}

describe('M-32: chép dữ liệu Sức khỏe từ localStorage sang IndexedDB', () => {
  it('chép đủ (lịch, buổi đã xong, buổi đang tập dở, cân, số chỉnh máy, trường dành sẵn), không đụng localStorage, dấu done có số đếm', async () => {
    const { storage, old } = await legacyStorage();
    const before = snapshotOf(storage);
    storage.readOnly = true;
    const { database } = testDb();
    const marker = await migrateHealth(database, storage, { now: () => 42, appVersion: '0.17.5' });
    expect(marker).toEqual({
      key: 'migration',
      state: 'done',
      at: 42,
      appVersion: '0.17.5',
      counts: { healthPlans: 1, workouts: 4, healthCurrent: 1, bodyMetrics: 3, exercisePrefs: 3, healthBroken: 0 },
      broken: 0,
    });
    expect(snapshotOf(storage)).toEqual(before);
    const store = await dexieOf(database);
    expect(norm(store.exportAll())).toEqual(norm(old.exportAll()));
    expect(store.currentSession()?.exercises[0].sets[0].done).toBe(true);
    expect(store.snapshot().storageError).toBeNull();
  });

  it('chạy lại, hay hai cửa sổ (hai OrbitDB) chép cùng lúc: chỉ chép một lần, không có dòng trùng', async () => {
    const { storage } = await legacyStorage();
    const { name, database } = testDb();
    const other = new OrbitDB(name);
    const [a, b] = await Promise.all([migrateHealth(database, storage), migrateHealth(other, storage)]);
    expect(a).toEqual(b);
    expect(a?.state).toBe('done');
    expect(await counts(database)).toEqual([1, 4, 1, 3, 3, 0]);
    expect(await migrateHealth(database, storage)).toEqual(a);
    expect(await counts(database)).toEqual([1, 4, 1, 3, 3, 0]);
    other.close();
  });

  it('phần hỏng, phần mất mục và các bản .hong vào healthBroken nguyên văn; phần lành vẫn chép; localStorage chỉ đọc vẫn chép được', async () => {
    const { storage, old } = await legacyStorage();
    const good = old.exportAll();
    storage.map.set(`${P}metrics`, '{hỏng');
    storage.map.set(`${P}metrics.hong.5000`, 'bản gốc cũ');
    storage.map.set(`${P}plans.hong`, 'bản v0.17.0');
    const badSession = { ...good.sessions[0], id: 'hong', date: 'hôm qua' };
    const sessionsRaw = sealEnvelope([...good.sessions, badSession]);
    storage.map.set(`${P}sessions`, sessionsRaw);
    const before = snapshotOf(storage);
    storage.readOnly = true;
    const { database } = testDb();
    const marker = await migrateHealth(database, storage);
    expect(snapshotOf(storage)).toEqual(before);
    expect(marker).toMatchObject({ state: 'done', broken: 5 });
    const kept = new Map((await database.healthBroken.toArray()).map((b) => [b.key, b.raw]));
    expect(kept.get(`${P}metrics`)).toBe('{hỏng');
    expect(kept.get(`${P}metrics.hong.5000`)).toBe('bản gốc cũ');
    expect(kept.get(`${P}plans.hong`)).toBe('bản v0.17.0');
    expect(kept.get(`${P}sessions`)).toBe(sessionsRaw);
    expect(JSON.parse(kept.get(`${P}sessions#4`)!)).toEqual(badSession);
    expect(await database.workouts.count()).toBe(4);
    expect(await database.bodyMetrics.count()).toBe(0);
    const store = await dexieOf(database);
    expect(store.exportAll().rawBroken).toHaveLength(5);
    expect(store.plans()).toHaveLength(1);
  });

  it('mã trùng (bản đứng sau thắng) và buổi đang tập đã có trong các buổi đã xong: không có dòng trùng, bản bị bỏ vào healthBroken', async () => {
    const { storage, old } = await legacyStorage();
    const good = old.exportAll();
    const later = { ...good.sessions[1], note: 'bản sau' };
    storage.map.set(`${P}sessions`, sealEnvelope([...good.sessions, later]));
    storage.map.set(`${P}current`, sealEnvelope({ ...good.current!, id: good.sessions[0].id }));
    const { database } = testDb();
    await migrateHealth(database, storage);
    expect(await database.workouts.get(later.id)).toEqual(later);
    expect(await database.workouts.count()).toBe(4);
    expect(await database.healthCurrent.count()).toBe(0);
    const keys = (await database.healthBroken.toArray()).map((b) => b.key).sort();
    expect(keys).toEqual([`${P}current`, `${P}sessions`, `${P}sessions#1`]);
  });

  it('IndexedDB đầy giữa lúc chép: không ghi gì (kể cả dấu), app dùng tiếp localStorage và báo; lần mở sau chép được, cùng dữ liệu', async () => {
    const { storage, old } = await legacyStorage();
    const before = snapshotOf(storage);
    const { database, ctl } = testDb();
    ctl.failTable = 'workouts';
    await expect(migrateHealth(database, storage)).rejects.toMatchObject({});
    expect(await counts(database)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(await database.healthMeta.get('migration')).toBeUndefined();

    const fallback = await openHealthStore(database, storage, () => migrateHealth(database, storage), { watch: false });
    expect(fallback.notice).toBe('migration');
    expect(norm(fallback.store.exportAll())).toEqual(norm(old.exportAll()));
    expect(snapshotOf(storage)).toEqual(before);
    // Dùng tiếp kho cũ trong lần mở này: một lần cân mới vào localStorage, lần chép sau mang theo.
    await fallback.store.addMetric({ date: '2026-12-02', kg: 71 });

    ctl.failTable = null;
    const next = await openHealthStore(database, storage, () => migrateHealth(database, storage), { watch: false });
    expect(next.notice).toBeUndefined();
    expect(next.store.metrics().map((m) => m.date)).toContain('2026-12-02');
    expect(norm(next.store.exportAll())).toEqual(norm(fallback.store.exportAll()));
    expect((await database.healthMeta.get('migration'))?.key).toBe('migration');
  });

  it('đọc lại trong giao dịch không khớp bản đọc từ localStorage: hủy cả lần chép, không có dấu', async () => {
    const { storage } = await legacyStorage();
    const { database, ctl } = testDb();
    ctl.tamper = { table: 'bodyMetrics', fn: (r) => ({ ...r, kg: 1 }) };
    await expect(migrateHealth(database, storage)).rejects.toThrow(/không khớp/);
    ctl.tamper = null;
    expect(await counts(database)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(await database.healthMeta.count()).toBe(0);
  });

  it('iOS cắt kết nối lúc chép: mở lại kho, thử lại một lần thì chép được', async () => {
    const { storage } = await legacyStorage();
    const { database, ctl } = testDb();
    ctl.lost = 1;
    expect((await migrateHealth(database, storage))?.state).toBe('done');
    expect(await counts(database)).toEqual([1, 4, 1, 3, 3, 0]);
  });

  it('bảng đã có dữ liệu (khôi phục sao lưu trước khi chép được): dấu skipped, không chép, không đụng bảng hay khóa cũ', async () => {
    const { storage } = await legacyStorage();
    const before = snapshotOf(storage);
    const { database } = testDb();
    await database.bodyMetrics.put({ id: 'tu-file', date: '2026-12-01', kg: 80 });
    expect(await migrateHealth(database, storage)).toMatchObject({ state: 'skipped' });
    expect(await counts(database)).toEqual([0, 0, 0, 1, 0, 0]);
    expect(snapshotOf(storage)).toEqual(before);
  });

  it('không có khóa cũ: dấu none; không đọc được localStorage: không chép, không ghi dấu (lần mở sau đọc lại)', async () => {
    const empty = testDb().database;
    const storage = new FakeStorage();
    storage.map.set('orbit.khac', 'x');
    storage.map.set('orbit.healthRest', '{}');
    expect(await migrateHealth(empty, storage)).toMatchObject({ state: 'none' });
    const blocked = testDb().database;
    expect(await migrateHealth(blocked, null)).toBeNull();
    expect(await blocked.healthMeta.count()).toBe(0);
    const throwing = { ...new FakeStorage(), get length(): number { throw new DOMException('chặn', 'SecurityError'); } } as unknown as StorageLike;
    expect(await migrateHealth(blocked, throwing)).toBeNull();
    expect(await blocked.healthMeta.count()).toBe(0);
  });

  it('ensureHealthMigrated chạy một lần mỗi lần mở app: gọi lại trả đúng Promise cũ', () => {
    const a = ensureHealthMigrated();
    expect(ensureHealthMigrated()).toBe(a);
  });
});

describe('M-32: Xóa toàn bộ dữ liệu không để dữ liệu cũ quay lại', () => {
  it('sau khi đã chép: xóa bảng và rev, giữ dấu, xóa khóa cũ và cờ giao diện; khóa cũ còn sót cũng không được chép lại', async () => {
    const { storage } = await legacyStorage();
    storage.map.set('orbit.healthEarly', `${TODAY}|5`);
    storage.map.set('orbit.khac', 'giữ');
    await wipeAllData(null);
    await db.healthMeta.clear();
    const marker = await migrateHealth(db, storage);
    expect(marker?.state).toBe('done');
    await db.healthMeta.put({ key: 'rev', by: 'w-1', at: 1 });
    const legacy = snapshotOf(storage).filter(([k]) => k.startsWith(P));

    await wipeAllData(storage);
    expect(await counts(db)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(await db.healthMeta.toArray()).toEqual([marker]);
    expect([...storage.map.keys()]).toEqual(['orbit.khac']);

    // Khóa cũ sót lại (xóa không được): mở lại app không chép gì.
    for (const [k, v] of legacy) storage.map.set(k, v);
    expect(await migrateHealth(db, storage)).toEqual(marker);
    expect(await counts(db)).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it('xóa trước khi kịp chép (đang dùng kho cũ), localStorage không cho xóa: ghi dấu none, lần mở sau không chép khóa cũ', async () => {
    const { storage } = await legacyStorage();
    await wipeAllData(null);
    await db.healthMeta.clear();
    storage.readOnly = true;
    await wipeAllData(storage);
    expect(await db.healthMeta.get('migration')).toMatchObject({ state: 'none' });
    expect(storage.map.size).toBeGreaterThan(0);
    expect((await migrateHealth(db, storage))?.state).toBe('none');
    expect(await counts(db)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});
