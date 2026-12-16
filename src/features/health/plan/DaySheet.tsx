/**
 * Bảng một buổi của lịch: các bài với mức theo lịch ("3 × 10–12 · 60 kg") và dụng cụ; chạm một bài mở bảng chi tiết (hình lớn,
 * ý hướng dẫn, vùng cơ, tên các bài thay thế). Đây là mức theo lịch gốc, chưa qua năm luật; mức hôm nay xem ở màn Hôm nay.
 */
import { useState } from 'react';
import { itemDetailLine } from '../../../domain/health/planView';
import type { Exercise, Plan, PlanDay, PlanItem } from '../../../domain/health/types';
import { exerciseIn, regionList } from '../../../domain/health/view';
import { Icon } from '../../../ui/Icon';
import { Sheet } from '../../../ui/Sheet';
import { ExerciseThumb } from '../ExerciseThumb';

export function DaySheet({ plan, day, onClose }: { plan: Plan; day: PlanDay; onClose: () => void }) {
  const [open, setOpen] = useState<{ item: PlanItem; exercise: Exercise } | null>(null);
  return (
    <>
      <Sheet title={day.name} onClose={onClose}>
        {/* D-133: các bài là một nhóm dòng trong thẻ trắng bo 20, không kẻ. */}
        <ul className="card m-0 flex list-none flex-col rounded-[20px] px-0 py-1" aria-label={`Bài của ${day.name}`}>
          {day.items.map((item, i) => {
            const ex = exerciseIn(plan, item.exercise);
            return (
              <li key={`${item.exercise}-${i}`}>
                <button type="button" onClick={() => setOpen({ item, exercise: ex })} className="press flex w-full items-center gap-3 py-2.5 pr-3.5 pl-3 text-left text-muc active:bg-muc/[0.05]" data-testid="health-plan-item">
                  <ExerciseThumb exercise={ex} decorative />
                  <span className="flex min-w-0 flex-1 flex-col justify-center">
                    <span className="text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]">{ex.name}</span>
                    <span className="text-[13px] leading-[18px] text-chu-phu tabular">{itemDetailLine(item, ex)}</span>
                  </span>
                  <Icon name="forward" size={16} className="shrink-0" />
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>
      {open && <ExerciseSheet plan={plan} item={open.item} exercise={open.exercise} onClose={() => setOpen(null)} />}
    </>
  );
}

function ExerciseSheet({ plan, item, exercise, onClose }: { plan: Plan; item: PlanItem; exercise: Exercise; onClose: () => void }) {
  const alternatives = exercise.alternatives.map((id) => exerciseIn(plan, id).name);
  return (
    <Sheet title={exercise.name} onClose={onClose}>
      <div className="flex flex-col gap-3" data-testid="health-plan-exercise">
        <div className="flex justify-center">
          <ExerciseThumb exercise={exercise} size={208} />
        </div>
        <p className="m-0 text-[15px] leading-5 font-semibold tabular">
          {itemDetailLine(item, exercise)}
        </p>
        {exercise.cues.length > 0 && (
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-[15px] leading-5">
            {exercise.cues.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        )}
        {exercise.regions.length > 0 && <Detail label="Vùng cơ">{regionList(exercise.regions)}</Detail>}
        {alternatives.length > 0 && <Detail label="Bài thay thế">{alternatives.join(', ')}</Detail>}
      </div>
    </Sheet>
  );
}

function Detail({ label, children }: { label: string; children: string }) {
  return (
    <p className="m-0 text-[13px] leading-[18px] text-chu-phu">
      <span className="font-semibold text-muc">{label}: </span>
      {children}
    </p>
  );
}
