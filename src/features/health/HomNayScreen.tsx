/**
 * Hôm nay của tracker Sức khỏe (D-120, v0.17.2): buổi tập tiếp theo theo số buổi đã tập, đã qua năm luật. Ba trạng thái
 * (src/domain/health/view.ts, todayState):
 * - Bắt đầu (thứ tập, hoặc đang tập dở): ngày, "buổi 7/18", tên buổi bằng số chính (tên dài: phần đầu ngắn hay "Buổi B", phần
 *   còn lại ở dòng dưới, view.ts dayHero), số bài và phút ước; câu hỏi sẵn sàng (Khỏe · Hơi mệt · Đau…), đổi là tính lại ngay,
 *   kèm một dòng chung nói hệ quả. Dưới: mỗi đề bài một dòng, bài bị bỏ ở cuối. Nút Đêm "Bắt đầu buổi" / "Tiếp tục buổi" nổi
 *   trên thanh tab, có dải nền đất phía sau. D-130: một nhóm chính của buổi còn dưới 60% hồi phục thì có một dòng "Vai mới hồi
 *   45%" giữa số bài và câu hỏi sẵn sàng, chạm sang Tiến bộ ở đúng nhóm đó (không có khi đang tập dở).
 * - Đã xong (đã lưu một buổi hôm nay): "Đã xong", tóm tắt buổi (kèm "· 2 kỷ lục", records.ts sessionRecords), bài lên mức, buổi
 *   tới kèm "Tập sớm ›", dải 7 ngày; dưới là "Buổi vừa tập", bài có kỷ lục thêm "· Kỷ lục". Không có nút chính. Chạm một dòng của
 *   "Buổi vừa tập" mở bộ sửa buổi ở đúng bài đó (chặng 1 mục 7, history/EditFlow.tsx); đang tập dở một buổi thì không chạm được.
 * - Nghỉ (hôm nay không thuộc thứ tập của lịch): "Nghỉ", buổi tới kèm "Tập sớm ›", dải 7 ngày; dưới là đề bài của buổi tới.
 * "Tập sớm" chuyển sang trạng thái Bắt đầu cho buổi kế tiếp (hai chạm tới Đang tập), nhớ trên máy tới hết hôm nay hoặc tới khi tập
 * xong buổi đó. Thẻ đau lặp lại (D-122) nằm đầu danh sách ở cả ba trạng thái. Hết chu kỳ: mở bảng Chép nhật ký cho Claude.
 * v0.17.4: lịch chưa có buổi nào xong mà có ghi chú (gồm lời lưu ý Claude viết quanh khối lịch) thì dòng "Claude lưu ý: …" nằm đầu
 * danh sách ở Bắt đầu, dưới hàng tên buổi tới ở Nghỉ (view.ts cycleNote); tập xong buổi đầu thì ẩn.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSaveFailed } from '../../app/once';
import { useUI } from '../../app/ui';
import { dayHeadingParts } from '../../domain/dates';
import { nextSession } from '../../domain/health/engine';
import { sessionLines, sessionStats } from '../../domain/health/progress';
import { sessionRecords } from '../../domain/health/records';
import { isEngineDropped, logStatus, targetsForLogs, visibleIndexes } from '../../domain/health/sessionView';
import { mainsOf, recoveryColor, todayRecovery } from '../../domain/health/recovery';
import type { Exercise, Muscle, Readiness, Region, Session, Target } from '../../domain/health/types';
import {
  cycleEndLine,
  cycleNote,
  dayDate,
  dayHero,
  dayTitle,
  doneSummary,
  droppedNote,
  exerciseIn,
  painChipLabel,
  planDayAt,
  raisedLine,
  raisedNext,
  readinessLine,
  sessionSummary,
  todayState,
  weekStrip,
} from '../../domain/health/view';
import { Button, EmptyState, SectionTitle, TextAction } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { EmptyAction, EmptyBand } from '../../ui/SceneOrbit';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import { type HealthTabProps, openImport, openSession } from './nav';
import { EditFlow, prefetchEditor } from './history/EditFlow';
import { ExportLogSheet } from './plan/ExportLogSheet';
import { RegionSheet } from './RegionSheet';
import { UI_KEYS, healthStore } from './store';
import { StorageNotice } from './StorageNotice';
import { PainAlertCard } from './today/PainAlertCard';
import { ClaudeNote, CtaBand, CtaSpacer, DoneList, NextDayHead, NextLine, RaisedLine, TargetList, type TargetRow } from './today/TodayParts';
import { WeekStrip } from './today/WeekStrip';
import { HEALTH_TONE } from './tone';
import { useNow, useRecovery } from './useRecovery';

const KHOE: Readiness = { kind: 'khỏe' };

/**
 * "Tập sớm": `ngày|thứ tự buổi`, nhớ trên máy (ngoài kho Sức khỏe, như trạng thái gập mục). Ngày nghỉ: đã chạm hôm nay là tập
 * (đổi lịch, xóa buổi trong ngày vẫn giữ). Đã xong: chỉ cho đúng buổi kế tiếp lúc chạm, nên tập xong buổi đó thì về Đã xong.
 * Sang ngày khác thì hết hiệu lực.
 */
const EARLY_KEY = UI_KEYS.early;

function readEarly(): string | null {
  try {
    return localStorage.getItem(EARLY_KEY);
  } catch {
    return null;
  }
}

function writeEarly(v: string): void {
  try {
    localStorage.setItem(EARLY_KEY, v);
  } catch {
    /* trình duyệt chặn lưu trữ: vẫn tập sớm được trong lần mở này */
  }
}

/**
 * `onEarly`: vừa chạm "Tập sớm" (giá trị vừa lưu); HealthShell tính lại vòng nhỏ Sức khỏe ở hàng đầu (D-129).
 * `onRecovery`: chạm dòng hồi phục (D-130): sang Tiến bộ, nhóm đó đã chọn.
 */
export function HomNayScreen({
  health,
  goTab,
  readiness,
  onReadiness,
  onEarly,
  onRecovery,
}: HealthTabProps & { readiness: Readiness; onReadiness: (r: Readiness) => void; onEarly?: (early: string) => void; onRecovery?: (m: Muscle) => void }) {
  const ui = useUI();
  const { today } = ui;
  const { plan, livePlan, liveScope, sessions, history, scope, activeSession, setups } = health;
  // Buổi đang tập dở thì đề bài theo câu trả lời lúc bắt đầu: danh sách ở đây khớp với màn Đang tập.
  const asked = activeSession?.readiness ?? readiness;
  // Buổi của mọi lịch: nghỉ dài tính trên mọi lịch, mức tạ mang qua chu kỳ trước (luật tự lọc theo `scope`).
  // `base`: đề bài khi Khỏe (trạng thái Nghỉ, thứ tự buổi, cảnh báo đau); `next`: theo câu trả lời sẵn sàng (trạng thái Bắt đầu).
  const base = useMemo(() => (plan ? nextSession(plan.plan, history, KHOE, today, scope) : null), [plan, history, today, scope]);
  const next = useMemo(() => (plan && base && asked.kind !== 'khỏe' ? nextSession(plan.plan, history, asked, today, scope) : base), [plan, base, history, asked, today, scope]);
  const state = useMemo(() => (plan ? todayState(plan.plan, sessions, today) : null), [plan, sessions, today]);
  const doneSession = state?.kind === 'done' ? state.session : null;
  const raised = useMemo(() => (plan && doneSession ? raisedLine(raisedNext(plan.plan, history, doneSession, today, scope)) : null), [plan, doneSession, history, today, scope]);
  // Kỷ lục của buổi vừa tập: số đếm ở dòng tóm tắt, nhãn "Kỷ lục" ở dòng bài (lịch kèm bài kho: bài đổi từ kho có đơn vị).
  const records = useMemo(
    () => (livePlan && doneSession ? sessionRecords(livePlan, history, doneSession, liveScope.plans ?? health.plans, setups) : []),
    [livePlan, doneSession, history, liveScope.plans, health.plans, setups],
  );
  const recordRows = useMemo(() => new Set(records.map((r) => r.li)), [records]);
  /** Bộ sửa buổi đang mở từ "Buổi vừa tập": buổi và dòng nhật ký đã chạm. */
  const [editing, setEditing] = useState<{ id: string; li: number } | null>(null);
  const [early, setEarly] = useState(readEarly);
  const [regionsOpen, setRegionsOpen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  /** Chặn chạm hai lần trước khi `starting` kịp vẽ lại (hai buổi đang tập sẽ đè nhau). */
  const startingRef = useRef(false);
  const failed = useSaveFailed();
  const { detail } = dayHeadingParts(today, today);
  const dayNameRef = useRef<HTMLHeadingElement>(null);
  // % hồi phục (D-130) cho một dòng ở trạng thái Bắt đầu; chỉ để xem, không đổi đề bài.
  const now = useNow();
  const recovery = useRecovery(health, now);
  const statusRef = useRef<HTMLHeadingElement>(null);
  const focusDayName = useRef(false);

  // Đã xong: tải sẵn gói bộ sửa khi màn đã rảnh, chạm một dòng bài thì trang trượt vào ngay.
  const doneId = doneSession?.id;
  useEffect(() => {
    if (!doneId) return;
    const id = window.setTimeout(prefetchEditor, 1500);
    return () => window.clearTimeout(id);
  }, [doneId]);

  const earlyKey = base ? `${today}|${base.index}` : null;
  const earlyToday = early !== null && early.split('|')[0] === today;
  const kind = !state ? 'start' : (state.kind === 'rest' && earlyToday) || (state.kind === 'done' && early === earlyKey) ? 'start' : state.kind;

  // Sau "Tập sớm" nút vừa chạm biến mất: đưa tiêu điểm tới tên buổi để trình đọc màn hình đọc buổi sắp tập.
  useEffect(() => {
    if (kind === 'start' && focusDayName.current) {
      focusDayName.current = false;
      dayNameRef.current?.focus({ preventScroll: true });
    }
  }, [kind]);

  const goEarly = () => {
    if (!earlyKey) return;
    writeEarly(earlyKey);
    focusDayName.current = true;
    setEarly(earlyKey);
    onEarly?.(earlyKey);
  };

  const start = async () => {
    if (!plan || !next || startingRef.current) return;
    startingRef.current = true;
    setStarting(true);
    try {
      const s = activeSession ?? (await healthStore.startSession(plan.id, next, readiness, today));
      openSession(ui, s.id);
    } catch (e) {
      failed(e);
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  };

  const header = <TrackerHeader />;
  // Vẽ ở mọi trạng thái: sửa ngày của buổi hôm nay thì Hôm nay đổi trạng thái mà bộ sửa, Nhật ký buổi vẫn mở.
  const flow = editing ? <EditFlow key={`${editing.id}-${editing.li}`} health={health} sessionId={editing.id} start={{ kind: 'edit', li: editing.li }} onClose={() => setEditing(null)} /> : null;
  const todayLine = (
    <div className="mt-2 text-[15px] leading-5" data-testid="health-today-line">
      Hôm nay · {detail}
      {kind === 'start' && next && !next.finished ? ` · buổi ${next.index + 1}/${next.total}` : ''}
    </div>
  );

  if (!health.ready) return <TabScroll testId="health-homnay-scroll" tone={HEALTH_TONE} band={header}>{null}</TabScroll>;

  if (!plan || !next || !base || !state) {
    return (
      <TabScroll
        testId="health-homnay-scroll"
        tone={HEALTH_TONE}
        paperClassName="pt-3"
        band={
          <>
            {header}
            <h1 className="sr-only">Hôm nay</h1>
            <EmptyBand title="Chưa có lịch tập" />
          </>
        }
      >
        <StorageNotice error={health.storageError} />
        <EmptyAction
          text="Nhờ Claude soạn lịch cho 4–6 tuần từ lời nhắc mẫu, rồi dán vào app. App dẫn từng buổi và tự chỉnh mức tạ."
          action="Tạo lịch với Claude"
          onClick={() => goTab('kehoach')}
        />
      </TabScroll>
    );
  }

  if (next.finished) {
    return (
      <>
        <TabScroll
          testId="health-homnay-scroll"
          tone={HEALTH_TONE}
          paperClassName="pt-3"
          band={
            <>
              {header}
              {todayLine}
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
                <Button onClick={() => setLogOpen(true)} data-testid="health-copy-log">
                  Chép nhật ký cho Claude
                </Button>
                <TextAction onClick={() => openImport(ui)} data-testid="health-import-new">
                  Nhập lịch mới
                </TextAction>
              </div>
            }
          />
        </TabScroll>
        <ExportLogSheet open={logOpen} onClose={() => setLogOpen(false)} />
        {flow}
      </>
    );
  }

  // "Để sau" ẩn thẻ cùng nút vừa chạm: đưa tiêu điểm về tiêu đề của màn (tên buổi, hay Đã xong / Nghỉ).
  const painCard = base.painAlert ? (
    <PainAlertCard alert={base.painAlert} today={today} onLater={() => (kind === 'start' ? dayNameRef : statusRef).current?.focus({ preventScroll: true })} />
  ) : null;
  // Lịch kèm bài kho (useHealth().livePlan): bài đổi từ kho trong buổi đang tập có tên, hình, đơn vị và đề bài của chính nó.
  const live = livePlan ?? plan.plan;
  const exercise = (id: string) => exerciseIn(live, id);
  // Lưu ý của Claude chỉ trong buổi đầu của chu kỳ (key: lịch khác thì gập lại từ đầu).
  const note = cycleNote(plan.plan, sessions);
  const noteLine = note ? <ClaudeNote key={note} text={note} /> : null;

  // ── Đã xong, Nghỉ: không có nút chính; "Tập sớm" chuyển sang Bắt đầu cho buổi kế tiếp. ──
  if (kind === 'done' || kind === 'rest') {
    const strip = weekStrip(plan.plan, history, today, state.nextDate);
    const when = state.nextDate ? dayDate(state.nextDate, today) : base.day.name;
    const doneDay = doneSession ? planDayAt(plan.plan, doneSession.index) : undefined;
    // Đang tập dở một buổi (kể cả của lịch khác): storeCore.editSession từ chối, nên dòng bài không mở bộ sửa.
    const canEdit = health.current === null;
    return (
      <>
        <TabScroll
          testId="health-homnay-scroll"
          tone={HEALTH_TONE}
          paperClassName="pt-3"
          band={
            <>
              {header}
              {todayLine}
              <h1 ref={statusRef} tabIndex={-1} className="so-lon m-0 outline-none" data-testid="health-status">
                {kind === 'done' ? 'Đã xong' : 'Nghỉ'}
              </h1>
              {doneSession && (
                <p className="m-0 mt-1.5 text-[13px] leading-[18px] font-semibold [overflow-wrap:anywhere]" data-testid="health-done-summary">
                  {doneSummary(dayTitle(doneSession.date, doneDay?.name ?? ''), sessionStats(doneSession), records.length)}
                </p>
              )}
              <div className={kind === 'done' ? 'mt-3' : 'mt-1'}>
                {kind === 'done' && raised && <RaisedLine text={raised} />}
                <NextLine when={when} onEarly={goEarly} />
              </div>
              <WeekStrip days={strip} />
            </>
          }
        >
          <StorageNotice error={health.storageError} />
          {painCard}
          {doneSession ? (
            <section className="flex flex-col" aria-labelledby="health-done-title">
              <SectionTitle>
                <span id="health-done-title">Buổi vừa tập</span>
              </SectionTitle>
              <DoneList
                plan={livePlan ?? plan.plan}
                lines={sessionLines(livePlan ?? plan.plan, doneSession)}
                records={recordRows}
                canOpen={(li) => !isEngineDropped(doneSession.exercises[li])}
                onOpen={canEdit ? (li) => setEditing({ id: doneSession.id, li }) : undefined}
              />
            </section>
          ) : (
            <section className="flex flex-col" aria-labelledby="health-next-day-title">
              <NextDayHead title={dayTitle(state.nextDate ?? today, base.day.name)} summary={sessionSummary(base.targets)} />
              {noteLine}
              <TargetList plan={live} rows={base.targets.map((t, i) => ({ key: `${t.planned}-${i}`, exercise: exercise(t.exercise), target: t }))} setups={setups} />
            </section>
          )}
        </TabScroll>
        {flow}
      </>
    );
  }

  // ── Bắt đầu ──
  const endLine = cycleEndLine(next.index, next.total);
  const busy = activeSession !== null;
  const pain = asked.kind === 'đau' ? asked.regions : [];
  const shared = readinessLine(next, asked);
  // Đang tập dở: danh sách theo chính buổi đó (bài đã đổi, đã dời xuống cuối, đã bỏ, số hiệp đã tích), khớp màn Đang tập.
  // Tên buổi dài: chữ lớn là phần đầu ngắn hay "Buổi B", phần còn lại xuống dòng dưới (dayHero); tiêu đề vẫn đọc tên đầy đủ.
  const dayCount = plan.plan.days.length;
  const hero = dayHero(next.day.name, dayCount ? ((next.index % dayCount) + dayCount) % dayCount : 0);
  const heroIsName = hero.line === null && hero.big === next.day.name.trim();
  // Một nhóm chính của buổi sắp tập còn dưới 60%: một dòng, chạm sang Tiến bộ. Buổi đang tập dở thì không.
  const tired = busy ? null : todayRecovery(recovery.groups, mainsOf(live, next.day.items.map((i) => i.exercise)));
  const rows: TargetRow[] = activeSession
    ? sessionRows(activeSession, targetsForLogs(live, history, activeSession, liveScope.plans ?? health.plans), exercise)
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
            {todayLine}
            <h1 ref={dayNameRef} tabIndex={-1} className="so-lon m-0 text-balance outline-none [overflow-wrap:anywhere]" data-testid="health-day-name">
              {heroIsName ? (
                hero.big
              ) : (
                <>
                  <span aria-hidden="true">{hero.big}</span>
                  <span className="sr-only">{next.day.name}</span>
                </>
              )}
            </h1>
            {hero.line && (
              <p className="m-0 mt-1.5 text-[13px] leading-[18px] font-semibold [overflow-wrap:anywhere]" aria-hidden="true" data-testid="health-day-line">
                {hero.line}
              </p>
            )}
            <p className={`m-0 ${hero.line ? 'mt-0.5' : 'mt-1.5'} text-[13px] leading-[18px] font-semibold`} data-testid="health-summary">
              {sessionSummary(next.targets)}
              {next.deload ? ' · tuần nhẹ' : ''}
            </p>
            {tired && (
              <button
                type="button"
                onClick={() => onRecovery?.(tired.muscle)}
                aria-label={tired.label}
                className="press no-select -mx-2 mt-1 flex h-11 items-center gap-2.5 self-start rounded-[22px] px-2 text-left text-[13px] leading-[18px] font-semibold"
                data-testid="health-recovery-today"
              >
                <span aria-hidden="true" className="recovery-dot" style={{ background: recoveryColor(tired.r) }} />
                <span>{tired.text}</span>
                <Icon name="forward" size={16} stroke={2.4} className="-ml-1 text-chu-phu" />
              </button>
            )}
            <p className={`m-0 ${tired ? 'mt-1.5' : 'mt-4'} text-[13px] leading-[18px] font-semibold`} id="health-ready-q">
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
        {painCard}
        {noteLine}
        {/* Hệ quả của câu trả lời sẵn sàng, một lần cho cả buổi, ngay trên danh sách (chữ thu trên nền đất: tương phản 4,7:1).
            Vùng đọc luôn có mặt (rỗng khi Khỏe) để VoiceOver đọc lời mới khi đổi câu trả lời. */}
        <p className={shared ? 'm-0 mb-1 text-[13px] leading-[18px] font-semibold text-thu' : 'sr-only'} role="status" data-testid="health-ready-line">
          {shared ?? ''}
        </p>
        {endLine && (
          <p className="phu m-0 mb-1 text-chu-phu" data-testid="health-cycle-end">
            {endLine}
          </p>
        )}
        <TargetList plan={live} rows={rows} setups={setups} />
        {next.dropped.length > 0 && (
          <section className="mt-3 flex flex-col gap-1 border-t border-ke-nhat pt-3" aria-label="Bỏ hôm nay" data-testid="health-dropped">
            {next.dropped.map((d, i) => (
              <p key={`${d.planned}-${i}`} className="m-0 text-[13px] leading-[18px] text-chu-phu">
                {droppedNote(plan.plan, d)}
              </p>
            ))}
          </section>
        )}
        {next.targets.length > 0 && <CtaSpacer />}
      </TabScroll>
      {next.targets.length > 0 && (
        <CtaBand>
          {/* aria-disabled, không disabled: nút bị tắt trong lúc ghi (IndexedDB) thì Chromium bỏ tiêu điểm khỏi nút, đóng màn Đang
              tập xong tiêu điểm không về được nút này (sheet-a11y). */}
          <Button block aria-disabled={starting || undefined} onClick={() => void start()} data-testid="health-start">
            {busy ? 'Tiếp tục buổi' : 'Bắt đầu buổi'}
          </Button>
        </CtaBand>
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
      {flow}
    </>
  );
}

/** Các dòng của buổi đang tập dở, theo thứ tự trong buổi; bài bị bỏ vì đau lúc bắt đầu không hiện (như màn Đang tập). */
function sessionRows(session: Session, targets: (Target | null)[], exercise: (id: string) => Exercise): TargetRow[] {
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
