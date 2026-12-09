/**
 * Hình một bài tập (D-120) trong ô núm bo góc: hình kho hoặc SVG của lịch, luôn qua `<img>` với đường dẫn data: (trình duyệt
 * không chạy script hay tải gì từ ảnh), không bao giờ chèn SVG vào trang. Bài không có hình thì hiện chữ cái đầu của tên.
 */
import { useMemo } from 'react';
import { svgDataUrl } from '../../domain/health/svg';
import type { Exercise } from '../../domain/health/types';
import { exerciseSvg, initialOf } from '../../domain/health/view';

export function ExerciseThumb({
  exercise,
  size = 56,
  decorative = false,
}: {
  exercise: Pick<Exercise, 'id' | 'name' | 'image'>;
  /** Cạnh ô (px). Hình nằm trong ô, chừa lề 4. */
  size?: number;
  /** Tên bài đã hiện ngay cạnh hình: alt rỗng để trình đọc không đọc hai lần. */
  decorative?: boolean;
}) {
  const src = useMemo(() => {
    const svg = exerciseSvg(exercise);
    return svg ? svgDataUrl(svg) : null;
  }, [exercise]);
  return (
    <span className="knob flex shrink-0 items-center justify-center overflow-hidden rounded-[14px] text-thu" style={{ width: size, height: size }} data-testid="exercise-thumb">
      {src ? (
        <img src={src} alt={decorative ? '' : exercise.name} width={size - 8} height={size - 8} draggable={false} className="block" />
      ) : (
        <span className="text-[15px] leading-none font-semibold" aria-hidden={decorative ? true : undefined} role={decorative ? undefined : 'img'} aria-label={decorative ? undefined : exercise.name}>
          {initialOf(exercise.name)}
        </span>
      )}
    </span>
  );
}
