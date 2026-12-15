/**
 * Sao lưu version 4 (v0.17.5, M-32): dữ liệu Sức khỏe vào file sao lưu. Điều không được xảy ra: file của bản cũ (version 1–3,
 * chưa có Sức khỏe) làm mất hay đổi dữ liệu Sức khỏe, hay lựa chọn tracker Sức khỏe, trên máy.
 * Phần chép dữ liệu cũ từ localStorage (healthLegacy.ts) được thay bằng hàm giả: test này chỉ kiểm sao lưu gọi nó đúng lúc,
 * và hợp đồng chung là dấu `migration` của healthMeta. Mặc định hàm giả làm như lần chép thật trên máy không có dữ liệu cũ:
 * ghi dấu `none` nếu chưa có.
 */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BodyMetric, MachineSetup, Session, StoredPlan } from '../domain/health/types';
import type { BackupData, BackupFile } from '../domain/types';
import {
  BACKUP_VERSION,
  BackupError,
  HEALTH_NOT_MOVED,
  backupProblem,
  checkBackup,
  exportBackup,
  hasOwnData,
  healthChangedSince,
  healthCountText,
  healthLostText,
  healthMoved,
  importBackup,
  parseBackupText,
  previewRestore,
  undoImport,
} from './backup';
import fixtureV1 from './fixtures/backup-v1.json';
import fixtureV2 from './fixtures/backup-v2.json';
import fixtureV3 from './fixtures/backup-v3.json';
import fixtureV4 from './fixtures/backup-v4.json';
import * as repo from './repo';
import { db } from './schema';

const migrate = vi.hoisted(() => ({ calls: 0, run: async (): Promise<void> => {} }));
vi.mock('./healthLegacy', () => ({
  ensureHealthMigrated: async () => {
    migrate.calls += 1;
    await migrate.run();
  },
}));

const NOW = new Date('2026-12-16T09:00:00').getTime();
const HOUR = 3_600_000;
const HEALTH = ['healthPlans', 'workouts', 'healthCurrent', 'bodyMetrics', 'exercisePrefs', 'healthBroken'] as const;
const NOTHING_LOST = { workouts: 0, metrics: 0, plans: 0, setups: 0 };

/** Như lần chép thật trên máy không có dữ liệu cũ: chưa có dấu thì ghi dấu `none`. */
const markNone = async (): Promise<void> => {
  if (!(await db.healthMeta.get('migration'))) await db.healthMeta.put({ key: 'migration', state: 'none', at: 1 });
};

beforeEach(async () => {
  migrate.calls = 0;
  migrate.run = markNone;
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
});

function plan(id: string, title: string, active: boolean, importedAt: number): StoredPlan {
  return {
    id,
    importedAt,
    active,
    plan: {
      format: 'orbit.workout',
      version: 1,
      title,
      weeks: 4,
      startDate: '2026-12-01',
      schedule: { daysPerWeek: 2, weekdays: [1, 4] },
      exercises: [
        { id: 'dap-dui', name: 'Đạp đùi', equipment: 'máy', unit: 'kg', step: 5, setup: ['ghế'], regions: ['gối'], cues: [], alternatives: [] },
        { id: 'plank', name: 'Plank', equipment: 'thân người', unit: 'thân', step: 0, setup: [], regions: [], cues: [], alternatives: [] },
      ],
      days: [
        {
          id: 'A',
          name: 'Buổi A',
          items: [
            { exercise: 'dap-dui', sets: 3, reps: [10, 12], load: 50, restSec: 90 },
            { exercise: 'plank', sets: 2, sec: 30, load: null, restSec: 45 },
          ],
        },
      ],
      deloadWeeks: [],
    },
  };
}

function session(id: string, index: number, date: string, startedAt: number, status: Session['status'] = 'xong'): Session {
  const s: Session = {
    id,
    planId: 'p1',
    index,
    date,
    readiness: { kind: 'khỏe' },
    exercises: [{ exercise: 'dap-dui', planned: 'dap-dui', row: 0, sets: [{ reps: 12, load: 50, done: status === 'xong' }] }],
    status,
    startedAt,
  };
  if (status === 'xong') s.finishedAt = startedAt + HOUR;
  return s;
}

/** Dữ liệu Sức khỏe "trên máy" của người dùng: lịch, ba buổi đã tập, một buổi đang tập dở, cân nặng, số chỉnh máy, phần hỏng. */
const myHealth = () => ({
  healthPlans: [plan('p1', 'Lịch của tôi', true, NOW - 30 * 24 * HOUR)],
  workouts: [session('s0', 0, '2026-12-08', NOW - 8 * 24 * HOUR), session('s1', 1, '2026-12-11', NOW - 5 * 24 * HOUR), session('s2', 2, '2026-12-14', NOW - 2 * 24 * HOUR)],
  healthCurrent: [session('s3', 3, '2026-12-16', NOW - HOUR, 'đang tập')],
  bodyMetrics: [{ id: 'm1', date: '2026-12-14', kg: 70.4, waistCm: 82 }] as BodyMetric[],
  exercisePrefs: [{ exercise: 'dap-dui', values: { ghế: '4' }, restSec: 90, note: 'máy gần cửa' }] as MachineSetup[],
  healthBroken: [{ key: 'orbit.health.sessions', raw: '{"v":1,"data":[' }],
});

async function seedHealth(): Promise<ReturnType<typeof myHealth>> {
  const h = myHealth();
  await db.healthPlans.bulkAdd(h.healthPlans);
  await db.workouts.bulkAdd(h.workouts);
  await db.healthCurrent.bulkAdd(h.healthCurrent);
  await db.bodyMetrics.bulkAdd(h.bodyMetrics);
  await db.exercisePrefs.bulkAdd(h.exercisePrefs);
  await db.healthBroken.bulkAdd(h.healthBroken);
  return h;
}

/** Nội dung các bảng Sức khỏe, xếp theo khóa chính. */
async function healthTables(): Promise<Record<(typeof HEALTH)[number], unknown[]>> {
  const out = {} as Record<(typeof HEALTH)[number], unknown[]>;
  for (const name of HEALTH) out[name] = await db.table(name).toCollection().sortBy(db.table(name).schema.primKey.keyPath as string);
  return out;
}

/** Máy đang dùng Sức khỏe: có dữ liệu tài chính, tracker đang mở là Sức khỏe. */
async function seedDevice(): Promise<ReturnType<typeof myHealth>> {
  await repo.ensureSeed(NOW);
  await repo.addTransaction({ kind: 'expense', amount: 45_000, categoryId: 'an-uong', date: '2026-12-15', note: 'phở' }, NOW);
  await repo.updateSettings({ onboardingDone: true, activeTracker: 'health' });
  return seedHealth();
}

const v4 = () => structuredClone(fixtureV4) as unknown as BackupFile;

/** Sửa một bản sao của file mẫu version 4 rồi kiểm: trả lời báo lỗi, hoặc null nếu file được nhận. */
function problemOf(edit: (d: BackupData) => void): string | null {
  const f = v4();
  edit(f.data);
  try {
    parseBackupText(JSON.stringify(f));
    return null;
  } catch (e) {
    expect(e).toBeInstanceOf(BackupError);
    return (e as Error).message;
  }
}

describe('sao lưu version 4: Sức khỏe trong file sao lưu (M-32)', () => {
  it('file mẫu version 4 đọc được trọn: không trường lạ, không làm tròn; khôi phục rồi xuất lại đúng từng dòng, kể cả trường dành sẵn', async () => {
    expect(BACKUP_VERSION).toBe(4);
    const checked = parseBackupText(JSON.stringify(fixtureV4));
    expect([checked.unknown, checked.invalid, checked.rounded, checked.noHealth]).toEqual([[], [], 0, false]);
    await importBackup(checked);
    const after = await exportBackup(fixtureV4.exportedAt);
    for (const name of HEALTH) expect(after.data[name], name).toStrictEqual(fixtureV4.data[name]);
    // Lần sao lưu gần nhất là lúc xuất file (như mọi lần khôi phục); còn lại y như file.
    expect(after).toStrictEqual({ ...fixtureV4, data: { ...fixtureV4.data, settings: [{ ...fixtureV4.data.settings[0]!, lastBackupAt: fixtureV4.exportedAt }] } });
    expect((await repo.getSettings()).activeTracker).toBe('health');
    // Các trường dành sẵn còn nguyên sau khi qua kho.
    const s1 = await db.workouts.get('s-1');
    expect([s1?.kind, s1?.editedAt, s1?.exercises[0]?.group, s1?.exercises[0]?.note, s1?.exercises[2]?.extra]).toEqual([
      'lịch',
      fixtureV4.data.workouts[1]!.editedAt,
      'siêu hiệp 1',
      'đệm chân nấc 3',
      true,
    ]);
    expect(s1?.exercises[0]?.sets.map((x) => [x.kind, x.extra])).toEqual([
      ['khởi động', undefined],
      [undefined, undefined],
      ['kiệt', undefined],
      ['drop', true],
    ]);
    expect(await db.bodyMetrics.get('m2')).toEqual({ id: 'm2', date: '2026-12-14', kg: 70.6, waistCm: 83.5 });
    expect(await db.exercisePrefs.get('gap-dui-may')).toEqual({ exercise: 'gap-dui-may', values: { 'đệm chân': '3' }, unit: 'nấc', step: 1, restSec: 75, note: 'Máy số 2, gần cửa sổ' });
  });

  it('xuất → xóa sạch → khôi phục: Sức khỏe về đúng như cũ; bảng healthMeta không bao giờ vào file', async () => {
    const h = await seedDevice();
    await db.healthMeta.bulkPut([
      { key: 'migration', state: 'done', at: NOW - HOUR, counts: { workouts: 3 } },
      { key: 'rev', by: 'cua-so-1', at: 1 },
    ]);
    const before = await exportBackup(NOW);
    expect(Object.keys(before.data)).not.toContain('healthMeta');
    expect(JSON.stringify(before)).not.toContain('cua-so-1');
    for (const name of HEALTH) expect(before.data[name], name).toStrictEqual(h[name]);
    expect(backupProblem(JSON.stringify(before))).toBeNull();

    await db.transaction('rw', db.tables, async () => {
      for (const t of db.tables) await t.clear();
    });
    await importBackup(parseBackupText(JSON.stringify(before)));
    // Khôi phục ghi lần sao lưu gần nhất là lúc xuất file; còn lại y như cũ.
    expect(await exportBackup(NOW)).toStrictEqual({ ...before, data: { ...before.data, settings: [{ ...before.data.settings[0]!, lastBackupAt: NOW }] } });
    // Kho Sức khỏe đang mở thấy `rev` của khôi phục thì đọc lại.
    expect(await db.healthMeta.get('rev')).toMatchObject({ key: 'rev', by: 'backup' });
  });

  it('file version 1, 2, 3 (chưa có Sức khỏe): khôi phục thay Tài chính, Thói quen; Sức khỏe và tracker Sức khỏe trên máy giữ nguyên, không ghi gì vào bảng Sức khỏe', async () => {
    for (const [name, fixture, txs] of [
      ['version 1', fixtureV1, 6],
      ['version 2', fixtureV2, 6],
      ['version 3', fixtureV3, 11],
    ] as const) {
      await db.transaction('rw', db.tables, async () => {
        for (const t of db.tables) await t.clear();
      });
      await seedDevice();
      await db.healthMeta.put({ key: 'rev', by: 'cua-so-1', at: 1 });
      const health = await healthTables();
      const checked = parseBackupText(JSON.stringify(fixture));
      expect(checked.noHealth, name).toBe(true);
      expect(checked.file.version, name).toBe(4);
      expect(HEALTH.map((t) => checked.file.data[t]), name).toEqual(HEALTH.map(() => []));
      const snapshot = await importBackup(checked);
      expect(await db.transactions.count(), name).toBe(txs);
      expect(await healthTables(), name).toStrictEqual(health);
      expect((await repo.getSettings()).activeTracker, name).toBe('health');
      // Bảng Sức khỏe không bị ghi: kho Sức khỏe đang mở không phải đọc lại.
      expect(await db.healthMeta.get('rev'), name).toEqual({ key: 'rev', by: 'cua-so-1', at: 1 });
      // Bản chụp để Hoàn tác hay tải về vẫn có đủ Sức khỏe.
      expect(snapshot.version).toBe(4);
      expect(snapshot.data.workouts).toHaveLength(3);
      expect(snapshot.data.healthCurrent).toHaveLength(1);
    }
  });

  it('file version 2 có tracker Thói quen: máy đang ở Sức khỏe thì giữ Sức khỏe, máy ở Tài chính thì theo file như trước', async () => {
    await seedDevice();
    await importBackup(parseBackupText(JSON.stringify(fixtureV2)));
    expect((await repo.getSettings()).activeTracker).toBe('health');
    await repo.updateSettings({ activeTracker: 'finance' });
    await importBackup(parseBackupText(JSON.stringify(fixtureV2)));
    expect((await repo.getSettings()).activeTracker).toBe('habits');
    expect(await db.workouts.count()).toBe(3);
  });

  it('file version 4: Sức khỏe trên máy được thay bằng của file, tracker theo file', async () => {
    await seedDevice();
    await repo.updateSettings({ activeTracker: 'habits' });
    await importBackup(parseBackupText(JSON.stringify(fixtureV4)));
    expect((await db.workouts.toArray()).map((s) => s.id).sort()).toEqual(['s-0', 's-1', 's-cu']);
    expect((await db.healthCurrent.toArray()).map((s) => s.id)).toEqual(['s-2']);
    expect(await db.bodyMetrics.count()).toBe(2);
    expect((await db.healthBroken.toArray()).map((b) => b.key)).toEqual(['orbit.health.metrics.hong']);
    expect((await repo.getSettings()).activeTracker).toBe('health');
  });

  it('ghi bảng Sức khỏe lỗi giữa chừng (máy hết chỗ): cả lần khôi phục không đổi gì, kể cả phần Tài chính đã ghi trước đó', async () => {
    await seedDevice();
    const before = await exportBackup(NOW);
    // Bảng Sức khỏe ghi sau mọi bảng Tài chính: lỗi ở đây là lúc Tài chính đã bị xóa và ghi lại trong giao dịch.
    const proto = Object.getPrototypeOf(db.bodyMetrics) as { bulkAdd: (this: { name: string }, ...args: unknown[]) => unknown };
    const original = proto.bulkAdd;
    const fail = vi.spyOn(proto, 'bulkAdd').mockImplementation(function (this: { name: string }, ...args: unknown[]) {
      return this.name === 'bodyMetrics' ? Promise.reject(new DOMException('quota', 'QuotaExceededError')) : original.apply(this, args);
    });
    await expect(importBackup(parseBackupText(JSON.stringify(fixtureV4)))).rejects.toThrow();
    expect(fail).toHaveBeenCalled();
    fail.mockRestore();
    expect(await exportBackup(NOW)).toStrictEqual(before);
    expect(await db.healthMeta.get('rev')).toBeUndefined();
  });

  it('Hoàn tác file version 4: Sức khỏe về đúng như trước; Hoàn tác của Hoàn tác về lại Sức khỏe của file', async () => {
    await seedDevice();
    const before = await exportBackup(NOW);
    const snapshot = await importBackup(parseBackupText(JSON.stringify(fixtureV4)));
    expect(snapshot.data).toStrictEqual(before.data);
    const afterImport = await healthTables();
    await db.healthMeta.delete('rev');
    const replaced = await undoImport(snapshot);
    expect(await exportBackup(NOW)).toStrictEqual(before);
    expect(await db.healthMeta.get('rev')).toMatchObject({ by: 'backup' });
    await undoImport(replaced);
    expect(await healthTables()).toStrictEqual(afterImport);
    expect(await db.transactions.count()).toBe(2);
  });

  it('trước khi Hoàn tác file có Sức khỏe: đếm buổi tập, lần cân, lịch, số chỉnh máy lưu hay đổi sau lúc khôi phục (Hoàn tác sẽ bỏ) để hỏi lại; không có thì 0', async () => {
    await seedDevice();
    const checked = parseBackupText(JSON.stringify(fixtureV4));
    await importBackup(checked);
    const changed = async () => healthChangedSince(checked.file.data, (await exportBackup(NOW)).data);
    expect(await changed()).toEqual(NOTHING_LOST);
    expect(healthCountText(await changed())).toBe('');
    // Tập xong buổi đang dở của file, bắt đầu buổi mới, sửa một buổi cũ.
    await db.transaction('rw', db.workouts, db.healthCurrent, async () => {
      const cur = (await db.healthCurrent.get('s-2'))!;
      await db.workouts.add({ ...cur, status: 'xong', finishedAt: NOW });
      await db.healthCurrent.delete('s-2');
      await db.healthCurrent.add(session('s-3', 3, '2026-12-16', NOW + HOUR, 'đang tập'));
    });
    await db.workouts.update('s-0', { note: 'Sửa sau khi khôi phục' });
    expect(await changed()).toEqual({ ...NOTHING_LOST, workouts: 3 });
    // Cân thêm, cân lại cùng ngày, nhập lịch mới, đổi lịch đang dùng (không tính), ghi số chỉnh máy bài mới.
    await db.bodyMetrics.add({ id: 'm9', date: '2026-12-16', kg: 70 });
    await db.bodyMetrics.update('m1', { kg: 71 });
    await db.healthPlans.add(plan('p2', 'Lịch mới', false, NOW));
    await db.healthPlans.update('p-cu', { active: true });
    await db.exercisePrefs.add({ exercise: 'plank', values: {}, restSec: 60 });
    expect(await changed()).toEqual({ workouts: 3, metrics: 2, plans: 1, setups: 1 });
    expect(healthCountText(await changed())).toBe('3 buổi tập, 2 lần cân, 1 lịch, 1 số chỉnh máy');
    expect(healthCountText({ ...NOTHING_LOST, metrics: 1 })).toBe('1 lần cân');
  });

  it('Hoàn tác file chưa có Sức khỏe không đụng tới Sức khỏe: buổi tập ghi sau lúc khôi phục không mất, cả khi làm lại', async () => {
    await seedDevice();
    const financeBefore = (await exportBackup(NOW)).data.transactions;
    const snapshot = await importBackup(parseBackupText(JSON.stringify(fixtureV3)));
    // Tập xong một buổi sau khi khôi phục.
    await db.transaction('rw', db.workouts, db.healthCurrent, async () => {
      const cur = (await db.healthCurrent.get('s3'))!;
      await db.workouts.add({ ...cur, status: 'xong', finishedAt: NOW + HOUR });
      await db.healthCurrent.delete('s3');
    });
    const health = await healthTables();
    await db.healthMeta.put({ key: 'rev', by: 'cua-so-1', at: 2 });
    const replaced = await undoImport(snapshot, { keepHealth: true });
    expect((await exportBackup(NOW)).data.transactions).toStrictEqual(financeBefore);
    expect(await healthTables()).toStrictEqual(health);
    expect(await db.workouts.count()).toBe(4);
    await undoImport(replaced, { keepHealth: true });
    expect(await db.transactions.count()).toBe(11);
    expect(await healthTables()).toStrictEqual(health);
    expect(await db.healthMeta.get('rev')).toEqual({ key: 'rev', by: 'cua-so-1', at: 2 });
  });

  it('từ chối dòng Sức khỏe hỏng, kèm tên bảng, số dòng, ngày hay tên lịch; kiểm xong trước khi xóa gì', async () => {
    const w = (d: BackupData, i: number) => d.workouts[i] as unknown as Record<string, unknown> & Session;
    expect(problemOf((d) => ((w(d, 1).exercises[0]!.sets[0] as { reps: unknown }).reps = 'mười'))).toBe(
      'File sao lưu bị lỗi ở buổi tập thứ 2 (09/12/2026): không đọc được.',
    );
    expect(problemOf((d) => (w(d, 0).date = 'hôm qua'))).toBe('File sao lưu bị lỗi ở buổi tập thứ 1: không đọc được.');
    expect(problemOf((d) => (w(d, 2).status = 'đang tập'))).toBe('File sao lưu bị lỗi ở buổi tập thứ 3 (24/11/2026): chưa xong.');
    expect(problemOf((d) => (d.healthCurrent[0]!.status = 'xong'))).toBe('File sao lưu bị lỗi ở buổi đang tập thứ 1 (15/12/2026): không phải buổi đang tập.');
    expect(problemOf((d) => d.healthCurrent.push({ ...d.healthCurrent[0]!, id: 's-9' }))).toBe(
      'File sao lưu bị lỗi ở buổi đang tập thứ 2 (15/12/2026): chỉ được có một buổi đang tập.',
    );
    expect(problemOf((d) => (d.healthCurrent[0]!.id = 's-0'))).toBe('File sao lưu bị lỗi ở buổi đang tập thứ 1 (15/12/2026): trùng mã với một buổi tập đã xong.');
    expect(problemOf((d) => (d.bodyMetrics[1]!.kg = 700))).toBe('File sao lưu bị lỗi ở lần cân thứ 2 (14/12/2026): không đọc được.');
    expect(problemOf((d) => ((d.exercisePrefs[0] as { values: unknown }).values = '4'))).toBe('File sao lưu bị lỗi ở số chỉnh máy thứ 1 (dap-dui-may): không đọc được.');
    expect(problemOf((d) => ((d.healthPlans[1]!.plan as { format: string }).format = 'khac'))).toBe('File sao lưu bị lỗi ở lịch tập thứ 2 (Toàn thân 3 buổi): không đọc được.');
    // Một bài hỏng trong lịch: bỏ bài đó và hai dòng lịch của nó là ba phần hỏng; khôi phục không nhận lịch nửa vời.
    expect(problemOf((d) => ((d.healthPlans[1]!.plan.exercises[2] as { name: unknown }).name = 3))).toBe(
      'File sao lưu bị lỗi ở lịch tập thứ 2 (Toàn thân 3 buổi): có 3 phần hỏng.',
    );
    // Số ngoài khoảng của bộ đọc file lịch: dòng bài hỏng, hay cả lịch hỏng; không để "Bắt đầu" dựng mảng 2^32 hiệp.
    expect(problemOf((d) => (d.healthPlans[1]!.plan.days[0]!.items[0]!.sets = 2 ** 32))).toBe('File sao lưu bị lỗi ở lịch tập thứ 2 (Toàn thân 3 buổi): có 1 phần hỏng.');
    expect(problemOf((d) => (d.healthPlans[1]!.plan.weeks = 2 ** 32))).toBe('File sao lưu bị lỗi ở lịch tập thứ 2 (Toàn thân 3 buổi): không đọc được.');
    expect(problemOf((d) => (d.healthBroken[0]!.key = ''))).toBe('File sao lưu bị lỗi ở bản gốc dữ liệu Sức khỏe hỏng thứ 1: key trống.');
    expect(problemOf((d) => d.workouts.push(structuredClone(d.workouts[0]!)))).toBe('File sao lưu bị lỗi ở buổi tập thứ 4 (07/12/2026): trùng mã với buổi tập thứ 1.');
    expect(problemOf((d) => ((d as unknown as Record<string, unknown>).workouts = 'không phải danh sách'))).toBe('File sao lưu bị lỗi ở bảng buổi tập: sai kiểu.');
    expect(problemOf((d) => delete (d as Partial<BackupData>).bodyMetrics)).toBe('File sao lưu bị lỗi ở bảng lần cân: thiếu.');

    await seedDevice();
    const before = await exportBackup(NOW);
    const bad = v4();
    bad.data.bodyMetrics[0]!.date = '2026-02-31';
    await expect(async () => importBackup(parseBackupText(JSON.stringify(bad)))).rejects.toThrow('lần cân thứ 1: không đọc được');
    expect(await exportBackup(NOW)).toStrictEqual(before);
  });

  it('trường Sức khỏe bản này chưa biết (file của bản mới hơn) được báo, không bỏ im lặng; buổi tập của lịch đã xóa vẫn nhận', () => {
    const f = v4() as unknown as { data: Record<string, Record<string, unknown>[]> };
    f.data.workouts[0]!.tamTrang = 'vui';
    (f.data.workouts[0]!.exercises as Record<string, unknown>[])[0]!.tocDo = 2;
    f.data.bodyMetrics[0]!.mo = 18;
    f.data.workouts[1]!.planId = 'lich-da-xoa';
    const checked = parseBackupText(JSON.stringify(f));
    expect(checked.unknown.sort()).toEqual(['bodyMetrics.mo', 'workouts.exercises.tocDo', 'workouts.tamTrang']);
    expect(checked.file.data.workouts[1]!.planId).toBe('lich-da-xoa');
    expect(checked.invalid).toEqual([]);
  });

  it('giá trị sai của trường Sức khỏe đã biết được báo riêng (bị bỏ hay cắt bớt), không lẫn với trường của bản mới hơn; ghi chú quá dài, vùng đau lạ cũng báo', () => {
    const f = v4() as unknown as { data: Record<string, Record<string, unknown>[]> };
    f.data.bodyMetrics[1]!.waistCm = 900;
    f.data.workouts[1]!.note = 'n'.repeat(600);
    f.data.workouts[0]!.kind = 'lạ';
    (f.data.workouts[0]!.exercises as Record<string, unknown>[])[0]!.effort = 7;
    f.data.healthCurrent[0]!.readiness = { kind: 'đau', regions: ['đuôi', 'vai'] };
    f.data.exercisePrefs[0]!.restSec = -5;
    f.data.workouts[0]!.tamTrang = 'vui';
    const checked = parseBackupText(JSON.stringify(f));
    expect(checked.unknown).toEqual(['workouts.tamTrang']);
    expect(checked.invalid.sort()).toEqual([
      'bodyMetrics.waistCm',
      'exercisePrefs.restSec',
      'healthCurrent.readiness.regions',
      'workouts.exercises.effort',
      'workouts.kind',
      'workouts.note',
    ]);
    expect(checked.file.data.workouts[1]!.note).toHaveLength(500);
    expect(checked.file.data.healthCurrent[0]!.readiness).toEqual({ kind: 'đau', regions: ['vai'] });
    // Vùng đau xếp khác thứ tự, ô chỉnh máy do người dùng đặt tên: không mất gì, không báo.
    const g = v4() as unknown as { data: Record<string, Record<string, unknown>[]> };
    g.data.healthCurrent[0]!.readiness = { kind: 'đau', regions: ['vai', 'gối'] };
    expect(parseBackupText(JSON.stringify(g))).toMatchObject({ unknown: [], invalid: [] });
    // Tên ô chỉnh máy có khoảng trắng thừa bị đổi: trường đã biết, báo là giá trị sai.
    (g.data.exercisePrefs[0]!.values as Record<string, string>)[' ghế phụ '] = '1';
    expect(parseBackupText(JSON.stringify(g))).toMatchObject({ unknown: [], invalid: ['exercisePrefs.values. ghế phụ '] });
  });

  it('có lịch thì đúng một lịch đang dùng: không lịch nào đang dùng thì lấy lịch nhập gần nhất, hai lịch thì giữ lịch đầu', () => {
    const none = v4();
    for (const p of none.data.healthPlans) p.active = false;
    expect(checkBackup(none).file.data.healthPlans.map((p) => [p.id, p.active])).toEqual([
      ['p-cu', false],
      ['p-moi', true],
    ]);
    const both = v4();
    for (const p of both.data.healthPlans) p.active = true;
    expect(checkBackup(both).file.data.healthPlans.map((p) => [p.id, p.active])).toEqual([
      ['p-cu', true],
      ['p-moi', false],
    ]);
  });

  it('bảng xác nhận: số Sức khỏe hai bên; đếm dòng trên máy không có trong file (buổi tập, lần cân, lịch, số chỉnh máy); buổi file có, kể cả còn dở, không tính', async () => {
    await seedDevice();
    const file: BackupFile = structuredClone(await exportBackup(NOW - 3 * 24 * HOUR));
    // Buổi s2 lưu sau lúc xuất (file không có).
    file.data.workouts = file.data.workouts.filter((s) => s.id !== 's2');
    // Sau lúc xuất: tập xong buổi đang dở (file có nó, còn dở), sửa một buổi cũ, cân thêm, nhập lịch mới, ghi số chỉnh máy bài khác.
    await db.transaction('rw', db.workouts, db.healthCurrent, async () => {
      const cur = (await db.healthCurrent.get('s3'))!;
      await db.workouts.add({ ...cur, status: 'xong', finishedAt: NOW });
      await db.healthCurrent.delete('s3');
    });
    await db.workouts.update('s1', { editedAt: NOW - HOUR });
    await db.bodyMetrics.add({ id: 'm2', date: '2026-12-16', kg: 70 });
    await db.healthPlans.add(plan('p2', 'Lịch mới', false, NOW - HOUR));
    await db.exercisePrefs.add({ exercise: 'plank', values: {}, restSec: 60 });
    const current = await exportBackup(NOW);
    const p = previewRestore(file, current);
    expect(p.health).toEqual({
      moved: true,
      file: { plans: 1, workouts: 2, metrics: 1, current: true },
      current: { plans: 2, workouts: 4, metrics: 2, current: false },
      currentHas: true,
      lost: { workouts: 1, metrics: 1, plans: 1, setups: 1 },
    });
    expect(healthLostText(p.health.lost)).toBe('1 buổi tập, 1 lần cân, 1 lịch, 1 số chỉnh máy trên máy không có trong file sẽ mất.');
    expect(healthLostText({ ...NOTHING_LOST, workouts: 2 })).toBe('2 buổi tập trên máy không có trong file sẽ mất.');
    expect(previewRestore(current, current).health.lost).toEqual(NOTHING_LOST);
    expect(healthLostText(NOTHING_LOST)).toBe('');
    // Buổi đang tập dở trên máy mà file không có: tính là buổi tập mất.
    const noCurrent = structuredClone(current);
    noCurrent.data.workouts = noCurrent.data.workouts.filter((s) => s.id !== 's3');
    expect(previewRestore(noCurrent, current).health.lost).toEqual({ ...NOTHING_LOST, workouts: 1 });
    const legacy = parseBackupText(JSON.stringify(fixtureV3));
    expect(previewRestore(legacy.file, current, legacy.noHealth).health).toEqual({
      moved: true,
      file: null,
      current: { plans: 2, workouts: 4, metrics: 2, current: false },
      currentHas: true,
      lost: NOTHING_LOST,
    });
  });

  it('file version 4 không có dòng Sức khỏe nào (máy chưa dùng Sức khỏe): khôi phục như file cũ, Sức khỏe trên máy giữ nguyên, kể cả khi chép dữ liệu cũ chưa xong', async () => {
    // Chép dữ liệu cũ chưa xong: không có dấu.
    migrate.run = async () => {};
    await seedDevice();
    await db.healthMeta.put({ key: 'rev', by: 'cua-so-1', at: 1 });
    expect(await healthMoved()).toBe(false);
    const f = v4();
    for (const name of HEALTH) f.data[name] = [];
    const checked = parseBackupText(JSON.stringify(f));
    expect(checked.noHealth).toBe(true);
    const health = await healthTables();
    const preview = previewRestore(checked.file, await exportBackup(NOW), checked.noHealth, false);
    expect(preview.health).toMatchObject({ file: null, lost: NOTHING_LOST });
    const snapshot = await importBackup(checked);
    expect(await db.transactions.count()).toBe(f.data.transactions.length);
    expect(await healthTables()).toStrictEqual(health);
    expect(await db.healthMeta.get('rev')).toEqual({ key: 'rev', by: 'cua-so-1', at: 1 });
    expect((await repo.getSettings()).activeTracker).toBe('health');
    expect(snapshot.data.workouts).toHaveLength(3);
    // Có một dòng Sức khỏe (một lần cân) là file có Sức khỏe: chép chưa xong thì từ chối.
    f.data.bodyMetrics = [v4().data.bodyMetrics[0]!];
    const withHealth = parseBackupText(JSON.stringify(f));
    expect(withHealth.noHealth).toBe(false);
    await expect(importBackup(withHealth)).rejects.toThrow(HEALTH_NOT_MOVED);
  });

  it('máy chỉ có dữ liệu Sức khỏe vẫn là máy có dữ liệu: khôi phục đè lên thì có Hoàn tác', async () => {
    await repo.ensureSeed(NOW);
    expect(hasOwnData((await exportBackup(NOW)).data)).toBe(false);
    await db.bodyMetrics.add({ id: 'm1', date: '2026-12-16', kg: 70 });
    expect(hasOwnData((await exportBackup(NOW)).data)).toBe(true);
  });

  it('chép dữ liệu Sức khỏe cũ trước khi xuất và trước khi khôi phục, ngoài giao dịch; chép lỗi thì sao lưu, khôi phục vẫn chạy', async () => {
    await repo.ensureSeed(NOW);
    // Lần mở đầu sau khi cập nhật: dữ liệu cũ vào IndexedDB lúc chép, nên file xuất có nó.
    migrate.run = async () => {
      if (!(await db.workouts.get('s0'))) await seedHealth();
      await markNone();
    };
    const exported = await exportBackup(NOW);
    expect(migrate.calls).toBe(1);
    expect(exported.data.workouts).toHaveLength(3);

    // Khôi phục file cũ: chép trước, nên bản chụp để Hoàn tác có Sức khỏe và Sức khỏe vẫn còn sau khôi phục.
    await db.transaction('rw', db.tables, async () => {
      for (const t of db.tables) await t.clear();
    });
    const snapshot = await importBackup(parseBackupText(JSON.stringify(fixtureV3)));
    expect(migrate.calls).toBe(2);
    expect(snapshot.data.workouts).toHaveLength(3);
    expect(await db.workouts.count()).toBe(3);

    migrate.run = () => Promise.reject(new DOMException('quota', 'QuotaExceededError'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await exportBackup(NOW)).data.workouts).toHaveLength(3);
    await importBackup(parseBackupText(JSON.stringify(fixtureV1)));
    expect(await db.transactions.count()).toBe(6);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('chép dữ liệu cũ chưa xong (không có dấu cuối): từ chối file version 4 trước khi ghi gì; file version 1–3 vẫn khôi phục, Sức khỏe không bị đụng', async () => {
    await seedDevice();
    // Lần chép lỗi (IndexedDB đầy): không có dấu, dữ liệu thật vẫn ở localStorage.
    migrate.run = () => Promise.reject(new DOMException('quota', 'QuotaExceededError'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await healthMoved()).toBe(false);
    const before = await exportBackup(NOW);
    await expect(importBackup(parseBackupText(JSON.stringify(fixtureV4)))).rejects.toThrow(new BackupError(HEALTH_NOT_MOVED));
    expect(await exportBackup(NOW)).toStrictEqual(before);
    expect(await db.healthMeta.get('rev')).toBeUndefined();
    // Không đọc được localStorage nên không chép, không ghi dấu: cũng từ chối.
    migrate.run = async () => {};
    expect(await healthMoved()).toBe(false);
    await expect(importBackup(parseBackupText(JSON.stringify(fixtureV4)))).rejects.toThrow(HEALTH_NOT_MOVED);
    expect(await exportBackup(NOW)).toStrictEqual(before);

    const health = await healthTables();
    await importBackup(parseBackupText(JSON.stringify(fixtureV3)));
    expect(await db.transactions.count()).toBe(11);
    expect(await healthTables()).toStrictEqual(health);
    warn.mockRestore();

    // Lần mở sau chép được (có dấu): file version 4 khôi phục được.
    migrate.run = markNone;
    expect(await healthMoved()).toBe(true);
    await importBackup(parseBackupText(JSON.stringify(fixtureV4)));
    expect(await db.workouts.count()).toBe(3);
  });

  it('dấu được kiểm ngay trong giao dịch ghi: dấu mất sau lúc hỏi lại thì vẫn từ chối file version 4', async () => {
    await seedDevice();
    const checked = parseBackupText(JSON.stringify(fixtureV4));
    migrate.run = async () => {
      await db.healthMeta.delete('migration');
    };
    const before = await exportBackup(NOW);
    await expect(importBackup(checked)).rejects.toThrow(HEALTH_NOT_MOVED);
    expect(await exportBackup(NOW)).toStrictEqual(before);
  });

  it('bảng xác nhận khi dữ liệu Sức khỏe chưa ở IndexedDB: không đếm số trên máy (không hiện số 0), không tính buổi mất', async () => {
    await repo.ensureSeed(NOW);
    const current = await exportBackup(NOW);
    const legacy = parseBackupText(JSON.stringify(fixtureV3));
    expect(previewRestore(legacy.file, current, true, false).health).toEqual({ moved: false, file: null, current: null, currentHas: false, lost: NOTHING_LOST });
    expect(previewRestore(v4(), current, false, false).health).toMatchObject({ moved: false, current: null, currentHas: false, lost: NOTHING_LOST });
  });
});
