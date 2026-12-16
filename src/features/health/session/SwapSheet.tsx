/**
 * Bảng Đổi bài (trang phác chặng 1, mục 6): một bảng, một lần cuộn, theo các phần của library.swapChoices.
 * - "Trong lịch": bài thay thế lịch ghi (và bài theo lịch khi dòng đang tập bài khác), mỗi bài một dòng có hình 44.
 * - "Cùng nhóm: vai", rồi các nhóm khác dưới tiêu đề 13 px: lưới 2 cột có hình, vì đứng trong phòng tập người ta nhận ra máy
 *   bằng mắt và hình hai tư thế cần bề ngang. Không hàng lọc, không ô tìm: 30 bài xếp theo nhóm cơ, một lần cuộn là đủ.
 * Bài đã có trong buổi: thẻ mờ, ghi "Đã có trong buổi", chạm không được. Chạm một bài là đổi; màn cha đóng bảng.
 * Hình lấy từ đúng nguồn của ExerciseArt và ExerciseThumb (view.exerciseSvg, luôn qua <img> với đường dẫn data:).
 */
import { useMemo } from 'react';
import type { SwapChoice, SwapSection } from '../../../domain/health/library';
import { svgDataUrl } from '../../../domain/health/svg';
import type { Equipment, Exercise } from '../../../domain/health/types';
import { exerciseSvg, initialOf } from '../../../domain/health/view';
import { GROUP } from '../../../ui/Group';
import { Sheet } from '../../../ui/Sheet';
import { ExerciseThumb } from '../ExerciseThumb';
import { CLOSE_IN_TITLE } from './MenuSheet';

const EQUIPMENT_LABEL: Record<Equipment, string> = { máy: 'Máy', cáp: 'Cáp', 'tạ đơn': 'Tạ đơn', 'tạ đòn': 'Tạ đòn', 'thân người': 'Thân người' };

/** Dòng dưới tên trong thẻ: "Máy", "Tạ đơn · đã dùng"; bài đã có trong buổi thì nói vậy. */
function cardDetail(c: SwapChoice): string {
  if (c.state !== 'ok') return 'Đã có trong buổi';
  return `${EQUIPMENT_LABEL[c.exercise.equipment] ?? c.exercise.equipment}${c.used ? ' · đã dùng' : ''}`;
}

/** Hình của thẻ: ô nền Cực quang nhạt cao 88, hình hai tư thế nằm giữa. Tên đã hiện ngay dưới nên alt rỗng. */
function CardArt({ exercise }: { exercise: Pick<Exercise, 'id' | 'name' | 'image'> }) {
  const src = useMemo(() => {
    const svg = exerciseSvg(exercise);
    return svg ? svgDataUrl(svg) : null;
  }, [exercise]);
  return (
    <span className="flex h-[88px] w-full items-center justify-center overflow-hidden rounded-2xl bg-cuc-quang-nhat text-thu">
      {src ? (
        <img src={src} alt="" draggable={false} decoding="async" className="block h-full max-w-full object-contain py-[7px]" />
      ) : (
        <span className="ten-man tabular leading-none" aria-hidden="true">
          {initialOf(exercise.name)}
        </span>
      )}
    </span>
  );
}

function Card({ choice, onPick }: { choice: SwapChoice; onPick: (ex: Exercise) => void }) {
  const off = choice.state !== 'ok';
  return (
    <button
      type="button"
      disabled={off}
      onClick={() => onPick(choice.exercise)}
      className="press flex min-w-0 flex-col items-stretch gap-1.5 text-left"
      data-testid="swap-option"
      data-exercise={choice.exercise.id}
      data-state={choice.state}
    >
      <span className={off ? 'opacity-40' : undefined}>
        <CardArt exercise={choice.exercise} />
      </span>
      <span className="flex flex-col">
        <span className={`line-clamp-2 text-[13px] leading-[18px] font-semibold text-muc [overflow-wrap:anywhere] ${off ? 'opacity-40' : ''}`}>{choice.exercise.name}</span>
        <span className="text-[13px] leading-[18px] text-chu-phu">{cardDetail(choice)}</span>
      </span>
    </button>
  );
}

function PlanRow({ choice, planned, onPick }: { choice: SwapChoice; planned: string; onPick: (ex: Exercise) => void }) {
  const off = choice.state !== 'ok';
  const detail = off ? 'Đã có trong buổi' : choice.exercise.id === planned ? 'Bài theo lịch' : 'Bài thay thế của lịch';
  return (
    <button
      type="button"
      disabled={off}
      onClick={() => onPick(choice.exercise)}
      className="press flex min-h-14 w-full items-center gap-3 py-1.5 pr-3.5 pl-3 text-left active:bg-muc/[0.05]"
      data-testid="swap-option"
      data-exercise={choice.exercise.id}
      data-state={choice.state}
    >
      <span className={off ? 'opacity-40' : undefined}>
        <ExerciseThumb exercise={choice.exercise} size={44} decorative />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className={`text-[15px] leading-5 font-semibold text-muc ${off ? 'opacity-40' : ''}`}>{choice.exercise.name}</span>
        <span className="text-[13px] leading-[18px] text-chu-phu">{detail}</span>
      </span>
    </button>
  );
}

export function SwapSheet({
  sections,
  planned,
  onPick,
  onClose,
}: {
  /** library.swapChoices(livePlan, session, li, { setups, history }). */
  sections: readonly SwapSection[];
  /** Bài theo lịch của dòng (ExerciseLog.planned): dòng "Bài theo lịch" ở phần Trong lịch. */
  planned: string;
  /** Bài được chọn (bài của lịch, hay bài kho dựng bằng libraryExercise): withExercise rồi swapTarget ở màn cha. */
  onPick: (exercise: Exercise) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title="Đổi bài" onClose={onClose} footer={CLOSE_IN_TITLE}>
      {sections.length === 0 && <p className="m-0 text-[15px] leading-[22px] text-chu-phu">Không có bài nào để đổi.</p>}
      {sections.map((s, k) => (
        <section key={`${s.kind}-${s.muscle ?? ''}`} aria-label={s.title} data-testid="swap-section" data-kind={s.kind}>
          <h3 className={`m-0 mb-1.5 text-[13px] leading-[18px] font-semibold ${k === 0 ? 'mt-1' : 'mt-3.5'}`}>{s.title}</h3>
          {s.kind === 'lịch' ? (
            // D-133: bài trong lịch là một nhóm dòng trong thẻ trắng bo 20, không kẻ.
            <div className={GROUP}>
              {s.choices.map((c) => (
                <PlanRow key={c.exercise.id} choice={c} planned={planned} onPick={onPick} />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-x-2.5 gap-y-3">
              {s.choices.map((c) => (
                <Card key={c.exercise.id} choice={c} onPick={onPick} />
              ))}
            </div>
          )}
        </section>
      ))}
    </Sheet>
  );
}
