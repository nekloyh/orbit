/**
 * Lịch của tracker Sức khỏe (D-120): thấy ngay đã tập gì và sắp tới gì, theo tuần của chu kỳ. Tiến độ tính theo số buổi, không theo
 * ngày: buổi thứ k thuộc tuần `floor(k / daysPerWeek) + 1` (src/domain/health/progress.ts). Khối đầu: tên chu kỳ, "7/18" bằng số
 * chính, "Tuần 3/6", thanh tiến độ một đoạn mỗi tuần. Dưới: mỗi tuần một khối, tuần của buổi kế tiếp mở sẵn, các tuần khác gập
 * thành một dòng. Chạm buổi đã tập mở Nhật ký buổi.
 */
import { useMemo, useState } from 'react';
import { useUI } from '../../app/ui';
import { breakLine, buildWeeks, cycleHero, weekLine } from '../../domain/health/progress';
import { Button, EmptyState } from '../../ui/controls';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import { SessionLogSheet } from './history/SessionLogSheet';
import { WeekBlockView } from './history/WeekBlockView';
import type { HealthTabProps } from './nav';
import { StorageNotice } from './StorageNotice';
import { HEALTH_TONE } from './tone';

export function LichScreen({ health, goTab }: HealthTabProps) {
  const { today } = useUI();
  const { plan, sessions } = health;
  // Tuần người dùng đã mở hay gập tay; chưa chạm thì tuần của buổi kế tiếp mở, các tuần khác gập.
  const [toggled, setToggled] = useState<Record<number, boolean>>({});
  const [viewing, setViewing] = useState<string | null>(null);
  const weeks = useMemo(() => (plan ? buildWeeks(plan.plan, sessions) : []), [plan, sessions]);
  const hero = useMemo(() => (plan ? cycleHero(plan.plan, sessions) : null), [plan, sessions]);
  const header = <TrackerHeader name="Sức khỏe" tone="cuc-quang" />;

  if (!health.ready) return <TabScroll testId="health-lich-scroll" tone={HEALTH_TONE} band={header}>{null}</TabScroll>;

  if (!plan || !hero) {
    return (
      <TabScroll
        testId="health-lich-scroll"
        tone={HEALTH_TONE}
        paperClassName="pt-3"
        band={
          <>
            {header}
            <h1 className="ten-man m-0 mt-1">Lịch</h1>
          </>
        }
      >
        <StorageNotice error={health.storageError} />
        <EmptyState
          title="Chưa có lịch tập"
          text="Lịch tập hiện theo tuần ở đây sau khi bạn nhập lịch do Claude soạn."
          action={<Button onClick={() => goTab('kehoach')}>Tạo lịch với Claude</Button>}
        />
      </TabScroll>
    );
  }

  const viewed = viewing ? sessions.find((s) => s.id === viewing && s.status === 'xong') : undefined;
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
            <span className="so-lon tabular" data-testid="health-cycle-count" aria-label={`Đã tập ${hero.done} trên ${hero.total} buổi`}>
              {hero.done}/{hero.total}
            </span>
            <p className="m-0 mt-1.5 text-[13px] leading-[18px] font-semibold" data-testid="health-week-line">
              {weekLine(hero)}
            </p>
            <WeekBar weeks={weeks} />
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
      {viewed && <SessionLogSheet plan={plan.plan} session={viewed} sessions={sessions} onClose={() => setViewing(null)} />}
    </>
  );
}

/** Thanh tiến độ cả chu kỳ: một đoạn mỗi tuần, đoạn đầy theo số buổi đã tập của tuần đó. */
function WeekBar({ weeks }: { weeks: { week: number; done: number; total: number }[] }) {
  if (weeks.length === 0) return null;
  const done = weeks.reduce((s, w) => s + w.done, 0);
  const total = weeks.reduce((s, w) => s + w.total, 0);
  return (
    <div className="mt-3 flex gap-1" role="progressbar" aria-label="Tiến độ theo tuần" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} data-testid="health-week-bar">
      {weeks.map((w) => (
        <span key={w.week} className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muc/[0.08]">
          <span className="block h-full rounded-full bg-thu" style={{ width: `${(w.done / Math.max(1, w.total)) * 100}%` }} />
        </span>
      ))}
    </div>
  );
}
