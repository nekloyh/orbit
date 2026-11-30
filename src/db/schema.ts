/**
 * IndexedDB qua Dexie. Schema v1 tạo sẵn mọi bảng của SPEC §6 để các đợt sau ít phải nâng cấp dữ liệu.
 * Mỗi lần đổi schema: tăng version, thêm bước nâng cấp file sao lưu (backup.ts), thêm file sao lưu mẫu của bản cũ vào test.
 */
import Dexie, { type EntityTable } from 'dexie';
import type {
  Category,
  DayMark,
  Debt,
  Goal,
  InsightLog,
  MonthPlan,
  QuickAdd,
  Recurring,
  Settings,
  Transaction,
} from '../domain/types';

export const SCHEMA_VERSION = 1;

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

  constructor(name = 'orbit') {
    super(name);
    this.version(SCHEMA_VERSION).stores({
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
  }
}

export const db = new OrbitDB();
