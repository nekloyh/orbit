/** Gửi file ra ngoài: share sheet của iOS (Lưu vào Tệp/iCloud Drive), không được thì tải file về. */

export type ShareResult = 'shared' | 'downloaded' | 'cancelled';
/** Đường gửi file trên máy này, để lời hướng dẫn nói đúng điều sẽ xảy ra. */
export type ShareRoute = 'share' | 'download';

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

/** Các file đưa vào bảng chia sẻ: đủ cả, hoặc chỉ file đầu; null là phải tải về (Chrome Android không chia sẻ được .json). */
function shareableOf(files: File[]): File[] | null {
  return canShareFiles(files) ? files : canShareFiles(files.slice(0, 1)) ? files.slice(0, 1) : null;
}

/** Hỏi trước bằng navigator.canShare({ files }): gửi qua bảng chia sẻ hay tải về. */
export function shareRoute(files: File[]): ShareRoute {
  return shareableOf(files) ? 'share' : 'download';
}

// Bảng chia sẻ đang mở: lần bấm thứ hai không mở thêm (trình duyệt ném InvalidStateError) và không tải file thay.
let sharing = false;

/** Phải gọi trực tiếp trong sự kiện chạm (iOS yêu cầu thao tác của người dùng), file chuẩn bị sẵn từ trước. */
export async function shareOrDownload(files: File[], title: string): Promise<ShareResult> {
  const shareable = shareableOf(files);
  if (shareable) {
    if (sharing) return 'cancelled';
    sharing = true;
    try {
      await navigator.share({ files: shareable, title });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && (e.name === 'AbortError' || e.name === 'InvalidStateError')) return 'cancelled';
      console.warn('Chia sẻ file lỗi, chuyển sang tải file', e);
    } finally {
      sharing = false;
    }
  }
  for (const f of files) downloadFile(f);
  return 'downloaded';
}
