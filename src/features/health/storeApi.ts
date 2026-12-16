/**
 * Giao diện chung của kho Sức khỏe. Hai bản cùng giao diện: kho IndexedDB (./dexieStore.ts, từ v0.17.5) và kho localStorage
 * (./store.ts, v0.17.0 – v0.17.4, nay chỉ còn làm đường lui khi chưa chép được dữ liệu sang IndexedDB). Giao diện gọi qua
 * `healthStore` của ./store.ts, không gọi thẳng hai bản này.
 */
import type { HealthData, HealthExport, MetricInput, PrefsPatch, StoredPlan } from '../../domain/health/storeCore';
import type { BodyMetric, MachineSetup, NextSession, Plan, Readiness, Session } from '../../domain/health/types';

/**
 * `unavailable`: trình duyệt chặn lưu trữ (chế độ riêng tư, quyền) hay kho không mở được; `full`: lần ghi gần nhất không vừa bộ
 * nhớ; `corrupt`: lúc mở kho có phần đọc không được và đã bị bỏ qua (bản gốc vẫn giữ); `migration`: chưa chép được dữ liệu
 * sang IndexedDB, app đang dùng tiếp kho localStorage cũ và sẽ thử lại lần mở sau (M-32).
 */
export type HealthStorageError = 'unavailable' | 'full' | 'corrupt' | 'migration' | null;

export interface HealthSnapshot {
  /** Đã đọc xong kho. Bản localStorage đọc đồng bộ nên luôn true; bản IndexedDB false tới khi chép và đọc xong. */
  ready: boolean;
  data: HealthData;
  storageError: HealthStorageError;
}

/** Lệnh ghi không thành vì bộ nhớ (không phải vì dữ liệu sai: lỗi đó là `HealthDataError`). */
export class HealthWriteError extends Error {
  readonly reason: 'full' | 'unavailable';
  constructor(reason: 'full' | 'unavailable', cause?: unknown) {
    super(reason === 'full' ? 'Bộ nhớ của trình duyệt đã đầy' : 'Trình duyệt không cho lưu', { cause });
    this.reason = reason;
  }
}

/**
 * Kho này không còn là chỗ được ghi: kho localStorage dự phòng khi dấu chép (healthMeta 'migration') đã có hay không đọc được,
 * kho IndexedDB khi dấu chưa có (dữ liệu thật còn ở localStorage). Lệnh ghi chưa ghi gì; mặt tiền `healthStore` mở lại kho
 * rồi chạy lại lệnh trên kho mới. Luật (review F1, F2): đã có dấu thì không bao giờ ghi dữ liệu Sức khỏe vào localStorage.
 */
export class HealthMovedError extends Error {
  constructor() {
    super('Kho Sức khỏe đã đổi chỗ');
  }
}

export interface HealthStore {
  /** Cho useSyncExternalStore: báo mỗi khi dữ liệu hay cờ lỗi đổi. */
  subscribe(listener: () => void): () => void;
  /** Ảnh chụp hiện tại; cùng một đối tượng cho tới lần đổi sau. */
  snapshot(): HealthSnapshot;
  /**
   * Xong khi `snapshot().ready` (không bao giờ bị từ chối: kho hỏng thì sẵn sàng với cờ lỗi). Luôn trả cùng một Promise, để
   * `use()` của React treo màn trong Suspense tới khi đọc xong. Kho đọc đồng bộ thì không có hàm này.
   */
  whenReady?(): Promise<void>;

  /** Lịch đang dùng (đúng một khi có lịch). */
  activePlan(): StoredPlan | null;
  /** Mọi lịch đã nhập, theo thứ tự nhập. */
  plans(): StoredPlan[];
  /** Lưu lịch vừa nhập (không sửa `plan`); `activate` hoặc chưa có lịch thì thành lịch đang dùng. Lịch cũ vẫn giữ. */
  savePlan(plan: Plan, opts: { activate: boolean }): Promise<StoredPlan>;
  activatePlan(id: string): Promise<void>;
  /** Xóa lịch cùng các buổi của nó. */
  deletePlan(id: string): Promise<void>;

  /** Mọi buổi của một lịch, kể cả buổi đang tập; lọc `status === 'xong'` khi đếm. */
  sessions(planId: string): Session[];
  /** Buổi đang tập dở (bất kể lịch nào), hoặc null. */
  currentSession(): Session | null;
  /**
   * Bắt đầu buổi `next` (kết quả của nextSession với cùng `readiness`, `today`). Nhật ký điền sẵn: mỗi hiệp lấy số lần của
   * hiệp đó lần trước, chưa có thì đáy khoảng lần; mức tạ theo đề bài; chưa hiệp nào xong. Đã có buổi đang tập của lịch này
   * thì trả lại buổi đó.
   */
  startSession(planId: string, next: NextSession, readiness: Readiness, today: string): Promise<Session>;
  /** Ghi lại buổi đang tập; gọi mỗi lần tích một hiệp (chỉ ghi buổi đang tập). */
  updateSession(session: Session): Promise<void>;
  /**
   * Sửa buổi đang tập bằng `fn` áp lên bản MỚI NHẤT trong kho lúc tới lượt ghi (không phải bản chụp lúc vẽ): các lệnh ghi
   * xếp hàng nối tiếp, nên hai cú chạm liền nhau không lệnh nào đè mất lệnh kia, kể cả khi kho ghi bất đồng bộ (IndexedDB).
   * Buổi `sessionId` không còn đang tập thì không ghi gì và trả null. Màn Đang tập sửa buổi qua lệnh này.
   */
  updateCurrent(sessionId: string, fn: (s: Session) => Session): Promise<Session | null>;
  /** Xong buổi: buổi vào danh sách đã xong và hết là buổi đang tập trong cùng một lần ghi. */
  finishSession(id: string, note?: string): Promise<Session>;
  discardSession(id: string): Promise<void>;
  /** Xóa một buổi đã xong (Nhật ký buổi → Xóa buổi này). Buổi đang tập thì dùng discardSession. */
  deleteSession(id: string): Promise<void>;
  /**
   * Hoàn tác deleteSession: đưa lại đúng buổi đã xóa (luật ở storeCore.restoreSession). Trả true khi buổi có trong kho sau lệnh
   * (vừa đưa lại, hay vốn còn đó); false khi không đưa lại được: lịch đã bị xóa, hay chỗ của buổi đã có một buổi khác.
   */
  restoreSession(session: Session): Promise<boolean>;
  /**
   * Sửa một buổi đã lưu (luật ở storeCore.editSession): hiệp, câu trả lời "Còn sức", ngày tập trong storeCore.editableDates.
   * Trả bản trước và bản sau khi sửa (không đổi gì thì `after` là `before`). Đang tập dở một buổi, buổi không còn, số sai hay
   * ngày ngoài khoảng: HealthDataError, không ghi gì.
   */
  editSession(session: Session): Promise<{ before: Session; after: Session }>;
  /**
   * Hoàn tác lần sửa có `editedAt` (`after.editedAt` của editSession): đưa lại `before`. Trả true khi kho là `before` sau lệnh
   * (vừa hoàn tác, hay đã hoàn tác rồi); false khi không hoàn tác được: buổi đã xóa, đã sửa lần nữa, đang tập dở một buổi.
   */
  revertEdit(before: Session, editedAt: number): Promise<boolean>;

  /** Cân nặng, mới nhất trước. */
  metrics(): BodyMetric[];
  /**
   * Ghi cân một ngày (20–300 kg), kèm vòng eo (30–250 cm) nếu có; ngày đã có số thì thay số đó, giữ id. Không đưa `waistCm` thì
   * vòng eo đã ghi của ngày đó giữ nguyên, `null` thì xóa.
   */
  addMetric(input: MetricInput): Promise<BodyMetric>;
  deleteMetric(id: string): Promise<void>;
  setups(): MachineSetup[];
  /** Nhớ số chỉnh máy của một bài ({ ghế: '5' }); ô trống bị bỏ. Giữ các lựa chọn khác của bài (như savePrefs với `values`). */
  saveSetup(exercise: string, values: Record<string, string>): Promise<void>;
  /**
   * Đổi lựa chọn riêng của một bài: số chỉnh máy, giờ nghỉ nhớ, ghi chú ghim, đơn vị và bước của bài kho (storeCore.PrefsPatch;
   * trường không có thì giữ, `null` thì xóa). Số sai: HealthDataError, không ghi gì.
   */
  savePrefs(exercise: string, patch: PrefsPatch): Promise<void>;

  /** Toàn bộ kho thành một đối tượng JSON (bản sao), kèm bản gốc các phần hỏng còn giữ (`rawBroken`). */
  exportAll(): HealthExport;
  /** Thay toàn bộ kho bằng file của exportAll. File có mục hỏng thì từ chối cả file (HealthDataError), kho giữ nguyên. */
  importAll(json: unknown): Promise<void>;
  /** Xóa sạch (Cài đặt → Xóa toàn bộ dữ liệu), kể cả các khóa localStorage cũ. */
  clearAll(): Promise<void>;
}

/** Tên lỗi của một lỗi Dexie hay DOMException, tìm cả trong `inner` và `failures` (như restoreErrorText của backup.ts). */
export function errorNames(e: unknown): Set<string> {
  const names = new Set<string>();
  const seen = new Set<unknown>();
  const collect = (x: unknown) => {
    if (typeof x !== 'object' || x === null || seen.has(x)) return;
    seen.add(x);
    const err = x as { name?: unknown; code?: unknown; inner?: unknown; failures?: unknown; cause?: unknown };
    if (typeof err.name === 'string') names.add(err.name);
    // Safari đời cũ báo đầy bằng mã 22 (Firefox 1014) mà tên khác.
    if (err.code === 22 || err.code === 1014) names.add('QuotaExceededError');
    collect(err.inner);
    collect(err.cause);
    if (Array.isArray(err.failures)) err.failures.forEach(collect);
  };
  collect(e);
  return names;
}

export function isQuota(e: unknown): boolean {
  const names = errorNames(e);
  return names.has('QuotaExceededError') || names.has('NS_ERROR_DOM_QUOTA_REACHED');
}

/** Bản sao sâu của thứ nơi gọi đưa vào: nơi gọi sửa tiếp đối tượng của nó cũng không đổi dữ liệu đang hiện. */
export const copy = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/** Kho có dữ liệu nào không (lịch, buổi, cân, số chỉnh máy, buổi đang tập). */
export const hasHealthData = (d: HealthData): boolean => d.plans.length + d.sessions.length + d.metrics.length + d.setups.length > 0 || d.current !== null;

/**
 * Xuất file Sức khỏe riêng có nghĩa không: kho đọc được (không `unavailable`) và có dữ liệu. Kho không đọc được thì bản chụp
 * rỗng, file xuất ra rỗng mà trông như bản giữ được (review rv3 N3). Phần hỏng (`corrupt`) hay bộ nhớ đầy vẫn xuất được.
 */
export const canExportHealth = (snap: HealthSnapshot): boolean => snap.ready && snap.storageError !== 'unavailable' && hasHealthData(snap.data);
