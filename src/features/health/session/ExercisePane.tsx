/**
 * Thân màn của một bài: hình to, tên, dòng gập, bảng hiệp (kèm "+ Thêm hiệp", "Bớt"), "Sau hiệp 3, còn sức mấy lần?".
 * Chặng 4 (D-132): lý do của mức hôm nay, số chỉnh máy, khởi động, ý hướng dẫn và ghi chú ghim không còn là bốn, năm tầng chữ 13
 * trên bảng hiệp mà gập thành một dòng cao 44 (ExerciseFold); chạm một lần mở đủ, kể cả "Sửa" số chỉnh máy và khối ghim. Mở ra
 * thì ô hình thu nhỏ (ExerciseArt `small`). Mỗi bài mở ra là gập: vùng cuộn dựng lại theo bài (SessionFrame `scrollKey`).
 * Ghi chú ghim (chặng 1 mục 4, PinnedNote): lời tự nhắc của người tập cho bài này (`MachineSetup.note`); chạm khối mở bảng có ô ghi
 * chú. Chưa có thì không thêm gì.
 * `mode='edit'` (bộ sửa buổi đã lưu): không hình to, không dòng gập (không khối ghim, không dòng Máy, không khởi động, không lý do
 * của đề bài hôm nay), ý hướng dẫn là một dòng chữ nhỏ dưới tên; bảng hiệp ở chế độ sửa (SetTable). Bài đã bỏ chỉ ghi các hiệp đã
 * tích: không "Làm lại bài này", không "Buổi sau giữ".
 */
import { useState } from 'react';
import { effortQuestion, formatNum, loadBox, setupLine } from '../../../domain/health/sessionView';
import type { Effort, Exercise, ExerciseLog, MachineSetup, SetLog, Target } from '../../../domain/health/types';
import { Chip, TextAction } from '../../../ui/controls';
import { ExerciseArt, useHasArt } from './ExerciseArt';
import { ExerciseFold } from './ExerciseFold';
import { reducedMotion } from './RestPill';
import type { SessionMode } from './SessionFrame';
import { SetTable } from './SetTable';

/** Thời gian theo dõi chân màn sau khi câu "còn sức" hiện ra: đủ cho lần lưu xong và viên nghỉ (hay lời báo kỷ lục) hiện. */
const EFFORT_FOLLOW_MS = 1500;

/**
 * Câu "Sau hiệp 3, còn sức mấy lần?" hiện ra thì cuộn tới nó. Viên nghỉ, hay lời báo kỷ lục ở hiệp cuối của buổi, hiện sau khi
 * lưu xong, tức sau cú cuộn này, làm vùng cuộn ngắn lại và che mất hàng nút: trong 1,5 giây đầu, vùng cuộn ngắn lại thì cuộn lại
 * lần nữa. Chỉ lúc câu hỏi vừa hiện, nên không xô hàng hiệp khi tích bình thường.
 */
function revealEffort(el: HTMLElement | null) {
  if (!el) return;
  const reveal = () => el.scrollIntoView?.({ block: 'end', behavior: reducedMotion() ? 'auto' : 'smooth' });
  reveal();
  const main = el.closest('main');
  if (!main || typeof ResizeObserver === 'undefined') return;
  let height = main.clientHeight;
  const watch = new ResizeObserver(() => {
    if (main.clientHeight < height) reveal();
    height = main.clientHeight;
  });
  watch.observe(main);
  const stop = setTimeout(() => watch.disconnect(), EFFORT_FOLLOW_MS);
  return () => {
    clearTimeout(stop);
    watch.disconnect();
  };
}

const EFFORTS: { value: Effort; label: string }[] = [
  { value: 0, label: '0' },
  { value: 1, label: '1–2' },
  { value: 2, label: '3+' },
];

/** "15 kg × 8, 15 kg × 7" (bài thân người: "8, 7"; bài giữ: "40 giây") cho các hiệp đã tích của một bài đã bỏ. */
function doneList(sets: readonly SetLog[], unit: Exercise['unit'], isSec: boolean): string {
  return sets
    .map((s) => {
      const reps = isSec ? `${formatNum(s.reps)} giây` : formatNum(s.reps);
      return unit === 'thân' || s.load === null || isSec ? reps : `${loadBox(s.load, unit)} × ${reps}`;
    })
    .join(', ');
}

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
  mode = 'live',
  record = null,
  halo = null,
  baseline,
  onAdd,
  onRemove,
  onSetMenu,
  onNote,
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
  mode?: SessionMode;
  /** Hiệp kỷ lục của bài (nhãn "Kỷ lục" ở cột Lần trước), null khi không có. */
  record?: number | null;
  /** Chỉ 'live': hàng vừa phá kỷ lục, vòng ✓ có quầng. */
  halo?: number | null;
  /** Chỉ 'edit': hiệp của bản đã lưu (ô đã sửa có viền). */
  baseline?: readonly SetLog[];
  /** "+ Thêm hiệp", "− Bớt", chạm số của hiệp thêm (xem SetTable). */
  onAdd?: () => void;
  onRemove?: () => void;
  onSetMenu?: (j: number) => void;
  /** Chạm khối ghi chú ghim. Không có thì dùng `onSetup` (bảng Chỉnh máy có ô ghi chú). */
  onNote?: () => void;
}) {
  const live = mode === 'live';
  const hasArt = useHasArt(exercise);
  /** Dòng gập đang mở (chỉ 'live'). */
  const [open, setOpen] = useState(false);
  const line = exercise.setup.length > 0 ? setupLine(exercise, setups) : null;
  const note = live ? setups.find((s) => s.exercise === exercise.id)?.note?.trim() : undefined;
  const question = effortQuestion(log);
  const isSec = target?.sec !== undefined;
  const done = log.sets.filter((s) => s.done);
  // Ý hướng dẫn: khi có hình to thì vào dòng gập (chế độ sửa: một dòng chữ nhỏ dưới tên); không có hình thì ô hình đã hiện các ý
  // cỡ lớn.
  const smallCues = exercise.cues.length > 0 && (hasArt || !live);
  return (
    <div className="flex flex-col" data-testid="exercise-pane" data-exercise={exercise.id}>
      {live && <ExerciseArt exercise={exercise} small={open} />}
      <h2 className={`ten-man m-0 text-balance [overflow-wrap:anywhere] ${live ? 'mt-2.5' : 'mt-1'}`} data-testid="exercise-name">
        {exercise.name}
      </h2>
      {live ? (
        <ExerciseFold
          open={open}
          onToggle={() => setOpen((o) => !o)}
          reasons={target?.reasons ?? []}
          hasSetup={exercise.setup.length > 0}
          setupLine={line}
          warmup={warmup}
          cues={smallCues ? exercise.cues : null}
          note={note || undefined}
          onSetup={onSetup}
          onNote={onNote ?? onSetup}
        />
      ) : (
        smallCues && (
          <p className="m-0 mt-0.5 text-[13px] leading-5 text-chu-phu" data-testid="exercise-cues">
            {exercise.cues.join(' · ')}
          </p>
        )
      )}

      {log.skipped ? (
        <div className="mt-4 flex flex-col items-start gap-1" data-testid="exercise-skipped">
          <p className="m-0 text-[15px] leading-[22px] font-semibold">Đã bỏ bài này{log.skipped === 'đau' ? ' vì đau' : ''}</p>
          {done.length > 0 && (
            <p className="m-0 text-[13px] leading-[18px] text-chu-phu" data-testid="exercise-skipped-sets">
              Đã ghi {done.length} hiệp: {doneList(done, exercise.unit, isSec)}.
              {live && target && target.load !== null && exercise.unit !== 'thân' ? ` Buổi sau giữ ${loadBox(target.load, exercise.unit)}.` : ''}
            </p>
          )}
          {/* Chế độ sửa: bỏ bài không đổi được (bộ sửa chỉ đổi hiệp và câu trả lời còn sức), và "buổi sau" là chuyện của khối hệ quả. */}
          {live && (
            <TextAction onClick={onUnskip} data-testid="unskip">
              Làm lại bài này
            </TextAction>
          )}
        </div>
      ) : (
        <div className={live ? 'mt-2' : 'mt-4'}>
          <SetTable
            log={log}
            unit={exercise.unit}
            isSec={isSec}
            previous={target?.previous ?? []}
            step={step}
            onTick={onTick}
            onEdit={onEdit}
            onStep={onStep}
            mode={mode}
            record={record}
            halo={halo}
            baseline={baseline}
            onAdd={onAdd}
            onRemove={onRemove}
            onSetMenu={onSetMenu}
          />
          {question && (
            // Tách khỏi "+ Thêm hiệp" bằng khoảng trống, không kẻ ngang (hệ soft); cách 12 để vùng chạm của chip không chạm nút trên.
            <div ref={live ? revealEffort : undefined} className="mt-3" data-testid="effort">
              <p className="m-0 text-[13px] leading-[18px] font-semibold" id="effort-q">
                {question}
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
