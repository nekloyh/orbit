/**
 * Hình to của bài trong ô nền nhạt, qua <img> (data: URL) như ExerciseThumb. Bài không có hình thì ô hiện các ý hướng dẫn
 * cỡ lớn thay chỗ hình (không có chữ "chưa có hình").
 * Chặng 4 (D-132): ô hình cao 88 (trước là 124) để bảng hiệp lên cao hơn; dòng gập mở thì `small` thu ô còn 60 trong 220 ms
 * (Giảm chuyển động: đổi ngay), để thẻ mở không đẩy hiệp hiện tại xuống quá xa.
 */
import { useMemo } from 'react';
import { svgDataUrl } from '../../../domain/health/svg';
import type { Exercise } from '../../../domain/health/types';
import { exerciseSvg } from '../../../domain/health/view';

export function useHasArt(exercise: Pick<Exercise, 'id' | 'image'>): boolean {
  return useMemo(() => exerciseSvg(exercise) !== null, [exercise]);
}

export function ExerciseArt({ exercise, small = false }: { exercise: Pick<Exercise, 'id' | 'name' | 'image' | 'cues'>; small?: boolean }) {
  const src = useMemo(() => {
    const svg = exerciseSvg(exercise);
    return svg ? svgDataUrl(svg) : null;
  }, [exercise]);
  if (!src) {
    if (exercise.cues.length === 0) return null;
    return (
      <ul className="m-0 flex list-none flex-col justify-center gap-2 rounded-3xl bg-cuc-quang-nhat p-5" data-testid="exercise-cues-big">
        {exercise.cues.map((c, i) => (
          <li key={i} className="text-[15px] leading-[22px] font-semibold">
            {c}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div
      className={`flex items-center justify-center overflow-hidden rounded-3xl bg-cuc-quang-nhat text-thu transition-[height] duration-[220ms] ease-out motion-reduce:transition-none ${small ? 'h-[60px]' : 'h-[88px]'}`}
      data-testid="exercise-art"
      data-small={small || undefined}
    >
      <img src={src} alt={exercise.name} draggable={false} className="block h-full max-w-full object-contain py-1.5" />
    </div>
  );
}
