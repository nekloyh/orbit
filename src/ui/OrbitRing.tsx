/**
 * Vòng nhịp tiêu 84 pt (D-64): rãnh Đêm 16%, cung màu từ vạch xuất phát tới phần đã tiêu, chấm Đêm nhỏ là hôm nay,
 * chấm màu viền Trăng là tiền đã tiêu. Màu: Nắng ổn, Hoàng hôn nhanh hơn ngày, Sao Hỏa vượt.
 * Sau khi lưu một khoản, cung dài thêm và chấm trượt theo vòng (400 ms; tắt khi máy bật Giảm chuyển động).
 */
import { useEffect, useRef, useState } from 'react';
import { orbitPath, orbitPoint, type PaceState } from '../domain/orbit';

const COLOR: Record<PaceState, string> = { on: 'var(--color-vang-dam)', fast: 'var(--color-nhiet-4)', over: 'var(--color-vuot)' };

/** Giá trị đi dần tới đích trong `ms` (dịu cuối); máy bật Giảm chuyển động thì nhảy thẳng. */
function useGlide(target: number, ms = 400): number {
  const [value, setValue] = useState(target);
  const now = useRef(target);
  useEffect(() => {
    const from = now.current;
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (from === target || reduce) {
      now.current = target;
      setValue(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      now.current = from + (target - from) * (1 - (1 - k) ** 3);
      setValue(now.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

export function OrbitRing({ spent, elapsed, state, halo = 'var(--color-vang)', size = 84 }: { spent: number; elapsed: number; state: PaceState; halo?: string; size?: number }) {
  const m = Math.max(0, useGlide(spent));
  const arc = Math.min(m, 1);
  const [dx, dy] = orbitPoint(elapsed);
  // Đã đi hết một vòng thì chấm bắt đầu vòng thứ hai (phần vượt).
  const [mx, my] = orbitPoint(m >= 1 ? Math.min(m - 1, 1) : m);
  const color = COLOR[state];
  return (
    <svg width={size} height={size} viewBox="0 0 84 84" overflow="visible" aria-hidden="true" data-state={state}>
      <path d={orbitPath(1)} fill="none" stroke="var(--color-muc)" strokeOpacity={0.16} strokeWidth={1.5} />
      {arc > 0 && <path className="orbit-arc" d={orbitPath(arc)} fill="none" stroke={color} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />}
      <circle cx={dx} cy={dy} r={2.8} fill="var(--color-muc)" data-testid="orbit-today" />
      <circle className="orbit-dot" cx={mx} cy={my} r={5.5} fill={color} stroke={halo} strokeWidth={2} data-testid="orbit-spent" />
    </svg>
  );
}
