/**
 * Vỏ Capacitor cho iOS (D-136). Dự án Xcode nằm ở ios/, biên dịch trên máy macOS của GitHub (.github/workflows/ios.yml)
 * vì Xcode không chạy trên Linux. Đổi file này hay nâng Capacitor thì chạy lại `pnpm ios:sync`.
 */
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Tên gói thử, cùng tên với bộ thử Android; KHÔNG phải tên gói phát hành (M-14). Đổi tên là iOS coi như app khác, kho dữ liệu trống.
  appId: 'app.orbit.thu',
  appName: 'Orbit thử',
  webDir: 'dist-native',
  backgroundColor: '#fff0bf',
  // Không ghi dữ liệu người dùng vào nhật ký hệ thống.
  loggingBehavior: 'none',
};

export default config;
