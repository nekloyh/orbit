/**
 * Gửi file trong vỏ native (bộ thử v0.17, C4): ghi từng file vào thư mục cache của app (plugin Filesystem), rồi mở bảng
 * chia sẻ của hệ thống với các đường dẫn file:// đó (plugin Share). Chỉ nạp bằng import() động khi isNative().
 */
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import type { ShareResult } from './files';

export function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Ghi một file vào thư mục cache của app, trả đường dẫn file://. */
export async function writeCacheFile(f: File): Promise<string> {
  const { uri } = await Filesystem.writeFile({ path: f.name, data: toBase64(await f.arrayBuffer()), directory: Directory.Cache });
  return uri;
}

export async function shareNative(files: File[], title: string): Promise<ShareResult> {
  const uris: string[] = [];
  for (const f of files) uris.push(await writeCacheFile(f));
  try {
    await Share.share({ title, files: uris, dialogTitle: title });
    return 'shared';
  } catch (e) {
    // Plugin Share từ chối với "Share canceled" khi người dùng đóng bảng chia sẻ.
    if (String((e as Error)?.message ?? e).toLowerCase().includes('cancel')) return 'cancelled';
    throw e;
  }
}
