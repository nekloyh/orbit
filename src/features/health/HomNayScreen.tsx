/**
 * Hôm nay của tracker Sức khỏe (D-120): buổi tập tiếp theo theo số buổi đã tập (không theo lịch ngày), đã qua năm luật.
 * Khối đầu: ngày, "buổi 7/18", tên buổi bằng số chính, số bài và phút ước; câu hỏi sẵn sàng (Khỏe · Hơi mệt · Đau…), đổi là
 * tính lại ngay. Dưới: mỗi đề bài một dòng (hình, tên, số hiệp × lần · mức, số chỉnh máy, lý do màu Cực quang), bài bị bỏ ở
 * cuối. Một nút Đêm "Bắt đầu buổi" / "Tiếp tục buổi" nổi trên thanh tab.
 */
import { useMemo, useState } from 'react';
import { useSaveFailed } from '../../app/once';
import { useUI } from '../../app/ui';
import { dayHeadingParts } from '../../domain/dates';
import { formatTarget, nextSession } from '../../domain/health/engine';
import { exportLog } from '../../domain/health/texts';
import { logStatus, targetsForLogs, visibleIndexes } from '../../domain/health/sessionView';
import type { Exercise, Readiness, Region, Session, Target } from '../../domain/health/types';
import { bigDayName, cycleEndLine, exerciseIn, painChipLabel, sessionSummary, setupText } from '../../domain/health/view';
import { Button, EmptyState, TextAction } from '../../ui/controls';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import { ExerciseThumb } from './ExerciseThumb';
import { type HealthTabProps, openImport, openSession } from './nav';
import { useCopy } from './plan/useCopy';
import { RegionSheet } from './RegionSheet';
import { healthStore } from './store';
import { StorageNotice } from './StorageNotice';
import { HEALTH_TONE } from './tone';

export function HomNayScreen({ health, goTab, readiness, onReadiness }: HealthTabProps & { readiness: Readiness; onReadiness: (r: Readiness) => void }) {
  const ui = useUI();
  const { today } = ui;
  const { plan, sessions, history, scope, activeSession, setups } = health;
  // Buổi đang tập dở thì đề bài theo câu trả lời lúc bắt đầu: danh sách ở đây khớp với màn Đang tập.
  const asked = activeSession?.readiness ?? readiness;
  // Buổi của mọi lịch: nghỉ dài tính trên mọi lịch, mức tạ mang qua chu kỳ trước (luật tự lọc theo `scope`).
  const next = useMemo(() => (plan ? nextSession(plan.plan, history, asked, today, scope) : null), [plan, history, asked, today, scope]);
  const [regionsOpen, setRegionsOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const failed = useSaveFailed();
  const { copied, copy, sheet: copySheet } = useCopy();
  const { detail } = dayHeadingParts(today, today);

  const start = async () => {
    if (!plan || !next || starting) return;
    setStarting(true);
    try {
      const s = activeSession ?? (await healthStore.startSession(plan.id, next, readiness, today));
      openSession(ui, s.id);
    } catch (e) {
      failed(e);
    } finally {
      setStarting(false);
    }
  };

  const header = <TrackerHeader name="Sức khỏe" tone="cuc-quang" />;

  if (!health.ready) return <TabScroll testId="health-homnay-scroll" tone={HEALTH_TONE} band={header}>{null}</TabScroll>;

  if (!plan || !next) {
    return (
      <TabScroll
        testId="health-homnay-scroll"
        tone={HEALTH_TONE}
        paperClassName="pt-3"
        band={
          <>
            {header}
            <div className="mt-0.5 text-[15px] leading-5">Hôm nay · {detail}</div>
          </>
        }
      >
        <StorageNotice error={health.storageError} />
        <EmptyState
          title="Chưa có lịch tập"
          text="Nhờ Claude soạn lịch cho 4–6 tuần từ lời nhắc mẫu, rồi dán vào app. App dẫn từng buổi và tự chỉnh mức tạ."
          action={<Button onClick={() => goTab('kehoach')}>Tạo lịch với Claude</Button>}
        />
      </TabScroll>
    );
  }

  if (next.finished) {
    return (
      <TabScroll
        testId="health-homnay-scroll"
        tone={HEALTH_TONE}
        paperClassName="pt-3"
        band={
          <>
            {header}
            <div className="mt-0.5 text-[15px] leading-5">Hôm nay · {detail}</div>
            <span className="so-lon tabular" data-testid="health-done-count">
              {next.total}/{next.total}
            </span>
            <p className="m-0 mt-1.5 text-[13px] leading-[18px] font-semibold">Hết chu kỳ</p>
          </>
        }
      >
        <StorageNotice error={health.storageError} />
        <EmptyState
          title="Soạn chu kỳ sau với Claude"
          text="Chép nhật ký cả chu kỳ, dán vào Claude, rồi nhập lịch Claude gửi."
          action={
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Button onClick={() => copy('log', exportLog({ plan: plan.plan, sessions, metrics: health.metrics, setups }), 'Chép nhật ký')} data-testid="health-copy-log">
                {copied === 'log' ? 'Đã chép' : 'Chép nhật ký cho Claude'}
              </Button>
              <TextAction onClick={() => openImport(ui)} data-testid="health-import-new">
                Nhập lịch mới
              </TextAction>
            </div>
          }
        />
        {copySheet}
      </TabScroll>
    );
  }

  const exercise = (id: string) => exerciseIn(plan.plan, id);
  const endLine = cycleEndLine(next.index, next.total);
  const busy = activeSession !== null;
  const pain = asked.kind === 'đau' ? asked.regions : [];
  // Đang tập dở: danh sách theo chính buổi đó (bài đã đổi, đã dời xuống cuối, đã bỏ, số hiệp đã tích), khớp màn Đang tập.
  const rows: Row[] = activeSession
    ? sessionRows(activeSession, targetsForLogs(plan.plan, history, activeSession, health.plans), exercise)
    : next.targets.map((t, i) => ({ key: `${t.planned}-${i}`, exercise: exercise(t.exercise), target: t }));

  return (
    <>
      <TabScroll
        testId="health-homnay-scroll"
        tone={HEALTH_TONE}
        paperClassName="pt-3"
        band={
          <>
            {header}
            <div className="mt-0.5 text-[15px] leading-5" data-testid="health-today-line">
              Hôm nay · {detail} · buổi {next.index + 1}/{next.total}
            </div>
            <h1 className={`${bigDayName(next.day.name) ? 'so-lon' : 'ten-man mt-1'} m-0 [overflow-wrap:anywhere]`} data-testid="health-day-name">
              {next.day.name}
            </h1>
            <p className="m-0 mt-1.5 text-[13px] leading-[18px] font-semibold" data-testid="health-summary">
              {sessionSummary(next.targets)}
              {next.deload ? ' · tuần nhẹ' : ''}
            </p>
            <p className="m-0 mt-4 text-[13px] leading-[18px] font-semibold" id="health-ready-q">
              Hôm nay thấy thế nào?
            </p>
            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-labelledby="health-ready-q">
              <ReadyChip pressed={asked.kind === 'khỏe'} disabled={busy} onClick={() => onReadiness({ kind: 'khỏe' })}>
                Khỏe
              </ReadyChip>
              <ReadyChip pressed={asked.kind === 'mệt'} disabled={busy} onClick={() => onReadiness({ kind: 'mệt' })}>
                Hơi mệt
              </ReadyChip>
              <ReadyChip pressed={asked.kind === 'đau'} disabled={busy} onClick={() => setRegionsOpen(true)} popup>
                {painChipLabel(asked)}
              </ReadyChip>
            </div>
            {busy && <p className="m-0 mt-2 text-[13px] leading-[18px]">Buổi này đang tập dở.</p>}
          </>
        }
      >
        <StorageNotice error={health.storageError} />
        {endLine && (
          <p className="phu m-0 mb-1 text-chu-phu" data-testid="health-cycle-end">
            {endLine}
          </p>
        )}
        <ul className="m-0 flex list-none flex-col p-0" aria-label="Bài hôm nay">
          {rows.map(({ key, exercise: ex, target: t, status }) => {
            const setup = setupText(ex, setups);
            const line = [t ? formatTarget(t) : null, setup, status].filter(Boolean).join(' · ');
            return (
              <li key={key} className="flex gap-3 py-2.5" data-testid="health-target">
                <ExerciseThumb exercise={ex} decorative />
                <div className="flex min-w-0 flex-1 flex-col justify-center">
                  <span className="text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]">{ex.name}</span>
                  {line && <span className="text-[13px] leading-[18px] text-chu-phu tabular">{line}</span>}
                  {t?.reasons.map((r, j) => (
                    <span key={j} className="text-[13px] leading-[18px] font-semibold text-thu" data-testid="health-reason">
                      {r.text}
                    </span>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
        {next.dropped.length > 0 && (
          <section className="mt-3 flex flex-col gap-1 border-t border-ke-nhat pt-3" aria-label="Bỏ hôm nay" data-testid="health-dropped">
            {next.dropped.map((d, i) => (
              <p key={`${d.planned}-${i}`} className="m-0 text-[13px] leading-[18px] text-chu-phu">
                {d.reason.text}
              </p>
            ))}
          </section>
        )}
        {/* Chỗ cho nút nổi: dòng cuối dừng trên nút, không bị nút che. */}
        <div aria-hidden="true" className="h-16 shrink-0" />
      </TabScroll>
      {next.targets.length > 0 && (
        <div className="pointer-events-none absolute inset-x-0 z-20 px-4" style={{ bottom: 'calc(var(--nav-bottom) + 68px)' }}>
          <div className="pointer-events-auto mx-auto max-w-lg">
            <Button block disabled={starting} onClick={() => void start()} data-testid="health-start">
              {busy ? 'Tiếp tục buổi' : 'Bắt đầu buổi'}
            </Button>
          </div>
        </div>
      )}
      {regionsOpen && (
        <RegionSheet
          initial={pain}
          onClose={() => setRegionsOpen(false)}
          onDone={(regions: Region[]) => {
            onReadiness({ kind: 'đau', regions });
            setRegionsOpen(false);
          }}
        />
      )}
    </>
  );
}

interface Row {
  key: string;
  exercise: Exercise;
  target: Target | null;
  /** Buổi đang tập dở: "xong", "2/3 hiệp", "đã bỏ". */
  status?: string;
}

/** Các dòng của buổi đang tập dở, theo thứ tự trong buổi; bài bị bỏ vì đau lúc bắt đầu không hiện (như màn Đang tập). */
function sessionRows(session: Session, targets: (Target | null)[], exercise: (id: string) => Exercise): Row[] {
  return visibleIndexes(session).map((i) => {
    const log = session.exercises[i];
    const st = logStatus(log);
    const done = log.sets.filter((x) => x.done).length;
    const status = st === 'xong' ? 'xong' : st === 'bỏ' ? 'đã bỏ' : st === 'dở' ? `${done}/${log.sets.length} hiệp` : undefined;
    return { key: `${log.planned}-${i}`, exercise: exercise(log.exercise), target: targets[i], status };
  });
}

/** Chip trả lời sẵn sàng: đang chọn là rãnh lõm ("đang ở đây"), chưa chọn là núm nổi. Cao 36, vùng chạm 46. */
function ReadyChip({ pressed, disabled, popup, onClick, children }: { pressed: boolean; disabled?: boolean; popup?: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-haspopup={popup ? 'dialog' : undefined}
      disabled={disabled}
      onClick={onClick}
      className={`press no-select relative h-9 shrink-0 rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap text-muc before:absolute before:inset-x-0 before:-inset-y-[5px] disabled:opacity-60 ${pressed ? 'well' : 'knob'}`}
    >
      {children}
    </button>
  );
}
