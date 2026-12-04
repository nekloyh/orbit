/**
 * Vòng lớn phẳng v0.8 (D-70): một tháng là một vòng, tiền đã tiêu là cung và chấm đi trên vòng.
 * Elip 328 × 132 nghiêng 8° trong khung 375 × 176; rãnh Đêm 16% dày 2, cung dày 9, chấm 12 viền kem.
 * Màu cung: Nắng ổn, Hoàng hôn tiêu nhanh hơn ngày, Sao Hỏa đã vượt (vượt thì chấm đi tiếp sang vòng thứ hai).
 * Vẽ phẳng, không bóng: độ nổi chỉ dành cho thứ bấm được (SPEC-v0.8 mục 1).
 * Điểm hạ cánh (D-76): chấm rỗng ở chỗ dự báo cuối tháng, nối với chấm hiện tại bằng cung chấm; cung chấm khép kín vòng là
 * tiền hết trước khi hết tháng. Tháng đã vượt thì không vẽ.
 * Sau khi lưu một khoản, cung dài thêm và chấm trượt theo vòng (400 ms; tắt khi máy bật Giảm chuyển động). Số không đếm chạy.
 */
import { useEffect, useRef, useState } from 'react';
import { orbitArc, orbitPath, orbitPoint, type PaceState } from '../domain/orbit';

export const HERO_RING = { cx: 187.5, cy: 88, rx: 164, ry: 66, tilt: -8 } as const;

const COLOR: Record<PaceState, string> = { on: 'var(--color-vang-dam)', fast: 'var(--color-nhiet-4)', over: 'var(--color-vuot)' };

/** Giá trị đi dần tới đích trong `ms` (dịu cuối); máy bật Giảm chuyển động thì nhảy thẳng. */
export function useGlide(target: number, ms = 400): number {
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

/**
 * `spent` = phần tiền để tiêu đã tiêu (có thể > 1); null khi tháng chưa có kế hoạch: chỉ còn đường vòng.
 * `landing` = phần tiền để tiêu dự báo đã tiêu tới cuối tháng (có thể > 1); null khi chưa dự báo được.
 */
export function HeroOrbit({ spent, state = 'on', landing = null }: { spent: number | null; state?: PaceState; landing?: number | null }) {
  const m = Math.max(0, useGlide(spent ?? 0));
  const to = Math.min(1, useGlide(landing ?? 0));
  const ghost = spent !== null && landing !== null && m < 1 && to > m + 0.01;
  const [lx, ly] = orbitPoint(to, HERO_RING);
  const arc = Math.min(m, 1);
  const [mx, my] = orbitPoint(m >= 1 ? Math.min(m - 1, 1) : m, HERO_RING);
  const color = COLOR[state];
  const { cx, cy, rx, ry, tilt } = HERO_RING;
  return (
    <svg viewBox="0 0 375 176" className="block h-auto w-full overflow-visible" aria-hidden="true" data-state={spent === null ? undefined : state} data-testid="hero-orbit">
      <ellipse cx={cx} cy={cy} rx={rx} ry={ry} transform={`rotate(${tilt} ${cx} ${cy})`} fill="none" stroke="var(--color-muc)" strokeOpacity={0.16} strokeWidth={2} />
      {spent !== null && arc > 0 && <path d={orbitPath(arc, HERO_RING)} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />}
      {ghost && <path d={orbitArc(m, to, HERO_RING)} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeDasharray="1 8" data-testid="hero-orbit-ghost" />}
      {ghost && <circle cx={lx} cy={ly} r={7.5} fill="#fff8dc" stroke={color} strokeWidth={3} data-testid="hero-orbit-landing" />}
      {spent !== null && <circle cx={mx} cy={my} r={12} fill={color} stroke="#fff8dc" strokeWidth={3.5} data-testid="hero-orbit-dot" />}
    </svg>
  );
}
