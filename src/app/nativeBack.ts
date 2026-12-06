/** Nút Quay lại trong vỏ native (bộ thử v0.17, C5). Chỉ nạp bằng import() động khi isNative(); xem backStack.ts. */
import { App } from '@capacitor/app';

export async function wireNativeBack(back: () => boolean): Promise<void> {
  await App.addListener('backButton', () => {
    if (!back()) void App.exitApp();
  });
  // capacitor.config.ts tắt sẵn bộ xử lý nút Quay lại của plugin cho tới lúc này (Quay lại trong lúc app đang mở là thoát).
  await App.toggleBackButtonHandler({ enabled: true });
}
