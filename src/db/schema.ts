/**
 * IndexedDB qua Dexie. Version 1 (v0.1) có mọi bảng của SPEC-v0.1 §6.
 * Version 2 (v0.2) thêm ba bảng chỉ có trên máy, không vào file sao lưu: secrets (key AI), aiUsage, aiCache.
 * Version 3 (v0.3) thêm tracker Thói quen: habits, habitLogs (có trong file sao lưu version 2).
 * Version 4 (v0.4) thêm Chia tiền: splits, splitGroups, chỉ mục splitId của transactions (file sao lưu version 3).
 * Version 5 (v0.15) thêm ledgerSums: tổng thay đổi từng ví, số dư từng quỹ, gốc và phần đã trả của từng khoản vay, bộ đếm
 * sửa đổi; suy ra từ dữ liệu, không vào file sao lưu (xem ledgerSums.ts). Bước nâng cấp đọc cả transactions một lần để
 * tính các tổng và số dòng.
 * Version 6 (v0.17.5, M-32) thêm bảy bảng của tracker Sức khỏe, trước đó ở localStorage: healthPlans, workouts (buổi đã xong),
 * healthCurrent (0–1 buổi đang tập), bodyMetrics, exercisePrefs (số chỉnh máy), healthBroken (chuỗi gốc của phần hỏng),
 * healthMeta (chỉ trên máy, không vào file sao lưu). Không có bước nâng cấp: việc chép từ localStorage cần các bộ đọc của
 * storeCore, mà gói chính không được kéo chúng vào; chép ở src/db/healthLegacy.ts (tải sau). `date` không là khóa duy nhất:
 * dữ liệu cũ có thể có hai mục cùng ngày.
 * Mỗi lần đổi bảng nằm trong file sao lưu: tăng BACKUP_VERSION, thêm bước nâng cấp (backup.ts) và file mẫu bản cũ vào test.
 */
import Dexie, { type EntityTable, type Table } from 'dexie';
import type {
  AiCacheEntry,
  AiUsage,
  Category,
  DayMark,
  Debt,
  Goal,
  Habit,
  HabitLog,
  InsightLog,
  MonthPlan,
  QuickAdd,
  Recurring,
  Secret,
  Settings,
  Split,
  SplitGroup,
  Transaction,
} from '../domain/types';
import type { BodyMetric, HealthMeta, MachineSetup, RawBroken, Session, StoredPlan } from '../domain/health/types';
import { COUNT_ID, type LedgerSum, LEDGER_SUMS, ledgerSumsMiddleware, sumRowsOf } from './ledgerSums';

export const SCHEMA_VERSION = 6;

/**
 * Kết nối với kho khi có cửa sổ Orbit khác (app đã cài và thẻ trình duyệt, D-75):
 * - 'blocked': cửa sổ khác giữ bản cũ mà không nhường (thẻ đang ngủ), bước nâng cấp phải chờ; mở tiếp khi cửa sổ đó đóng.
 * - 'stale': cửa sổ khác đã mở bản mới hơn; kho ở cửa sổ này đã đóng hẳn, cần tải lại.
 */
export type DbAccess = 'open' | 'blocked' | 'stale';

export class OrbitDB extends Dexie {
  transactions!: EntityTable<Transaction, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  monthPlans!: EntityTable<MonthPlan, 'month'>;
  dayMarks!: EntityTable<DayMark, 'date'>;
  quickAdds!: EntityTable<QuickAdd, 'id'>;
  recurrings!: EntityTable<Recurring, 'id'>;
  debts!: EntityTable<Debt, 'id'>;
  goals!: EntityTable<Goal, 'id'>;
  insightLogs!: EntityTable<InsightLog, 'id'>;
  settings!: EntityTable<Settings, 'id'>;
  secrets!: EntityTable<Secret, 'id'>;
  aiUsage!: EntityTable<AiUsage, 'id'>;
  aiCache!: EntityTable<AiCacheEntry, 'key'>;
  habits!: EntityTable<Habit, 'id'>;
  habitLogs!: EntityTable<HabitLog, 'id'>;
  splits!: EntityTable<Split, 'id'>;
  splitGroups!: EntityTable<SplitGroup, 'id'>;
  ledgerSums!: EntityTable<LedgerSum, 'id'>;
  healthPlans!: EntityTable<StoredPlan, 'id'>;
  workouts!: EntityTable<Session, 'id'>;
  healthCurrent!: EntityTable<Session, 'id'>;
  bodyMetrics!: EntityTable<BodyMetric, 'id'>;
  exercisePrefs!: EntityTable<MachineSetup, 'exercise'>;
  healthBroken!: EntityTable<RawBroken, 'key'>;
  /** Table thay cho EntityTable: kiểu dòng là hợp của hai dạng, Omit trong EntityTable làm mất phần riêng của từng dạng. */
  healthMeta!: Table<HealthMeta, HealthMeta['key']>;
  access: DbAccess = 'open';
  private readonly accessListeners = new Set<() => void>();

  /** Đăng ký nghe đổi `access` (useSyncExternalStore); trả hàm hủy. */
  onAccessChange = (listener: () => void): (() => void) => {
    this.accessListeners.add(listener);
    return () => this.accessListeners.delete(listener);
  };

  private setAccess(access: DbAccess): void {
    if (this.access === access) return;
    this.access = access;
    for (const listener of this.accessListeners) listener();
  }

  constructor(name = 'orbit') {
    super(name);
    // Không có hai dòng này thì ensureSeed treo ở màn vàng mà không có lời nào khi cửa sổ khác chặn bước nâng cấp.
    this.on('blocked', () => this.setAccess('blocked'));
    this.on('ready', () => this.setAccess('open'), true);
    // Cửa sổ khác mở bản mới hơn: đóng hẳn để không chặn nó, và không tự mở lại (mặc định của Dexie) để mã cũ không ghi
    // vào lược đồ mới. `false` chặn trình xử lý mặc định.
    this.on('versionchange', () => {
      this.close({ disableAutoOpen: true });
      this.setAccess('stale');
      return false;
    });
    this.version(1).stores({
      transactions: 'id, date, kind, categoryId, fixedItemId, goalId, debtId, recurringId',
      categories: 'id, type',
      monthPlans: 'month',
      dayMarks: 'date',
      quickAdds: 'id',
      recurrings: 'id, nextDate',
      debts: 'id',
      goals: 'id',
      insightLogs: 'id, ruleId, shownAt',
      settings: 'id',
    });
    this.version(2).stores({
      secrets: 'id',
      aiUsage: 'id, date',
      aiCache: 'key, feature, createdAt',
    });
    this.version(3).stores({
      habits: 'id, order',
      habitLogs: 'id, habitId, date',
    });
    this.version(4).stores({
      transactions: 'id, date, kind, categoryId, fixedItemId, goalId, debtId, recurringId, splitId',
      splits: 'id, date, createdAt',
      splitGroups: 'id',
    });
    this.version(5)
      .stores({ [LEDGER_SUMS]: 'id' })
      .upgrade(async (tx) => {
        const txs = await tx.table<Transaction>('transactions').toArray();
        const rows = Object.entries(sumRowsOf(txs)).map(([id, value]) => ({ id, value }));
        await tx.table<LedgerSum>(LEDGER_SUMS).bulkPut([...rows, { id: COUNT_ID, value: txs.length }]);
      });
    this.version(6).stores({
      healthPlans: 'id, importedAt',
      workouts: 'id, planId, date',
      healthCurrent: 'id',
      bodyMetrics: 'id, date',
      exercisePrefs: 'exercise',
      healthBroken: 'key',
      healthMeta: 'key',
    });
    this.use(ledgerSumsMiddleware);
  }
}

export const db = new OrbitDB();
