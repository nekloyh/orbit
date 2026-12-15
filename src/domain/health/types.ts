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

export interface SetLog {
  /** Số lần, hoặc số giây với bài giữ. */
  reps: number;
  load: number | null;
  done: boolean;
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
}

export interface BodyMetric {
  id: string;
  date: string;
  kg: number;
}

/** Số chỉnh máy người dùng đã nhập cho một bài, ví dụ { ghế: '4', 'đệm đùi': '3' }. */
export interface MachineSetup {
  exercise: string;
  values: Record<string, string>;
}

export type ReasonKind = 'tăng' | 'giảm' | 'mệt' | 'đau' | 'tuần nhẹ' | 'nghỉ dài' | 'biến thể' | 'máy bận' | 'mức cũ';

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
}

/** Một bài trong kho hình có sẵn của app. File nhập trỏ tới bằng `"catalog": "<id>"`. */
export interface CatalogEntry {
  id: string;
  name: string;
  equipment: Equipment;
  regions: Region[];
  cues: string[];
  svg: string;
}
