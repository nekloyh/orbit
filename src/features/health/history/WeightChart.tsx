/**
 * Biểu đồ cân nặng (D-120): chấm Đêm nối bằng đường mảnh màu phụ, vẽ phẳng. SVG dựng từ số, đo bề ngang thật bằng ResizeObserver
 * rồi vẽ đúng cỡ điểm ảnh (chữ 13 không bị co giãn). Chỉ ghi số của lần cân đầu, cuối, thấp nhất, cao nhất; nhãn chồng nhau thì bỏ
 * nhãn ít quan trọng hơn. Trục ngang theo ngày thật, không theo thứ tự lần cân; khoảng dọc ít nhất 1 kg để dao động nhỏ không bị phóng to.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { diffDays, formatDMShort } from '../../../domain/dates';
import type { BodyMetric } from '../../../domain/health/types';

const H = 132;
const PAD_X = 8;
const TOP = 26;
const BOTTOM = H - 26;
const MIN_SPAN_KG = 1;
const CHAR_W = 7.6;

const fmt = (kg: number) => String(Math.round(kg * 10) / 10).replace('.', ',');

export interface ChartLabel {
  index: number;
  text: string;
  /** Mép trái của chữ (đã giữ trong khung). */
  x: number;
  /** Đường cơ sở của chữ. */
  y: number;
}

export interface ChartGeometry {
  points: { x: number; y: number }[];
  labels: ChartLabel[];
}

/** Hình học của biểu đồ theo bề ngang `width`: tách khỏi React để thử được. `series` cũ trước, ít nhất một điểm. */
export function chartGeometry(series: readonly BodyMetric[], width: number): ChartGeometry {
  const kgs = series.map((m) => m.kg);
  let lo = Math.min(...kgs);
  let hi = Math.max(...kgs);
  if (hi - lo < MIN_SPAN_KG) {
    const mid = (hi + lo) / 2;
    lo = mid - MIN_SPAN_KG / 2;
    hi = mid + MIN_SPAN_KG / 2;
  }
  const span = Math.max(1, diffDays(series[series.length - 1].date, series[0].date));
  const points = series.map((m) => ({
    x: PAD_X + (diffDays(m.date, series[0].date) / span) * Math.max(0, width - 2 * PAD_X),
    y: TOP + ((hi - m.kg) / (hi - lo)) * (BOTTOM - TOP),
  }));
  const n = series.length;
  const minI = kgs.indexOf(Math.min(...kgs));
  const maxI = kgs.indexOf(Math.max(...kgs));
  // Thứ tự ưu tiên: cuối, đầu, cao nhất, thấp nhất. Mỗi điểm một nhãn, nhãn chồng nhau (cùng phía) thì bỏ.
  const wanted = [n - 1, 0, maxI, minI].filter((v, i, a) => a.indexOf(v) === i);
  const placed: (ChartLabel & { below: boolean; w: number })[] = [];
  for (const i of wanted) {
    const text = fmt(kgs[i]);
    const w = text.length * CHAR_W;
    // Điểm thấp nhất (mà không phải cao nhất) ghi dưới chấm, còn lại ghi trên.
    const below = i === minI && i !== maxI;
    const x = Math.max(0, Math.min(width - w, points[i].x - w / 2));
    const y = below ? points[i].y + 20 : points[i].y - 10;
    if (placed.some((p) => p.below === below && x < p.x + p.w + 6 && p.x < x + w + 6)) continue;
    placed.push({ index: i, text, x, y, below, w });
  }
  return { points, labels: placed.map(({ index, text, x, y }) => ({ index, text, x, y })) };
}

export function WeightChart({ series }: { series: readonly BodyMetric[] }) {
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
  if (series.length === 0) return null;
  const first = series[0];
  const last = series[series.length - 1];
  const geo = width > 0 ? chartGeometry(series, width) : null;
  return (
    <div data-testid="health-weight-chart">
      <div ref={box} style={{ height: H }}>
        {geo && (
          <svg width={width} height={H} viewBox={`0 0 ${width} ${H}`} role="img" aria-label={`Biểu đồ cân nặng: ${series.length} lần cân, từ ${fmt(first.kg)} kg tới ${fmt(last.kg)} kg`} className="block text-muc">
            <polyline points={geo.points.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="var(--color-chu-phu)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" opacity={0.6} />
            {geo.points.map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r={i === geo.points.length - 1 ? 5 : 3.5} fill="currentColor" />
            ))}
            {geo.labels.map((l) => (
              <text key={l.index} x={l.x} y={l.y} fill="currentColor" className="text-[13px] font-semibold tabular">
                {l.text}
              </text>
            ))}
          </svg>
        )}
      </div>
      <div className="mt-1 flex justify-between text-[13px] leading-[18px] text-chu-phu tabular">
        <span>{formatDMShort(first.date)}</span>
        <span>{formatDMShort(last.date)}</span>
      </div>
    </div>
  );
}
