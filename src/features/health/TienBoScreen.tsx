/**
 * Tiến bộ của tracker Sức khỏe (D-120). Khối đầu (D-130): tượng cơ thể, cơ còn mệt thì đậm màu, và bộ đọc số của một nhóm (%
 * hồi phục, lúc đủ sức, chấm hiệp tuần này); chạm số mở bảng "cách tính". Dưới: dòng buổi (số buổi đã tập của chu kỳ, kèm chuỗi tuần
 * đủ buổi hay độ đều), Cân nặng (số, thay đổi, biểu đồ, vòng eo), Mức tạ từng bài (qua mọi chu kỳ, chạm xem từng buổi; bài chỉ có
 * ở lịch cũ gập lại), Kỷ lục chu kỳ. Mọi phép tính ở src/domain/health: recovery.ts, progress.ts, exerciseHistory.ts, muscles.ts.
 * Chưa tập xong buổi nào thì phần theo bài chỉ có lời mời.
 */
import { useMemo, useState } from 'react';
import { useUI } from '../../app/ui';
import { addDays, formatDMShort } from '../../domain/dates';
import { nextSession } from '../../domain/health/engine';
import { exerciseHistories } from '../../domain/health/exerciseHistory';
import { muscleWeek } from '../../domain/health/muscles';
import { consistency, cycleHero, cycleRecords, cycleStartDate, exerciseProgress, weekStreak, weekStreakLine } from '../../domain/health/progress';
import { figureLabel, figureState, mainsOf, needOrder, preselect, restedLine, uncountedLine, weekDots } from '../../domain/health/recovery';
import { MUSCLES, type Muscle, type Readiness } from '../../domain/health/types';
import { healthToday } from '../../domain/health/todayStatus';
import { EmptyState, SectionTitle } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { EmptyAction, EmptyBand } from '../../ui/SceneOrbit';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import { RecoveryField } from './figure/RecoveryField';
import { RecoverySheet } from './figure/RecoverySheet';
import { ExerciseHistorySheet } from './history/ExerciseHistorySheet';
import { ExerciseRows } from './history/ExerciseRows';
import { WeightSection } from './history/WeightSection';
import type { HealthTabProps } from './nav';
import { StorageNotice } from './StorageNotice';
import { UI_KEYS } from './store';
import { HEALTH_TONE } from './tone';
import { useNow, useRecovery, useReducedMotion } from './useRecovery';

const KHOE: Readiness = { kind: 'khỏe' };

/** Tượng đã lên màu tới buổi xong lúc nào (ms); null: chưa mở tượng lần nào (xoay một vòng). */
function readFigureSeen(): number | null {
  try {
    const v = localStorage.getItem(UI_KEYS.figure);
    return v === null ? null : Number(v) || 0;
  } catch {
    return 0;
  }
}

function writeFigureSeen(at: number): void {
  try {
    localStorage.setItem(UI_KEYS.figure, String(at));
  } catch {
    /* trình duyệt chặn lưu trữ: lần sau xoay lại, không sao */
  }
}

/**
 * `focus`: nhóm mở sẵn khi tới từ dòng hồi phục ở Hôm nay. `early`: "Tập sớm" đã lưu (`ngày|thứ tự buổi`), để dòng "Đủ sức" nói
 * "Hôm nay" đúng như màn Hôm nay.
 */
export function TienBoScreen({ health, goTab, focus = null, early = null }: HealthTabProps & { focus?: Muscle | null; early?: string | null }) {
  const { today } = useUI();
  const { plan, livePlan, sessions, metrics, history, liveScope, scope } = health;
  const [viewing, setViewing] = useState<string | null>(null);
  // Lịch kèm bài kho: bài đổi từ kho có tên và đơn vị đã chọn (kg hay nấc), không hiện mã kho.
  const records = useMemo(() => (plan ? cycleRecords(exerciseProgress(livePlan ?? plan.plan, sessions)) : []), [plan, livePlan, sessions]);
  const plans = liveScope.plans;
  const { current: list, past } = useMemo(() => exerciseHistories(plans ?? [], plan?.id ?? null, history, today), [plans, plan, history, today]);
  const [showPast, setShowPast] = useState(false);

  // ── Tượng: % hồi phục tính lại mỗi lần mở màn (D-130). ──
  const now = useNow();
  const rec = useRecovery(health, now);
  const reducedMotion = useReducedMotion();
  const [picked, setPicked] = useState<Muscle | null>(focus);
  const [noGL, setNoGL] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [fade, setFade] = useState(0);
  const [seen] = useState(readFigureSeen);
  const next = useMemo(() => (plan ? nextSession(plan.plan, history, KHOE, today, scope) : null), [plan, history, today, scope]);
  const live = livePlan ?? plan?.plan ?? null;
  const mains = useMemo(() => (live && next && !next.finished ? mainsOf(live, next.day.items.map((i) => i.exercise)) : []), [live, next]);
  const thisWeek = useMemo(() => (plan ? muscleWeek(plans ?? [], plan.id, history, today, today) : null), [plans, plan, history, today]);
  const lastWeek = useMemo(() => (plan ? muscleWeek(plans ?? [], plan.id, history, addDays(today, -7), today) : null), [plans, plan, history, today]);

  const header = <TrackerHeader />;

  // Đang tải: sân tượng giữ đủ chiều cao, trống (không khung xương nhấp nháy).
  if (!health.ready)
    return (
      <TabScroll
        testId="health-tienbo-scroll"
        tone={HEALTH_TONE}
        band={
          <>
            {header}
            <div aria-hidden="true" className="mt-1 -mb-2 h-[340px]" />
          </>
        }
      >
        {null}
      </TabScroll>
    );

  if (!plan || !live) {
    return (
      <TabScroll
        testId="health-tienbo-scroll"
        tone={HEALTH_TONE}
        paperClassName="pt-3"
        band={
          <>
            {header}
            <h1 className="sr-only">Tiến bộ</h1>
            <EmptyBand title="Chưa có lịch tập" />
          </>
        }
      >
        <StorageNotice error={health.storageError} />
        <EmptyAction text="Số liệu tập luyện hiện ở đây sau khi bạn nhập lịch và tập xong buổi đầu." action="Tạo lịch với Claude" onClick={() => goTab('kehoach')} />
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

  const state = figureState(rec);
  const auto = preselect(rec.groups, mains);
  const selected = state === 'chưa tập' ? null : (picked ?? auto);
  const group = selected ? rec.groups[MUSCLES.indexOf(selected)] : null;
  const latestAt = Math.max(0, ...rec.groups.map((g) => g.lastAt ?? 0));
  const nextName = next && !next.finished ? next.day.name : null;
  // Như trạng thái của Hôm nay (và chấm báo của vòng nhỏ): thứ tập, hay đã chạm "Tập sớm".
  const prefix = healthToday(plan.plan, sessions, today, early).sessionToday ? 'Hôm nay' : 'Buổi tới';
  const choose = (m: Muscle) => {
    if (state === 'chưa tập') return;
    if (m !== selected) setFade((k) => k + 1);
    setPicked(m);
  };
  const step = (dir: 1 | -1) => {
    const order = needOrder(rec.groups);
    const at = selected ? order.indexOf(selected) : -1;
    choose(order[at < 0 ? (dir > 0 ? 0 : order.length - 1) : (at + dir + order.length) % order.length]);
  };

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
            <RecoveryField
              state={state}
              groups={rec.groups}
              now={now}
              selected={selected}
              auto={selected !== null && selected === auto}
              week={selected ? weekDots(thisWeek, live, selected) : null}
              firstWeek={rec.sessions < 3}
              restedLine={nextName ? restedLine(prefix, nextName, mains) : null}
              noGL={noGL}
              reducedMotion={reducedMotion}
              intro={seen === null}
              colorIn={latestAt > (seen ?? 0)}
              label={figureLabel(rec)}
              fade={fade}
              onPick={choose}
              onStep={step}
              onOpen={() => setSheetOpen(true)}
              onFigureReady={() => writeFigureSeen(latestAt)}
              onUnsupported={() => setNoGL(true)}
            />
          </>
        }
      >
        <StorageNotice error={health.storageError} />
        {state !== 'chưa tập' &&
          (streak ? (
            <p className="m-0 mb-6 flex min-h-14 items-center gap-3 rounded-[20px] bg-cuc-quang-nhat px-4 py-3 text-[15px] leading-5 font-semibold" data-testid="health-sessions-line">
              <Icon name="flame" size={22} className="shrink-0 text-thu" />
              <span>
                <span className="tabular" data-testid="health-done-total">
                  {hero.done}
                </span>{' '}
                buổi · <span data-testid="health-streak">{streak}</span>
              </span>
            </p>
          ) : (
            <p className="m-0 mb-6 flex min-h-14 flex-col justify-center rounded-[20px] bg-cuc-quang-nhat px-4 py-3 text-[13px] leading-[18px]" data-testid="health-sessions-line">
              <span className="font-semibold">
                <span className="tabular" data-testid="health-done-total">
                  {hero.done}
                </span>{' '}
                buổi đã tập
              </span>
              <span data-testid="health-steady">{steady.text}</span>
            </p>
          ))}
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
      {sheetOpen && group && <RecoverySheet group={group} now={now} lastWeek={weekDots(lastWeek, live, group.muscle)} uncounted={uncountedLine(rec)} onClose={() => setSheetOpen(false)} />}
    </>
  );
}
