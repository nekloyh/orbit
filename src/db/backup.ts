/**
 * Sao lưu (F-31) và khôi phục (F-32). File có `version`; file của bản cũ được nâng cấp trước khi kiểm tra.
 * v0.16.3: kiểm hết file (kiểu, ngày có thật, mã trùng, tham chiếu làm sai số) trước khi xóa bất cứ gì; khôi phục trả bản
 * chụp dữ liệu ngay trước đó để Hoàn tác; lúc sao lưu chạy đúng phần kiểm này trên file vừa xuất.
 * v0.17.5 (M-32): file có dữ liệu Sức khỏe, kiểm từng dòng bằng đúng bộ đọc của kho Sức khỏe (storeCore). File của bản cũ
 * (version 1–3) chưa có Sức khỏe: khôi phục không đụng tới Sức khỏe trên máy. File này chỉ được tải sau (trang Sao lưu, màn
 * lỗi), nên zod và các bộ đọc Sức khỏe không vào gói chính.
 */
import { z } from 'zod';
import { formatDMY, isISODate, isISOMonth } from '../domain/dates';
import { oneActive, readMetric, readSession, readSetup, readStoredPlan, stableJson } from '../domain/health/storeCore';
import type { Session } from '../domain/health/types';
import { TX_KINDS, type BackupData, type BackupFile } from '../domain/types';
import { walletListOf } from '../domain/wallets';
import { db } from './schema';

/**
 * Phiên bản file sao lưu, tách khỏi phiên bản IndexedDB (SCHEMA_VERSION): bảng chỉ có trên máy (key AI, bộ đếm) không nằm trong file.
 * Version 1: v0.1, v0.2. Version 2 (v0.3): thêm habits, habitLogs, settings.activeTracker.
 * Version 3 (v0.4): thêm splits, splitGroups (Chia tiền), transactions.splitId, debts.split.
 * Version 4 (v0.17.5, M-32): thêm Sức khỏe (healthPlans, workouts, healthCurrent, bodyMetrics, exercisePrefs, healthBroken),
 * settings.activeTracker nhận 'health'. healthMeta (dấu chuyển dữ liệu, cửa sổ ghi gần nhất) chỉ có trên máy, không vào file.
 */
export const BACKUP_VERSION = 4;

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

/**
 * Một dòng Sức khỏe qua đúng bộ đọc của kho (storeCore), như lúc kho đọc: dựng lại từ danh sách trường cho phép (kể cả các
 * trường dành sẵn), kiểm kiểu và khoảng. Đọc không được thì báo lỗi ở đúng dòng đó; trường bộ đọc bỏ đi thì unknownFields
 * báo như mọi bảng khác. `read` trả lời báo lỗi (chuỗi) khi dòng hỏng.
 */
function healthRow<T extends object>(read: (x: unknown) => T | string) {
  return z.unknown().transform((x, ctx): T => {
    const r = read(x);
    if (typeof r !== 'string') return r;
    ctx.addIssue({ code: 'custom', message: r, input: x });
    return z.NEVER;
  });
}

const UNREADABLE = 'không đọc được';

/** Buổi tập: bảng workouts chỉ có buổi đã xong, healthCurrent chỉ có buổi đang tập (luật của kho). */
const sessionRow = (status: Session['status'], wrong: string) =>
  healthRow((x) => {
    const s = readSession(x);
    return s === null ? UNREADABLE : s.status === status ? s : wrong;
  });

const healthTables = {
  // Lịch có bài, dòng hay buổi hỏng: kho vẫn dùng được phần còn lại, nhưng khôi phục không nhận nửa vời.
  healthPlans: z.array(
    healthRow((x) => {
      const r = readStoredPlan(x);
      return r === null ? UNREADABLE : r.dropped > 0 ? `có ${r.dropped} phần hỏng` : r.value;
    }),
  ),
  workouts: z.array(sessionRow('xong', 'chưa xong')),
  healthCurrent: z.array(sessionRow('đang tập', 'không phải buổi đang tập')),
  bodyMetrics: z.array(healthRow((x) => readMetric(x) ?? UNREADABLE)),
  exercisePrefs: z.array(healthRow((x) => readSetup(x) ?? UNREADABLE)),
  healthBroken: z.array(z.object({ key: z.string().min(1), raw: z.string() })),
};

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
      activeTracker: z.enum(['finance', 'habits', 'health']).optional(),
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
  ...healthTables,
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
  healthPlans: 'lịch tập',
  workouts: 'buổi tập',
  healthCurrent: 'buổi đang tập',
  bodyMetrics: 'lần cân',
  exercisePrefs: 'số chỉnh máy',
  healthBroken: 'bản gốc dữ liệu Sức khỏe hỏng',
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
  healthPlans: (r) => r.id,
  workouts: (r) => r.id,
  healthCurrent: (r) => r.id,
  bodyMetrics: (r) => r.id,
  exercisePrefs: (r) => r.exercise,
  healthBroken: (r) => r.key,
};

/**
 * Mã trùng trong mọi bảng; ví, quỹ, khoản vay mà giao dịch trỏ tới phải có (thiếu thì số dư, số dư quỹ, số còn nợ sai);
 * khoản chuyển tiền phải có ví đến khác ví đi; lần đánh dấu thói quen phải có thói quen. Danh mục không có thì vẫn nhận:
 * app hiện "Danh mục đã xóa", số liệu không sai. Sức khỏe: nhiều nhất một buổi đang tập, không trùng mã với buổi đã xong;
 * buổi tập của lịch đã xóa vẫn nhận (kho không hiện, không làm sai gì).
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
  const finished = new Set(d.workouts.map((s) => s.id));
  d.healthCurrent.forEach((s, i) => {
    // Hai dòng cùng mã đã báo "trùng mã" ở trên.
    if (i > 0 && s.id !== d.healthCurrent[0]!.id) issue(['healthCurrent', i], 'chỉ được có một buổi đang tập');
    if (finished.has(s.id)) issue(['healthCurrent', i], 'trùng mã với một buổi tập đã xong');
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

/** Phần kèm sau tên dòng để tìm được dòng đó trong app: ngày và ghi chú của giao dịch, ngày của buổi tập, tên lịch. */
function rowHint(table: keyof BackupData, row: unknown): string[] {
  if (typeof row !== 'object' || row === null) return [];
  const r = row as { date?: unknown; note?: unknown; plan?: { title?: unknown }; exercise?: unknown };
  const date = isISODate(r.date) ? formatDMY(r.date) : '';
  const text = (x: unknown) => (typeof x === 'string' ? x.trim().slice(0, 30) : '');
  switch (table) {
    case 'transactions':
      return [date, text(r.note)].filter(Boolean);
    case 'workouts':
    case 'healthCurrent':
    case 'bodyMetrics':
      return [date].filter(Boolean);
    case 'healthPlans':
      return [text(r.plan?.title)].filter(Boolean);
    case 'exercisePrefs':
      return [text(r.exercise)].filter(Boolean);
    default:
      return [];
  }
}

/** "giao dịch thứ 4 (05/12/2026, phở)", "buổi tập thứ 3 (14/12/2026)" từ đường dẫn của lỗi. */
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
  const parts = rowHint(table as keyof BackupData, (file.data as Record<string, unknown[] | undefined>)[table]?.[index]);
  if (parts.length) row += ` (${parts.join(', ')})`;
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

/** Đường dẫn (bỏ số thứ tự dòng) của mọi trường bộ đọc Sức khỏe biết (storeCore). */
const HEALTH_FIELDS: ReadonlySet<string> = (() => {
  const under = (base: string, keys: string[]) => keys.map((k) => `${base}.${k}`);
  const session = (t: string) => [
    ...under(t, ['id', 'planId', 'index', 'date', 'readiness', 'exercises', 'status', 'startedAt', 'finishedAt', 'note', 'kind', 'editedAt']),
    ...under(`${t}.readiness`, ['kind', 'regions']),
    ...under(`${t}.exercises`, ['exercise', 'planned', 'row', 'sets', 'effort', 'skipped', 'extra', 'group', 'note']),
    ...under(`${t}.exercises.sets`, ['reps', 'load', 'done', 'entered', 'kind', 'extra']),
  ];
  return new Set([
    ...under('healthPlans', ['id', 'plan', 'importedAt', 'active']),
    ...under('healthPlans.plan', ['format', 'version', 'title', 'weeks', 'startDate', 'schedule', 'exercises', 'days', 'deloadWeeks', 'notes']),
    ...under('healthPlans.plan.schedule', ['daysPerWeek', 'weekdays']),
    ...under('healthPlans.plan.exercises', ['id', 'name', 'equipment', 'unit', 'step', 'setup', 'regions', 'cues', 'alternatives', 'next', 'image']),
    ...under('healthPlans.plan.exercises.image', ['kind', 'id', 'svg']),
    ...under('healthPlans.plan.days', ['id', 'name', 'items']),
    ...under('healthPlans.plan.days.items', ['exercise', 'sets', 'reps', 'sec', 'load', 'restSec']),
    ...session('workouts'),
    ...session('healthCurrent'),
    ...under('bodyMetrics', ['id', 'date', 'kg', 'waistCm']),
    ...under('exercisePrefs', ['exercise', 'values', 'unit', 'step', 'restSec', 'note']),
    ...under('healthBroken', ['key', 'raw']),
  ]);
})();

/** Trường Sức khỏe bản này biết (giá trị sai nên bộ đọc bỏ), khác với trường của bản mới hơn. Tên ô chỉnh máy do người dùng đặt. */
const knownHealthField = (path: string): boolean => HEALTH_FIELDS.has(path) || path.startsWith('exercisePrefs.values.');

/**
 * Giá trị của trường đã biết mà bộ đọc Sức khỏe cắt hay lọc bớt (ghi chú quá dài, vùng đau lạ, số chỉnh máy dài): báo, không
 * bỏ im lặng. Danh sách chữ hay số chỉ báo khi mất phần tử (xếp lại thứ tự hay bỏ phần trùng thì không mất gì). Hình SVG qua bộ
 * lọc lần nữa nên không so chữ; hình hỏng thì cả `image` bị bỏ và đã báo theo tên trường.
 */
function changedValues(raw: unknown, parsed: unknown, path: string, out: Set<string>): void {
  if (path.endsWith('.image.svg')) return;
  if (Array.isArray(raw) && Array.isArray(parsed)) {
    if (raw.every((r) => typeof r !== 'object' || r === null)) {
      if (raw.some((r) => !parsed.includes(r))) out.add(path);
    } else raw.forEach((r, i) => changedValues(r, parsed[i], path, out));
    return;
  }
  const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
  if (isRecord(raw) && isRecord(parsed)) {
    for (const [key, value] of Object.entries(raw)) if (key in parsed) changedValues(value, parsed[key], `${path}.${key}`, out);
    return;
  }
  if (raw !== parsed) out.add(path);
}

// ---------- Đọc và kiểm file ----------

export interface CheckedBackup {
  file: BackupFile;
  /** Số tiền lẻ đã làm tròn về đồng. */
  rounded: number;
  /** Trường bản này chưa biết (file của bản mới hơn), sẽ bị bỏ ("transactions.tags"). */
  unknown: string[];
  /** Trường Sức khỏe bản này biết mà giá trị sai, sẽ bị bỏ hay cắt bớt ("bodyMetrics.waistCm", "workouts.note"). */
  invalid: string[];
  /**
   * File không có dòng Sức khỏe nào: bản trước v0.17.5 (version 1–3), hay file version 4 của máy chưa dùng Sức khỏe. Khôi phục
   * giữ nguyên dữ liệu Sức khỏe trên máy và lựa chọn tracker Sức khỏe; Hoàn tác cũng không đụng tới Sức khỏe.
   */
  noHealth: boolean;
}

/** Bước nâng cấp file sao lưu: MIGRATIONS[n] đưa file version n lên n + 1. */
const MIGRATIONS: Record<number, (file: Record<string, unknown>) => Record<string, unknown>> = {
  // v0.1, v0.2 → v0.3: chưa có thói quen.
  1: (file) => ({ ...file, version: 2, data: { ...(file.data as object), habits: [], habitLogs: [] } }),
  // v0.3 → v0.4: chưa có Chia tiền.
  2: (file) => ({ ...file, version: 3, data: { ...(file.data as object), splits: [], splitGroups: [] } }),
  // v0.4 – v0.17.4 → v0.17.5: chưa có Sức khỏe (lúc đó ở localStorage). Bảng rỗng chỉ để qua lược đồ: importBackup không thay
  // Sức khỏe trên máy bằng các bảng này (noHealth).
  3: (file) => ({
    ...file,
    version: 4,
    data: { ...(file.data as object), healthPlans: [], workouts: [], healthCurrent: [], bodyMetrics: [], exercisePrefs: [], healthBroken: [] },
  }),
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
  const found = new Set<string>();
  unknownFields(file, parsed.data, '', found);
  const unknown = [...found].map((p) => p.replace(/^data\./, ''));
  const invalid = new Set(unknown.filter(knownHealthField));
  const data = file.data as Record<string, unknown>;
  for (const name of HEALTH_TABLES) changedValues(data[name], parsed.data.data[name], name, invalid);
  // Có lịch thì đúng một lịch đang dùng (luật của kho): thiếu thì lấy lịch nhập gần nhất, thừa thì giữ cái đầu.
  parsed.data.data.healthPlans = oneActive(parsed.data.data.healthPlans);
  return {
    file: parsed.data,
    rounded: roundedCount,
    unknown: unknown.filter((p) => !knownHealthField(p)),
    invalid: [...invalid],
    noHealth: !hasHealthData(parsed.data.data),
  };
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

/** Bảng nằm trong file sao lưu, cùng tên với bảng IndexedDB. Bảng chỉ có trên máy (key AI, bộ đếm, lưu đệm, healthMeta) không bị khôi phục ghi đè. */
const FINANCE_TABLES = [
  'transactions',
  'categories',
  'monthPlans',
  'dayMarks',
  'quickAdds',
  'recurrings',
  'debts',
  'goals',
  'insightLogs',
  'settings',
  'habits',
  'habitLogs',
  'splits',
  'splitGroups',
] as const;
const HEALTH_TABLES = ['healthPlans', 'workouts', 'healthCurrent', 'bodyMetrics', 'exercisePrefs', 'healthBroken'] as const;
/** Kiểm lúc biên dịch: hai danh sách trên là đúng các bảng của BackupData, không thiếu, không thừa. */
true satisfies Same<(typeof FINANCE_TABLES)[number] | (typeof HEALTH_TABLES)[number], keyof BackupData>;
const ALL_TABLES: readonly (keyof BackupData)[] = [...FINANCE_TABLES, ...HEALTH_TABLES];

const tablesOf = (names: readonly (keyof BackupData)[]) => names.map((n) => db.table(n));

/**
 * Chép dữ liệu Sức khỏe cũ (localStorage, v0.17.0 – v0.17.4) sang IndexedDB nếu chưa chép, để file xuất và bản chụp Hoàn tác
 * có đủ Sức khỏe. Lỗi thì bỏ qua: sao lưu và khôi phục vẫn chạy, Sức khỏe khi đó còn ở chỗ cũ (mục Sức khỏe của trang Sao lưu
 * nói rõ và vẫn xuất được file riêng). Tải sau, và không bao giờ gọi trong một giao dịch IndexedDB đang mở.
 */
async function migrateHealth(): Promise<void> {
  try {
    const { ensureHealthMigrated } = await import('./healthLegacy');
    await ensureHealthMigrated();
  } catch (e) {
    console.warn('Chưa chép được dữ liệu Sức khỏe cũ sang IndexedDB', e);
  }
}

/**
 * Lời từ chối file version 4 khi dữ liệu Sức khỏe chưa chuyển được sang IndexedDB: dữ liệu thật khi đó chỉ ở localStorage,
 * ghi bảng Sức khỏe từ file sẽ làm lần chép sau thôi không chép (dấu `skipped`) và dữ liệu cũ không còn hiện.
 */
export const HEALTH_NOT_MOVED =
  'Chưa chuyển được dữ liệu Sức khỏe sang kho mới nên chưa khôi phục được file này. Đóng app, mở lại rồi thử lại; dữ liệu hiện có vẫn nguyên.';

/** Dữ liệu Sức khỏe đã ở IndexedDB: lần chép từ localStorage đã có dấu cuối (`done`, `none`, `skipped`) trong healthMeta. */
async function markerSet(): Promise<boolean> {
  return (await db.healthMeta.get('migration'))?.key === 'migration';
}

/**
 * Dữ liệu Sức khỏe đang ở IndexedDB, nên số đếm và file sao lưu nói đúng về Sức khỏe. false: chép từ localStorage chưa xong
 * (lỗi, lần mở sau thử lại), kho Sức khỏe đang dùng localStorage; khôi phục file version 4 bị từ chối (HEALTH_NOT_MOVED).
 */
export async function healthMoved(): Promise<boolean> {
  await migrateHealth();
  return markerSet();
}

/** Đọc mọi bảng của file sao lưu trong một giao dịch (lồng được trong giao dịch ghi của replaceData). */
async function snapshot(now = Date.now()): Promise<BackupFile> {
  const data = await db.transaction('r', tablesOf(ALL_TABLES), async () => {
    const out: Partial<Record<keyof BackupData, unknown[]>> = {};
    for (const name of ALL_TABLES) out[name] = await db.table(name).toArray();
    return out as BackupData;
  });
  return { app: 'orbit', version: BACKUP_VERSION, exportedAt: now, data };
}

export async function exportBackup(now = Date.now()): Promise<BackupFile> {
  await migrateHealth();
  return snapshot(now);
}

/**
 * Chụp dữ liệu hiện tại rồi thay bằng `next(bản chụp)`, cùng một giao dịch IndexedDB: lỗi giữa chừng thì không đổi gì.
 * Trả bản chụp đủ mọi bảng, kể cả Sức khỏe (để Hoàn tác, hay tải về).
 * `health: false`: không xóa, không ghi bảng Sức khỏe nào (file chưa có Sức khỏe). Có thay Sức khỏe thì ghi `rev` của
 * healthMeta trong cùng giao dịch, để kho Sức khỏe đang mở đọc lại.
 * `needMoved`: trước khi ghi gì, trong cùng giao dịch, kiểm dữ liệu Sức khỏe đã ở IndexedDB; chưa thì ném HEALTH_NOT_MOVED.
 */
async function replaceData(next: (current: BackupData) => BackupData, opts: { health: boolean; needMoved?: boolean }): Promise<BackupFile> {
  const written: readonly (keyof BackupData)[] = opts.health ? ALL_TABLES : FINANCE_TABLES;
  return db.transaction('rw', [...tablesOf(ALL_TABLES), db.healthMeta], async () => {
    if (opts.needMoved && !(await markerSet())) throw new BackupError(HEALTH_NOT_MOVED);
    const before = await snapshot();
    const d = next(before.data);
    for (const name of written) await db.table(name).clear();
    for (const name of written) await db.table(name).bulkAdd(d[name]);
    // `at`: hai lần khôi phục liền nhau vẫn là hai `rev` khác nhau, kho đọc lại cả hai lần.
    if (opts.health) await db.healthMeta.put({ key: 'rev', by: 'backup', at: Date.now() });
    return before;
  });
}

/**
 * Thay dữ liệu bằng file đã kiểm (checkBackup), trong một giao dịch. Key AI giữ nguyên. File không có dòng Sức khỏe nào
 * (version 1–3, hay version 4 của máy chưa dùng Sức khỏe) thì Sức khỏe trên máy và lựa chọn tracker Sức khỏe giữ nguyên; file
 * có Sức khỏe thì thay cả Sức khỏe, nhưng chỉ khi dữ liệu Sức khỏe đã ở IndexedDB (healthMoved), không thì từ chối trước khi
 * ghi gì. Trả bản chụp dữ liệu ngay trước khi thay, để Hoàn tác (undoImport) hoặc tải về.
 */
export async function importBackup({ file, noHealth }: CheckedBackup): Promise<BackupFile> {
  await migrateHealth();
  return replaceData(
    (current) => {
      const app = current.settings.find((s) => s.id === 'app');
      // File không có cài đặt AI (file v0.1, hoặc sao lưu trước khi đụng tới AI): giữ cài đặt AI đang có trên máy.
      const keepAi = app?.ai;
      const keepHealthTracker = noHealth && app?.activeTracker === 'health';
      return {
        ...file.data,
        // Dữ liệu này nằm trong một file từ lúc xuất: lần sao lưu gần nhất không cũ hơn lúc đó (W-08 không nhắc ngay sau khi
        // khôi phục; "Sao lưu ngay" xuất file trước rồi mới ghi lastBackupAt nên file mang giá trị cũ).
        settings: file.data.settings.map((s) => ({
          ...s,
          ...(s.ai || !keepAi ? {} : { ai: keepAi }),
          ...(keepHealthTracker ? { activeTracker: 'health' as const } : {}),
          lastBackupAt: Math.max(s.lastBackupAt ?? 0, file.exportedAt),
        })),
      };
    },
    { health: !noHealth, needMoved: !noHealth },
  );
}

/**
 * Hoàn tác khôi phục: đặt lại đúng bản chụp, nguyên tử như khôi phục. Trả dữ liệu vừa bị thay (để làm lại).
 * `keepHealth`: lần khôi phục cần hoàn tác là file không có Sức khỏe (noHealth), vốn không đổi Sức khỏe, nên hoàn tác cũng
 * không đụng tới: buổi tập ghi sau lúc khôi phục không mất. Không giữ thì Sức khỏe lưu sau lúc khôi phục sẽ mất: hỏi lại
 * trước, với số của healthChangedSince.
 */
export async function undoImport(snapshotFile: BackupFile, { keepHealth = false }: { keepHealth?: boolean } = {}): Promise<BackupFile> {
  return replaceData(() => snapshotFile.data, { health: !keepHealth });
}

/**
 * Dòng Sức khỏe lưu hay đổi sau lúc khôi phục: không có trong dữ liệu vừa khôi phục (`restored`), hay khác bản trong đó (tích
 * thêm hiệp, xong buổi, cân lại cùng ngày, sửa số chỉnh máy). Lịch chỉ tính lịch mới (đổi lịch đang dùng không mất gì đáng
 * kể). Hoàn tác đặt lại Sức khỏe trước khi khôi phục nên sẽ bỏ chúng.
 */
export function healthChangedSince(restored: BackupData, current: BackupData): HealthLost {
  const changed = <T>(now: T[], was: T[], key: (x: T) => string, same: (x: T) => string = stableJson) => {
    const before = new Map(was.map((x) => [key(x), same(x)]));
    return now.filter((x) => before.get(key(x)) !== same(x)).length;
  };
  const byId = (x: { id: string }) => x.id;
  return {
    workouts: changed([...current.workouts, ...current.healthCurrent], [...restored.workouts, ...restored.healthCurrent], byId),
    metrics: changed(current.bodyMetrics, restored.bodyMetrics, byId),
    plans: changed(current.healthPlans, restored.healthPlans, byId, () => ''),
    setups: changed(current.exercisePrefs, restored.exercisePrefs, (x) => x.exercise),
  };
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

/** Số đếm Sức khỏe (cùng cách đếm với mục Sức khỏe của trang Sao lưu). */
export interface HealthStats {
  plans: number;
  workouts: number;
  metrics: number;
  /** Có buổi đang tập dở. */
  current: boolean;
}

export function healthStats(d: BackupData): HealthStats {
  return { plans: d.healthPlans.length, workouts: d.workouts.length, metrics: d.bodyMetrics.length, current: d.healthCurrent.length > 0 };
}

/** Có bất cứ dòng Sức khỏe nào (kể cả số chỉnh máy, bản gốc phần hỏng). */
export function hasHealthData(d: BackupData): boolean {
  return HEALTH_TABLES.some((name) => d[name].length > 0);
}

export interface RestorePreview {
  file: BackupStats;
  current: BackupStats;
  /** Khoản trên máy ghi hoặc sửa sau lúc xuất file: khôi phục sẽ mất. */
  newer: number;
  /** File cũ hơn dữ liệu trên máy. */
  older: boolean;
  health: {
    /** Dữ liệu Sức khỏe đang ở IndexedDB (healthMoved). false: số đếm trên máy không biết được (dữ liệu ở localStorage). */
    moved: boolean;
    /** null: file không có Sức khỏe (noHealth); khôi phục giữ nguyên Sức khỏe trên máy. */
    file: HealthStats | null;
    /** null khi chưa `moved`: không hiện số 0 cho dữ liệu đang ở chỗ khác. */
    current: HealthStats | null;
    /** Có dòng Sức khỏe nào trên máy (trong IndexedDB). */
    currentHas: boolean;
    /** Dòng Sức khỏe trên máy không có trong file (theo mã), khôi phục sẽ mất. Toàn 0 khi khôi phục giữ nguyên Sức khỏe. */
    lost: HealthLost;
  };
}

export interface HealthLost {
  /** Buổi đã xong và buổi đang tập dở mà file không có (file có buổi đó, kể cả chưa xong, thì không tính). */
  workouts: number;
  metrics: number;
  plans: number;
  setups: number;
}

const NOTHING_LOST: HealthLost = { workouts: 0, metrics: 0, plans: 0, setups: 0 };

/** "2 buổi tập, 1 lần cân" (chỉ phần khác 0); không có gì thì chuỗi rỗng. */
export function healthCountText(c: HealthLost): string {
  const parts = [
    [c.workouts, 'buổi tập'],
    [c.metrics, 'lần cân'],
    [c.plans, 'lịch'],
    [c.setups, 'số chỉnh máy'],
  ] as const;
  return parts
    .filter(([n]) => n > 0)
    .map(([n, what]) => `${n} ${what}`)
    .join(', ');
}

/** "2 buổi tập, 1 lần cân trên máy không có trong file sẽ mất." (chỉ phần khác 0); không mất gì thì chuỗi rỗng. */
export function healthLostText(lost: HealthLost): string {
  const text = healthCountText(lost);
  return text ? `${text} trên máy không có trong file sẽ mất.` : '';
}

function lostHealth(file: BackupData, current: BackupData): HealthLost {
  const missing = <T>(mine: T[], theirs: T[], key: (x: T) => string) => {
    const keys = new Set(theirs.map(key));
    return mine.filter((x) => !keys.has(key(x))).length;
  };
  const byId = (x: { id: string }) => x.id;
  return {
    workouts: missing([...current.workouts, ...current.healthCurrent], [...file.workouts, ...file.healthCurrent], byId),
    metrics: missing(current.bodyMetrics, file.bodyMetrics, byId),
    plans: missing(current.healthPlans, file.healthPlans, byId),
    setups: missing(current.exercisePrefs, file.exercisePrefs, (x) => x.exercise),
  };
}

/**
 * So file với dữ liệu đang có trên máy, cho bảng "Khôi phục từ file?". `noHealth`: file không có Sức khỏe (CheckedBackup);
 * `moved`: dữ liệu Sức khỏe đang ở IndexedDB (healthMoved).
 */
export function previewRestore(file: BackupFile, current: BackupFile, noHealth = false, moved = true): RestorePreview {
  const f = backupStats(file);
  const c = backupStats(current);
  const newer = current.data.transactions.filter((t) => Math.max(t.createdAt, t.updatedAt) > file.exportedAt).length;
  const older = newer > 0 || (c.to !== null && (f.to === null || c.to > f.to));
  const health = {
    moved,
    file: noHealth ? null : healthStats(file.data),
    current: moved ? healthStats(current.data) : null,
    currentHas: moved && hasHealthData(current.data),
    lost: noHealth || !moved ? NOTHING_LOST : lostHealth(file.data, current.data),
  };
  return { file: f, current: c, newer, older, health };
}

/** Trên máy đã có dữ liệu của người dùng (không phải màn chào còn trống): khôi phục đè lên thì cần Hoàn tác. */
export function hasOwnData(d: BackupData): boolean {
  return d.transactions.length > 0 || d.settings.some((s) => s.onboardingDone) || hasHealthData(d);
}

/** orbit-sao-luu-2026-11-30-2105.json */
export function backupFileName(ext: 'json' | 'csv', now: Date, kind: 'sao-luu' | 'truoc-khoi-phuc' = 'sao-luu'): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return ext === 'json' ? `orbit-${kind}-${stamp}.json` : `orbit-giao-dich-${stamp}.csv`;
}
