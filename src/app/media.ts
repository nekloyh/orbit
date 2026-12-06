/**
 * Nhập nhanh (D-81): ghi âm một câu. Màn Ghi dùng phần này ngay trong lần chạm nút Nói (phải bắt đầu ghi trong lần chạm),
 * nên nó nằm trong gói khởi đầu; phần thu nhỏ ảnh (D-77) nằm trong gói tải sau (features/add/quickRead.ts).
 * Ảnh và ghi âm chỉ nằm trong bộ nhớ lúc đang dùng, không ghi vào IndexedDB.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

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

  // Chỉ đụng ref và setElapsed (đều cố định), nên hai hàm này cố định suốt đời hook: hiệu ứng dưới chạy một lần.
  const release = useCallback(() => {
    window.clearInterval(timer.current);
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    rec.current = null;
    setElapsed(null);
  }, []);

  /** Dừng và bỏ đoạn đã ghi (nút ✕, Quay lại, đóng màn). */
  const cancel = useCallback(() => {
    if (rec.current?.state === 'recording') {
      rec.current.ondataavailable = null;
      rec.current.onstop = null;
      rec.current.stop();
    }
    release();
  }, [release]);

  // Đóng màn đang ghi thì trả micro.
  useEffect(() => cancel, [cancel]);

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
