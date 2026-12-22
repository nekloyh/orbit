/** Nhận biết môi trường chạy (N-05): iPhone/iPad, đã cài vào màn hình chính hay đang ở tab Safari. */

export function isIOS(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

/**
 * Đang chạy trong vỏ Capacitor (D-136). Vỏ tự chèn `window.Capacitor` trước khi trang chạy, nên không nhập `@capacitor/core`
 * vào gói khởi đầu.
 */
export function isNative(): boolean {
  return (window as Window & { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() === true;
}

/** App đã cài: vỏ native, hoặc PWA mở từ màn hình chính. */
export function isStandalone(): boolean {
  if (isNative()) return true;
  return (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;
}

/**
 * Địa chỉ mở app, ghi vào lời nhắc trong Lịch. capacitor://localhost không mở được từ app khác, nên vỏ native dùng scheme khai
 * trong ios/App/App/Info.plist.
 */
export function appUrl(): string {
  return isNative() ? 'app.orbit.thu://' : new URL(import.meta.env.BASE_URL, location.origin).href;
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

export const APP_VERSION: string = __APP_VERSION__;

declare global {
  const __APP_VERSION__: string;
}
