/**
 * Mục "Hiệp theo nhóm cơ" của tab Tiến bộ (trang phác mục 11): mỗi nhóm một hàng, mỗi hiệp một chấm. Chấm đặc là hiệp đã tập (kể
 * cả hiệp thêm), vòng rỗng là hiệp lịch còn lại trong tuần; số bên phải ("8/6") nói phần vượt. Nhóm có trong lịch mà chưa tập vẫn
 * hiện, để thấy nhóm bị bỏ quên. Chỉ vòng và chấm (PRODUCT mục 8), không vẽ hình cơ thể tô màu: chấm đếm được và so được với lịch.
 */
import { useMemo, useState } from 'react';
import { useUI } from '../../../app/ui';
import { addDays } from '../../../domain/dates';
import { muscleWeek, type MuscleRow } from '../../../domain/health/muscles';
import type { Plan, Session } from '../../../domain/health/types';
import { Segmented, SectionTitle } from '../../../ui/controls';

type Week = 'này' | 'trước';
const WEEKS: { value: Week; label: string }[] = [
  { value: 'này', label: 'Tuần này' },
  { value: 'trước', label: 'Tuần trước' },
];

function Row({ row }: { row: MuscleRow }) {
  const { title, done, planned } = row;
  return (
    <li className="flex min-h-7 items-center gap-3 py-1" data-testid="health-muscle" data-muscle={row.muscle ?? 'khác'}>
      <span className={`w-[76px] shrink-0 text-[13px] leading-[18px] font-semibold ${done === 0 ? 'text-chu-phu' : ''}`}>{title}</span>
      <span aria-hidden="true" className="flex min-w-0 flex-1 flex-wrap gap-1">
        {Array.from({ length: Math.max(done, planned) }, (_, i) => (
          <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < done ? 'bg-muc' : 'border border-chu-phu'}`} />
        ))}
      </span>
      <span className="shrink-0 text-[13px] leading-[18px] tabular" data-testid="health-muscle-count">
        <span className="sr-only">
          {done} trên {planned} hiệp
        </span>
        <span aria-hidden="true">
          <span className={done === 0 ? 'text-chu-phu' : 'font-semibold'}>{done}</span>
          <span className="text-chu-phu">/{planned}</span>
        </span>
      </span>
    </li>
  );
}

export function MuscleSection({ plans, planId, history }: { plans: readonly { id: string; plan: Plan }[]; planId: string; history: readonly Session[] }) {
  const { today } = useUI();
  const [week, setWeek] = useState<Week>('này');
  const data = useMemo(() => muscleWeek(plans, planId, history, week === 'này' ? today : addDays(today, -7), today), [plans, planId, history, week, today]);
  return (
    <section className="mb-6 flex flex-col" data-testid="health-muscles">
      <SectionTitle>Hiệp theo nhóm cơ</SectionTitle>
      <Segmented label="Chọn tuần" value={week} options={WEEKS} onChange={setWeek} className="mt-1 mb-2" />
      {!data || data.rows.length === 0 ? (
        <p className="m-0 text-[13px] leading-5 text-chu-phu">{week === 'này' ? 'Tuần này không có buổi nào trong lịch.' : 'Tuần trước không có buổi tập nào.'}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0" aria-label={`Số hiệp theo nhóm cơ, ${week === 'này' ? 'tuần này' : 'tuần trước'}`}>
          {data.rows.map((r) => (
            <Row key={r.title} row={r} />
          ))}
        </ul>
      )}
      {week === 'này' && data && data.rows.length > 0 && data.missing.length > 0 && (
        <p className="m-0 mt-1.5 text-[13px] leading-[18px] text-chu-phu" data-testid="health-muscle-missing">
          Lịch không có bài chính cho: {data.missing.join(', ')}
        </p>
      )}
    </section>
  );
}
