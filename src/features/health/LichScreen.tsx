/**
 * Lịch của tracker Sức khỏe (D-120): thấy ngay đã tập gì và sắp tới gì, theo tuần của chu kỳ. Tiến độ tính theo số buổi, không theo
 * ngày: buổi thứ k thuộc tuần `floor(k / daysPerWeek) + 1` (src/domain/health/progress.ts). Khối đầu (D-131): tên chu kỳ, vòng chu
 * kỳ (một cung = số buổi đã tập, chấm ở buổi kế tiếp) với "7/18" ở giữa, dưới vòng "Tuần 3/6 · Đúng quỹ đạo · tuần 6 tập nhẹ"
 * (nhịp ở src/domain/health/cycle.ts). Hết chu kỳ thì chạm vòng mở lại "Hết vòng chu kỳ". Dưới: mỗi tuần một khối, tuần của buổi
 * kế tiếp mở sẵn, các tuần khác gập thành một dòng. Chạm buổi đã tập mở Nhật ký buổi; từ đó sửa được buổi (chặng 1 mục 7,
 * history/EditFlow.tsx). Chưa có lịch: màn trống chung (vòng chưa có chấm, một câu, một nút).
 */
import { useMemo, useState } from 'react';
import { useUI } from '../../app/ui';
import { cycleLine, cyclePace } from '../../domain/health/cycle';
import { breakLine, buildWeeks, cycleHero } from '../../domain/health/progress';
import { CycleOrbit, EmptyAction, EmptyBand } from '../../ui/SceneOrbit';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import { EditFlow } from './history/EditFlow';
import { WeekBlockView } from './history/WeekBlockView';
import type { HealthTabProps } from './nav';
import { StorageNotice } from './StorageNotice';
import { HEALTH_TONE } from './tone';

/** `onCycleEnd`: mở lại "Hết vòng chu kỳ" (HealthShell giữ màn đó). */
export function LichScreen({ health, goTab, onCycleEnd }: HealthTabProps & { onCycleEnd: () => void }) {
  const { today } = useUI();
  const { plan, sessions } = health;
  // Tuần người dùng đã mở hay gập tay; chưa chạm thì tuần của buổi kế tiếp mở, các tuần khác gập.
  const [toggled, setToggled] = useState<Record<number, boolean>>({});
  const [viewing, setViewing] = useState<string | null>(null);
  const weeks = useMemo(() => (plan ? buildWeeks(plan.plan, sessions) : []), [plan, sessions]);
  const hero = useMemo(() => (plan ? cycleHero(plan.plan, sessions) : null), [plan, sessions]);
  const line = useMemo(() => (plan && hero ? cycleLine(plan.plan, hero, cyclePace(plan.plan, sessions, today)) : null), [plan, hero, sessions, today]);
  const header = <TrackerHeader />;

  if (!health.ready) return <TabScroll testId="health-lich-scroll" tone={HEALTH_TONE} band={header}>{null}</TabScroll>;

  if (!plan || !hero || !line) {
    return (
      <TabScroll
        testId="health-lich-scroll"
        tone={HEALTH_TONE}
        paperClassName="pt-3"
        band={
          <>
            {header}
            <h1 className="sr-only">Lịch</h1>
            <EmptyBand title="Chưa có lịch tập" />
          </>
        }
      >
        <StorageNotice error={health.storageError} />
        <EmptyAction text="Lịch tập hiện theo tuần ở đây sau khi bạn nhập lịch do Claude soạn." action="Tạo lịch với Claude" onClick={() => goTab('kehoach')} />
      </TabScroll>
    );
  }

  // Nghỉ tính trên buổi của mọi lịch (vừa tập lịch khác thì không phải nghỉ).
  const rest = breakLine(health.history, today);

  return (
    <>
      <TabScroll
        testId="health-lich-scroll"
        tone={HEALTH_TONE}
        paperClassName="pt-3"
        band={
          <>
            {header}
            <h1 className="sr-only">Lịch</h1>
            <div className="mt-0.5 text-[15px] leading-5 text-balance [overflow-wrap:anywhere]" data-testid="health-cycle-title">
              Chu kỳ: {plan.plan.title}
            </div>
            {/* Vòng tràn hết bề ngang khối đầu như Tổng quan; số ở giữa vòng. Hết chu kỳ thì vòng là nút mở lại Hết vòng chu kỳ. */}
            <div className="relative -mx-4 mt-1">
              {hero.finished ? (
                <button type="button" onClick={onCycleEnd} aria-label="Xem lại Hết vòng chu kỳ" className="block w-full active:opacity-80" data-testid="health-cycle-ring">
                  <CycleOrbit done={hero.done} total={hero.total} />
                </button>
              ) : (
                <CycleOrbit done={hero.done} total={hero.total} />
              )}
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <div className="text-[13px] leading-[18px] text-chu-phu" aria-hidden="true">
                  Đã tập
                </div>
                <span className="so-lon tabular whitespace-nowrap" data-testid="health-cycle-count" aria-label={`Đã tập ${hero.done} trên ${hero.total} buổi`}>
                  {hero.done}/{hero.total}
                </span>
              </div>
            </div>
            <p className="m-0 mt-1 text-center text-[13px] leading-[18px] text-balance tabular" data-testid="health-week-line">
              <b className="font-semibold">{line.week}</b>
              {line.pace && ` · ${line.pace}`}
              {line.light && <span className="text-chu-phu">{` · ${line.light}`}</span>}
            </p>
          </>
        }
      >
        <StorageNotice error={health.storageError} />
        {rest && (
          <p className="m-0 mb-1 text-[13px] leading-5 font-semibold" data-testid="health-break">
            {rest}
          </p>
        )}
        <div className="flex flex-col" data-testid="health-weeks">
          {weeks.map((w) => (
            <WeekBlockView
              key={w.week}
              block={w}
              open={toggled[w.week] ?? w.current}
              onToggle={() => setToggled((t) => ({ ...t, [w.week]: !(t[w.week] ?? w.current) }))}
              onOpenSession={setViewing}
            />
          ))}
        </div>
      </TabScroll>
      {viewing && <EditFlow key={viewing} health={health} sessionId={viewing} start={{ kind: 'log' }} onClose={() => setViewing(null)} />}
    </>
  );
}
