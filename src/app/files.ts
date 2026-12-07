/** Gửi file ra ngoài: share sheet của iOS (Lưu vào Tệp/iCloud Drive), không được thì tải file về. */
import { isNative } from './env';

export type ShareResult = 'shared' | 'downloaded' | 'cancelled';

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function canShareFiles(files: File[]): boolean {
  try {
    return typeof navigator.canShare === 'function' && navigator.canShare({ files });
  } catch {
    return false;
  }
}

/** Phải gọi trực tiếp trong sự kiện chạm (iOS yêu cầu thao tác của người dùng), file chuẩn bị sẵn từ trước. */
export async function shareOrDownload(files: File[], title: string): Promise<ShareResult> {
  // Vỏ native (C4): WebView Android không chạy navigator.share kèm file hay <a download>; ghi vào cache rồi mở bảng chia sẻ.
  if (isNative()) return import('./nativeFiles').then((m) => m.shareNative(files, title));
  const shareable = canShareFiles(files) ? files : canShareFiles(files.slice(0, 1)) ? files.slice(0, 1) : null;
  if (shareable) {
    try {
      await navigator.share({ files: shareable, title });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      console.warn('Chia sẻ file lỗi, chuyển sang tải file', e);
    }
  }
  for (const f of files) downloadFile(f);
  return 'downloaded';
}
