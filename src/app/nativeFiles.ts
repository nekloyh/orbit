/**
 * Gửi file trong vỏ native (bộ thử v0.17, C4): ghi file vào MỘT thư mục con của cache (SHARE_DIR), rồi mở bảng chia sẻ
 * của hệ thống với các đường dẫn file:// đó (plugin Share). Thư mục được làm rỗng trước mỗi lần ghi và khi xóa toàn bộ
 * dữ liệu (clearNativeFiles), để bản sao file sao lưu không nằm lại trong app. Chỉ nạp bằng import() động khi isNative().
 */
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { ShareResult } from './files';
import { toastOutside } from './ui';

const SHARE_DIR = 'orbit-chia-se';
const TEMP_DIR = 'orbit-tam';

export function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function emptyDir(path: string): Promise<void> {
  await Filesystem.rmdir({ path, directory: Directory.Cache, recursive: true }).catch(() => undefined);
}

async function writeIn(dir: string, f: File): Promise<string> {
  const { uri } = await Filesystem.writeFile({ path: `${dir}/${f.name}`, data: toBase64(await f.arrayBuffer()), directory: Directory.Cache, recursive: true });
  return uri;
}

/** Xóa mọi file app đã ghi vào cache (file chia sẻ, ảnh tạm). Gọi khi xóa toàn bộ dữ liệu. */
export async function clearNativeFiles(): Promise<void> {
  await Promise.all([emptyDir(SHARE_DIR), emptyDir(TEMP_DIR)]);
}

/** Ghi một file tạm vào cache, chạy `use` với đường dẫn file://, rồi xóa file đó dù `use` lỗi hay không. */
export async function withTempFile<T>(f: File, use: (uri: string) => Promise<T>): Promise<T> {
  const uri = await writeIn(TEMP_DIR, f);
  try {
    return await use(uri);
  } finally {
    await Filesystem.deleteFile({ path: `${TEMP_DIR}/${f.name}`, directory: Directory.Cache }).catch(() => undefined);
  }
}

/**
 * Không bao giờ ném lỗi (như nhánh web): ghi file lỗi hay bảng chia sẻ đang mở thì báo bằng thông báo và trả
 * 'cancelled', người gọi coi như người dùng đã đóng bảng chia sẻ.
 */
export async function shareNative(files: File[], title: string): Promise<ShareResult> {
  try {
    await emptyDir(SHARE_DIR);
    const uris: string[] = [];
    for (const f of files) uris.push(await writeIn(SHARE_DIR, f));
    await Share.share({ title, files: uris, dialogTitle: title });
    return 'shared';
  } catch (e) {
    const msg = String((e as Error)?.message ?? e);
    // Plugin Share từ chối với "Share canceled" khi người dùng đóng bảng chia sẻ.
    if (!msg.toLowerCase().includes('cancel')) {
      console.warn('Chia sẻ file lỗi', e);
      toastOutside(`Không mở được bảng chia sẻ: ${msg}`);
    }
    return 'cancelled';
  }
}
