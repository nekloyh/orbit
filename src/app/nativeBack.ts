/** Nút Quay lại trong vỏ native (bộ thử v0.17, C5). Chỉ nạp bằng import() động khi isNative(); xem backStack.ts. */
import { App } from '@capacitor/app';

export function wireNativeBack(back: () => boolean): void {
  void App.addListener('backButton', () => {
    if (!back()) void App.exitApp();
  });
}
