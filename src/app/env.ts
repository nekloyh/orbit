/** Nhận biết môi trường chạy (N-05): iPhone/iPad, đã cài vào màn hình chính hay đang ở tab Safari. */

export function isIOS(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

/**
 * Đang chạy trong vỏ native (Capacitor, bộ thử v0.17, C2). Cầu nối native tự chèn `window.Capacitor` vào WebView trước
 * khi trang chạy, nên không cần import `@capacitor/core` ở gói khởi đầu.
 */
export function isNative(): boolean {
  return (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() === true;
}

/** Trong vỏ native thì coi như đã cài (C3): bỏ màn hướng dẫn cài. */
export function isStandalone(): boolean {
  if (isNative()) return true;
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;
}

const TRIAL_KEY = 'orbit.trial';

/** Trình duyệt máy tính được phép dùng thử (iPhone thì luôn phải cài). */
export function browserTrialAllowed(): boolean {
  try {
    return localStorage.getItem(TRIAL_KEY) === '1';
  } catch {
    return false;
  }
}

export function allowBrowserTrial(): void {
  try {
    localStorage.setItem(TRIAL_KEY, '1');
  } catch {
    /* trình duyệt chặn lưu trữ: vẫn cho vào trong phiên này */
  }
}

/**
 * Màn Phép thử máy (bộ thử v0.17): luôn có trong vỏ native; trên trình duyệt bật bằng localStorage['orbit.lab'] = '1'.
 * Hai hàm này nằm ở gói khởi đầu (vài trăm byte) để Cài đặt và Kiểm tra thiết bị không kéo gói của màn đó theo.
 */
const LAB = 'orbit.lab';

export function labEnabled(): boolean {
  if (isNative()) return true;
  try {
    return localStorage.getItem(LAB) === '1';
  } catch {
    return false;
  }
}

/** Xóa mọi khóa `orbit.lab.*` (số đo, chữ đọc từ ảnh, câu nghe được, dấu lần cài). Gọi khi xóa toàn bộ dữ liệu. */
export function clearLabKeys(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(`${LAB}.`)) localStorage.removeItem(k);
  } catch {
    /* trình duyệt chặn lưu trữ */
  }
}

export const APP_VERSION: string = __APP_VERSION__;

declare global {
  const __APP_VERSION__: string;
}
