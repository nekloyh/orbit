import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { wipeAllData } from '../db/repo';
import { db } from '../db/schema';
import { habitsLine } from '../domain/habits';
import { habitsStatus, healthStatus } from '../domain/trackerStatus';
import { refreshStatuses } from './statusRefresh';
import { clearTrackerStatuses, fillTrackerStatus, statusEpoch, trackerStatusOf, writeTrackerStatus } from './trackerStatus';

// Môi trường node: không có localStorage, dòng chỉ sống trong bộ nhớ của module (như trình duyệt chặn lưu trữ).
const T = '2026-12-01';

beforeEach(async () => {
  clearTrackerStatuses();
  await wipeAllData(null);
});

describe('fillTrackerStatus: lượt tính lúc rảnh chỉ điền dòng còn thiếu (D-129)', () => {
  it('dòng còn thiếu thì ghi; đã có dòng của hôm nay (tracker tự ghi) thì giữ dòng đó', () => {
    expect(fillTrackerStatus('habits', habitsStatus(1, 2, T), statusEpoch())).toBe(true);
    expect(trackerStatusOf('habits', T)).toMatchObject({ count: [1, 2] });
    writeTrackerStatus('health', healthStatus(4, 18, true, T));
    expect(fillTrackerStatus('health', healthStatus(0, 0, false, T), statusEpoch())).toBe(false);
    expect(trackerStatusOf('health', T)).toMatchObject({ count: [4, 18], alert: 'session' });
  });

  it('dòng của hôm qua coi như thiếu: điền dòng của hôm nay', () => {
    writeTrackerStatus('habits', habitsStatus(3, 3, '2026-11-30'));
    expect(trackerStatusOf('habits', T)).toBeNull();
    expect(fillTrackerStatus('habits', habitsStatus(0, 3, T), statusEpoch())).toBe(true);
  });

  it('có lần bỏ dòng (khôi phục, xóa dữ liệu) trong lúc tính: không ghi số của dữ liệu cũ', () => {
    const since = statusEpoch();
    clearTrackerStatuses();
    expect(fillTrackerStatus('habits', habitsStatus(1, 2, T), since)).toBe(false);
    expect(trackerStatusOf('habits', T)).toBeNull();
    expect(fillTrackerStatus('habits', habitsStatus(1, 2, T), statusEpoch())).toBe(true);
  });
});

describe('refreshStatuses: tính dòng Thói quen, Sức khỏe từ IndexedDB bằng đúng hàm của hai tracker', () => {
  it('hai thói quen, một đã tích hôm nay: 1 trên 2, báo', async () => {
    const base = { perWeek: 7, startDate: '2026-11-01', archived: false, createdAt: 0 };
    await db.habits.bulkPut([
      { ...base, id: 'read', name: 'Đọc sách', order: 0 },
      { ...base, id: 'walk', name: 'Đi bộ', order: 1 },
    ]);
    await db.habitLogs.put({ id: `read:${T}`, habitId: 'read', date: T, createdAt: 0 });
    await refreshStatuses(T, { habits: true, health: false }, statusEpoch());
    const line = trackerStatusOf('habits', T);
    expect(line).toEqual(habitsLine(await db.habits.toArray(), await db.habitLogs.toArray(), T));
    expect(line).toMatchObject({ count: [1, 2], alert: 'habit' });
    expect(trackerStatusOf('health', T)).toBeNull();
  });

  it('Sức khỏe đã ở IndexedDB (có dấu chép, như sau Xóa toàn bộ dữ liệu) mà chưa có lịch: 0 trên 0, không báo', async () => {
    await refreshStatuses(T, { habits: false, health: true }, statusEpoch());
    expect(trackerStatusOf('health', T)).toEqual(healthStatus(0, 0, false, T));
  });

  it('chưa có dấu chép và không đọc được localStorage (node): dữ liệu thật có thể còn ở localStorage, để trống', async () => {
    await db.healthMeta.delete('migration');
    await refreshStatuses(T, { habits: false, health: true }, statusEpoch());
    expect(trackerStatusOf('health', T)).toBeNull();
  });
});
