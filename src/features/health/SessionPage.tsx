/**
 * Màn Đang tập (D-120, SPEC-v0.14 §6.2): toàn màn hình, mỗi bài một màn, mở bằng openSession(ui, sessionId) (./nav.ts).
 * Buổi (Session trong kho) là nguồn thật: thứ tự bài, số từng hiệp, bài đã bỏ đều nằm ở đó và ghi ngay mỗi lần chạm
 * (healthStore.updateCurrent). Đề bài (khoảng lần, nghỉ, lý do, lần trước) không lưu: tính lại bằng nextSession và ghép về
 * từng dòng nhật ký (domain/health/sessionView.ts). Trong màn chỉ giữ vài thứ tạm: bài đang xem, bảng đang mở, đồng hồ nghỉ
 * (đồng hồ nhớ lần nghỉ ở localStorage nên tải lại trang vẫn đếm tiếp, session/useRestTimer.ts), lời báo kỷ lục 4 giây.
 * Đóng bằng ✕ không mất gì: buổi vẫn đang tập, Hôm nay có nút "Tiếp tục buổi". Mở lại thì vào bài đầu tiên chưa xong.
 *
 * Chặng 1 (trang phác "ghi buổi tập"): tích một hiệp như đề bài vẫn là MỘT chạm, không thêm bước nào và không hàng nào xê dịch.
 * Mọi thứ mới nằm ngoài đường đó hay tự hiện: "+ Thêm hiệp · Bớt" dưới bảng, dòng "9/18 hiệp · 21 phút" ở đầu màn, giờ nghỉ nhớ
 * riêng từng bài (chữ giờ trên viên nghỉ mở bảng Giờ nghỉ), nhãn và lời báo kỷ lục, bảng Xong buổi đọc như kết quả.
 * Màn dùng `livePlan` (lịch kèm bài kho đã dùng, store.ts) để bài đổi từ kho có tên, hình, đơn vị.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSaveFailed } from '../../app/once';
import { UNDO_FAILED, useUI } from '../../app/ui';
import { type HistoryScope, swapTarget } from '../../domain/health/engine';
import { asksUnit, libraryStep, swapChoices, withExercise } from '../../domain/health/library';
import { sessionRecords } from '../../domain/health/records';
import {
  LOG_SETS_MAX,
  addSet,
  canMoveToEnd,
  doneSetCount,
  firstOpenPosition,
  headLine,
  logStatus,
  moveToEnd,
  nudgeReps,
  removeLastExtra,
  removeSet,
  restFor,
  sessionStats,
  sessionWarmups,
  setEffort,
  setValue,
  skipLog,
  stepOf,
  swapBlock,
  swapLog,
  targetsForLogs,
  toggleSet,
  unskipLog,
  visibleIndexes,
} from '../../domain/health/sessionView';
import type { Effort, Exercise, MachineSetup, Plan, Session, SetLog } from '../../domain/health/types';
import { exerciseHistories } from '../../domain/health/exerciseHistory';
import { exerciseIn } from '../../domain/health/view';
import { Button, EmptyState } from '../../ui/controls';
import { Page } from '../../ui/Page';
import { ExerciseHistorySheet } from './history/ExerciseHistorySheet';
import { ExercisePane } from './session/ExercisePane';
import { FinishSheet } from './session/FinishSheet';
import { DiscardSheet, MenuSheet } from './session/MenuSheet';
import { RestPill } from './session/RestPill';
import { RestSheet } from './session/RestSheet';
import { type SegmentState, SessionFrame } from './session/SessionFrame';
import { SetSheet } from './session/SetSheet';
import { SetupSheet } from './session/SetupSheet';
import { SwapSheet } from './session/SwapSheet';
import { type ChosenUnit, ValueSheet } from './session/ValueSheet';
import { useRestTimer } from './session/useRestTimer';
import { useWakeLock } from './session/useWakeLock';
import { healthStore, useHealth } from './store';

/** Nghỉ mặc định khi không tính lại được đề bài (hiếm). */
const DEFAULT_REST_SEC = 60;
/** Lời báo kỷ lục trên viên nghỉ hiện bấy nhiêu ms rồi về đồng hồ. */
const RECORD_FLASH_MS = 4000;
/** Dòng phút ở đầu màn kiểm giờ mỗi chừng này (số phút không cần chính xác tới giây). */
const HEAD_TICK_MS = 15_000;

/**
 * `tick`: bảng mức tạ mở từ ✓ của một hiệp chưa có mức; bấm Xong thì ghi mức rồi tích luôn hiệp đó.
 * `setup.note`: mở để viết ghi chú bài (⋯ → Ghi chú bài này): tiêu điểm vào ô ghi chú.
 */
type SheetState =
  | null
  | { kind: 'value'; li: number; j: number; field: 'load' | 'reps'; tick?: boolean }
  | { kind: 'setup'; note?: boolean }
  | { kind: 'menu' }
  | { kind: 'rest' }
  | { kind: 'swap' }
  | { kind: 'history' }
  | { kind: 'set'; li: number; j: number }
  | { kind: 'finish'; at: number }
  | { kind: 'empty' };

export function SessionPage({ sessionId, onBack }: { sessionId: string; onBack: () => void }) {
  const { ready, plan, livePlan, activeSession, history, liveScope, setups } = useHealth();
  if (!ready) return <Page title="Đang tập" onBack={onBack}>{null}</Page>;
  if (!plan || !livePlan || !activeSession || activeSession.id !== sessionId) {
    return (
      <Page title="Đang tập" onBack={onBack}>
        <EmptyState
          title={plan ? 'Buổi này không còn đang tập' : 'Lịch tập không còn'}
          text={plan ? 'Buổi đã được lưu hoặc đã bỏ.' : 'Nhập lại lịch ở tab Kế hoạch để tập tiếp.'}
          action={<Button onClick={onBack}>Đóng</Button>}
        />
      </Page>
    );
  }
  return <Live plan={livePlan} stored={plan.plan} session={activeSession} history={history} scope={liveScope} setups={setups} onBack={onBack} />;
}

/** "18:05": giờ phút theo giờ máy, cho dòng "từ 18:05" của đầu màn. */
function clockOf(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** Giờ hiện tại, đổi mỗi `stepMs` và mỗi khi màn hiện lại (mở khóa máy): chỉ thành phần gọi hook này vẽ lại. */
function useNow(stepMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = setInterval(tick, stepMs);
    const onVisible = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [stepMs]);
  return now;
}

/**
 * Dòng thứ hai của đầu màn: "9/18 hiệp · 21 phút" (sessionView.headLine). Đếm phút, không đếm giây: đồng hồ duy nhất nhảy từng
 * giây là đồng hồ nghỉ. Thành phần riêng để nhịp phút không vẽ lại cả màn.
 */
function HeadLine({ done, total, startedAt }: { done: number; total: number; startedAt: number }) {
  const now = useNow(HEAD_TICK_MS);
  return <>{headLine({ setsDone: done, setsTotal: total }, startedAt, now, clockOf)}</>;
}

/** Đặt lại một hiệp vào chỗ `j` của dòng `li` (Hoàn tác "Đã bớt hiệp 4"); dòng đã đổi bài hay đã đủ trần thì thôi. */
function putBack(s: Session, li: number, exercise: string, j: number, set: SetLog): Session {
  const log = s.exercises[li];
  if (!log || log.exercise !== exercise || log.sets.length >= LOG_SETS_MAX) return s;
  const sets = [...log.sets.slice(0, j), set, ...log.sets.slice(j)];
  return { ...s, exercises: s.exercises.map((l, i) => (i === li ? { ...l, sets } : l)) };
}

/** Rung ngắn lúc phá kỷ lục (Android; Safari iOS không cho rung). */
function buzz(ms: number) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* máy không rung được */
  }
}

function Live({
  plan,
  stored,
  session,
  history,
  scope,
  setups,
  onBack,
}: {
  /** Lịch kèm bài kho (livePlan). */
  plan: Plan;
  /** Lịch đã lưu: bài không có trong đây là bài kho (đơn vị nhớ ở số chỉnh máy). */
  stored: Plan;
  session: Session;
  /** Buổi đã xong của mọi lịch và phạm vi lọc (useHealth), cho targetsForLogs, swapTarget, kỷ lục. */
  history: Session[];
  scope: HistoryScope;
  setups: MachineSetup[];
  onBack: () => void;
}) {
  const ui = useUI();
  const failed = useSaveFailed();
  const timer = useRestTimer(session.id);
  useWakeLock();
  const [pos, setPos] = useState(() => firstOpenPosition(session));
  const [sheet, setSheet] = useState<SheetState>(null);
  /** Lời báo kỷ lục đang hiện trên viên nghỉ (4 giây). Mỗi lần báo là một đối tượng mới, nên giờ tắt luôn hẹn lại. */
  const [flash, setFlash] = useState<{ exercise: string; j: number; text: string } | null>(null);
  /** Bài đã báo kỷ lục trong buổi này: mỗi bài báo một lần (hiệp sau hơn hiệp trước thì nhãn dời, viên không báo lại). */
  const announced = useRef<Set<string> | null>(null);
  /** Hiệp cuối của buổi vừa tích (không đếm nghỉ): lúc tích và giờ nghỉ, để "+ Thêm hiệp" ngay sau đó đếm nghỉ tiếp. */
  const restOff = useRef<{ at: number; sec: number } | null>(null);
  const visible = useMemo(() => visibleIndexes(session), [session]);
  const plans = scope.plans;
  const targets = useMemo(() => targetsForLogs(plan, history, session, plans), [plan, history, session, plans]);
  const warmups = useMemo(() => sessionWarmups(plan, session, targets), [plan, session, targets]);
  const records = useMemo(() => sessionRecords(plan, history, session, plans ?? [], setups), [plan, history, session, plans, setups]);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), RECORD_FLASH_MS);
    return () => clearTimeout(t);
  }, [flash]);

  /**
   * Ghi một thay đổi lên buổi mới nhất trong kho (không lên bản chụp lúc vẽ), qua hàng đợi ghi: hai cú chạm liền nhau không đè
   * nhau. Trả true khi đã lưu; lưu hỏng thì báo "Chưa lưu được" và trả false (không ném).
   */
  const write = (fn: (s: Session) => Session): Promise<boolean> =>
    healthStore.updateCurrent(session.id, fn).then(
      () => true,
      (e: unknown) => {
        failed(e);
        return false;
      },
    );
  const close = () => setSheet(null);
  const discard = async () => {
    try {
      await healthStore.discardSession(session.id);
      // Buổi không còn: quên luôn lần nghỉ đã nhớ (useRestTimer), tải lại trang không còn gì để đếm.
      timer.skip();
      ui.showToast({ text: 'Đã bỏ buổi tập' });
      onBack();
    } catch (e) {
      failed(e);
    }
  };

  if (visible.length === 0) {
    return (
      <Page title="Đang tập" onBack={onBack}>
        <EmptyState title="Không còn bài nào hôm nay" text="Mọi bài của buổi này đã bị bỏ." action={<Button onClick={() => void discard()}>Bỏ buổi này</Button>} />
      </Page>
    );
  }

  const at = Math.min(pos, visible.length - 1);
  const li = visible[at];
  const log = session.exercises[li];
  const exercise = exerciseIn(plan, log.exercise);
  const target = targets[li];
  const isLast = at === visible.length - 1;
  const swapHint = swapBlock(plan, session, li, target !== null);
  const nextName = isLast ? null : exerciseIn(plan, session.exercises[visible[at + 1]].exercise).name;
  const pref = setups.find((s) => s.exercise === log.exercise);
  const restSec = target ? restFor(target, setups) : DEFAULT_REST_SEC;
  const stats = sessionStats(session, session.startedAt);
  const record = records.find((r) => r.li === li)?.j ?? null;

  const segments = visible.map((i, k) => {
    const st = logStatus(session.exercises[i]);
    const state: SegmentState = k === at ? 'hiện tại' : st === 'xong' ? 'xong' : st === 'bỏ' ? 'bỏ' : 'chưa';
    return { state, label: `Bài ${k + 1}: ${exerciseIn(plan, session.exercises[i].exercise).name}` };
  });

  /**
   * Báo kỷ lục nếu hiệp vừa tích làm bài này có kỷ lục mà buổi này chưa báo: hai dòng trên viên nghỉ 4 giây, quầng ở vòng ✓,
   * rung 20 ms. `next` là buổi sau cú tích (tính từ bản đang vẽ, cùng phép với lần ghi). Lần gọi đầu coi mọi kỷ lục đã có từ
   * trước (mở lại màn giữa buổi) là đã báo. Chỉ tính bài vừa tích (`only`): kỷ lục của cả buổi đã tính một lần ở `records` khi
   * màn vẽ lại, không tính cả buổi lần thứ hai cho mỗi cú tích.
   */
  const announce = (next: Session) => {
    const seen = (announced.current ??= new Set(records.map((r) => r.exercise)));
    const hit = sessionRecords(plan, history, next, plans ?? [], setups, log.exercise).find((r) => r.li === li);
    if (!hit || seen.has(hit.exercise)) return;
    seen.add(hit.exercise);
    setFlash({ exercise: hit.exercise, j: hit.j, text: hit.text });
    buzz(20);
  };

  /**
   * Tích (hoặc bỏ tích) hiệp j; tích thì đếm nghỉ theo giờ nghỉ của bài (số đã nhớ, không thì của lịch; thay luôn lời báo hết
   * giờ của lần nghỉ trước), trừ hiệp cuối cùng của cả buổi: khi đó chỉ ẩn lời báo. Số đang hiện (kể cả số gợi ý màu xám) là số
   * được ghi. Đếm nghỉ chỉ sau khi đã lưu: lưu hỏng thì hiệp không hiện là đã tích, nên cũng không đếm nghỉ cho nó. Âm thanh vẫn
   * mở khóa ngay trong cú chạm (unlock), vì iOS không cho mở khóa sau khi chờ lưu.
   */
  const toggle = (j: number, done: boolean) => {
    const finalSet = isLast && log.sets.every((x, k) => k === j || x.done);
    const rest = restSec;
    const next = toggleSet(session, li, j);
    if (!done && !finalSet && rest > 0) timer.unlock();
    void write((s) => toggleSet(s, li, j)).then((saved) => {
      if (!saved || done) return;
      if (finalSet || rest <= 0) {
        timer.dismiss();
        restOff.current = { at: Date.now(), sec: rest };
      } else {
        timer.begin(rest);
        restOff.current = null;
      }
      announce(next);
    });
  };
  const goNext = () => {
    timer.dismiss();
    setPos(at + 1);
  };
  const tick = (j: number) => {
    const set = log.sets[j];
    if (!set) return;
    // Bài có mức tạ (kg, nấc; không phải bài giữ) mà hiệp chưa có mức: hỏi mức trước, không lưu một hiệp thiếu mức.
    if (!set.done && set.load === null && exercise.unit !== 'thân' && target?.sec === undefined) {
      setSheet({ kind: 'value', li, j, field: 'load', tick: true });
      return;
    }
    toggle(j, set.done);
  };

  /**
   * "+ Thêm hiệp": hiệp mới chép số của hàng trên. Thêm ngay sau khi tích hiệp cuối của buổi (lúc đó không đếm nghỉ) thì viên
   * nghỉ hiện lại, đếm từ lúc tích: thêm hiệp là để tập tiếp.
   */
  const add = () => {
    const off = restOff.current;
    restOff.current = null;
    void write((s) => addSet(s, li)).then((saved) => {
      if (!saved || !off || timer.get().remaining !== null) return;
      const left = Math.ceil(off.sec - (Date.now() - off.at) / 1000);
      if (left > 0) timer.begin(left);
    });
  };
  /** Hoàn tác việc bớt hay xóa một hiệp đã tích: đặt hiệp đó lại chỗ cũ. */
  const undoRemove = (rli: number, exId: string, j: number, set: SetLog) => async () => ((await write((s) => putBack(s, rli, exId, j, set))) ? undefined : UNDO_FAILED);
  /** "− Bớt": bỏ hàng cuối (hiệp thêm). Hàng đó đã tích thì báo "Đã bớt hiệp 4" kèm Hoàn tác. */
  const remove = () => {
    const { removed } = removeLastExtra(session, li);
    if (!removed) return;
    const count = log.sets.length;
    const j = count - 1;
    const exId = log.exercise;
    // Chỉ bớt đúng hàng màn đang thấy (dòng vẫn còn `count` hiệp, vẫn là bài này): chạm "Bớt" hai lần nhanh thì cú sau không bớt
    // thêm hàng trước đó (có khi là hiệp đã tích, không kèm Hoàn tác).
    void write((s) => (s.exercises[li]?.exercise === exId ? removeLastExtra(s, li, count).session : s)).then((saved) => {
      if (saved && removed.done) ui.showToast({ text: `Đã bớt hiệp ${j + 1}`, undo: undoRemove(li, exId, j, removed) });
    });
  };
  /** "Xóa hiệp này" ở bảng của một hiệp thêm. */
  const deleteSet = (sli: number, j: number) => {
    const set = session.exercises[sli]?.sets[j];
    const exId = session.exercises[sli]?.exercise;
    close();
    if (!set || set.extra !== true || !exId) return;
    void write((s) => removeSet(s, sli, j)).then((saved) => {
      if (saved && set.done) ui.showToast({ text: `Đã xóa hiệp ${j + 1}`, undo: undoRemove(sli, exId, j, set) });
    });
  };

  const finish = () => setSheet(doneSetCount(session) === 0 ? { kind: 'empty' } : { kind: 'finish', at: Date.now() });
  const saveFinish = async (note: string) => {
    await healthStore.finishSession(session.id, note || undefined);
    timer.skip();
    ui.showToast({ text: 'Đã lưu buổi tập' });
    onBack();
  };

  /** Đổi sang bài khác (của lịch hay của kho): bài kho chưa có trong lịch bộ nhớ thì thêm vào trước khi tính đề bài mới. */
  const swapTo = (to: Exercise) => {
    close();
    if (!target) return;
    const next = swapTarget(withExercise(plan, to), history, target, to.id, { readiness: session.readiness, today: session.date, why: 'máy bận' }, scope);
    void write((s) => swapLog(s, li, next));
  };

  /** Lưu giờ nghỉ mới cho bài (null: theo lịch) rồi áp ngay cho lần nghỉ đang chạy. */
  const saveRest = async (sec: number | null) => {
    try {
      await healthStore.savePrefs(log.exercise, { restSec: sec });
    } catch (e) {
      failed(e);
      return;
    }
    timer.retarget(sec ?? target?.restSec ?? DEFAULT_REST_SEC);
    close();
  };

  let valueSheet = null;
  if (sheet?.kind === 'value') {
    const s = session.exercises[sheet.li]?.sets[sheet.j];
    if (s) {
      const isLoad = sheet.field === 'load';
      const isSec = target?.sec !== undefined;
      const { li: sli, j: sj, field } = sheet;
      // Bài kho chưa tập bao giờ (lịch đã lưu không có, chưa chọn đơn vị, chưa có hiệp đã tích nào): bảng mức hiệp đầu hỏi luôn
      // kg hay nấc (library.asksUnit).
      const askUnit = sheet.tick === true && isLoad && asksUnit(stored, exercise, pref, history, session);
      const unitChoice = askUnit
        ? { initial: (exercise.unit === 'nấc' ? 'nấc' : 'kg') as ChosenUnit, steps: { kg: libraryStep(exercise.equipment, 'kg'), nấc: libraryStep(exercise.equipment, 'nấc') } }
        : undefined;
      // Mở từ ✓: Xong ghi mức đang hiện (kể cả khi chưa chạm −/+) rồi tích hiệp; đóng cách khác là thôi, không tích.
      const onDone = sheet.tick
        ? (v: number, unit?: ChosenUnit) => {
            if (unit) healthStore.savePrefs(exercise.id, { unit }).catch(failed);
            if (s.load !== v) write((cur) => setValue(cur, sli, sj, 'load', v));
            if (sli === li) toggle(sj, false);
            else write((cur) => toggleSet(cur, sli, sj));
          }
        : undefined;
      valueSheet = (
        <ValueSheet
          title={sheet.tick ? `Mức tạ hiệp ${sj + 1} là bao nhiêu?` : `${isLoad ? 'Mức tạ' : isSec ? 'Số giây' : 'Số lần'} · hiệp ${sj + 1}`}
          unitWord={isLoad ? (exercise.unit === 'nấc' ? 'nấc' : 'kg') : isSec ? 'giây' : 'lần'}
          value={isLoad ? (s.load ?? lastLoad(log.sets, sj) ?? target?.previous[sj]?.load ?? 0) : s.reps}
          step={stepOf(exercise, isLoad ? 'load' : isSec ? 'sec' : 'reps')}
          unitChoice={unitChoice}
          onChange={(v) => write((cur) => setValue(cur, sli, sj, field, v))}
          doneLabel={sheet.tick ? 'Xong hiệp này' : undefined}
          onDone={onDone}
          onClose={close}
        />
      );
    }
  }

  // Lịch sử của bài đang xem, chỉ tính khi mở menu hay bảng của nó.
  const past = sheet?.kind === 'menu' || sheet?.kind === 'history' ? historyOf(scope, history, log.exercise, session.date) : null;
  const setSheetSet = sheet?.kind === 'set' ? session.exercises[sheet.li]?.sets[sheet.j] : undefined;

  return (
    <>
      <SessionFrame
        title={`Bài ${at + 1}/${visible.length}`}
        subtitle={<HeadLine done={stats.setsDone} total={stats.setsTotal} startedAt={session.startedAt} />}
        segments={segments}
        onBack={onBack}
        onMenu={() => setSheet({ kind: 'menu' })}
        onJump={(i) => {
          // Nhảy sang bài khác từ thanh tiến độ cũng như "Bài tiếp": ẩn lời báo hết giờ nghỉ, dải "Nghỉ quá".
          timer.dismiss();
          setPos(i);
        }}
        scrollKey={`${li}-${log.exercise}`}
        footer={
          <>
            <RestPill timer={timer} onOpen={() => setSheet({ kind: 'rest' })} record={flash?.text ?? null} />
            <Button block onClick={isLast ? finish : goNext} data-testid="session-next">
              <span className="min-w-0 truncate">{isLast ? 'Xong buổi' : `Bài tiếp: ${nextName}`}</span>
            </Button>
          </>
        }
      >
        <ExercisePane
          exercise={exercise}
          log={log}
          target={target}
          setups={setups}
          warmup={warmups[li] ?? null}
          step={stepOf(exercise, target?.sec !== undefined ? 'sec' : 'reps')}
          onTick={tick}
          onEdit={(j, field) => setSheet({ kind: 'value', li, j, field })}
          onStep={(j, delta) => write((s) => nudgeReps(s, li, j, delta))}
          onEffort={(e: Effort) => write((s) => setEffort(s, li, e))}
          onSetup={() => setSheet({ kind: 'setup' })}
          onNote={() => setSheet({ kind: 'setup', note: true })}
          onUnskip={() => write((s) => unskipLog(s, li))}
          record={record}
          halo={flash && flash.exercise === log.exercise ? flash.j : null}
          onAdd={add}
          onRemove={remove}
          onSetMenu={(j) => setSheet({ kind: 'set', li, j })}
        />
      </SessionFrame>

      {valueSheet}
      {sheet?.kind === 'setup' && <SetupSheet exercise={exercise} setups={setups} focusNote={sheet.note} onClose={close} />}
      {sheet?.kind === 'menu' && (
        <MenuSheet
          canLater={canMoveToEnd(session, li)}
          swapHint={swapHint}
          showNote={exercise.setup.length === 0}
          onLater={() => {
            write((s) => moveToEnd(s, li));
            close();
          }}
          onSwap={() => setSheet({ kind: 'swap' })}
          onNote={() => setSheet({ kind: 'setup', note: true })}
          canHistory={past !== null}
          onHistory={() => setSheet({ kind: 'history' })}
          onRest={() => setSheet({ kind: 'rest' })}
          onSkip={(reason) => {
            write((s) => skipLog(s, li, reason));
            close();
            if (!isLast) setPos(at + 1);
          }}
          onDiscard={() => void discard()}
          onClose={close}
        />
      )}
      {sheet?.kind === 'swap' && <SwapSheet sections={swapChoices(plan, session, li, { setups, history })} planned={log.planned} onPick={swapTo} onClose={close} />}
      {sheet?.kind === 'history' && past && <ExerciseHistorySheet history={past} onClose={close} />}
      {sheet?.kind === 'rest' && <RestSheet planSec={target?.restSec ?? DEFAULT_REST_SEC} savedSec={pref?.restSec ?? null} onSave={saveRest} onClose={close} />}
      {sheet?.kind === 'set' && setSheetSet && (
        <SetSheet
          setNo={sheet.j + 1}
          set={setSheetSet}
          unit={exerciseIn(plan, session.exercises[sheet.li].exercise).unit}
          isSec={targets[sheet.li]?.sec !== undefined}
          onDelete={() => deleteSet(sheet.li, sheet.j)}
          onClose={close}
        />
      )}
      {sheet?.kind === 'finish' && <FinishSheet stats={sessionStats(session, sheet.at)} records={records} onSave={saveFinish} onClose={close} />}
      {sheet?.kind === 'empty' && <DiscardSheet title="Chưa tích hiệp nào. Bỏ buổi này?" onDiscard={() => void discard()} onClose={close} />}
    </>
  );
}

/** Lịch sử bài `id` qua mọi chu kỳ, hoặc null khi chưa tập buổi nào (buổi đang tập không nằm trong `history`). */
function historyOf(scope: HistoryScope, history: readonly Session[], id: string, today: string) {
  const all = exerciseHistories(scope.plans ?? [], scope.planId ?? null, history, today);
  return [...all.current, ...all.past].find((h) => h.exercise.id === id) ?? null;
}

/** Mức của hiệp gần nhất trước hiệp j có mức (hiệp sau thường giữ mức hiệp trước); không có thì bảng lấy mức lần trước. */
function lastLoad(sets: readonly { load: number | null }[], j: number): number | null {
  for (let k = j - 1; k >= 0; k -= 1) if (sets[k].load !== null) return sets[k].load;
  return null;
}
