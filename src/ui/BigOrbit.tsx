/**
 * Vòng lớn (bản final v0.7 mục 2, D-67): chỉ ở hai khoảnh khắc — Hết vòng (tháng vừa hết khép vòng) và lần mở đầu tiên
 * (vòng trống, chấm ở vạch xuất phát). Elip 320 × 156 nghiêng 8°, rãnh Đêm 16%, cung Nắng dày 6, chấm Nắng viền Trăng.
 * Vòng được vẽ một lần trong 900 ms; máy bật Giảm chuyển động thì chỉ hiện mờ dần 150 ms (CSS `orbit-draw`).
 */
import { orbitPath, orbitPoint } from '../domain/orbit';

const BIG = { cx: 187.5, cy: 120, rx: 160, ry: 78, tilt: -8 } as const;

/** `spent` = phần tiền để tiêu đã tiêu; 0 là vòng trống (lần mở đầu): khi đó chính đường vòng được vẽ ra. */
export function BigOrbit({ spent, over = false, className = '' }: { spent: number; over?: boolean; className?: string }) {
  const arc = Math.max(0, Math.min(spent, 1));
  const [sx, sy] = orbitPoint(0, BIG);
  // Vượt thì chấm đi tiếp sang vòng thứ hai như vòng nhịp tiêu (D-64).
  const [mx, my] = orbitPoint(spent >= 1 ? Math.min(spent - 1, 1) : arc, BIG);
  const color = over ? 'var(--color-vuot)' : 'var(--color-vang-dam)';
  return (
    <svg viewBox="0 0 375 240" className={`block h-auto w-full overflow-visible ${className}`} aria-hidden="true" data-testid="big-orbit">
      <path className={arc > 0 ? undefined : 'orbit-draw'} pathLength={1} d={orbitPath(1, BIG)} fill="none" stroke="var(--color-muc)" strokeOpacity={arc > 0 ? 0.16 : 0.5} strokeWidth={1.5} />
      {arc > 0 && <path className="orbit-draw" pathLength={1} d={orbitPath(arc, BIG)} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />}
      <circle cx={sx} cy={sy} r={4} fill="var(--color-muc)" />
      <circle className="orbit-dot-in" cx={mx} cy={my} r={10} fill={color} stroke="var(--color-vang)" strokeWidth={3} data-testid="big-orbit-dot" />
    </svg>
  );
}
