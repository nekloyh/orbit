/**
 * Đường mức tạ của một bài qua mọi chu kỳ, ở đầu bảng Từng buổi tập (v0.17.7): cùng nét với đường nhỏ ở danh sách bài (Sparkline)
 * nhưng rộng hết bảng, và có vạch đứt ở chỗ sang lịch khác. Các buổi trải đều, không theo ngày: nghỉ một tháng giữa hai chu kỳ
 * không bóp các buổi còn lại vào nhau. Số thật nằm ở dòng chữ ngay trên và ở danh sách ngay dưới.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { sparkPoints } from './Sparkline';

const H = 56;
const PAD = 8;
export const HISTORY_MAX = 30;

export function HistoryChart({ values, breaks, label }: { values: readonly number[]; breaks: readonly number[]; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    setWidth(Math.round(el.getBoundingClientRect().width));
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pts = width > 0 ? sparkPoints(values, { w: width, h: H, pad: PAD, max: HISTORY_MAX }) : [];
  const hidden = Math.max(0, values.length - HISTORY_MAX);
  const last = pts.length - 1;
  return (
    <div ref={box} style={{ height: H }} data-testid="health-history-chart">
      {pts.length > 1 && (
        <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} role="img" aria-label={label} className="block text-muc">
          {breaks.map((b) => {
            const i = b - hidden;
            if (i < 1 || i > last) return null;
            const x = (pts[i - 1].x + pts[i].x) / 2;
            return <line key={b} x1={x} y1={2} x2={x} y2={H - 2} stroke="var(--color-chu-phu)" strokeWidth={1.5} strokeDasharray="3 3" opacity={0.5} />;
          })}
          <polyline points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="var(--color-chu-phu)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" opacity={0.6} />
          {pts.map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={i === last ? 5 : 3} fill="currentColor" />
          ))}
        </svg>
      )}
    </div>
  );
}
