/**
 * Tiến bộ của tracker Sức khỏe (D-120): số liệu từ nhật ký các buổi đã tập và cân nặng. Khối đầu: số buổi đã tập của chu kỳ,
 * độ đều theo tuần dương lịch. Dưới: chuỗi tuần đủ buổi (từ 2 tuần, v0.17.2), Hiệp theo nhóm cơ (v0.17.7), Cân nặng (số, thay đổi,
 * biểu đồ, vòng eo), Mức tạ từng bài (qua mọi chu kỳ, chạm xem từng buổi; bài chỉ có ở lịch cũ gập lại), Kỷ lục chu kỳ.
 * Mọi phép tính ở src/domain/health/progress.ts, exerciseHistory.ts và muscles.ts. Chưa tập xong buổi nào thì phần theo bài chỉ có lời mời.
 */
import { useMemo, useState } from 'react';
import { useUI } from '../../app/ui';
import { formatDMShort } from '../../domain/dates';
import { exerciseHistories } from '../../domain/health/exerciseHistory';
import { consistency, cycleHero, cycleRecords, cycleStartDate, exerciseProgress, weekStreak, weekStreakLine } from '../../domain/health/progress';
import { Button, EmptyState, SectionTitle } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import { ExerciseHistorySheet } from './history/ExerciseHistorySheet';
import { ExerciseRows } from './history/ExerciseRows';
import { MuscleSection } from './history/MuscleSection';
import { WeightSection } from './history/WeightSection';
import type { HealthTabProps } from './nav';
import { StorageNotice } from './StorageNotice';
import { HEALTH_TONE } from './tone';

export function TienBoScreen({ health, goTab }: HealthTabProps) {
  const { today } = useUI();
  const { plan, livePlan, sessions, metrics, history, liveScope } = health;
  const [viewing, setViewing] = useState<string | null>(null);
  // Lịch kèm bài kho: bài đổi từ kho có tên và đơn vị đã chọn (kg hay nấc), không hiện mã kho.
  const records = useMemo(() => (plan ? cycleRecords(exerciseProgress(livePlan ?? plan.plan, sessions)) : []), [plan, livePlan, sessions]);
  const plans = liveScope.plans;
  const { current: list, past } = useMemo(() => exerciseHistories(plans ?? [], plan?.id ?? null, history, today), [plans, plan, history, today]);
  const [showPast, setShowPast] = useState(false);
  const header = <TrackerHeader />;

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
  // Chuỗi tính trên buổi của mọi lịch: đổi sang chu kỳ mới không làm đứt chuỗi.
  const streak = weekStreakLine(weekStreak(plan.plan, health.history, today, health.plans));
  const viewed = viewing ? [...list, ...past].find((p) => p.exercise.id === viewing) : undefined;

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
            {/* Có chuỗi tuần thì thẻ chuỗi đã nói chuyện đều đặn: không nói hai lần. */}
            {!streak && (
              <p className="m-0 text-[13px] leading-[18px]" data-testid="health-steady">
                {steady.text}
              </p>
            )}
          </>
        }
      >
        <StorageNotice error={health.storageError} />
        {streak && (
          <p className="m-0 mb-6 flex min-h-14 items-center gap-3 rounded-[20px] bg-cuc-quang-nhat px-4 py-3 text-[15px] leading-5 font-semibold" data-testid="health-streak">
            <Icon name="flame" size={22} className="shrink-0 text-thu" />
            {streak}
          </p>
        )}
        {history.length > 0 && <MuscleSection plans={plans ?? []} planId={plan.id} history={history} />}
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
        {past.length > 0 && (
          <section className="mt-4 flex flex-col" data-testid="health-past">
            <h2 className="m-0">
              <button type="button" onClick={() => setShowPast((o) => !o)} aria-expanded={showPast} aria-controls="health-past-list" className="press flex min-h-11 w-full items-center justify-between text-left text-[13px] leading-[18px] font-semibold" data-testid="health-past-toggle">
                Bài của chu kỳ trước ({past.length})
                <Icon name="down" size={16} stroke={2.4} className={`text-chu-phu ${showPast ? 'rotate-180' : ''}`} />
              </button>
            </h2>
            <div id="health-past-list" hidden={!showPast}>
              <ExerciseRows list={past} onOpen={setViewing} label="Bài của chu kỳ trước" />
            </div>
          </section>
        )}
      </TabScroll>
      {viewed && <ExerciseHistorySheet history={viewed} onClose={() => setViewing(null)} />}
    </>
  );
}
