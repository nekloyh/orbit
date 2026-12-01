/**
 * IndexedDB qua Dexie. Version 1 (v0.1) có mọi bảng của SPEC-v0.1 §6.
 * Version 2 (v0.2) thêm ba bảng chỉ có trên máy, không vào file sao lưu: secrets (key AI), aiUsage, aiCache.
 * Version 3 (v0.3) thêm tracker Thói quen: habits, habitLogs (có trong file sao lưu version 2).
 * Version 4 (v0.4) thêm Chia tiền: splits, splitGroups, chỉ mục splitId của transactions (file sao lưu version 3).
 * Mỗi lần đổi bảng nằm trong file sao lưu: tăng BACKUP_VERSION, thêm bước nâng cấp (backup.ts) và file mẫu bản cũ vào test.
 */
import Dexie, { type EntityTable } from 'dexie';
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

export const SCHEMA_VERSION = 4;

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

  constructor(name = 'orbit') {
    super(name);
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
  }
}

export const db = new OrbitDB();
