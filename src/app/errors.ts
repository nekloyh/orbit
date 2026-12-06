/**
 * Lỗi không ai bắt (v0.16.3): một lời hứa bị từ chối mà không có catch, một lỗi ném ra ngoài React. Ghi console.error và báo
 * một câu chung trên thanh thông báo, gộp các lỗi lặp lại. Lỗi khi vẽ giao diện do lớp bắt lỗi ở gốc lo (src/ui/ErrorBoundary.tsx).
 */

export const APP_ERROR_TEXT = 'Có lỗi, việc vừa làm chưa xong';

/** Lỗi tải gói JavaScript (mất mạng khi gói chưa có trong bộ nhớ offline), theo cách từng trình duyệt báo. */
export function isChunkLoadError(e: unknown): boolean {
  if (!(e instanceof Error) && (typeof e !== 'object' || e === null)) return false;
  const { name, message } = e as { name?: unknown; message?: unknown };
  if (name === 'ChunkLoadError') return true;
  return (
    typeof message === 'string' &&
    /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(message)
  );
}

/** Lỗi trình duyệt báo mà không ảnh hưởng tới dữ liệu hay việc người dùng đang làm: chỉ ghi console. */
export function isNoise(e: unknown): boolean {
  const message = e instanceof Error ? e.message : typeof e === 'string' ? e : '';
  return /ResizeObserver loop/i.test(message);
}

/** Cửa gộp: mở lại sau `ms` kể từ lần báo gần nhất, để lỗi lặp lại không hiện liên tục. */
export function quietGate(ms: number): (now: number) => boolean {
  let last = Number.NEGATIVE_INFINITY;
  return (now) => {
    if (now - last < ms) return false;
    last = now;
    return true;
  };
}

type Listener = () => void;
let listener: Listener | null = null;
const gate = quietGate(10_000);

/** Thanh thông báo đăng ký nghe (UIProvider). Trả hàm hủy. */
export function onAppError(fn: Listener): () => void {
  listener = fn;
  return () => {
    if (listener === fn) listener = null;
  };
}

/** Báo một lỗi không ai bắt: luôn ghi console; thông báo chung tối đa một lần mỗi 10 giây. */
export function reportAppError(e: unknown): void {
  console.error('Orbit: lỗi không được xử lý', e);
  if (isNoise(e)) return;
  if (listener && gate(Date.now())) listener();
}

/** Gọi một lần khi app khởi động. */
export function installErrorHandlers(): void {
  window.addEventListener('unhandledrejection', (ev) => reportAppError(ev.reason));
  window.addEventListener('error', (ev) => reportAppError(ev.error ?? ev.message));
}
