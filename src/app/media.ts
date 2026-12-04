/**
 * Nhập nhanh (D-77, D-81): thu nhỏ ảnh trước khi gửi, ghi âm một câu. Màn Ghi dùng phần ghi âm (nút Nói phải bắt đầu
 * ghi ngay trong lần chạm); phần đọc ảnh nằm trong gói tải sau.
 * Ảnh và ghi âm chỉ nằm trong bộ nhớ lúc đang dùng, không ghi vào IndexedDB.
 */
import { useEffect, useRef, useState } from 'react';

/** Cạnh dài tối đa của ảnh gửi đi: đo 04/12/2026, ảnh 1.024 điểm đọc đúng tổng tiền với 1.100–1.300 token. */
export const IMAGE_EDGE = 1_024;

/** Ảnh người dùng chọn → data URL JPEG, cạnh dài tối đa IMAGE_EDGE. Trình duyệt tự xoay theo EXIF khi vẽ. */
export async function shrinkImage(file: Blob, edge = IMAGE_EDGE): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = '#fff'; // ảnh PNG trong suốt: nền trắng thay vì đen khi đổi sang JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Ghi âm dài nhất: một câu ghi chép không cần hơn; tránh quên bấm Dừng làm tốn token. */
export const MAX_RECORD_MS = 30_000;

export type RecordError = 'unsupported' | 'denied' | 'failed';

export const RECORD_ERROR_TEXT: Record<RecordError, string> = {
  unsupported: 'Máy này chưa ghi âm được trong app. Dùng phím micro trên bàn phím để đọc vào ô câu.',
  denied: 'Orbit chưa được dùng micro. Cho phép trong phần cài đặt của máy rồi thử lại.',
  failed: 'Chưa ghi âm được, thử lại.',
};

/** Safari ghi được audio/mp4, Chrome ghi audio/webm; cả hai OpenAI đều nhận. */
function pickMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  return ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? null;
}

export interface Clip {
  blob: Blob;
  filename: string;
}

/**
 * Ghi âm một câu. `start` phải gọi ngay trong sự kiện chạm. Dừng (bấm Dừng hoặc hết 30 giây) thì gọi `onClip`.
 * Micro luôn được trả lại khi dừng, khi lỗi và khi bảng đóng, để đèn báo micro của máy tắt.
 */
export function useVoiceClip(onClip: (clip: Clip) => void, onError: (e: RecordError) => void) {
  const [elapsed, setElapsed] = useState<number | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const timer = useRef(0);
  const cb = useRef({ onClip, onError });
  cb.current = { onClip, onError };

  const release = () => {
    window.clearInterval(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    rec.current = null;
    setElapsed(null);
  };

  /** Dừng và bỏ đoạn đã ghi (nút ✕, Quay lại, đóng màn). */
  const cancel = () => {
    if (rec.current?.state === 'recording') {
      rec.current.ondataavailable = null;
      rec.current.onstop = null;
      rec.current.stop();
    }
    release();
  };

  useEffect(() => cancel, []);

  const stop = () => {
    if (rec.current?.state === 'recording') rec.current.stop();
  };

  const start = async () => {
    if (rec.current) return;
    const mime = pickMime();
    if (!mime || !navigator.mediaDevices?.getUserMedia) return cb.current.onError('unsupported');
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      release();
      return cb.current.onError(e instanceof DOMException && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'denied' : 'failed');
    }
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream.current, { mimeType: mime });
    rec.current = r;
    r.ondataavailable = (e) => e.data.size > 0 && chunks.push(e.data);
    r.onstop = () => {
      const type = r.mimeType || mime;
      release();
      const blob = new Blob(chunks, { type });
      if (blob.size === 0) return cb.current.onError('failed');
      cb.current.onClip({ blob, filename: type.includes('mp4') ? 'noi.m4a' : 'noi.webm' });
    };
    r.onerror = () => {
      release();
      cb.current.onError('failed');
    };
    // Cắt từng giây: Safari đôi khi trả tệp mp4 hỏng khi chỉ lấy một khúc lúc dừng.
    r.start(1_000);
    const t0 = Date.now();
    setElapsed(0);
    timer.current = window.setInterval(() => {
      const ms = Date.now() - t0;
      setElapsed(Math.floor(ms / 1_000));
      if (ms >= MAX_RECORD_MS) stop();
    }, 250);
  };

  return { recording: elapsed !== null, elapsed: elapsed ?? 0, start, stop, cancel };
}
