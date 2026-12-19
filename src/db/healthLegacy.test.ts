import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { nextSession } from '../domain/health/engine';
import { sealEnvelope, type HealthExport } from '../domain/health/storeCore';
import type { Session } from '../domain/health/types';
import { seedDemo } from '../features/health/devSeed';
import { createDexieHealthStore } from '../features/health/dexieStore';
import {
  HealthMovedError,
  HealthWriteError,
  createHealthFacade,
  openHealthStore,
  type HealthStore,
} from '../features/health/store';
import { createLocalHealthStore } from '../features/health/fixtures/legacyStore';
import { dropTestDbs, testDb } from './fixtures/healthTestDb';
import { HEALTH_KEY_PREFIX, UI_KEYS, keepMigrationMarker, removeHealthKeys, type StorageLike } from './healthKeys';
import { cleanupLegacyHealth, ensureHealthMigrated, migrateHealth, noteHealthBackup, rememberMigration } from './healthLegacy';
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
    const lost: number[] = [];
    const marker = await migrateHealth(database, storage, { now: () => 42, appVersion: '0.17.5', onCopied: (n) => lost.push(n) });
    expect(lost).toEqual([0]);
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
    const lost: number[] = [];
    const marker = await migrateHealth(database, storage, { onCopied: (n) => lost.push(n) });
    expect(snapshotOf(storage)).toEqual(before);
    expect(marker).toMatchObject({ state: 'done', broken: 5 });
    // Bị bỏ hay bị sửa: phần metrics, phần sessions và buổi hỏng; hai bản .hong có từ trước không tính. Đã có dấu thì không báo lại.
    expect(lost).toEqual([3]);
    await migrateHealth(database, storage, { onCopied: (n) => lost.push(n) });
    expect(lost).toEqual([3]);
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

  it('lần chép bỏ mất một phần dữ liệu cũ: kho mở ra báo corrupt (một lần, lần mở sau không báo); chép lành thì không báo', async () => {
    const { storage, old } = await legacyStorage();
    const good = old.exportAll();
    storage.map.set(`${P}sessions`, sealEnvelope([...good.sessions, { ...good.sessions[0], id: 'hong', date: 'hôm qua' }]));
    const { database } = testDb();
    let lost = false;
    const migrate = () => migrateHealth(database, storage, { onCopied: (n) => (lost = n > 0) });
    const first = await openHealthStore(database, storage, migrate, { watch: false, lost: () => lost });
    expect(first.notice).toBe('corrupt');
    expect(first.store.sessions(good.plans[0].id).filter((s) => s.status === 'xong')).toHaveLength(4);
    lost = false;
    const next = await openHealthStore(database, storage, migrate, { watch: false, lost: () => lost });
    expect(next.notice).toBeUndefined();

    const clean = await legacyStorage();
    const other = testDb();
    let cleanLost = false;
    const opened = await openHealthStore(other.database, clean.storage, () => migrateHealth(other.database, clean.storage, { onCopied: (n) => (cleanLost = n > 0) }), {
      watch: false,
      lost: () => cleanLost,
    });
    expect(opened.notice).toBeUndefined();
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

  it('IndexedDB đầy giữa lúc chép: không ghi gì (kể cả dấu); kho báo migration, không đọc không ghi localStorage (D-134); lần mở sau chép được, cùng dữ liệu', async () => {
    const { storage, old } = await legacyStorage();
    const before = snapshotOf(storage);
    const { database, ctl } = testDb();
    ctl.failTable = 'workouts';
    await expect(migrateHealth(database, storage)).rejects.toMatchObject({});
    expect(await counts(database)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(await database.healthMeta.get('migration')).toBeUndefined();

    const failed = await openHealthStore(database, storage, () => migrateHealth(database, storage), { watch: false });
    expect(failed.notice).toBe('migration');
    expect(failed.store.snapshot()).toMatchObject({ ready: true, storageError: 'unavailable' });
    expect(failed.store.plans()).toEqual([]);
    // Không còn kho localStorage dự phòng: lệnh ghi bị từ chối (mặt tiền sẽ thử chép lại), localStorage không đổi.
    await expect(failed.store.addMetric({ date: '2026-12-02', kg: 71 })).rejects.toBeInstanceOf(HealthMovedError);
    expect(snapshotOf(storage)).toEqual(before);
    expect(await counts(database)).toEqual([0, 0, 0, 0, 0, 0]);

    ctl.failTable = null;
    const next = await openHealthStore(database, storage, () => migrateHealth(database, storage), { watch: false });
    expect(next.notice).toBeUndefined();
    expect(next.store.metrics().map((m) => m.date)).not.toContain('2026-12-02');
    expect(norm(next.store.exportAll())).toEqual(norm(old.exportAll()));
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

  it('ensureHealthMigrated: gọi lại khi đang chạy trả đúng Promise cũ', () => {
    const a = ensureHealthMigrated();
    expect(ensureHealthMigrated()).toBe(a);
  });
});

describe('M-32: Xóa toàn bộ dữ liệu không để dữ liệu cũ quay lại', () => {
  it('sau khi đã chép: xóa bảng, giữ dấu, rev mới (wipe), xóa khóa cũ và cờ giao diện; khóa cũ còn sót cũng không được chép lại', async () => {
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
    expect(await db.healthMeta.toArray()).toEqual([marker, { key: 'rev', by: 'wipe', at: expect.any(Number) }]);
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

describe('M-32: không bao giờ ghi dữ liệu Sức khỏe vào localStorage (review rv1, D-134)', () => {
  const until = async (ok: () => boolean) => {
    for (let i = 0; i < 100 && !ok(); i += 1) await new Promise((r) => setTimeout(r, 10));
    expect(ok()).toBe(true);
  };
  const facadeOf = (database: OrbitDB, storage: () => StorageLike | null, migrate = () => migrateHealth(database, storage())) =>
    createHealthFacade(() => openHealthStore(database, storage(), migrate, { watch: false }));
  /** Phần Sức khỏe của wipeAllData (src/db/repo.ts), trên một cơ sở dữ liệu thử. */
  const wipe = (d: OrbitDB) =>
    d.transaction('rw', d.tables, async () => {
      for (const t of d.tables) if (t.name !== 'ledgerSums' && t.name !== 'healthMeta') await t.clear();
      await keepMigrationMarker(d, Date.now());
    });

  it('F1: đã có dấu mà đọc dấu hỏng lúc mở: không quay về localStorage cũ; kho IndexedDB báo unavailable, lành lại thì ghi vào IndexedDB, lần mở sau còn', async () => {
    const { storage } = await legacyStorage();
    const { database, ctl } = testDb();
    await migrateHealth(database, storage);
    const dx = await dexieOf(database);
    const cur = dx.currentSession()!;
    await dx.finishSession(cur.id, 'buổi trong IndexedDB');
    const before = snapshotOf(storage);

    ctl.down = true;
    const opened = await openHealthStore(database, storage, () => migrateHealth(database, storage), { watch: false });
    expect(opened.notice).toBeUndefined();
    expect(opened.store.snapshot()).toMatchObject({ ready: true, storageError: 'unavailable' });
    // Không hiện lại buổi đã xong như đang tập (bản localStorage cũ).
    expect(opened.store.currentSession()).toBeNull();
    await expect(opened.store.addMetric({ date: '2026-10-01', kg: 77 })).rejects.toBeInstanceOf(HealthWriteError);
    ctl.down = false;
    await opened.store.addMetric({ date: '2026-10-02', kg: 77 });
    expect(opened.store.currentSession()).toBeNull();
    expect(snapshotOf(storage)).toEqual(before);

    const next = await openHealthStore(database, storage, () => migrateHealth(database, storage), { watch: false });
    expect(next.store.metrics().map((m) => m.date)).toContain('2026-10-02');
    expect(next.store.metrics().map((m) => m.date)).not.toContain('2026-10-01');
    expect(next.store.sessions(cur.planId).find((s) => s.id === cur.id)?.status).toBe('xong');
  });

  it('F1: lần chép bị từ chối hay chưa đọc được localStorage thì lần gọi sau chép lại, ngay trong lần mở app; có dấu rồi thì nhớ', async () => {
    let calls = 0;
    let result: 'loi' | 'null' | 'dau' = 'loi';
    const ensure = rememberMigration(async () => {
      calls += 1;
      if (result === 'loi') throw new Error('IndexedDB chập chờn');
      return result === 'null' ? null : ({ key: 'migration', state: 'none', at: 1 } as const);
    });
    const a = ensure();
    expect(ensure()).toBe(a);
    await expect(a).rejects.toThrow('chập chờn');
    result = 'null';
    expect(await ensure()).toBeNull();
    result = 'dau';
    const b = ensure();
    expect(await b).toMatchObject({ state: 'none' });
    expect(ensure()).toBe(b);
    expect(calls).toBe(3);
  });

  it('F1: chép hỏng rồi chép lại được trong cùng lần mở (lúc rảnh): lệnh ghi trong lúc hỏng bị từ chối, không vào đâu; hai lần tích không chờ nhau sau đó đều vào IndexedDB, không vào localStorage', async () => {
    const { storage, old } = await legacyStorage();
    const { database, ctl } = testDb();
    ctl.failTable = 'workouts';
    const ensure = rememberMigration(() => migrateHealth(database, storage));
    const facade = facadeOf(database, () => storage, ensure);
    await facade.whenReady!();
    expect(facade.snapshot().storageError).toBe('migration');
    const legacyBefore = snapshotOf(storage);
    // Lệnh ghi thử chép lại một lần (vẫn hỏng) rồi báo "chưa lưu được"; không ghi vào localStorage.
    await expect(facade.addMetric({ date: '2026-12-03', kg: 72 })).rejects.toBeInstanceOf(HealthWriteError);
    expect(snapshotOf(storage)).toEqual(legacyBefore);
    ctl.failTable = null;
    // App gọi lại lúc rảnh (migrateHealthWhenIdle): lần này chép được.
    expect(await ensure()).toMatchObject({ state: 'done' });
    const legacy = snapshotOf(storage);

    // Kho của mặt tiền chưa đọc lại (không nghe dấu): buổi đang tập lấy từ dữ liệu cũ; lệnh ghi đầu tiên đọc lại rồi mới ghi.
    const cur = old.currentSession()!;
    expect(cur.exercises[0].sets.length).toBeGreaterThanOrEqual(3);
    const tick = (i: number) => (s: Session): Session => ({
      ...s,
      exercises: s.exercises.map((l, k) => (k === 0 ? { ...l, sets: l.sets.map((y, j) => (j === i ? { ...y, done: true } : y)) } : l)),
    });
    const t1 = facade.updateCurrent(cur.id, tick(1));
    const t2 = facade.updateCurrent(cur.id, tick(2));
    await Promise.all([t1, t2]);
    expect(snapshotOf(storage)).toEqual(legacy);
    expect(facade.snapshot().storageError).toBeNull();
    expect(facade.currentSession()!.exercises[0].sets.slice(0, 3).map((x) => x.done)).toEqual([true, true, true]);
    const next = await dexieOf(database);
    expect(next.currentSession()!.exercises[0].sets.slice(0, 3).map((x) => x.done)).toEqual([true, true, true]);
    expect(next.metrics().map((m) => m.date)).not.toContain('2026-12-03');
  });

  it('F2: chép hỏng rồi Xóa toàn bộ dữ liệu: mặt tiền sang kho IndexedDB có dấu, lệnh ghi sau đó còn ở lần mở sau, không ghi gì vào localStorage', async () => {
    const storage = new FakeStorage();
    await seedDemo(TODAY, createLocalHealthStore(storage));
    const { database, ctl } = testDb();
    ctl.failTable = 'workouts';
    const facade = facadeOf(database, () => storage);
    await facade.whenReady!();
    expect(facade.snapshot().storageError).toBe('migration');
    expect(facade.plans()).toEqual([]);
    ctl.failTable = null;

    // Như SettingsPage: wipeAllData() rồi healthStore.clearAll().
    await wipe(database);
    removeHealthKeys(storage);
    await facade.clearAll();
    expect(facade.snapshot()).toMatchObject({ ready: true, storageError: null });
    expect(facade.plans()).toEqual([]);
    await facade.addMetric({ date: TODAY, kg: 66 });
    expect([...storage.map.keys()].filter((k) => k.startsWith(P))).toEqual([]);

    const next = await openHealthStore(database, storage, () => migrateHealth(database, storage), { watch: false });
    expect(next.store.metrics().map((m) => m.kg)).toEqual([66]);
  });

  it('F2: kho mở lúc chép hỏng dùng thẳng (không qua mặt tiền), trước và sau khi có dấu: không lệnh ghi nào chạm localStorage', async () => {
    const storage = new FakeStorage();
    await seedDemo(TODAY, createLocalHealthStore(storage));
    const { database, ctl } = testDb();
    ctl.failTable = 'workouts';
    const fb = await openHealthStore(database, storage, () => migrateHealth(database, storage), { watch: false });
    expect(fb.notice).toBe('migration');
    ctl.failTable = null;
    const before = snapshotOf(storage);
    await expect(fb.store.addMetric({ date: TODAY, kg: 66 })).rejects.toBeInstanceOf(HealthMovedError);
    expect(snapshotOf(storage)).toEqual(before);
    await wipe(database);
    // Đã có dấu (`none`, do xóa sạch): kho IndexedDB ghi được, vào IndexedDB.
    await fb.store.addMetric({ date: TODAY, kg: 66 });
    expect(snapshotOf(storage)).toEqual(before);
    expect(await database.bodyMetrics.count()).toBe(1);
  });

  it('F3: cửa sổ khác xóa sạch khi kho này chưa ghi lần nào từ lúc chép: kho đọc lại về rỗng; lệnh ghi chưa kịp đọc lại không làm sống lại dữ liệu cũ', async () => {
    const { storage } = await legacyStorage();
    const { database, name } = testDb();
    await migrateHealth(database, storage);
    expect(await database.healthMeta.get('rev')).toMatchObject({ by: 'migration' });
    const watching = createDexieHealthStore(database, { watch: true, storeId: 'A' });
    await watching.load();
    // Kho không nghe thay đổi: chỉ lệnh ghi (kiểm `rev` trong giao dịch) phát hiện.
    const stale = await dexieOf(database);
    expect(watching.snapshot().data.sessions.length).toBeGreaterThan(0);
    const other = new OrbitDB(name);
    try {
      await wipe(other);
      await until(() => watching.snapshot().data.sessions.length === 0 && watching.currentSession() === null);
      await stale.addMetric({ date: TODAY, kg: 70 });
      expect(stale.plans()).toEqual([]);
      expect(stale.currentSession()).toBeNull();
      const left = await Promise.all([other.healthPlans.count(), other.workouts.count(), other.healthCurrent.count(), other.bodyMetrics.count()]);
      expect(left).toEqual([0, 0, 0, 1]);
    } finally {
      watching.close();
      other.close();
    }
  });

  it('F4: không đọc được localStorage và chưa có dấu: kho không ghi, báo unavailable; đọc được lại thì lần ghi sau chép đủ trước (không phải skipped)', async () => {
    const { storage, old } = await legacyStorage();
    const { database } = testDb();
    const first = await openHealthStore(database, null, () => migrateHealth(database, null), { watch: false });
    expect(first.store.snapshot()).toMatchObject({ ready: true, storageError: 'unavailable' });
    expect(first.store.plans()).toEqual([]);
    await expect(first.store.addMetric({ date: TODAY, kg: 66 })).rejects.toBeInstanceOf(HealthMovedError);

    let readable: StorageLike | null = null;
    const facade = facadeOf(database, () => readable);
    await facade.whenReady!();
    expect(facade.snapshot().storageError).toBe('unavailable');
    await expect(facade.addMetric({ date: TODAY, kg: 66 })).rejects.toBeInstanceOf(HealthWriteError);
    expect(await counts(database)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(await database.healthMeta.count()).toBe(0);

    // Cùng lần mở, localStorage đọc được lại: lệnh ghi kế tiếp chép trước rồi mới ghi.
    readable = storage;
    await facade.addMetric({ date: '2026-12-05', kg: 66 });
    expect(await database.healthMeta.get('migration')).toMatchObject({ state: 'done' });
    expect(facade.snapshot().storageError).toBeNull();
    expect(facade.plans()).toHaveLength(old.plans().length);
    expect(facade.currentSession()?.id).toBe(old.currentSession()!.id);
    expect(facade.metrics()).toHaveLength(old.metrics().length + 1);
  });
});

describe('M-32: mặt tiền đổi kho đúng lúc và đúng thứ tự (review rv3)', () => {
  const until = async (ok: () => boolean) => {
    for (let i = 0; i < 100 && !ok(); i += 1) await new Promise((r) => setTimeout(r, 10));
    expect(ok()).toBe(true);
  };
  /** Mặt tiền mở lúc lần chép đầu hỏng (đầy ở workouts): báo migration, chưa có gì; `migrate` chép lại được. */
  async function onFallback(watch: boolean) {
    const { storage, old } = await legacyStorage();
    const t = testDb();
    t.ctl.failTable = 'workouts';
    const migrate = rememberMigration(() => migrateHealth(t.database, storage));
    const facade = createHealthFacade(() => openHealthStore(t.database, storage, migrate, { watch }));
    await facade.whenReady!();
    expect(facade.snapshot().storageError).toBe('migration');
    t.ctl.failTable = null;
    return { storage, old, ...t, migrate, facade };
  }

  it('N1: chép lại được lúc rảnh sau lần chép hỏng: mặt tiền sang kho có dấu ngay, không đợi lệnh ghi, dữ liệu cũ hiện lên; khôi phục sau đó hiện lên màn', async () => {
    const { database, migrate, facade } = await onFallback(true);
    expect(facade.metrics()).toEqual([]);
    await migrate();
    await until(() => facade.snapshot().storageError === null);
    expect(facade.metrics().length).toBeGreaterThan(0);
    // Khôi phục sao lưu (thay bảng, ghi rev "backup") mà không có lệnh ghi nào từ màn: màn thấy dữ liệu mới.
    await database.transaction('rw', database.bodyMetrics, database.healthMeta, async () => {
      await database.bodyMetrics.clear();
      await database.bodyMetrics.put({ id: 'khoi-phuc', date: '2026-12-10', kg: 69 });
      await database.healthMeta.put({ key: 'rev', by: 'backup', at: Date.now() });
    });
    await until(() => facade.metrics().length === 1);
    expect(facade.metrics()[0].id).toBe('khoi-phuc');
  });

  it('N4: lệnh ghi gọi ra ngay lúc mặt tiền đổi kho đứng sau các lần tích đã xếp trước: không lần tích nào mất, buổi xong có đủ hiệp', async () => {
    const { storage, old, database, migrate, facade } = await onFallback(false);
    // Kho mở lúc chép hỏng không đọc gì: buổi đang tập lấy từ dữ liệu cũ (sẽ có sau khi chép).
    expect(facade.currentSession()).toBeNull();
    const cur = old.currentSession()!;
    await migrate();
    const legacy = snapshotOf(storage);
    const todo = cur.exercises.flatMap((l, i) => l.sets.map((y, k) => (y.done ? null : ([i, k] as const)))).filter((x) => x !== null).slice(0, 10);
    const already = cur.exercises.flatMap((l) => l.sets.filter((y) => y.done)).length;
    expect(todo.length).toBeGreaterThanOrEqual(5);
    let finished: Promise<unknown> | null = null;
    const stop = facade.subscribe(() => {
      // Lần báo đầu sau khi đổi kho: chạm Xong buổi ngay trong lúc đó.
      if (!finished && facade.snapshot().storageError !== 'migration') finished = facade.finishSession(cur.id, 'chạm ngay lúc đổi kho');
    });
    const tick = ([i, k]: readonly [number, number]) => (s: Session): Session => ({
      ...s,
      exercises: s.exercises.map((l, a) => (a === i ? { ...l, sets: l.sets.map((y, b) => (b === k ? { ...y, done: true } : y)) } : l)),
    });
    const results = await Promise.all(todo.map((at) => facade.updateCurrent(cur.id, tick(at))));
    await finished;
    stop();
    expect(finished).not.toBeNull();
    expect(results.every((r) => r !== null)).toBe(true);
    const done = (await database.workouts.get(cur.id))!;
    expect(done.exercises.flatMap((l) => l.sets.filter((y) => y.done)).length).toBe(already + todo.length);
    expect(await database.healthCurrent.count()).toBe(0);
    expect(snapshotOf(storage)).toEqual(legacy);
  });
});

describe('M-32, D-134: xóa khóa localStorage cũ sau khi chép xong và đã sao lưu từ máy này', () => {
  /** Máy đã chép xong (dấu `done` lúc 1.000), localStorage còn dữ liệu cũ, một bản `.hong`, một khóa lạ và các cờ giao diện. */
  async function migrated() {
    const { storage, old } = await legacyStorage();
    storage.setItem(`${P}sessions.hong.5`, '{hỏng');
    storage.setItem(`${P}khoa-la`, 'x');
    storage.setItem(UI_KEYS.rest, '{"sessionId":"s"}');
    storage.setItem(UI_KEYS.cycleEnd, 'plan-1');
    storage.setItem('orbit.status.finance', '1');
    const { database } = testDb();
    const marker = await migrateHealth(database, storage, { now: () => 1_000 });
    expect(marker).toMatchObject({ state: 'done', at: 1_000 });
    return { storage, old, database };
  }
  const legacyKeys = (s: FakeStorage) => [...s.map.keys()].filter((k) => k.startsWith(P));

  it('chưa sao lưu sau lúc chép: không xóa gì', async () => {
    const { storage, database } = await migrated();
    const before = snapshotOf(storage);
    expect(await cleanupLegacyHealth(database, storage)).toBe(0);
    expect(snapshotOf(storage)).toEqual(before);
    expect((await database.healthMeta.get('migration'))).not.toHaveProperty('cleanedAt');
  });

  it('file sao lưu chụp trước lúc chép (chép xong trong lúc chuẩn bị file): không ghi nhận, không xóa', async () => {
    const { storage, database } = await migrated();
    expect(await noteHealthBackup(database, 999)).not.toHaveProperty('backedUpAt');
    expect(await cleanupLegacyHealth(database, storage)).toBe(0);
    expect(legacyKeys(storage).length).toBeGreaterThan(0);
  });

  it('sao lưu sau lúc chép: xóa mọi khóa orbit.health.* (cả .hong, khóa lạ), giữ cờ giao diện và khóa khác; dữ liệu IndexedDB nguyên vẹn; lần sau không xóa gì nữa', async () => {
    const { storage, old, database } = await migrated();
    const n = legacyKeys(storage).length;
    expect(n).toBeGreaterThanOrEqual(7);
    expect(await noteHealthBackup(database, 2_000)).toMatchObject({ state: 'done', backedUpAt: 2_000 });
    // Sao lưu lần nữa: giữ lần đầu.
    expect(await noteHealthBackup(database, 3_000)).toMatchObject({ backedUpAt: 2_000 });
    expect(await cleanupLegacyHealth(database, storage, () => 4_000)).toBe(n);
    expect(legacyKeys(storage)).toEqual([]);
    expect(storage.getItem(UI_KEYS.rest)).toBe('{"sessionId":"s"}');
    expect(storage.getItem(UI_KEYS.cycleEnd)).toBe('plan-1');
    expect(storage.getItem('orbit.status.finance')).toBe('1');
    expect(await database.healthMeta.get('migration')).toMatchObject({ state: 'done', at: 1_000, backedUpAt: 2_000, cleanedAt: 4_000 });
    expect(await database.healthBroken.get(`${P}sessions.hong.5`)).toMatchObject({ raw: '{hỏng' });
    const dx = await dexieOf(database);
    expect(norm(dx.exportAll()).plans).toEqual(norm(old.exportAll()).plans);
    expect(dx.sessions(old.activePlan()!.id).length).toBe(old.sessions(old.activePlan()!.id).length);
    // Mở lại: không chép lại (đã có dấu), không xóa thêm, giờ dọn giữ lần đầu.
    expect(await migrateHealth(database, storage)).toMatchObject({ state: 'done', cleanedAt: 4_000 });
    expect(await cleanupLegacyHealth(database, storage, () => 5_000)).toBe(0);
    expect(await database.healthMeta.get('migration')).toMatchObject({ cleanedAt: 4_000 });
  });

  it('dấu skipped (dữ liệu cũ KHÔNG được chép vì kho đã có dữ liệu) và none: không ghi nhận, không bao giờ xóa', async () => {
    for (const state of ['skipped', 'none'] as const) {
      const { storage } = await legacyStorage();
      const { database } = testDb();
      await database.healthMeta.put({ key: 'migration', state, at: 1_000 });
      const before = snapshotOf(storage);
      expect(await noteHealthBackup(database, 2_000)).not.toHaveProperty('backedUpAt');
      expect(await cleanupLegacyHealth(database, storage)).toBe(0);
      expect(snapshotOf(storage)).toEqual(before);
    }
  });

  it('chưa có dấu, không đọc được localStorage, hay localStorage chặn xóa: không ném, trả 0, lần sau thử lại được', async () => {
    const { storage, database } = await migrated();
    await noteHealthBackup(database, 2_000);
    expect(await cleanupLegacyHealth(database, null)).toBe(0);
    storage.readOnly = true;
    expect(await cleanupLegacyHealth(database, storage)).toBe(0);
    expect(legacyKeys(storage).length).toBeGreaterThan(0);
    expect(await database.healthMeta.get('migration')).not.toHaveProperty('cleanedAt');
    storage.readOnly = false;
    expect(await cleanupLegacyHealth(database, storage)).toBeGreaterThan(0);
    expect(legacyKeys(storage)).toEqual([]);

    const empty = testDb();
    expect(await noteHealthBackup(empty.database, 2_000)).toBeNull();
    expect(await cleanupLegacyHealth(empty.database, new FakeStorage())).toBe(0);
  });
});
