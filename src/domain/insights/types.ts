import type { LinkedSums } from '../ledgers';
import type {
  Category,
  DayMark,
  Debt,
  Goal,
  GoalTemplate,
  InsightLog,
  MonthPlan,
  QuickAdd,
  Recurring,
  RecurringRule,
  RecurringTemplate,
  Settings,
  Transaction,
} from '../types';

export type RuleId =
  | 'W-01'
  | 'W-02'
  | 'W-03'
  | 'W-04'
  | 'W-05'
  | 'W-06'
  | 'W-07'
  | 'W-08'
  | 'W-09'
  | 'W-10'
  | 'N-12'
  | 'N-13'
  | 'S-01'
  | 'S-02'
  | 'S-03'
  | 'S-04'
  | 'S-05'
  | 'S-07'
  | 'S-08'
  | 'S-09';

/** Hành động gắn với thông điệp; giao diện thực thi, domain chỉ mô tả. */
export type InsightAction =
  | { type: 'edit-tx'; label: string; txId: string }
  | { type: 'create-quickadd'; label: string; quickAdd: { label: string; amount: number; categoryId: string; note: string } }
  | { type: 'move-limit'; label: string; month: string; from: string; to: string; amount: number }
  | {
      type: 'create-recurring';
      label: string;
      recurring: { template: RecurringTemplate; rule: RecurringRule; dayOfMonth?: number; nextDate: string };
      txIds: string[];
    }
  | { type: 'save-to-goal'; label: string; goalId: string; amount: number }
  | { type: 'create-goal'; label: string; template: GoalTemplate; target: number; initialSave?: number }
  /** amount: số điền sẵn ở màn Ghi (số còn lại khi đã trả một phần); không có thì điền số của kế hoạch. */
  | { type: 'pay-bill'; label: string; month: string; fixedItemId: string; amount?: number }
  | { type: 'receive-income'; label: string; month: string }
  | { type: 'backfill'; label: string; date: string }
  | { type: 'backup'; label: string }
  | { type: 'open-review'; label: string; weekStart: string }
  | { type: 'open-summary'; label: string; month: string }
  | { type: 'open-plan'; label: string; month: string }
  | { type: 'open-debt'; label: string; debtId: string }
  | { type: 'open-goal'; label: string; goalId: string };

export interface Insight {
  ruleId: RuleId;
  /** Đối tượng của thông điệp; cùng ruleId + subject thì không lặp trong thời gian chờ của quy tắc. */
  subject: string;
  text: string;
  /** Nội dung "Vì sao?": luôn ghi rõ con số so sánh. */
  why: string;
  actions: InsightAction[];
  txId?: string;
}

export interface InsightContext {
  now: number;
  today: string;
  /**
   * Từ v0.15 chỉ gồm giao dịch có ngày từ đầu khoảng nạp (insightWindowStart); quy tắc cần cả lịch sử thì dùng firstDate
   * (ngày sớm nhất) hoặc linked (số dư quỹ, khoản vay).
   */
  txs: Transaction[];
  /** Tổng của quỹ và khoản vay qua CẢ lịch sử (ledgerSums), không chỉ phần trong txs. */
  linked: LinkedSums;
  /** Ngày của giao dịch sớm nhất trong cả cơ sở dữ liệu; null khi chưa có giao dịch nào. */
  firstDate: string | null;
  plans: MonthPlan[];
  categories: Category[];
  goals: Goal[];
  debts: Debt[];
  quickAdds: QuickAdd[];
  recurrings: Recurring[];
  dayMarks: DayMark[];
  settings: Settings;
  logs: InsightLog[];
}

export type RuleResult = Insight | Insight[] | null;
