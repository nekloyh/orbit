/**
 * Tracker Sức khỏe (D-120): hợp đồng dữ liệu chung cho bộ đọc file, bộ luật, kho hình và giao diện.
 * Thuần, không đụng React, Dexie hay DOM.
 *
 * Ba nguyên tắc:
 * 1. Lịch đã nhập (`Plan`) không bao giờ bị sửa. Số của buổi sau là hàm thuần của (lịch, nhật ký, câu trả lời sẵn sàng).
 * 2. Tiến độ tính theo số buổi đã tập, không theo lịch ngày: buổi thứ k (đếm từ 0) dùng `days[k % days.length]`,
 *    thuộc tuần `floor(k / schedule.daysPerWeek) + 1`. Chu kỳ có `weeks × schedule.daysPerWeek` buổi.
 * 3. Mọi thứ đọc từ file đều được dựng lại từ danh sách trường cho phép; không giữ nguyên đối tượng gốc.
 */

export const WORKOUT_FORMAT = 'orbit.workout';
export const WORKOUT_VERSION = 1;

/** Chín vùng cơ thể cố định, dùng cho câu hỏi "Đau chỗ nào" và để chọn bài thay thế. */
export const REGIONS = ['cổ', 'vai', 'khuỷu', 'cổ tay', 'lưng trên', 'lưng dưới', 'hông', 'gối', 'cổ chân'] as const;
export type Region = (typeof REGIONS)[number];

export const EQUIPMENTS = ['máy', 'cáp', 'tạ đơn', 'tạ đòn', 'thân người'] as const;
export type Equipment = (typeof EQUIPMENTS)[number];

/** `nấc`: số in trên chồng tạ của máy. `thân`: tập bằng thân người, không có mức tạ. */
export const LOAD_UNITS = ['kg', 'nấc', 'thân'] as const;
export type LoadUnit = (typeof LOAD_UNITS)[number];

/** Trần của file nhập. Vượt là từ chối (hình vượt trần thì chỉ bỏ hình đó, có cảnh báo). */
export const LIMITS = {
  textBytes: 1_500_000,
  svgBytes: 8_000,
  exercises: 60,
  days: 7,
  itemsPerDay: 12,
  sets: 10,
  weeks: 12,
  nameChars: 60,
  cueChars: 80,
  cues: 4,
  setup: 4,
  alternatives: 4,
  notesChars: 500,
} as const;

/** Mặc định của năm luật tự chỉnh. File không đặt được các số này. */
export const RULES = {
  /** Số buổi liền nhau phải đạt đỉnh khoảng lần thì mới tăng một bước. */
  confirmSessions: 1,
  /** Số buổi liền nhau hụt đáy khoảng lần thì giảm một bước. */
  dropAfterMisses: 2,
  /** Tuần nhẹ: số hiệp nhân với hệ số này, làm tròn, tối thiểu 1. */
  deloadSetFactor: 0.6,
  /** Hơi mệt: mỗi bài bớt bấy nhiêu hiệp, tối thiểu 1. */
  tiredSetCut: 1,
  /** Nghỉ quá bấy nhiêu ngày thì buổi quay lại giảm tạ. */
  longBreakDays: 14,
  /** Buổi quay lại: mức nhân với hệ số này, làm tròn tới bước gần nhất. */
  longBreakLoadFactor: 0.9,
  /** Mức sau khi làm tròn thấp hơn mức cũ nhân hệ số này (bước máy quá thô) thì giữ mức, tập nhẹ tay. */
  longBreakMinFactor: 0.85,
  /** Bước lớn: bước tăng chia cho mức hiện tại lớn hơn tỉ lệ này (5 kg trên 40 kg là 12,5%). */
  bigStepRatio: 0.12,
  /** Bước lớn chỉ tăng khi bấy nhiêu lần tập liền nhau đều đạt đỉnh khoảng lần. */
  bigStepConfirm: 2,
  /** Lần đầu ở mức mới ngay sau một bước tăng lớn: hụt đáy không quá bấy nhiêu lần thì chưa tính là hụt. */
  bigStepGrace: 2,
  /**
   * Mang mức từ lịch cũ khi không có dòng cùng khoảng lần: chỉ lấy khoảng gần nhất nếu hai khoảng cách nhau không quá bấy nhiêu
   * lần (chồng lên nhau là 0). Xa hơn thì để trống, app hỏi mức: mức của 6–8 lần đem sang 12–15 lần là quá nặng.
   */
  carryRepsGap: 2,
  /** Cùng một vùng bị báo đau ở bấy nhiêu buổi đã xong liền nhau thì khuyên đi khám. */
  painAlertSessions: 2,
  /** Gợi ý khởi động: mức làm việc nhân hệ số này, làm tròn tới bước của máy. */
  warmupFactor: 0.5,
  /** Gợi ý khởi động: số lần của hiệp khởi động. */
  warmupReps: 10,
} as const;

/** Hình của một bài: lấy từ kho của app, SVG đã qua bộ đọc tập con chặt, hoặc "giữ hình của lịch trước". */
export type ExerciseImage = { kind: 'catalog'; id: string } | { kind: 'svg'; svg: string } | { kind: 'same' };

export interface Exercise {
  /** Viết thường, không dấu, nối bằng gạch: `keo-xo-may`. */
  id: string;
  name: string;
  equipment: Equipment;
  unit: LoadUnit;
  /** Một bước tăng của máy này theo `unit` (thường 5 kg hoặc 1 nấc). 0 khi `unit` là `thân`. */
  step: number;
  /** Tên các chỗ chỉnh của máy (ghế, đệm đùi). Số do người dùng nhập, lưu ở `MachineSetup`. */
  setup: string[];
  regions: Region[];
  /** Hai đến ba ý hướng dẫn ngắn. */
  cues: string[];
  /** Id các bài thay thế có trong cùng lịch, dùng khi máy bận hoặc đau. */
  alternatives: string[];
  /** Id biến thể khó hơn (chỉ có nghĩa với bài `thân`). */
  next?: string;
  image?: ExerciseImage;
}

export interface PlanItem {
  exercise: string;
  sets: number;
  /** Khoảng lần [đáy, đỉnh]; một số thì đáy = đỉnh. Có đúng một trong `reps` và `sec`. */
  reps?: [number, number];
  /** Bài giữ tư thế: số giây mỗi hiệp. */
  sec?: number;
  /** Mức khởi đầu theo `unit` của bài; null khi tập bằng thân người hoặc chưa biết. */
  load: number | null;
  restSec: number;
}

export interface PlanDay {
  id: string;
  name: string;
  items: PlanItem[];
}

export interface Plan {
  format: typeof WORKOUT_FORMAT;
  version: typeof WORKOUT_VERSION;
  title: string;
  weeks: number;
  /** YYYY-MM-DD. Chỉ để hiện; tiến độ tính theo số buổi. */
  startDate: string;
  /** `weekdays`: 1 = thứ Hai … 7 = Chủ nhật, gợi ý cho màn Lịch. */
  schedule: { daysPerWeek: number; weekdays: number[] };
  exercises: Exercise[];
  days: PlanDay[];
  /** Các tuần nhẹ (đếm từ 1). Rỗng là không có. */
  deloadWeeks: number[];
  notes?: string;
}

/** Một chỗ cần sửa hoặc cần biết trong file nhập. `where` nói bằng tên buổi, tên bài: `Buổi B, bài 3 "Plank"`. */
export interface Issue {
  code: string;
  where: string;
  message: string;
}

export type ParseResult =
  | { ok: true; plan: Plan; warnings: Issue[] }
  | { ok: false; errors: Issue[]; warnings: Issue[]; /** Chữ dán vào bị cắt giữa chừng: cần dán nối phần sau. */ truncated: boolean };

export type Readiness = { kind: 'khỏe' } | { kind: 'mệt' } | { kind: 'đau'; regions: Region[] };

/*
 * Trường dành sẵn (M-32): có trong kiểu, bộ đọc (storeCore) và file sao lưu, nhưng chưa màn nào ghi. Bộ đọc dựng lại mục từ danh
 * sách trường cho phép và bỏ im lặng trường lạ, nên trường của bản sau phải có tên ở đây trước, thì dữ liệu bản sau ghi mới
 * không mất khi mở bằng bản này. Không có là không có: không ghi giá trị mặc định.
 */

/** Loại hiệp (dành sẵn). Không có là hiệp thường. */
export const SET_KINDS = ['thường', 'khởi động', 'drop', 'kiệt'] as const;
export type SetKind = (typeof SET_KINDS)[number];

/** Loại buổi (dành sẵn): theo lịch, hay tập tự do ngoài lịch. Không có là theo lịch. */
export const SESSION_KINDS = ['lịch', 'tự do'] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];

export interface SetLog {
  /** Số lần, hoặc số giây với bài giữ. */
  reps: number;
  load: number | null;
  done: boolean;
  /**
   * Người dùng đã tự sửa số của hiệp này (bảng chỉnh số, −/+). Hiệp chưa tích và chưa sửa là số gợi ý (điền sẵn từ lần trước),
   * hiện màu xám; đã tích hoặc đã sửa là số đã ghi, màu đen. Chỉ để hiện, luật không đọc. Dữ liệu cũ không có trường này thì
   * đọc như trước: hiệp đã tích đen, hiệp chưa tích xám.
   */
  entered?: boolean;
  /** Dành sẵn: hiệp khởi động, drop set, hiệp tới kiệt sức. */
  kind?: SetKind;
  /** Dành sẵn: hiệp làm thêm ngoài số hiệp của đề bài (luật sẽ bỏ qua hiệp này). */
  extra?: boolean;
}

/** Trả lời "Còn sức mấy lần?" sau hiệp cuối: 0 = hết sức, 1 = còn 1–2 lần, 2 = còn từ 3 lần. */
export type Effort = 0 | 1 | 2;

export interface ExerciseLog {
  /** Bài đã tập thật (sau khi đổi bài thay thế nếu có). */
  exercise: string;
  /** Bài theo lịch. */
  planned: string;
  /**
   * Chỉ số dòng lịch trong `items` của buổi (lấy từ `Target.row` lúc bắt đầu buổi). "Làm sau" đổi thứ tự nhật ký, nên luật ghép
   * nhật ký với dòng lịch bằng số này; dữ liệu cũ không có thì ghép theo vị trí (nhật ký thứ j của bài X ứng với dòng thứ j có X).
   */
  row?: number;
  sets: SetLog[];
  effort?: Effort;
  /** Bỏ cả bài, kèm lý do. */
  skipped?: 'đau' | 'máy bận' | 'khác';
  /** Dành sẵn: bài thêm vào buổi, ngoài lịch. */
  extra?: boolean;
  /** Dành sẵn: nhãn nhóm các bài tập xen nhau (siêu hiệp); cùng nhãn là cùng nhóm. */
  group?: string;
  /** Dành sẵn: ghi chú riêng của bài trong buổi. */
  note?: string;
}

export interface Session {
  id: string;
  planId: string;
  /** Thứ tự buổi trong chu kỳ, đếm từ 0. */
  index: number;
  /** YYYY-MM-DD của ngày tập. */
  date: string;
  readiness: Readiness;
  exercises: ExerciseLog[];
  status: 'đang tập' | 'xong';
  startedAt: number;
  finishedAt?: number;
  note?: string;
  /** Dành sẵn. */
  kind?: SessionKind;
  /** Dành sẵn: lần sửa gần nhất sau khi buổi đã xong (ms). */
  editedAt?: number;
}

export interface BodyMetric {
  id: string;
  date: string;
  kg: number;
  /** Vòng eo (cm), đo cùng ngày cân (v0.17.7). */
  waistCm?: number;
}

/**
 * Số chỉnh máy người dùng đã nhập cho một bài, ví dụ { ghế: '4', 'đệm đùi': '3' } (một dòng của bảng exercisePrefs).
 * Các trường dành sẵn là lựa chọn riêng của người tập cho bài đó, đè lên số của lịch.
 */
export interface MachineSetup {
  exercise: string;
  values: Record<string, string>;
  /** Dành sẵn: đơn vị mức tạ của máy ở phòng tập này. */
  unit?: LoadUnit;
  /** Dành sẵn: một bước tăng của máy ở phòng tập này. */
  step?: number;
  /** Dành sẵn: số giây nghỉ giữa hai hiệp. */
  restSec?: number;
  /** Dành sẵn: ghi chú về máy (chỗ đặt, cách chỉnh). */
  note?: string;
}

// ───────────────────────── Dữ liệu đã lưu ─────────────────────────

/** Một lịch đã nhập (một dòng của bảng healthPlans). */
export interface StoredPlan {
  id: string;
  plan: Plan;
  /** Lúc nhập (ms). */
  importedAt: number;
  active: boolean;
}

/** Toàn bộ dữ liệu của tracker Sức khỏe. */
export interface HealthData {
  plans: StoredPlan[];
  /** Buổi đã xong (status 'xong'), mọi lịch. Bảng workouts. */
  sessions: Session[];
  /** Buổi đang tập dở, nếu có (status 'đang tập'). Bảng healthCurrent (0 hoặc 1 dòng). */
  current: Session | null;
  /** Bảng bodyMetrics. */
  metrics: BodyMetric[];
  /** Bảng exercisePrefs. */
  setups: MachineSetup[];
}

/** Chuỗi gốc của một phần dữ liệu đọc không được hay đọc không trọn (một dòng của bảng healthBroken), để còn cứu bằng tay. */
export interface RawBroken {
  key: string;
  raw: string;
}

/**
 * Dòng của bảng healthMeta: chỉ có trên máy, không vào file sao lưu.
 * - `migration`: dấu của lần chuyển dữ liệu từ localStorage sang IndexedDB (M-32). `none`: không có dữ liệu cũ; `done`: đã chép;
 *   `skipped`: bảng đã có dữ liệu nên không chép.
 *   Xóa toàn bộ dữ liệu giữ dấu này (chưa có thì ghi `none`), để dữ liệu cũ ở localStorage không quay lại.
 * - `rev`: ai ghi lần gần nhất (`by`: mã của cửa sổ, `migration`, `backup` khi khôi phục, `wipe` khi xóa sạch), `at` để hai lần
 *   ghi của cùng một bên vẫn khác nhau. Kho của một cửa sổ thấy `rev` khác lần mình đọc hay ghi thì đọc lại. Không bao giờ xóa
 *   dòng này: xóa sạch ghi một `rev` mới.
 */
export type HealthMeta =
  | {
      key: 'migration';
      state: 'none' | 'done' | 'skipped';
      at: number;
      appVersion?: string;
      counts?: Record<string, number>;
      /** Số chuỗi gốc đã cất vào healthBroken lúc chép (mục hỏng, trùng mã, bị bộ đọc sửa, bản `.hong`). */
      broken?: number;
      /**
       * Giờ xuất của file sao lưu đầu tiên mà CHÍNH MÁY NÀY xuất sau lúc chép (`done`), tức file có dữ liệu đã chép (D-134). Khôi
       * phục file không đặt trường này: file của máy khác không mang dữ liệu cũ của máy này.
       */
      backedUpAt?: number;
      /** Giờ đã xóa các khóa `orbit.health.*` cũ (cleanupLegacyHealth, D-134). */
      cleanedAt?: number;
    }
  | { key: 'rev'; by: string; at?: number };

/** `bước lớn`: giữ mức vì bước tăng của máy lớn so với mức (chờ đủ đỉnh thêm buổi, hoặc buổi đầu sau khi tăng được hụt ít). */
export type ReasonKind = 'tăng' | 'giảm' | 'mệt' | 'đau' | 'tuần nhẹ' | 'nghỉ dài' | 'biến thể' | 'máy bận' | 'mức cũ' | 'bước lớn';

/** Lý do của một thay đổi so với lịch hoặc so với buổi trước, viết sẵn để hiện: "Tăng 5 kg: buổi trước đủ 3 × 12". */
export interface Reason {
  kind: ReasonKind;
  text: string;
}

/** Đề bài của một bài trong buổi sắp tập, đã qua năm luật. */
export interface Target {
  /** Bài sẽ tập (có thể là bài thay thế). */
  exercise: string;
  planned: string;
  /** Chỉ số dòng lịch trong `NextSession.day.items`; nhật ký tạo từ đề bài ghi lại vào `ExerciseLog.row`. */
  row?: number;
  sets: number;
  reps?: [number, number];
  sec?: number;
  load: number | null;
  unit: LoadUnit;
  restSec: number;
  /** Số của lần tập gần nhất của đúng bài này ở cùng khoảng lần, theo từng hiệp; rỗng nếu chưa tập. */
  previous: SetLog[];
  reasons: Reason[];
}

export interface NextSession {
  /** Chu kỳ đã đủ buổi: không còn buổi nào. */
  finished: boolean;
  index: number;
  /** Tổng số buổi của chu kỳ. */
  total: number;
  week: number;
  deload: boolean;
  day: PlanDay;
  targets: Target[];
  /** Bài bị bỏ khỏi buổi (đau mà không có bài thay thế hợp). */
  dropped: { planned: string; /** Chỉ số dòng lịch trong `day.items`. */ row: number; reason: Reason }[];
  /** Một vùng bị báo đau ở `RULES.painAlertSessions` buổi đã xong liền nhau trở lên: nên khuyên đi khám. Không có thì không có trường này. */
  painAlert?: PainAlert;
}

/** Đau lặp lại: vùng, số buổi đã xong liền nhau gần nhất có báo đau vùng đó, và ngày các buổi ấy (cũ trước). */
export interface PainAlert {
  region: Region;
  sessions: number;
  dates: string[];
}

/**
 * Nhóm cơ chính của một bài, theo thứ tự hiện (bảng Đổi bài xếp các nhóm theo thứ tự này). Chỉ có trong mã: bài trong kho có
 * sẵn nhóm, không lưu vào kho hay file sao lưu, file lịch cũng không có trường này.
 */
export const MUSCLES = ['ngực', 'lưng', 'vai', 'tay trước', 'tay sau', 'đùi trước', 'đùi sau', 'mông', 'bắp chân', 'bụng'] as const;
export type Muscle = (typeof MUSCLES)[number];

/** Một bài trong kho hình có sẵn của app. File nhập trỏ tới bằng `"catalog": "<id>"`. */
export interface CatalogEntry {
  id: string;
  name: string;
  equipment: Equipment;
  regions: Region[];
  /** Nhóm cơ chính (một nhóm, không chia phần cho nhóm phụ). */
  group: Muscle;
  cues: string[];
  svg: string;
}
