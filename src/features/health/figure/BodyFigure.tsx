/**
 * Tượng cơ thể ở Tiến bộ (D-130). Thành phần duy nhất biết tượng được vẽ thế nào: muốn thay bằng lưới khác hay bằng SVG thì chỉ
 * thay file này (và ./renderer.ts), giữ nguyên hợp đồng props dưới đây; cách làm ở docs/PRODUCT.md, mục "Thay tượng".
 *
 * Hợp đồng:
 * - `values`: mười số 0,1–1 theo thứ tự MUSCLES (ngực, lưng, vai, tay trước, tay sau, đùi trước, đùi sau, mông, bắp chân, bụng);
 *   1 là đủ sức. Màu theo dải `recoveryColor` (src/domain/health/recovery.ts). Đổi số thì màu đổi trong 400 ms.
 * - `selected`: chỉ số nhóm đang chọn hay null; đổi thì dấu chọn dời tới nhóm đó và tượng tự quay sang mặt có nhóm đó.
 * - `onSelect(i)`: người dùng chạm một nhóm trên tượng.
 * - `reducedMotion`: không xoay vòng, không lên màu dần; đổi mặt tức thì kèm mờ 150 ms.
 * - `intro`: xoay một vòng 360° lúc vừa hiện (lần đầu mở màn). `colorIn`: các nhóm đi từ sứ tới màu một lần (sau buổi mới).
 * - `label`: nhãn đọc, do dữ liệu sinh. `hint`: một dòng chữ dưới chân tượng (hay null).
 * - `onReady()`: tượng đã vẽ xong lần đầu. `onUnsupported()`: không vẽ được (không có WebGL, lưới không tải được): màn tự thay
 *   bằng danh sách mười nhóm, không mất thông tin.
 * Gốc có `data-figure="loading|ready|unsupported"` và `data-moving="true|false"` (e2e chờ tượng đứng yên rồi mới chụp).
 */
import { useEffect, useRef, useState } from 'react';
import type { FigureHandle } from './renderer';

export interface BodyFigureProps {
  values: readonly number[];
  selected: number | null;
  onSelect: (index: number) => void;
  reducedMotion: boolean;
  intro: boolean;
  colorIn: boolean;
  label: string;
  hint?: string | null;
  onReady?: () => void;
  onUnsupported: () => void;
}

/** Lưới nằm ở public/, ngoài mọi gói JS; service worker giữ nó cho lần mở không mạng (vite.config.ts). */
const MESH_URL = `${import.meta.env.BASE_URL}suc-khoe/tuong.json`;
const ONES = Array.from({ length: 10 }, () => 1);

type Status = 'loading' | 'ready' | 'unsupported';

export function BodyFigure(props: BodyFigureProps) {
  const { values, selected, reducedMotion, label, hint } = props;
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<FigureHandle | null>(null);
  const latest = useRef(props);
  /** Nhóm vừa chạm trên tượng: chọn nó thì không xoay (người dùng đang nhìn đúng mặt đó). */
  const tapped = useRef<number | null>(null);
  const [status, setStatus] = useState<Status>('loading');

  useEffect(() => {
    latest.current = props;
  });

  // Dựng một lần: tải gói vẽ và lưới song song với lần vẽ đầu của màn; gỡ khi rời màn.
  useEffect(() => {
    let alive = true;
    import('./renderer')
      .then(async (r) => ({ r, mesh: await r.loadMesh(MESH_URL) }))
      .then(({ r, mesh }) => {
        const canvas = canvasRef.current;
        const layer = layerRef.current;
        if (!alive || !canvas || !layer) return;
        const p = latest.current;
        const colorIn = p.colorIn && !p.reducedMotion;
        const handle = r.mountFigure(canvas, layer, mesh, {
          values: colorIn ? ONES : p.values,
          selected: p.selected,
          reducedMotion: p.reducedMotion,
          intro: p.intro && !p.reducedMotion,
          onSelect: (i) => {
            tapped.current = i;
            latest.current.onSelect(i);
          },
          onMotion: (on) => {
            if (hostRef.current) hostRef.current.dataset.moving = String(on);
          },
        });
        if (!handle) {
          setStatus('unsupported');
          p.onUnsupported();
          return;
        }
        handleRef.current = handle;
        if (colorIn) handle.setValues(p.values, { animate: true, stagger: true });
        setStatus('ready');
        p.onReady?.();
      })
      .catch((e: unknown) => {
        console.warn('Orbit: không tải được tượng', e);
        if (!alive) return;
        setStatus('unsupported');
        latest.current.onUnsupported();
      });
    return () => {
      alive = false;
      handleRef.current?.destroy();
      handleRef.current = null;
    };
  }, []);

  const key = values.join(',');
  useEffect(() => {
    handleRef.current?.setValues(latest.current.values, { animate: !latest.current.reducedMotion });
  }, [key]);
  useEffect(() => {
    handleRef.current?.select(selected, { turn: tapped.current !== selected });
    tapped.current = null;
  }, [selected]);
  useEffect(() => {
    handleRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  return (
    <div ref={hostRef} className="relative h-[340px] w-[200px] shrink-0" data-figure={status} data-moving="false" data-testid="health-figure">
      {status === 'ready' && (
        <>
          {/* Bóng dưới chân: hai lớp như bóng của card; gót ở 14 pt trên mép dưới. */}
          <div aria-hidden="true" className="figure-glow pointer-events-none absolute top-[308px] left-1/2 h-10 w-[200px] -translate-x-1/2" />
          <div aria-hidden="true" className="figure-shadow pointer-events-none absolute top-[319px] left-1/2 h-[18px] w-[130px] -translate-x-1/2" />
        </>
      )}
      <canvas
        ref={canvasRef}
        role="img"
        tabIndex={status === 'ready' ? 0 : -1}
        aria-label={label}
        aria-hidden={status === 'ready' ? undefined : true}
        className="no-select absolute inset-0 z-[1] block h-[340px] w-[200px] touch-pan-y [-webkit-tap-highlight-color:transparent] outline-none focus-visible:rounded-3xl focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-muc"
        width={200}
        height={340}
      />
      <div ref={layerRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[2]" />
      {status === 'ready' && hint && (
        <p aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[331px] z-[2] m-0 text-center text-[13px] leading-[18px] text-chu-phu">
          {hint}
        </p>
      )}
    </div>
  );
}
