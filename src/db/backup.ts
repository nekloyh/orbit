/**
 * Sao lưu (F-31) và khôi phục (F-32). File có `version`; file của bản cũ được nâng cấp trước khi kiểm tra.
 * v0.16.3: kiểm hết file (kiểu, ngày có thật, mã trùng, tham chiếu làm sai số) trước khi xóa bất cứ gì; khôi phục trả bản
 * chụp dữ liệu ngay trước đó để Hoàn tác; lúc sao lưu chạy đúng phần kiểm này trên file vừa xuất.
 */
import { z } from 'zod';
import { formatDMY, isISODate, isISOMonth } from '../domain/dates';
import { TX_KINDS, type BackupData, type BackupFile } from '../domain/types';
import { walletListOf } from '../domain/wallets';
import { db } from './schema';

/**
 * Phiên bản file sao lưu, tách khỏi phiên bản IndexedDB (SCHEMA_VERSION): bảng chỉ có trên máy (key AI, bộ đếm) không nằm trong file.
 * Version 1: v0.1, v0.2. Version 2 (v0.3): thêm habits, habitLogs, settings.activeTracker.
 * Version 3 (v0.4): thêm splits, splitGroups (Chia tiền), transactions.splitId, debts.split.
 */
export const BACKUP_VERSION = 3;

/** File lớn hơn thì từ chối trước khi đọc vào bộ nhớ: 20.000 giao dịch chỉ khoảng 5 MB. */
export const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

export class BackupError extends Error {
  /** Chi tiết kỹ thuật: chỉ ghi console, không hiện cho người dùng. */
  readonly detail?: string;
  /** Dòng lỗi, không kèm câu dẫn ("giao dịch thứ 4 (05/12/2026): quỹ không có trong file"). */
  readonly row?: string;
  constructor(message: string, extra: { detail?: string; row?: string } = {}) {
    super(message);
    this.name = 'BackupError';
    this.detail = extra.detail;
    this.row = extra.row;
  }
}

// ---------- Lược đồ file ----------

// Số tiền lẻ đã làm tròn trong lần kiểm đang chạy. safeParse chạy đồng bộ nên một biến đếm là đủ; checkBackup đặt về 0.
let roundedCount = 0;
function toDong(v: number): number {
  if (Number.isInteger(v)) return v;
  roundedCount++;
  return Math.round(v);
}

const dateText = (input: unknown) =>
  /^\d{4}-\d{2}-\d{2}$/.test(String(input)) ? `${String(input)} không có thật` : `"${String(input)}" phải có dạng năm-tháng-ngày`;
const isoDate = z.string().refine(isISODate, { error: (iss) => dateText(iss.input) });
const isoMonth = z.string().refine(isISOMonth, { error: (iss) => `"${String(iss.input)}" phải có dạng năm-tháng` });
/** Số tiền của một khoản (> 0). Lẻ mà từ 1 đồng trở lên thì làm tròn về đồng; dưới 1 đồng thì từ chối. */
const amount = z.number().min(1).overwrite(toDong);
/** Số tiền được âm hay bằng 0 (kế hoạch, số dư đầu, phần chia). Lẻ thì làm tròn về đồng. */
const money = z.number().overwrite(toDong);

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
  // v0.16.3: khoản cố định đã chốt "Đủ rồi" của tháng; trường thêm không bắt buộc nên vẫn là version cũ.
  settledFixedIds: z.array(z.string()).optional(),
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
  .refine((l) => l.id === `${l.habitId}:${l.date}`, { message: 'phải là mã thói quen:ngày', path: ['id'] });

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

const tables = z.object({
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
      roundSeen: isoMonth.optional(),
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
            // File trước v0.11 chưa có hai công tắc này: tắt sẵn như lúc thêm (D-77).
            photo: z.boolean().default(false),
            voice: z.boolean().default(false),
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

/** Kiểm lúc biên dịch, không chạy gì: lược đồ và kiểu BackupData phải khớp từng trường, cả hai chiều (thiếu, thừa, tùy chọn). */
type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
true satisfies Same<z.output<typeof tables>, BackupData>;

// ---------- Kiểm liên kết giữa các bảng ----------

/** Tên bảng trong lời báo lỗi. */
const TABLE_NAMES: Record<keyof BackupData, string> = {
  transactions: 'giao dịch',
  categories: 'danh mục',
  monthPlans: 'kế hoạch tháng',
  dayMarks: 'ngày không tiêu',
  quickAdds: 'nút ghi nhanh',
  recurrings: 'khoản định kỳ',
  debts: 'khoản vay',
  goals: 'quỹ',
  insightLogs: 'lưu ý',
  settings: 'cài đặt',
  habits: 'thói quen',
  habitLogs: 'lần đánh dấu thói quen',
  splits: 'lần chia tiền',
  splitGroups: 'nhóm chia tiền',
};

type Row<K extends keyof BackupData> = BackupData[K][number];
/** Khóa chính của từng bảng, như trong src/db/schema.ts: hai dòng cùng khóa thì bulkAdd hỏng giữa chừng. */
const PRIMARY_KEY: { [K in keyof BackupData]: (row: Row<K>) => string } = {
  transactions: (r) => r.id,
  categories: (r) => r.id,
  monthPlans: (r) => r.month,
  dayMarks: (r) => r.date,
  quickAdds: (r) => r.id,
  recurrings: (r) => r.id,
  debts: (r) => r.id,
  goals: (r) => r.id,
  insightLogs: (r) => r.id,
  settings: (r) => r.id,
  habits: (r) => r.id,
  habitLogs: (r) => r.id,
  splits: (r) => r.id,
  splitGroups: (r) => r.id,
};

/**
 * Mã trùng trong mọi bảng; ví, quỹ, khoản vay mà giao dịch trỏ tới phải có (thiếu thì số dư, số dư quỹ, số còn nợ sai);
 * khoản chuyển tiền phải có ví đến khác ví đi; lần đánh dấu thói quen phải có thói quen. Danh mục không có thì vẫn nhận:
 * app hiện "Danh mục đã xóa", số liệu không sai.
 */
function checkLinks(d: BackupData, ctx: z.core.$RefinementCtx<BackupData>): void {
  const issue = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message, input: undefined });
  for (const table of Object.keys(PRIMARY_KEY) as (keyof BackupData)[]) {
    const keyOf = PRIMARY_KEY[table] as (row: unknown) => string;
    const seen = new Map<string, number>();
    (d[table] as unknown[]).forEach((row, i) => {
      const key = keyOf(row);
      const first = seen.get(key);
      if (first === undefined) seen.set(key, i);
      else issue([table, i], `trùng mã với ${TABLE_NAMES[table]} thứ ${first + 1}`);
    });
  }
  const wallets = new Set(walletListOf(d.settings[0]?.wallets).map((w) => w.id));
  const goals = new Set(d.goals.map((g) => g.id));
  const debts = new Set(d.debts.map((x) => x.id));
  const habits = new Set(d.habits.map((h) => h.id));
  d.transactions.forEach((t, i) => {
    if (!wallets.has(t.walletId)) issue(['transactions', i, 'walletId'], `"${t.walletId}" không có trong danh sách ví`);
    if (t.kind === 'transfer') {
      if (!t.toWalletId) issue(['transactions', i, 'toWalletId'], 'thiếu ở khoản chuyển tiền');
      else if (t.toWalletId === t.walletId) issue(['transactions', i, 'toWalletId'], 'trùng ví đi');
      else if (!wallets.has(t.toWalletId)) issue(['transactions', i, 'toWalletId'], `"${t.toWalletId}" không có trong danh sách ví`);
    }
    if (t.goalId !== undefined && !goals.has(t.goalId)) issue(['transactions', i, 'goalId'], 'không có trong file');
    if (t.debtId !== undefined && !debts.has(t.debtId)) issue(['transactions', i, 'debtId'], 'không có trong file');
  });
  d.habitLogs.forEach((l, i) => {
    if (!habits.has(l.habitId)) issue(['habitLogs', i, 'habitId'], 'không có trong file');
  });
}

const backupFile = z.object({
  app: z.literal('orbit'),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.number(),
  data: tables.superRefine(checkLinks),
});

// ---------- Lời báo lỗi ----------

/** Tên trường trong lời báo lỗi; trường khác giữ nguyên tên trong file. */
const FIELD_NAMES: Record<string, string> = {
  id: 'mã',
  amount: 'số tiền',
  total: 'số tiền',
  date: 'ngày',
  kind: 'loại',
  walletId: 'ví',
  toWalletId: 'ví đến',
  goalId: 'quỹ',
  debtId: 'khoản vay',
  categoryId: 'danh mục',
  habitId: 'thói quen',
  fixedItems: 'khoản cố định',
  template: 'mẫu',
  members: 'người chia',
  month: 'tháng',
};

/** Lời tiếng Việt cho lỗi kiểu của zod (chỉ phần sau tên trường). */
const vietnamese: z.core.$ZodErrorMap = (iss) => {
  switch (iss.code) {
    case 'invalid_type':
      return iss.input === undefined ? 'thiếu' : 'sai kiểu';
    case 'too_small':
      return iss.origin === 'string' ? 'trống' : `phải từ ${String(iss.minimum)} trở lên`;
    case 'too_big':
      return `phải từ ${String(iss.maximum)} trở xuống`;
    case 'invalid_value':
      return 'có giá trị lạ';
    case 'invalid_format':
      return 'sai định dạng';
    default:
      return 'không hợp lệ';
  }
};

/** "giao dịch thứ 4 (05/12/2026, phở)" từ đường dẫn của lỗi; giao dịch kèm ngày và ghi chú để tìm được trong app. */
function rowLabel(path: PropertyKey[], file: Record<string, unknown>): { row: string; field: string } {
  const [root, table, index, ...rest] = path;
  const field = rest
    .filter((p): p is string => typeof p === 'string')
    .map((p) => FIELD_NAMES[p] ?? p)
    .join(' › ');
  if (root !== 'data' || typeof table !== 'string' || !(table in TABLE_NAMES)) {
    return { row: path.length ? `mục ${path.map(String).join('.')}` : 'đầu file', field: '' };
  }
  const name = TABLE_NAMES[table as keyof BackupData];
  if (typeof index !== 'number') return { row: `bảng ${name}`, field: '' };
  let row = `${name} thứ ${index + 1}`;
  if (table === 'transactions') {
    const t = ((file.data as Record<string, unknown[]>).transactions?.[index] ?? {}) as { date?: unknown; note?: unknown };
    const parts = [isISODate(t.date) ? formatDMY(t.date) : '', typeof t.note === 'string' ? t.note.trim().slice(0, 30) : ''].filter(Boolean);
    if (parts.length) row += ` (${parts.join(', ')})`;
  }
  return { row, field };
}

function issuesError(issues: z.core.$ZodIssue[], file: Record<string, unknown>): BackupError {
  const [first] = issues;
  const { row, field } = rowLabel(first?.path ?? [], file);
  const text = `${row}: ${field ? `${field} ` : ''}${first?.message ?? 'không hợp lệ'}`;
  const more = issues.length > 1 ? ` Còn ${issues.length - 1} lỗi khác.` : '';
  const detail = issues
    .slice(0, 20)
    .map((i) => `${i.path.map(String).join('.')}: ${i.code} ${i.message}`)
    .join('\n');
  return new BackupError(`File sao lưu bị lỗi ở ${text}.${more}`, { detail, row: `${text}.${more}` });
}

/** Trường có trong file mà bản này không biết (file của bản mới hơn): khôi phục sẽ bỏ, nên phải báo chứ không bỏ im lặng. */
function unknownFields(raw: unknown, parsed: unknown, path: string, out: Set<string>): void {
  if (Array.isArray(raw) && Array.isArray(parsed)) {
    raw.forEach((r, i) => unknownFields(r, parsed[i], path, out));
    return;
  }
  if (typeof raw !== 'object' || raw === null || typeof parsed !== 'object' || parsed === null) return;
  for (const [key, value] of Object.entries(raw)) {
    const p = path ? `${path}.${key}` : key;
    if (!(key in parsed)) out.add(p);
    else unknownFields(value, (parsed as Record<string, unknown>)[key], p, out);
  }
}

// ---------- Đọc và kiểm file ----------

export interface CheckedBackup {
  file: BackupFile;
  /** Số tiền lẻ đã làm tròn về đồng. */
  rounded: number;
  /** Trường bản này chưa biết, sẽ bị bỏ ("transactions.tags"). */
  unknown: string[];
}

/** Bước nâng cấp file sao lưu: MIGRATIONS[n] đưa file version n lên n + 1. */
const MIGRATIONS: Record<number, (file: Record<string, unknown>) => Record<string, unknown>> = {
  // v0.1, v0.2 → v0.3: chưa có thói quen.
  1: (file) => ({ ...file, version: 2, data: { ...(file.data as object), habits: [], habitLogs: [] } }),
  // v0.3 → v0.4: chưa có Chia tiền.
  2: (file) => ({ ...file, version: 3, data: { ...(file.data as object), splits: [], splitGroups: [] } }),
};

/** Nâng cấp file bản cũ rồi kiểm hết. Lỗi thì ném BackupError có lời tiếng Việt; không đụng tới dữ liệu trên máy. */
export function checkBackup(raw: unknown): CheckedBackup {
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
  roundedCount = 0;
  const parsed = backupFile.safeParse(file, { error: vietnamese });
  if (!parsed.success) throw issuesError(parsed.error.issues, file);
  const unknown = new Set<string>();
  unknownFields(file, parsed.data, '', unknown);
  return { file: parsed.data, rounded: roundedCount, unknown: [...unknown].map((p) => p.replace(/^data\./, '')) };
}

export function parseBackupText(text: string): CheckedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^﻿/, ''));
  } catch (e) {
    throw new BackupError('Không đọc được file: không phải file JSON.', { detail: String(e) });
  }
  return checkBackup(raw);
}

/** Đọc file người dùng chọn: từ chối file quá lớn trước khi đọc vào bộ nhớ. */
export async function readBackupFile(file: Pick<Blob, 'size' | 'text'>): Promise<CheckedBackup> {
  if (file.size > MAX_BACKUP_BYTES) {
    const mb = Math.round(file.size / 1024 / 1024);
    throw new BackupError(`File nặng ${mb} MB, quá lớn để là file sao lưu của Orbit (tối đa ${MAX_BACKUP_BYTES / 1024 / 1024} MB). Kiểm lại xem đã chọn đúng file chưa.`);
  }
  let text: string;
  try {
    text = await file.text();
  } catch (e) {
    throw new BackupError('Không đọc được file. File nằm trên iCloud Drive hay Drive thì tải về máy trước rồi chọn lại.', { detail: String(e) });
  }
  return parseBackupText(text);
}

/**
 * Lúc sao lưu: chạy đúng phần kiểm của khôi phục trên file vừa xuất, để dòng lỗi lộ ra ngay chứ không đợi tới lúc khôi
 * phục. Trả lời báo lỗi, hoặc null nếu file khôi phục được.
 */
export function backupProblem(text: string): string | null {
  try {
    parseBackupText(text);
    return null;
  } catch (e) {
    if (!(e instanceof BackupError)) throw e;
    console.warn('File sao lưu vừa xuất có dòng lỗi', e.detail ?? e.message);
    return `File sao lưu có dòng lỗi: ${e.row ?? e.message}`;
  }
}

// ---------- Xuất, khôi phục, hoàn tác ----------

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

/**
 * Chụp dữ liệu hiện tại rồi thay bằng `next(bản chụp)`, cùng một giao dịch IndexedDB: lỗi giữa chừng thì không đổi gì.
 * Trả bản chụp (để Hoàn tác).
 */
async function replaceData(next: (current: BackupData) => BackupData): Promise<BackupFile> {
  return db.transaction('rw', backupTables(), async () => {
    const before = await exportBackup();
    const d = next(before.data);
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
    await db.settings.bulkAdd(d.settings);
    await db.habits.bulkAdd(d.habits);
    await db.habitLogs.bulkAdd(d.habitLogs);
    await db.splits.bulkAdd(d.splits);
    await db.splitGroups.bulkAdd(d.splitGroups);
    return before;
  });
}

/**
 * Thay toàn bộ dữ liệu sổ bằng file đã kiểm (checkBackup), trong một giao dịch. Key AI giữ nguyên. Trả bản chụp dữ liệu
 * ngay trước khi thay, để Hoàn tác (undoImport) hoặc tải về.
 */
export async function importBackup({ file }: CheckedBackup): Promise<BackupFile> {
  return replaceData((current) => {
    // File không có cài đặt AI (file v0.1, hoặc sao lưu trước khi đụng tới AI): giữ cài đặt AI đang có trên máy.
    const keepAi = current.settings.find((s) => s.id === 'app')?.ai;
    return {
      ...file.data,
      // Dữ liệu này nằm trong một file từ lúc xuất: lần sao lưu gần nhất không cũ hơn lúc đó (W-08 không nhắc ngay sau khi
      // khôi phục; "Sao lưu ngay" xuất file trước rồi mới ghi lastBackupAt nên file mang giá trị cũ).
      settings: file.data.settings.map((s) => ({
        ...s,
        ...(s.ai || !keepAi ? {} : { ai: keepAi }),
        lastBackupAt: Math.max(s.lastBackupAt ?? 0, file.exportedAt),
      })),
    };
  });
}

/** Hoàn tác khôi phục: đặt lại đúng bản chụp, nguyên tử như khôi phục. Trả dữ liệu vừa bị thay (để làm lại). */
export async function undoImport(snapshot: BackupFile): Promise<BackupFile> {
  return replaceData(() => snapshot.data);
}

/** Lỗi lúc ghi khôi phục (dữ liệu hiện tại giữ nguyên) thành lời tiếng Việt; chi tiết ghi console ở nơi gọi. */
export function restoreErrorText(e: unknown): string {
  if (e instanceof BackupError) return e.message;
  const names = new Set<string>();
  const collect = (x: unknown) => {
    if (typeof x !== 'object' || x === null) return;
    const err = x as { name?: unknown; inner?: unknown; failures?: unknown };
    if (typeof err.name === 'string') names.add(err.name);
    collect(err.inner);
    if (Array.isArray(err.failures)) err.failures.forEach(collect);
  };
  collect(e);
  const keep = 'Dữ liệu hiện tại giữ nguyên.';
  if (names.has('QuotaExceededError')) return `Máy hết chỗ lưu nên chưa khôi phục được. ${keep} Giải phóng bộ nhớ máy rồi thử lại.`;
  if (names.has('DatabaseClosedError') || names.has('VersionChangeError') || names.has('InvalidStateError')) {
    return `Kho dữ liệu đang đóng vì Orbit vừa cập nhật ở cửa sổ khác. ${keep} Tải lại app rồi thử lại.`;
  }
  if (names.has('ConstraintError')) return `File có hai dòng trùng mã nên chưa khôi phục được. ${keep}`;
  return `Khôi phục lỗi, chưa đổi gì. ${keep} Đóng app, mở lại rồi thử lại.`;
}

// ---------- Số liệu cho bảng xác nhận ----------

export interface BackupStats {
  transactions: number;
  from: string | null;
  to: string | null;
}

export function backupStats(file: BackupFile): BackupStats {
  const dates = file.data.transactions.map((t) => t.date).sort();
  return { transactions: dates.length, from: dates[0] ?? null, to: dates[dates.length - 1] ?? null };
}

export interface RestorePreview {
  file: BackupStats;
  current: BackupStats;
  /** Khoản trên máy ghi hoặc sửa sau lúc xuất file: khôi phục sẽ mất. */
  newer: number;
  /** File cũ hơn dữ liệu trên máy. */
  older: boolean;
}

/** So file với dữ liệu đang có trên máy, cho bảng "Khôi phục từ file?". */
export function previewRestore(file: BackupFile, current: BackupFile): RestorePreview {
  const f = backupStats(file);
  const c = backupStats(current);
  const newer = current.data.transactions.filter((t) => Math.max(t.createdAt, t.updatedAt) > file.exportedAt).length;
  const older = newer > 0 || (c.to !== null && (f.to === null || c.to > f.to));
  return { file: f, current: c, newer, older };
}

/** Trên máy đã có dữ liệu của người dùng (không phải màn chào còn trống): khôi phục đè lên thì cần Hoàn tác. */
export function hasOwnData(d: BackupData): boolean {
  return d.transactions.length > 0 || d.settings.some((s) => s.onboardingDone);
}

/** orbit-sao-luu-2026-11-30-2105.json */
export function backupFileName(ext: 'json' | 'csv', now: Date, kind: 'sao-luu' | 'truoc-khoi-phuc' = 'sao-luu'): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return ext === 'json' ? `orbit-${kind}-${stamp}.json` : `orbit-giao-dich-${stamp}.csv`;
}
