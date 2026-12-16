/**
 * Đường nhỏ của một bài ở tab Tiến bộ, cùng kiểu với biểu đồ cân nặng (WeightChart): mỗi buổi một chấm Đêm, nối bằng đường mảnh
 * màu phụ, vẽ phẳng ở cỡ điểm ảnh thật. Tối đa 12 buổi gần nhất, trải đều hết bề ngang: buổi đầu ở mép trái, buổi mới nhất ở mép
 * phải (chấm lớn hơn một chút), nên dòng nào cũng thẳng hàng với nhau và hai, ba buổi không còn là mấy chấm lạc ở mép phải.
 * Một buổi: chấm ở mép phải trên một vạch mờ ngang hết bề rộng, đọc là "mới có một buổi, chưa có gì để so". Chỉ để liếc xem xu
 * hướng, số thật ở dòng chữ cạnh bên.
 */
const W = 64;
const H = 28;
const PAD = 4;
export const SPARK_MAX = 12;

/** Toạ độ các chấm (cũ trước), tách khỏi React để thử được. `box`: khung vẽ, mặc định cỡ của đường nhỏ ở danh sách bài. */
export function sparkPoints(values: readonly number[], box = { w: W, h: H, pad: PAD, max: SPARK_MAX }): { x: number; y: number }[] {
  const { w, h, pad } = box;
  const v = values.slice(-box.max);
  if (v.length === 0) return [];
  const min = Math.min(...v);
  const max = Math.max(...v);
  const step = v.length > 1 ? (w - 2 * pad) / (v.length - 1) : 0;
  // Mọi buổi bằng nhau thì nằm một hàng giữa, không kéo giãn vô nghĩa.
  const y = (n: number) => (max === min ? h / 2 : pad + ((max - n) / (max - min)) * (h - 2 * pad));
  return v.map((n, i) => ({ x: v.length > 1 ? pad + i * step : w - pad, y: y(n) }));
}

export function Sparkline({ values, label }: { values: readonly number[]; label: string }) {
  const pts = sparkPoints(values);
  if (pts.length === 0) return null;
  const last = pts.length - 1;
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="shrink-0 text-muc" data-testid="health-spark">
      {pts.length === 1 ? (
        <line x1={PAD} y1={pts[0].y} x2={W - PAD} y2={pts[0].y} stroke="var(--color-chu-phu)" strokeWidth={1.5} strokeLinecap="round" opacity={0.3} />
      ) : (
        <polyline points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="var(--color-chu-phu)" strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" opacity={0.6} />
      )}
      {pts.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={i === last ? 3 : 2} fill="currentColor" />
      ))}
    </svg>
  );
}
