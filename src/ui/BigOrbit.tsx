/**
 * Vòng lớn của hai khoảnh khắc v0.8 (D-72), phẳng như vòng Tổng quan (D-70): rãnh Đêm 16% dày 2, cung Nắng, chấm viền kem.
 * - `RoundOrbit` (Hết vòng): elip 320 × 176 nghiêng 8° trong khung 375 × 260, cung dày 10. Khoảng hở của cung là phần còn dư;
 *   vượt thì cung và chấm màu Sao Hỏa, chấm đi tiếp sang vòng thứ hai (lấn qua điểm đầu). Cũng là vòng của Hết vòng chu kỳ tập
 *   (D-131, `tone="cycle"`).
 * - `StepOrbit` (màn chào): elip 300 × 140, bốn điểm là bốn bước. Bước đã xong là điểm Cực quang có dấu ✓, bước chưa tới là
 *   điểm kem viền mờ; chấm Nắng đứng ở bước đang làm và trượt tới bước kế tiếp khi làm xong.
 * Đường vòng (hoặc cung) được vẽ một lần trong 900 ms; máy bật Giảm chuyển động thì chỉ hiện mờ dần 150 ms (CSS `orbit-draw`).
 */
import { orbitPath, orbitPoint } from '../domain/orbit';
import { useGlide } from './HeroOrbit';

type Ellipse = { cx: number; cy: number; rx: number; ry: number; tilt: number };

const ROUND: Ellipse = { cx: 187.5, cy: 130, rx: 160, ry: 88, tilt: -8 };
const STEPS: Ellipse = { cx: 187.5, cy: 110, rx: 150, ry: 70, tilt: -8 };
const CREAM = '#fff8dc';

function Track({ e, draw }: { e: Ellipse; draw?: boolean }) {
  return (
    <path
      className={draw ? 'orbit-draw' : undefined}
      pathLength={1}
      d={orbitPath(1, e)}
      fill="none"
      stroke="var(--color-muc)"
      strokeOpacity={0.16}
      strokeWidth={2}
      data-testid="orbit-track"
    />
  );
}

/**
 * `spent` = phần tiền để tiêu đã tiêu của tháng vừa hết (có thể > 1). `tone="cycle"`: Hết vòng chu kỳ tập của Sức khỏe (D-131),
 * `spent` là phần buổi đã tập; cung và chấm Cực quang đậm (Sức khỏe không dùng vàng), đủ buổi thì vòng khép, không chấm.
 */
export function RoundOrbit({ spent, over = false, tone = 'month' }: { spent: number; over?: boolean; tone?: 'month' | 'cycle' }) {
  const arc = Math.max(0, Math.min(spent, 1));
  const [mx, my] = orbitPoint(spent >= 1 ? Math.min(spent - 1, 1) : arc, ROUND);
  const color = tone === 'cycle' ? 'var(--color-thu)' : over ? 'var(--color-vuot)' : 'var(--color-vang-dam)';
  const dot = tone === 'month' || spent < 1;
  return (
    <svg viewBox="0 0 375 260" className="block h-auto w-full overflow-visible" aria-hidden="true" data-testid="big-orbit">
      <Track e={ROUND} draw={arc === 0} />
      {arc > 0 && (
        <path className="orbit-draw" pathLength={1} d={orbitPath(arc, ROUND)} fill="none" stroke={color} strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" />
      )}
      {dot && <circle className="orbit-dot-in" cx={mx} cy={my} r={13} fill={color} stroke={CREAM} strokeWidth={3.5} data-testid="big-orbit-dot" />}
    </svg>
  );
}

/** `step`: bước đang làm, 1–4; `done[i]`: bước i + 1 đã xong. */
export function StepOrbit({ step, done }: { step: number; done: readonly boolean[] }) {
  const t = useGlide((step - 1) / 4, 500);
  const [mx, my] = orbitPoint(t, STEPS);
  return (
    <svg viewBox="0 0 375 220" className="block h-auto w-full overflow-visible" aria-hidden="true" data-testid="big-orbit" data-step={step}>
      <Track e={STEPS} draw />
      {t > 0.001 && <path d={orbitPath(t, STEPS)} fill="none" stroke="var(--color-vang-dam)" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />}
      {[0, 1, 2, 3].map((i) => {
        const [x, y] = orbitPoint(i / 4, STEPS);
        if (i === step - 1) return null;
        return done[i] ? (
          <g key={i} data-node="done">
            <circle cx={x} cy={y} r={10} fill="var(--color-thu)" stroke={CREAM} strokeWidth={3} />
            <path d={`M${(x - 4).toFixed(1)} ${(y + 0.3).toFixed(1)}l2.9 2.9 5.1-5.8`} fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        ) : (
          <circle key={i} cx={x} cy={y} r={7} fill={CREAM} stroke="var(--color-muc)" strokeOpacity={0.35} strokeWidth={1.5} data-node="todo" />
        );
      })}
      <circle className="orbit-dot-in" cx={mx} cy={my} r={13} fill="var(--color-vang-dam)" stroke={CREAM} strokeWidth={3.5} data-testid="big-orbit-dot" />
    </svg>
  );
}
