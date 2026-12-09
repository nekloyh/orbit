/**
 * Hình to của bài trong ô nền nhạt, qua <img> (data: URL) như ExerciseThumb. Bài không có hình thì ô hiện các ý hướng dẫn
 * cỡ lớn thay chỗ hình (không có chữ "chưa có hình").
 */
import { useMemo } from 'react';
import { svgDataUrl } from '../../../domain/health/svg';
import type { Exercise } from '../../../domain/health/types';
import { exerciseSvg } from '../../../domain/health/view';

export function useHasArt(exercise: Pick<Exercise, 'id' | 'image'>): boolean {
  return useMemo(() => exerciseSvg(exercise) !== null, [exercise]);
}

export function ExerciseArt({ exercise }: { exercise: Pick<Exercise, 'id' | 'name' | 'image' | 'cues'> }) {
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
    <div className="flex h-[124px] items-center justify-center overflow-hidden rounded-3xl bg-cuc-quang-nhat text-thu" data-testid="exercise-art">
      <img src={src} alt={exercise.name} draggable={false} className="block h-full max-w-full object-contain py-2" />
    </div>
  );
}
