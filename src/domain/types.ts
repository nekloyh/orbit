/** Mô hình dữ liệu — SPEC-v0.1 §6. Số tiền luôn là số nguyên đồng, > 0. */
import type { BodyMetric, MachineSetup, RawBroken, Session, StoredPlan } from './health/types';

export const TX_KINDS = ['expense', 'income', 'refund', 'save', 'lend', 'borrow', 'repay', 'collect', 'transfer'] as const;
export type TxKind = (typeof TX_KINDS)[number];

/** Loại có danh mục; các loại còn lại có categoryId = null. */
export const CATEGORIZED_KINDS: readonly TxKind[] = ['expense', 'income', 'refund'];

export interface Transaction {
  id: string;
  kind: TxKind;
  amount: number;
  categoryId: string | null;
  walletId: string; // 'cash' | 'bank' | 'ewallet' (WALLETS); với transfer là ví đi
  toWalletId?: string; // transfer: ví đến (B-03)
  fixedItemId?: string; // trả cho một khoản cố định của kế hoạch tháng
  goalId?: string; // save: góp vào quỹ; expense: chi từ quỹ (N-03)
  debtId?: string;
  recurringId?: string;
  /** Khoản thu ghi bằng "Đã nhận" cho thu nhập dự kiến của tháng này (YYYY-MM). */
  incomeMonth?: string;
  /** G-10: thuộc một lần chia tiền (khoản chi phần mình, khoản cho vay/đi vay của lần chia). */
  splitId?: string;
  note: string;
  date: string; // YYYY-MM-DD
  createdAt: number;
  updatedAt: number;
}

export type CategoryType = 'expense' | 'income';

export interface Category {
  id: string;
  name: string;
  icon: string;
  type: CategoryType;
  order: number;
  archived: boolean;
}

export interface FixedItem {
  id: string; // giữ nguyên khi copy sang tháng sau
  name: string;
  amount: number;
  dueDay: number; // 1..31, tháng ngắn hơn thì tính ngày cuối tháng
  categoryId: string;
}

export interface MonthPlan {
  month: string; // YYYY-MM
  expectedIncome: number;
  /** Ngày nhận thu nhập dự kiến (1..31, tháng ngắn hơn thì ngày cuối tháng); không có = chưa đặt. */
  incomeDay?: number;
  /** Ví nhận thu nhập dự kiến; không có = Ngân hàng (D-40). */
  incomeWalletId?: string;
  fixedItems: FixedItem[]; // đã trả hay chưa: suy ra từ giao dịch có fixedItemId trong tháng
  savingTarget: number;
  categoryLimits: Record<string, number>;
  carryOver: number; // tiền dư dời từ tháng trước (S-09)
  /**
   * Khoản cố định đã chốt "Đủ rồi" trong riêng tháng này (quyết định 1, v0.16.3): hóa đơn tháng này thấp hơn kế hoạch,
   * phần đã trả là đủ. Không chép sang tháng sau. Không có = chưa chốt khoản nào.
   */
  settledFixedIds?: string[];
}

export interface DayMark {
  date: string;
  noSpend: true;
}

export interface QuickAdd {
  id: string;
  label: string;
  amount: number;
  categoryId: string;
  note: string;
  order: number;
}

export type RecurringRule = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface RecurringTemplate {
  kind: TxKind;
  amount: number;
  categoryId: string | null;
  note: string;
}

export interface Recurring {
  id: string;
  template: RecurringTemplate;
  rule: RecurringRule;
  dayOfMonth?: number; // mốc ngày cho monthly/yearly (giữ 31 dù tháng ngắn)
  nextDate: string; // lần đến hạn kế tiếp chưa được hỏi
  active: boolean;
}

export type DebtDirection = 'lent' | 'borrowed';

/** Số gốc = tổng lend/borrow gắn debtId; đã trả = tổng repay/collect. */
export interface Debt {
  id: string;
  person: string;
  direction: DebtDirection;
  dueDate?: string;
  note: string;
  createdAt: number;
  /** G-10: khoản của sổ Chia tiền. Mỗi người mỗi chiều một khoản; các lần chia sau cộng vào khoản đó (D-45). */
  split?: boolean;
}

export type SplitMode = 'equal' | 'parts';

/** Một người cùng chia (không gồm mình). Tên rỗng: chưa đặt tên, chỉ được khi người khác trả. */
export interface SplitMember {
  name: string;
  parts: number;
  /** Phần của người này. Người trả (khi không phải mình): phần còn lại của hóa đơn. */
  amount: number;
}

/** G-10: một lần chia tiền. Giao dịch của lần chia gắn splitId; xóa lần chia thì xóa hết. */
export interface Split {
  id: string;
  date: string;
  note: string;
  total: number;
  categoryId: string;
  mode: SplitMode;
  /** null: mình trả; còn lại: tên người trả. */
  payer: string | null;
  myParts: number;
  /** Phần của mình: số duy nhất tính vào chi tiêu, ngân sách, thống kê. */
  myShare: number;
  members: SplitMember[];
  createdAt: number;
}

/** Nhóm hay đi cùng, đã đặt tên (G-10). */
export interface SplitGroup {
  id: string;
  name: string;
  members: string[];
  createdAt: number;
}

export type GoalTemplate = 'tet' | 'emergency';

/** Số dư quỹ = tổng save − tổng expense gắn goalId. */
export interface Goal {
  id: string;
  name: string;
  target: number;
  deadline?: string;
  archived: boolean;
  template?: GoalTemplate;
  createdAt: number;
}

export interface InsightLog {
  id: string;
  ruleId: string;
  subject: string; // đối tượng của thông điệp (danh mục, tháng, ngày…) để chống lặp
  txId?: string;
  shownAt: number;
  dismissed: boolean;
}

// ---------- AI (v0.2, SPEC-v0.2 §2.3) ----------

export type AiTone = 'diu' | 'thang' | 'khia';

/** photo, voice (v0.11, D-77): gửi ảnh hoặc ghi âm, nên tắt sẵn và không tự bật theo các tính năng khác. */
export type AiFeature = 'parse' | 'categorize' | 'review' | 'ask' | 'habits' | 'photo' | 'voice';

/** Cài đặt AI: nằm trong file sao lưu (không có key). */
export interface AiSettings {
  smallModel: string;
  largeModel: string;
  smallLimit: number; // token/ngày
  largeLimit: number;
  features: Record<AiFeature, boolean>;
  /** Giọng của Nhận xét AI và Hỏi Orbit (D-78); không có = Dịu. */
  tone?: AiTone;
}

/** Bí mật chỉ nằm trên máy (key OpenAI). Không vào file sao lưu, khôi phục không xóa, "Xóa toàn bộ dữ liệu" có xóa. */
export interface Secret {
  id: string;
  value: string;
  savedAt: number;
}

/** Bộ đếm token theo ngày và loại model; id = "YYYY-MM-DD:small". */
export interface AiUsage {
  id: string;
  date: string;
  tier: 'small' | 'large';
  tokens: number;
  calls: number;
}

/** Kết quả AI đã lưu đệm (đoán danh mục theo ghi chú, nhận xét theo kỳ). */
export interface AiCacheEntry {
  key: string;
  feature: AiFeature;
  value: unknown;
  model: string;
  tokens: number;
  createdAt: number;
  /** Nội dung đã gửi lúc gọi (chỉ dữ liệu tối thiểu theo A-02), để "Vì sao?" hiện lại khi lấy từ lưu đệm. */
  user?: string;
}

export interface Settings {
  id: 'app';
  installedAt: number;
  lastBackupAt?: number;
  mutedRules: string[];
  onboardingDone: boolean;
  lastKind: TxKind;
  schemaVersion: number;
  persisted?: boolean; // kết quả navigator.storage.persist()
  diagMarker?: number; // dấu thời gian ghi thử ở trang Kiểm tra thiết bị
  name?: string; // tên hiện ở hồ sơ, chữ đầu làm avatar
  lastWalletId?: string; // ví dùng lần trước, chọn sẵn khi thêm giao dịch
  walletOpening?: Record<string, number>; // số dư đầu từng ví (B-02)
  wallets?: { id: string; name: string; archived?: boolean }[]; // danh sách ví của người dùng (D-59); không có là ba ví có sẵn
  ai?: AiSettings;
  /** Tracker đang mở (H-01); không có là Tài chính. Sức khỏe chưa lưu ở đây (src/app/tracker.ts). */
  activeTracker?: SavedTrackerId;
  /** Tháng gần nhất đã xem màn Hết vòng (YYYY-MM, D-67). */
  roundSeen?: string;
}

/** Tracker lưu được trong cài đặt và file sao lưu ('health' từ file sao lưu version 4, M-32). */
export type SavedTrackerId = 'finance' | 'habits' | 'health';
/** Sức khỏe (D-120) là bản thử: lựa chọn nằm ở localStorage cho tới khi máy chính thêm 'health' vào lược đồ và file sao lưu. */
export type TrackerId = SavedTrackerId | 'health';

/** Thói quen (H-02). perWeek = 7 là "mỗi ngày"; 1–6 là "N ngày mỗi tuần", chuỗi tính theo tuần. */
export interface Habit {
  id: string;
  name: string;
  perWeek: number;
  /** Ngày bắt đầu tính (ngày tạo), YYYY-MM-DD; trước ngày này không tính là bỏ lỡ. */
  startDate: string;
  archived: boolean;
  /** Ngày ẩn (YYYY-MM-DD): từ ngày này thói quen không còn tính vào lịch, thống kê; các ngày trước giữ nguyên. */
  archivedAt?: string;
  order: number;
  createdAt: number;
}

/** Một lần check-in: id = `${habitId}:${date}` nên mỗi thói quen mỗi ngày có tối đa một bản ghi. */
export interface HabitLog {
  id: string;
  habitId: string;
  date: string;
  createdAt: number;
}

export interface BackupData {
  transactions: Transaction[];
  categories: Category[];
  monthPlans: MonthPlan[];
  dayMarks: DayMark[];
  quickAdds: QuickAdd[];
  recurrings: Recurring[];
  debts: Debt[];
  goals: Goal[];
  insightLogs: InsightLog[];
  settings: Settings[];
  habits: Habit[];
  habitLogs: HabitLog[];
  splits: Split[];
  splitGroups: SplitGroup[];
  /** Sức khỏe (file version 4, M-32): mỗi trường là một bảng IndexedDB cùng tên (src/db/schema.ts). healthMeta không vào file. */
  healthPlans: StoredPlan[];
  workouts: Session[];
  /** 0 hoặc 1 buổi đang tập. */
  healthCurrent: Session[];
  bodyMetrics: BodyMetric[];
  exercisePrefs: MachineSetup[];
  healthBroken: RawBroken[];
}

export interface BackupFile {
  app: 'orbit';
  version: number;
  exportedAt: number;
  data: BackupData;
}
