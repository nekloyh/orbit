/**
 * Đồng hồ nghỉ giữa hiệp. Lưu GIỜ KẾT THÚC (mốc thời gian), không lưu số giây còn lại: màn tắt, tab ngủ hay vẽ lại cũng không làm
 * đồng hồ lệch; quay lại màn thì kiểm ngay. Hết giờ: bíp ngắn (WebAudio, tạo ngay trong cú chạm ✓ để qua luật tự phát của
 * trình duyệt), rung 200 ms, hiện "Hết giờ nghỉ" 3 giây. Mọi bước âm thanh nằm trong try/catch.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

type AudioCtor = typeof AudioContext;

function makeAudio(): AudioContext | null {
  try {
    const w = window as unknown as { AudioContext?: AudioCtor; webkitAudioContext?: AudioCtor };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    return Ctor ? new Ctor() : null;
  } catch {
    return null;
  }
}

/** Hai tiếng bíp 880 Hz, mỗi tiếng 0,18 giây. */
function beep(ctx: AudioContext): void {
  try {
    void ctx.resume();
    const t0 = ctx.currentTime;
    for (const off of [0, 0.25]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 880;
      gain.gain.setValueAtTime(0.0001, t0 + off);
      gain.gain.exponentialRampToValueAtTime(0.25, t0 + off + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + off + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0 + off);
      osc.stop(t0 + off + 0.2);
    }
  } catch {
    /* không phát được thì thôi: còn rung và chữ */
  }
}

export interface RestTimer {
  /** Số giây còn lại (làm tròn lên), null khi không đếm. */
  remaining: number | null;
  /** Vừa hết giờ: hiện "Hết giờ nghỉ" 3 giây. */
  over: boolean;
  /** Bắt đầu đếm `sec` giây. Gọi trong cú chạm ✓ để mở khóa âm thanh. */
  begin: (sec: number) => void;
  add: (sec: number) => void;
  skip: () => void;
}

export function useRestTimer(): RestTimer {
  const [endAt, setEndAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [over, setOver] = useState(false);
  const audio = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (endAt === null) return;
    const check = () => {
      const t = Date.now();
      setNow(t);
      if (t < endAt) return;
      setEndAt(null);
      setOver(true);
      if (audio.current) beep(audio.current);
      try {
        navigator.vibrate?.(200);
      } catch {
        /* máy không rung được */
      }
    };
    const id = window.setInterval(check, 250);
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [endAt]);

  useEffect(() => {
    if (!over) return;
    const id = window.setTimeout(() => setOver(false), 3000);
    return () => window.clearTimeout(id);
  }, [over]);

  useEffect(
    () => () => {
      void audio.current?.close().catch(() => undefined);
    },
    [],
  );

  const begin = useCallback((sec: number) => {
    if (!audio.current) audio.current = makeAudio();
    try {
      void audio.current?.resume();
    } catch {
      /* bỏ qua */
    }
    const t = Date.now();
    setNow(t);
    setOver(false);
    setEndAt(t + Math.max(1, sec) * 1000);
  }, []);
  const add = useCallback((sec: number) => setEndAt((e) => (e === null ? e : e + sec * 1000)), []);
  const skip = useCallback(() => {
    setEndAt(null);
    setOver(false);
  }, []);

  return { remaining: endAt === null ? null : Math.max(0, Math.ceil((endAt - now) / 1000)), over, begin, add, skip };
}
