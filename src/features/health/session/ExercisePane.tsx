/** Thân màn của một bài: hình to, tên, ý hướng dẫn, gợi ý khởi động, số chỉnh máy, lý do, bảng hiệp, "Còn sức mấy lần?". */
import { useCallback } from 'react';
import { setupLine } from '../../../domain/health/sessionView';
import type { Effort, Exercise, ExerciseLog, MachineSetup, Target } from '../../../domain/health/types';
import { Chip, TextAction } from '../../../ui/controls';
import { ExerciseArt, useHasArt } from './ExerciseArt';
import { SetTable } from './SetTable';

const EFFORTS: { value: Effort; label: string }[] = [
  { value: 0, label: '0' },
  { value: 1, label: '1–2' },
  { value: 2, label: '3+' },
];

export function ExercisePane({
  exercise,
  log,
  target,
  setups,
  warmup,
  step,
  onTick,
  onEdit,
  onStep,
  onEffort,
  onSetup,
  onUnskip,
}: {
  exercise: Exercise;
  log: ExerciseLog;
  target: Target | null;
  setups: readonly MachineSetup[];
  /** "Khởi động: 1 hiệp 30 kg × 10" khi là bài có tạ đầu tiên của một vùng trong buổi (sessionWarmups); chỉ để hiện. */
  warmup: string | null;
  /** Bước của − / + ở hiệp hiện tại (stepOf). */
  step: number;
  onTick: (j: number) => void;
  onEdit: (j: number, field: 'load' | 'reps') => void;
  onStep: (j: number, delta: number) => void;
  onEffort: (e: Effort) => void;
  onSetup: () => void;
  onUnskip: () => void;
}) {
  const hasArt = useHasArt(exercise);
  // Câu "Còn sức mấy lần?" hiện ra thì cuộn tới nó: viên nghỉ vừa hiện ngay dưới làm vùng cuộn ngắn lại.
  const showEffort = useCallback((el: HTMLElement | null) => el?.scrollIntoView?.({ block: 'end', behavior: 'smooth' }), []);
  const line = exercise.setup.length > 0 ? setupLine(exercise, setups) : null;
  const lastDone = log.sets.length > 0 && log.sets[log.sets.length - 1].done;
  return (
    <div className="flex flex-col" data-testid="exercise-pane" data-exercise={exercise.id}>
      <ExerciseArt exercise={exercise} />
      <h2 className="ten-man m-0 mt-3 text-balance [overflow-wrap:anywhere]" data-testid="exercise-name">
        {exercise.name}
      </h2>
      {hasArt && exercise.cues.length > 0 && (
        <p className="m-0 mt-0.5 text-[13px] leading-5 text-chu-phu" data-testid="exercise-cues">
          {exercise.cues.join(' · ')}
        </p>
      )}
      {warmup && (
        <p className="m-0 mt-0.5 text-[13px] leading-[18px] text-chu-phu" data-testid="exercise-warmup">
          {warmup}
        </p>
      )}
      {exercise.setup.length > 0 && (
        <div className="mt-1 flex items-center gap-1" data-testid="exercise-setup">
          <p className="m-0 min-w-0 text-[13px] leading-[18px] text-chu-phu">{line ? `Máy: ${line}` : 'Máy: chưa ghi số chỉnh'}</p>
          <TextAction onClick={onSetup} data-testid="setup-edit" aria-label={line ? 'Sửa số chỉnh máy' : 'Ghi số chỉnh máy'}>
            {line ? 'sửa' : 'ghi'}
          </TextAction>
        </div>
      )}
      {target?.reasons.map((r, i) => (
        <p key={i} className="m-0 mt-1 text-[13px] leading-[18px] font-semibold text-thu" data-testid="session-reason">
          {r.text}
        </p>
      ))}

      {log.skipped ? (
        <div className="mt-4 flex flex-col items-start gap-1 border-t border-ke-nhat pt-3" data-testid="exercise-skipped">
          <p className="m-0 text-[15px] leading-[22px] font-semibold">Đã bỏ bài này{log.skipped === 'đau' ? ' vì đau' : ''}</p>
          <TextAction onClick={onUnskip} data-testid="unskip">
            Làm lại bài này
          </TextAction>
        </div>
      ) : (
        <div className="mt-4">
          <SetTable log={log} unit={exercise.unit} isSec={target?.sec !== undefined} previous={target?.previous ?? []} step={step} onTick={onTick} onEdit={onEdit} onStep={onStep} />
          {lastDone && (
            <div ref={showEffort} className="mt-3 border-t border-ke-nhat pt-3" data-testid="effort">
              <p className="m-0 text-[13px] leading-[18px] font-semibold" id="effort-q">
                Còn sức mấy lần?
              </p>
              <div className="mt-2 flex gap-2" role="group" aria-labelledby="effort-q">
                {EFFORTS.map((e) => (
                  <Chip key={e.value} selected={log.effort === e.value} onClick={() => onEffort(e.value)}>
                    {e.label}
                  </Chip>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
