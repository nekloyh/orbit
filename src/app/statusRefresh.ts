/**
 * Tính dòng trạng thái của Thói quen và Sức khỏe khi tracker đó chưa mở (D-129), tải sau lúc rảnh (useStatusRefresh ở
 * ./trackerStatus.ts). Chỉ đọc IndexedDB và gọi đúng hàm thuần mà HabitShell, HealthShell dùng (habitsLine, healthLine), nên số
 * trên vòng không thể khác số trong tracker. Không nhập màn nào của hai tracker. Phần Sức khỏe nặng (bộ đọc lịch, luật buổi) chỉ
 * tải khi máy có lịch tập; chưa có lịch thì ghi "chưa có lịch tập" ngay.
 */
import { UI_KEYS, browserStorage } from '../db/healthKeys';
import { ensureHealthMigrated } from '../db/healthLegacy';
import { db } from '../db/schema';
import { habitsLine } from '../domain/habits';
import { healthStatus } from '../domain/trackerStatus';
import { fillTrackerStatus } from './trackerStatus';

export async function refreshStatuses(today: string, need: { habits: boolean; health: boolean }, since: number): Promise<void> {
  // Hai phần độc lập: một phần hỏng không chặn phần kia.
  const jobs: Promise<unknown>[] = [];
  if (need.habits) jobs.push(refreshHabits(today, since));
  if (need.health) jobs.push(refreshHealth(today, since));
  const failed = (await Promise.allSettled(jobs)).find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) throw failed.reason;
}

async function refreshHabits(today: string, since: number): Promise<void> {
  const [habits, logs] = await db.transaction('r', db.habits, db.habitLogs, () => Promise.all([db.habits.toArray(), db.habitLogs.toArray()]));
  fillTrackerStatus('habits', habitsLine(habits, logs, today), since);
}

/** "Tập sớm" đã lưu trên máy (HomNayScreen ghi), như HealthShell đọc. */
function readEarly(): string | null {
  try {
    return browserStorage()?.getItem(UI_KEYS.early) ?? null;
  } catch {
    return null;
  }
}

async function refreshHealth(today: string, since: number): Promise<void> {
  // Dữ liệu cũ (v0.17.4) còn ở localStorage thì chép trước (đã chép thì chỉ đọc dấu). Không đọc được localStorage, hay chép hỏng:
  // kho Sức khỏe khi mở sẽ dùng tiếp localStorage, IndexedDB chưa có gì đúng để đọc, nên để vòng trống.
  if (!(await ensureHealthMigrated())) return;
  const rows = await db.transaction('r', [db.healthMeta, db.healthPlans, db.workouts, db.healthCurrent], async () => {
    if (!(await db.healthMeta.get('migration'))) return null;
    return { plans: await db.healthPlans.toArray(), sessions: await db.workouts.toArray(), current: await db.healthCurrent.toArray() };
  });
  if (!rows) return;
  if (rows.plans.length === 0) {
    fillTrackerStatus('health', healthStatus(0, 0, false, today), since);
    return;
  }
  const { healthFromRows, healthLine } = await import('../domain/health/todayStatus');
  const { plan, sessions } = healthFromRows(rows);
  fillTrackerStatus('health', healthLine(plan, sessions, today, readEarly()), since);
}
