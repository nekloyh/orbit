/**
 * Vòng lớn trong khối đầu của Thói quen và Sức khỏe (chặng 3 "Vòng", D-131): cùng hình với vòng Tổng quan (HERO_RING, elip
 * 328 × 132 nghiêng 8° trong khung 375 × 176; rãnh Đêm 16% dày 2, cung dày 9, chấm 12 viền kem), cùng cách trượt (useGlide,
 * 400 ms, dịu cuối). Vẽ phẳng: không bóng, không chuyển sắc trên vòng. Máy bật Giảm chuyển động thì hiện ngay hình cuối.
 * - `DayOrbit`: một ngày của Thói quen (src/domain/habitRing.ts). Cung và chấm Hoàng hôn đậm; thói quen xong là điểm Cực quang đậm
 *   có dấu tích. Đủ hết: chấm trượt tới chỗ khép vòng, rồi màu xanh chạy quanh vòng đè lên màu cam trong 200 ms (mỗi điểm ảnh
 *   hoặc cam hoặc xanh, không pha), chấm thu nhỏ trong 100 ms đầu của lượt xanh.
 * - `CycleOrbit`: một chu kỳ tập của Sức khỏe, một cung Cực quang đậm và một chấm ở buổi kế tiếp; đủ buổi thì khép, không chấm.
 * - `EmptyOrbit`: vòng chưa có chấm của màn trống, vẽ một lần trong 900 ms (Giảm chuyển động: chỉ mờ dần, CSS `orbit-draw`).
 * Tải sau cùng Thói quen, Sức khỏe: không nằm trong gói chính.
 */
import { type ReactNode, useState } from 'react';
import { dayRing, evenT, litDuring, sameSpans, type Span } from '../domain/habitRing';
import { orbitArc, orbitPath, orbitPoint } from '../domain/orbit';
import { Button } from './controls';
import { HERO_RING, useGlide } from './HeroOrbit';

const E = HERO_RING;
const CREAM = '#fff8dc';
const ORANGE = 'var(--color-hoang-hon-dam)';
const GREEN = 'var(--color-thu)';
const NEAR = 1e-6;

function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function Frame({ children, ...rest }: { children: ReactNode } & Record<`data-${string}`, string | number | undefined>) {
  return (
    <svg viewBox="0 0 375 176" className="block h-auto w-full overflow-visible" aria-hidden="true" {...rest}>
      <ellipse cx={E.cx} cy={E.cy} rx={E.rx} ry={E.ry} transform={`rotate(${E.tilt} ${E.cx} ${E.cy})`} fill="none" stroke="var(--color-muc)" strokeOpacity={0.16} strokeWidth={2} />
      {children}
    </svg>
  );
}

/** Đường của một đoạn; `even`: t theo độ dài cung (vòng ngày có điểm). Trọn vòng thì khép kín. */
function spanPath([a, b]: Span, even: boolean): string {
  const map = (t: number) => (even ? evenT(t, E) : t);
  return a <= NEAR && b >= 1 - NEAR ? orbitPath(1, E) : orbitArc(map(a), map(b), E);
}

function Arc({ span, even, color, testId }: { span: Span; even: boolean; color: string; testId?: string }) {
  return <path d={spanPath(span, even)} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" data-testid={testId} />;
}

function Dot({ t, even, color, scale = 1, testId }: { t: number; even: boolean; color: string; scale?: number; testId: string }) {
  const [x, y] = orbitPoint(even ? evenT(t, E) : t, E);
  return <circle cx={x} cy={y} r={12 * scale} fill={color} stroke={CREAM} strokeWidth={3.5 * scale} data-testid={testId} data-t={t.toFixed(3)} />;
}

/**
 * Hình lúc bắt đầu lượt trượt đang chạy: khi chấm đổi đích, các khúc sáng của hình cũ được giữ lại để khúc vừa đổi chỉ hiện sau
 * chấm (litDuring). Giữ bằng trạng thái "giá trị của lần vẽ trước" của React: chỉ đặt lại khi đích hay các khúc đổi.
 */
function useTrail(head: number, lit: Span[]): Span[] | null {
  const [trail, setTrail] = useState<{ head: number; lit: Span[]; before: Span[] | null }>({ head, lit, before: null });
  if (trail.head !== head || !sameSpans(trail.lit, lit)) setTrail({ head, lit, before: trail.head !== head ? trail.lit : trail.before });
  return trail.before;
}

/** `done[i]`: thói quen thứ i của ngày đã xong, theo thứ tự trên màn. */
export function DayOrbit({ done }: { done: readonly boolean[] }) {
  const ring = dayRing(done);
  const even = ring.mode === 'points';
  const head = ring.head ?? 0;
  // Giảm chuyển động: hình cuối ngay trong lần vẽ đầu, không chờ useGlide nhảy ở lần vẽ sau (không lóe vòng cam đủ trước vòng xanh).
  const reduce = reducedMotion();
  const glide = useGlide(head);
  const g = reduce ? head : glide;
  const before = useTrail(head, ring.lit);
  const settled = Math.abs(g - head) < NEAR;
  // Lượt xanh của lần đủ vòng chỉ bắt đầu khi chấm đã tới chỗ khép vòng.
  const s = useGlide(ring.full && settled ? 1 : 0, 200);
  const closing = !reduce && ring.full && settled && s < 1 - NEAR;
  const closed = ring.full && settled && !closing;
  const lit = settled || !before ? ring.lit : litDuring(before, ring.lit, g);
  // Chấm thu nhỏ về không trong 100 ms đầu của lượt xanh (dịu cuối 200 ms: tới 87,5% ở 100 ms).
  const dotScale = closing ? Math.max(0, 1 - s / 0.875) : 1;
  return (
    <Frame data-testid="day-orbit" data-mode={ring.mode} data-n={ring.n} data-done={ring.done} data-head={ring.head?.toFixed(3)} data-full={String(ring.full)} data-closed={String(closed)}>
      {closed ? (
        <Arc span={[0, 1]} even={even} color={GREEN} testId="day-orbit-arc" />
      ) : closing ? (
        <>
          <Arc span={[0, 1]} even={even} color={ORANGE} />
          {s > NEAR && <Arc span={[0, s]} even={even} color={GREEN} testId="day-orbit-sweep" />}
        </>
      ) : (
        lit.map((sp, i) => <Arc key={i} span={sp} even={even} color={ORANGE} testId="day-orbit-arc" />)
      )}
      {even &&
        done.map((d, i) => {
          const [x, y] = orbitPoint(evenT(i / ring.n, E), E);
          return d ? (
            <g key={i} data-testid="day-orbit-point" data-done="true">
              <circle cx={x} cy={y} r={10} fill={GREEN} stroke={CREAM} strokeWidth={3} />
              <path d={`M${(x - 4).toFixed(1)} ${(y + 0.3).toFixed(1)}l2.9 2.9 5.1-5.8`} fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
            </g>
          ) : (
            <circle key={i} cx={x} cy={y} r={7} fill={CREAM} stroke="var(--color-muc)" strokeOpacity={0.35} strokeWidth={1.5} data-testid="day-orbit-point" data-done="false" />
          );
        })}
      {ring.head !== null && !closed && dotScale > 0 && <Dot t={g} even={even} color={ORANGE} scale={dotScale} testId="day-orbit-dot" />}
    </Frame>
  );
}

/** Chu kỳ tập: `done` buổi đã tập trên `total` buổi. Cung trượt khi số buổi đổi lúc màn đang mở. */
export function CycleOrbit({ done, total }: { done: number; total: number }) {
  const share = total > 0 ? Math.max(0, Math.min(1, done / total)) : 0;
  const full = total > 0 && done >= total;
  const glide = useGlide(share);
  const g = reducedMotion() ? share : glide;
  return (
    <Frame data-testid="cycle-orbit" data-done={done} data-total={total} data-full={String(full)}>
      {g > NEAR && <Arc span={[0, Math.min(g, 1)]} even={false} color={GREEN} testId="cycle-orbit-arc" />}
      {!(full && Math.abs(g - share) < NEAR) && total > 0 && <Dot t={g} even={false} color={GREEN} testId="cycle-orbit-dot" />}
    </Frame>
  );
}

/** Vòng chưa có chấm của màn trống. */
export function EmptyOrbit() {
  return (
    <svg viewBox="0 0 375 176" className="block h-auto w-full overflow-visible" aria-hidden="true" data-testid="empty-orbit">
      <path className="orbit-draw" pathLength={1} d={orbitPath(1, E)} fill="none" stroke="var(--color-muc)" strokeOpacity={0.16} strokeWidth={2} />
    </svg>
  );
}

/**
 * Màn trống chung của Thói quen và Sức khỏe: trong khối đầu là vòng chưa có chấm với tên trạng thái ở giữa (`EmptyBand`); trên
 * nền đất là một câu và một nút Đêm (`EmptyAction`). Thay cho các thanh "0/0" và tên màn lặp lại.
 */
export function EmptyBand({ title }: { title: string }) {
  return (
    <div className="relative -mx-4 mt-2" data-testid="empty-scene">
      <EmptyOrbit />
      <h2 className="pointer-events-none absolute inset-0 m-0 flex items-center justify-center px-16 text-center text-[15px] leading-[22px] font-semibold">{title}</h2>
    </div>
  );
}

export function EmptyAction({ text, action, onClick }: { text: string; action: string; onClick: () => void }) {
  return (
    <section className="flex flex-col items-center gap-4 pt-1 text-center" data-testid="empty-action">
      <p className="m-0 max-w-[300px] text-[13px] leading-5 text-chu-phu">{text}</p>
      <Button onClick={onClick}>{action}</Button>
    </section>
  );
}
