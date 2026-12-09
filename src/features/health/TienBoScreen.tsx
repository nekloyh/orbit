/**
 * Tiến bộ của tracker Sức khỏe (D-120): số liệu từ nhật ký các buổi đã tập và cân nặng. Khối đầu: số buổi đã tập của chu kỳ,
 * độ đều theo tuần dương lịch. Dưới: Cân nặng (số, thay đổi, biểu đồ), Mức tạ từng bài (chạm xem từng buổi), Kỷ lục chu kỳ.
 * Mọi phép tính ở src/domain/health/progress.ts. Chưa tập xong buổi nào thì phần theo bài chỉ có lời mời.
 */
import { useMemo, useState } from 'react';
import { useUI } from '../../app/ui';
import { formatDMShort } from '../../domain/dates';
import { consistency, cycleHero, cycleRecords, cycleStartDate, exerciseProgress } from '../../domain/health/progress';
import { Button, EmptyState, SectionTitle } from '../../ui/controls';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import { ExerciseHistorySheet } from './history/ExerciseHistorySheet';
import { ExerciseRows } from './history/ExerciseRows';
import { WeightSection } from './history/WeightSection';
import type { HealthTabProps } from './nav';
import { StorageNotice } from './StorageNotice';
import { HEALTH_TONE } from './tone';

export function TienBoScreen({ health, goTab }: HealthTabProps) {
  const { today } = useUI();
  const { plan, sessions, metrics } = health;
  const [viewing, setViewing] = useState<string | null>(null);
  const list = useMemo(() => (plan ? exerciseProgress(plan.plan, sessions) : []), [plan, sessions]);
  const records = useMemo(() => cycleRecords(list), [list]);
  const header = <TrackerHeader name="Sức khỏe" tone="cuc-quang" />;

  if (!health.ready) return <TabScroll testId="health-tienbo-scroll" tone={HEALTH_TONE} band={header}>{null}</TabScroll>;

  if (!plan) {
    return (
      <TabScroll
        testId="health-tienbo-scroll"
        tone={HEALTH_TONE}
        paperClassName="pt-3"
        band={
          <>
            {header}
            <h1 className="ten-man m-0 mt-1">Tiến bộ</h1>
          </>
        }
      >
        <StorageNotice error={health.storageError} />
        <EmptyState title="Chưa có lịch tập" text="Số liệu tập luyện hiện ở đây sau khi bạn nhập lịch và tập xong buổi đầu." action={<Button onClick={() => goTab('kehoach')}>Tạo lịch với Claude</Button>} />
        <div className="mt-6">
          <WeightSection metrics={metrics} cycleStart={today} />
        </div>
      </TabScroll>
    );
  }

  const hero = cycleHero(plan.plan, sessions);
  const steady = consistency(sessions, plan.plan.schedule.daysPerWeek, today);
  const viewed = viewing ? list.find((p) => p.exercise.id === viewing) : undefined;

  return (
    <>
      <TabScroll
        testId="health-tienbo-scroll"
        tone={HEALTH_TONE}
        paperClassName="pt-3"
        band={
          <>
            {header}
            <h1 className="sr-only">Tiến bộ</h1>
            <span className="so-lon mt-1 tabular" data-testid="health-done-total">
              {hero.done}
            </span>
            <p className="m-0 mt-1.5 text-[13px] leading-[18px] font-semibold">buổi đã tập</p>
            <p className="m-0 text-[13px] leading-[18px]" data-testid="health-steady">
              {steady.text}
            </p>
          </>
        }
      >
        <StorageNotice error={health.storageError} />
        <WeightSection metrics={metrics} cycleStart={cycleStartDate(plan.plan, sessions)} />
        {list.length === 0 ? (
          <div className="mt-6">
            <EmptyState title="Tập xong buổi đầu, số liệu sẽ hiện ở đây" text="Mức tạ từng bài, kỷ lục và độ đều đặn tính từ nhật ký các buổi đã tập." />
          </div>
        ) : (
          <>
            <section className="mt-6 flex flex-col" data-testid="health-exercises">
              <SectionTitle>Mức tạ từng bài</SectionTitle>
              <ExerciseRows list={list} onOpen={setViewing} />
            </section>
            {records.length > 0 && (
              <section className="mt-6 flex flex-col" data-testid="health-records">
                <SectionTitle>Kỷ lục chu kỳ này</SectionTitle>
                <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                  {records.map((r) => (
                    <li key={r.exercise} className="text-[15px] leading-5 tabular [overflow-wrap:anywhere]" data-testid="health-record">
                      <span className="font-semibold">{r.name}</span>: {r.text} <span className="text-[13px] text-chu-phu">({formatDMShort(r.date, today)})</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </TabScroll>
      {viewed && <ExerciseHistorySheet progress={viewed} onClose={() => setViewing(null)} />}
    </>
  );
}
