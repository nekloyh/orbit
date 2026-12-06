/**
 * Vỏ Capacitor cho bộ thử v0.17 (SPEC-v0.14 mục 3, C1). Chỉ bản debug, không có khóa ký phát hành.
 * Dựng: `pnpm build:native` rồi `bash scripts/android-docker.sh apk` (Gradle chạy trong container, xem C8).
 */
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Tên gói thử, KHÔNG phải tên gói phát hành (M-14).
  appId: 'app.orbit.thu',
  appName: 'Orbit thử',
  webDir: 'dist-native',
  backgroundColor: '#fff0bf',
  // Bản debug mặc định ghi mọi lần gọi plugin kèm dữ liệu vào logcat (cả nội dung file sao lưu); máy thử có thể chứa dữ liệu
  // thật nên tắt. Soi lỗi bằng chrome://inspect.
  loggingBehavior: 'none',
  android: {
    // Tailwind 4 cần Chrome 111 trở lên; WebView cũ hơn thì hiện trang báo cập nhật thay vì giao diện vỡ.
    minWebViewVersion: 111,
    // Bản thử: cho phép chrome://inspect để soi lỗi.
    webContentsDebuggingEnabled: true,
  },
  server: {
    errorPath: 'webview-cu.html',
  },
};

export default config;
