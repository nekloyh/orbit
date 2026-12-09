/**
 * Đường nhỏ của một bài ở tab Tiến bộ: mỗi buổi một chấm Đêm, không có đường nối, vẽ phẳng ở cỡ điểm ảnh thật (D-120: hình dữ liệu
 * chỉ vòng quỹ đạo và chấm). Tối đa 12 buổi gần nhất; chấm cuối lớn hơn một chút và nằm sát mép phải. Chỉ để liếc xem xu hướng, số thật ở dòng chữ cạnh bên.
 */
const W = 64;
const H = 28;
const PAD = 4;
export const SPARK_MAX = 12;

export function Sparkline({ values, label }: { values: readonly number[]; label: string }) {
  const v = values.slice(-SPARK_MAX);
  if (v.length === 0) return null;
  const min = Math.min(...v);
  const max = Math.max(...v);
  // Căn phải, bước tối đa 14: buổi mới nhất luôn ở mép phải nên các dòng thẳng hàng với nhau.
  const step = v.length > 1 ? Math.min(14, (W - 2 * PAD) / (v.length - 1)) : 0;
  const x = (i: number) => W - PAD - (v.length - 1 - i) * step;
  // Mọi buổi bằng nhau thì nằm một hàng giữa, không kéo giãn vô nghĩa.
  const y = (n: number) => (max === min ? H / 2 : PAD + ((max - n) / (max - min)) * (H - 2 * PAD));
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="shrink-0 text-muc" data-testid="health-spark">
      {v.map((n, i) => (
        <circle key={i} cx={x(i)} cy={y(n)} r={i === v.length - 1 ? 3 : 2.25} fill="currentColor" opacity={i === v.length - 1 ? 1 : 0.55} />
      ))}
    </svg>
  );
}
