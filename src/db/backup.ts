/** Sao lưu (F-31) và khôi phục (F-32). File có `version`; file của bản cũ được nâng cấp trước khi kiểm tra. */
import { z } from 'zod';
import { TX_KINDS, type BackupData, type BackupFile } from '../domain/types';
import { db } from './schema';

/**
 * Phiên bản file sao lưu, tách khỏi phiên bản IndexedDB (SCHEMA_VERSION): bảng chỉ có trên máy (key AI, bộ đếm) không nằm trong file.
 * Version 1: v0.1, v0.2. Version 2 (v0.3): thêm habits, habitLogs, settings.activeTracker.
 * Version 3 (v0.4): thêm splits, splitGroups (Chia tiền), transactions.splitId, debts.split.
 */
export const BACKUP_VERSION = 3;

export class BackupError extends Error {}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoMonth = z.string().regex(/^\d{4}-\d{2}$/);
const amount = z.number().int().positive();
const money = z.number().int();

const transaction = z.object({
  id: z.string().min(1),
  kind: z.enum(TX_KINDS),
  amount,
  categoryId: z.string().nullable(),
  walletId: z.string(),
  toWalletId: z.string().optional(),
  fixedItemId: z.string().optional(),
  goalId: z.string().optional(),
  debtId: z.string().optional(),
  recurringId: z.string().optional(),
  incomeMonth: isoMonth.optional(),
  splitId: z.string().optional(),
  note: z.string(),
  date: isoDate,
  createdAt: z.number(),
  updatedAt: z.number(),
});

const category = z.object({
  id: z.string().min(1),
  name: z.string(),
  icon: z.string(),
  type: z.enum(['expense', 'income']),
  order: z.number(),
  archived: z.boolean(),
});

const monthPlan = z.object({
  month: isoMonth,
  expectedIncome: money,
  // v0.3.1: ngày và ví nhận thu nhập dự kiến; trường thêm không bắt buộc nên file sao lưu vẫn là version 2 (D-42).
  incomeDay: z.number().int().min(1).max(31).optional(),
  incomeWalletId: z.string().optional(),
  fixedItems: z.array(
    z.object({ id: z.string(), name: z.string(), amount: money, dueDay: z.number().int().min(1).max(31), categoryId: z.string() }),
  ),
  savingTarget: money,
  categoryLimits: z.record(z.string(), money),
  carryOver: money,
});

const recurringTemplate = z.object({
  kind: z.enum(TX_KINDS),
  amount,
  categoryId: z.string().nullable(),
  note: z.string(),
});

const habit = z.object({
  id: z.string().min(1),
  name: z.string(),
  perWeek: z.number().int().min(1).max(7),
  startDate: isoDate,
  archived: z.boolean(),
  archivedAt: isoDate.optional(),
  order: z.number(),
  createdAt: z.number(),
});

const habitLog = z
  .object({ id: z.string(), habitId: z.string().min(1), date: isoDate, createdAt: z.number() })
  .refine((l) => l.id === `${l.habitId}:${l.date}`, { message: 'id phải là habitId:ngày', path: ['id'] });

const split = z.object({
  id: z.string().min(1),
  date: isoDate,
  note: z.string(),
  total: amount,
  categoryId: z.string(),
  mode: z.enum(['equal', 'parts']),
  payer: z.string().nullable(),
  myParts: z.number().int().min(1),
  myShare: money,
  members: z.array(z.object({ name: z.string(), parts: z.number().int().min(1), amount: money })),
  createdAt: z.number(),
});

const splitGroup = z.object({
  id: z.string().min(1),
  name: z.string(),
  members: z.array(z.string()),
  createdAt: z.number(),
});

const data = z.object({
  transactions: z.array(transaction),
  categories: z.array(category),
  monthPlans: z.array(monthPlan),
  dayMarks: z.array(z.object({ date: isoDate, noSpend: z.literal(true) })),
  quickAdds: z.array(
    z.object({ id: z.string(), label: z.string(), amount, categoryId: z.string(), note: z.string(), order: z.number() }),
  ),
  recurrings: z.array(
    z.object({
      id: z.string(),
      template: recurringTemplate,
      rule: z.enum(['daily', 'weekly', 'monthly', 'yearly']),
      dayOfMonth: z.number().int().min(1).max(31).optional(),
      nextDate: isoDate,
      active: z.boolean(),
    }),
  ),
  debts: z.array(
    z.object({
      id: z.string(),
      person: z.string(),
      direction: z.enum(['lent', 'borrowed']),
      dueDate: isoDate.optional(),
      note: z.string(),
      createdAt: z.number(),
      split: z.boolean().optional(),
    }),
  ),
  goals: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      target: money,
      deadline: isoDate.optional(),
      archived: z.boolean(),
      template: z.enum(['tet', 'emergency']).optional(),
      createdAt: z.number(),
    }),
  ),
  insightLogs: z.array(
    z.object({
      id: z.string(),
      ruleId: z.string(),
      subject: z.string(),
      txId: z.string().optional(),
      shownAt: z.number(),
      dismissed: z.boolean(),
    }),
  ),
  settings: z.array(
    z.object({
      id: z.literal('app'),
      installedAt: z.number(),
      lastBackupAt: z.number().optional(),
      mutedRules: z.array(z.string()),
      onboardingDone: z.boolean(),
      lastKind: z.enum(TX_KINDS),
      schemaVersion: z.number(),
      persisted: z.boolean().optional(),
      diagMarker: z.number().optional(),
      name: z.string().optional(),
      lastWalletId: z.string().optional(),
      walletOpening: z.record(z.string(), money).optional(),
      wallets: z.array(z.object({ id: z.string().min(1), name: z.string(), archived: z.boolean().optional() })).optional(),
      activeTracker: z.enum(['finance', 'habits']).optional(),
      roundSeen: z.string().regex(/^\d{4}-\d{2}$/).optional(),
      ai: z
        .object({
          smallModel: z.string(),
          largeModel: z.string(),
          smallLimit: z.number().int().nonnegative(),
          largeLimit: z.number().int().nonnegative(),
          features: z.object({
            parse: z.boolean(),
            categorize: z.boolean(),
            review: z.boolean(),
            ask: z.boolean(),
            habits: z.boolean(),
            photo: z.boolean().optional(),
            voice: z.boolean().optional(),
          }),
          tone: z.enum(['diu', 'thang', 'khia']).optional(),
        })
        .optional(),
    }),
  ),
  habits: z.array(habit),
  habitLogs: z.array(habitLog),
  splits: z.array(split),
  splitGroups: z.array(splitGroup),
});

const backupFile = z.object({
  app: z.literal('orbit'),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.number(),
  data,
});

/** Bước nâng cấp file sao lưu: MIGRATIONS[n] đưa file version n lên n + 1. */
const MIGRATIONS: Record<number, (file: Record<string, unknown>) => Record<string, unknown>> = {
  // v0.1, v0.2 → v0.3: chưa có thói quen.
  1: (file) => ({ ...file, version: 2, data: { ...(file.data as object), habits: [], habitLogs: [] } }),
  // v0.3 → v0.4: chưa có Chia tiền.
  2: (file) => ({ ...file, version: 3, data: { ...(file.data as object), splits: [], splitGroups: [] } }),
};

export function upgradeBackup(raw: unknown): BackupFile {
  if (typeof raw !== 'object' || raw === null || (raw as { app?: unknown }).app !== 'orbit') {
    throw new BackupError('File này không phải file sao lưu của Orbit.');
  }
  let file = raw as Record<string, unknown>;
  const declared = file.version;
  if (typeof declared !== 'number' || !Number.isInteger(declared) || declared < 1) {
    throw new BackupError('File sao lưu thiếu số phiên bản.');
  }
  let version: number = declared;
  if (version > BACKUP_VERSION) {
    throw new BackupError('File được tạo từ bản Orbit mới hơn. Hãy cập nhật app rồi thử lại.');
  }
  while (version < BACKUP_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) throw new BackupError(`Chưa hỗ trợ nâng cấp file phiên bản ${version}.`);
    file = step(file);
    version = file.version as number;
  }
  const parsed = backupFile.safeParse(file);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new BackupError(`File sao lưu bị lỗi ở "${issue?.path.join('.') ?? '?'}": ${issue?.message ?? 'không hợp lệ'}.`);
  }
  const habitIds = new Set(parsed.data.data.habits.map((h) => h.id));
  const orphan = parsed.data.data.habitLogs.findIndex((l) => !habitIds.has(l.habitId));
  if (orphan >= 0) throw new BackupError(`File sao lưu bị lỗi ở "data.habitLogs.${orphan}.habitId": không có thói quen này.`);
  return parsed.data as BackupFile;
}

export function parseBackupText(text: string): BackupFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch {
    throw new BackupError('Không đọc được file: không phải JSON hợp lệ.');
  }
  return upgradeBackup(raw);
}

export async function exportBackup(now = Date.now()): Promise<BackupFile> {
  const data: BackupData = await db.transaction('r', backupTables(), async () => ({
    transactions: await db.transactions.toArray(),
    categories: await db.categories.toArray(),
    monthPlans: await db.monthPlans.toArray(),
    dayMarks: await db.dayMarks.toArray(),
    quickAdds: await db.quickAdds.toArray(),
    recurrings: await db.recurrings.toArray(),
    debts: await db.debts.toArray(),
    goals: await db.goals.toArray(),
    insightLogs: await db.insightLogs.toArray(),
    settings: await db.settings.toArray(),
    habits: await db.habits.toArray(),
    habitLogs: await db.habitLogs.toArray(),
    splits: await db.splits.toArray(),
    splitGroups: await db.splitGroups.toArray(),
  }));
  return { app: 'orbit', version: BACKUP_VERSION, exportedAt: now, data };
}

/** Bảng nằm trong file sao lưu. Bảng chỉ có trên máy (key AI, bộ đếm, lưu đệm) không bị khôi phục ghi đè. */
function backupTables() {
  return [
    db.transactions,
    db.categories,
    db.monthPlans,
    db.dayMarks,
    db.quickAdds,
    db.recurrings,
    db.debts,
    db.goals,
    db.insightLogs,
    db.settings,
    db.habits,
    db.habitLogs,
    db.splits,
    db.splitGroups,
  ];
}

/** Thay toàn bộ dữ liệu sổ bằng dữ liệu trong file, trong một giao dịch (lỗi thì không đổi gì). Key AI giữ nguyên. */
export async function importBackup(file: BackupFile): Promise<void> {
  const d = file.data;
  await db.transaction('rw', backupTables(), async () => {
    // File không có cài đặt AI (file v0.1, hoặc sao lưu trước khi đụng tới AI): giữ cài đặt AI đang có trên máy.
    const keepAi = (await db.settings.get('app'))?.ai;
    for (const table of backupTables()) await table.clear();
    await db.transactions.bulkAdd(d.transactions);
    await db.categories.bulkAdd(d.categories);
    await db.monthPlans.bulkAdd(d.monthPlans);
    await db.dayMarks.bulkAdd(d.dayMarks);
    await db.quickAdds.bulkAdd(d.quickAdds);
    await db.recurrings.bulkAdd(d.recurrings);
    await db.debts.bulkAdd(d.debts);
    await db.goals.bulkAdd(d.goals);
    await db.insightLogs.bulkAdd(d.insightLogs);
    await db.settings.bulkAdd(d.settings.map((s) => (s.ai || !keepAi ? s : { ...s, ai: keepAi })));
    await db.habits.bulkAdd(d.habits);
    await db.habitLogs.bulkAdd(d.habitLogs);
    await db.splits.bulkAdd(d.splits);
    await db.splitGroups.bulkAdd(d.splitGroups);
  });
}

export function backupStats(file: BackupFile): { transactions: number; from: string | null; to: string | null } {
  const dates = file.data.transactions.map((t) => t.date).sort();
  return { transactions: dates.length, from: dates[0] ?? null, to: dates[dates.length - 1] ?? null };
}

/** orbit-sao-luu-2026-11-30-2105.json */
export function backupFileName(ext: 'json' | 'csv', now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return ext === 'json' ? `orbit-sao-luu-${stamp}.json` : `orbit-giao-dich-${stamp}.csv`;
}
