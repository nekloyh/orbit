/**
 * Màn Đang tập (D-120, SPEC-v0.14 §6.2): toàn màn hình, mỗi bài một màn, mở bằng openSession(ui, sessionId) (./nav.ts).
 * Buổi (Session trong kho) là nguồn thật: thứ tự bài, số từng hiệp, bài đã bỏ đều nằm ở đó và ghi ngay mỗi lần chạm
 * (healthStore.updateCurrent). Đề bài (khoảng lần, nghỉ, lý do, lần trước) không lưu: tính lại bằng nextSession và ghép về
 * từng dòng nhật ký (domain/health/sessionView.ts). Trong màn chỉ giữ vài thứ tạm: bài đang xem, bảng đang mở, đồng hồ nghỉ
 * (đồng hồ nhớ lần nghỉ ở localStorage nên tải lại trang vẫn đếm tiếp, session/useRestTimer.ts).
 * Đóng bằng ✕ không mất gì: buổi vẫn đang tập, Hôm nay có nút "Tiếp tục buổi". Mở lại thì vào bài đầu tiên chưa xong.
 */
import { useMemo, useState } from 'react';
import { useSaveFailed } from '../../app/once';
import { useUI } from '../../app/ui';
import { type HistoryScope, swapTarget } from '../../domain/health/engine';
import {
  alternativesOf,
  canMoveToEnd,
  doneSetCount,
  firstOpenPosition,
  logStatus,
  moveToEnd,
  nudgeReps,
  sessionStats,
  sessionWarmups,
  setEffort,
  setValue,
  skipLog,
  statsLine,
  stepOf,
  swapBlock,
  swapLog,
  targetsForLogs,
  toggleSet,
  unskipLog,
  visibleIndexes,
} from '../../domain/health/sessionView';
import type { Effort, MachineSetup, Plan, Session } from '../../domain/health/types';
import { exerciseIn } from '../../domain/health/view';
import { Button, EmptyState } from '../../ui/controls';
import { Page } from '../../ui/Page';
import { ExercisePane } from './session/ExercisePane';
import { FinishSheet } from './session/FinishSheet';
import { DiscardSheet, MenuSheet } from './session/MenuSheet';
import { RestPill } from './session/RestPill';
import { type SegmentState, SessionFrame } from './session/SessionFrame';
import { SetupSheet } from './session/SetupSheet';
import { ValueSheet } from './session/ValueSheet';
import { useRestTimer } from './session/useRestTimer';
import { useWakeLock } from './session/useWakeLock';
import { healthStore, useHealth } from './store';

/** Nghỉ mặc định khi không tính lại được đề bài (hiếm). */
const DEFAULT_REST_SEC = 60;

/** `tick`: bảng mức tạ mở từ ✓ của một hiệp chưa có mức; bấm Xong thì ghi mức rồi tích luôn hiệp đó. */
type SheetState = null | { kind: 'value'; li: number; j: number; field: 'load' | 'reps'; tick?: boolean } | { kind: 'setup' } | { kind: 'menu' } | { kind: 'finish'; at: number } | { kind: 'empty' };

export function SessionPage({ sessionId, onBack }: { sessionId: string; onBack: () => void }) {
  const { ready, plan, activeSession, history, scope, setups } = useHealth();
  if (!ready) return <Page title="Đang tập" onBack={onBack}>{null}</Page>;
  if (!plan || !activeSession || activeSession.id !== sessionId) {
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
  return <Live plan={plan.plan} session={activeSession} history={history} scope={scope} setups={setups} onBack={onBack} />;
}

function Live({
  plan,
  session,
  history,
  scope,
  setups,
  onBack,
}: {
  plan: Plan;
  session: Session;
  /** Buổi đã xong của mọi lịch và phạm vi lọc (useHealth), cho targetsForLogs và swapTarget. */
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
  const visible = useMemo(() => visibleIndexes(session), [session]);
  const targets = useMemo(() => targetsForLogs(plan, history, session, scope.plans), [plan, history, session, scope.plans]);
  const warmups = useMemo(() => sessionWarmups(plan, session, targets), [plan, session, targets]);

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

  const segments = visible.map((i, k) => {
    const st = logStatus(session.exercises[i]);
    const state: SegmentState = k === at ? 'hiện tại' : st === 'xong' ? 'xong' : st === 'bỏ' ? 'bỏ' : 'chưa';
    return { state, label: `Bài ${k + 1}: ${exerciseIn(plan, session.exercises[i].exercise).name}` };
  });

  /**
   * Tích (hoặc bỏ tích) hiệp j; tích thì đếm nghỉ (thay luôn lời báo hết giờ của lần nghỉ trước), trừ hiệp cuối cùng của cả
   * buổi: khi đó chỉ ẩn lời báo. Số đang hiện (kể cả số gợi ý màu xám) là số được ghi.
   * Đếm nghỉ chỉ sau khi đã lưu: lưu hỏng thì hiệp không hiện là đã tích, nên cũng không đếm nghỉ cho nó. Âm thanh vẫn mở khóa
   * ngay trong cú chạm (unlock), vì iOS không cho mở khóa sau khi chờ lưu.
   */
  const toggle = (j: number, done: boolean) => {
    const finalSet = isLast && log.sets.every((x, k) => k === j || x.done);
    const rest = target?.restSec ?? DEFAULT_REST_SEC;
    if (!done && !finalSet) timer.unlock();
    void write((s) => toggleSet(s, li, j)).then((saved) => {
      if (!saved || done) return;
      if (finalSet) timer.dismiss();
      else timer.begin(rest);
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

  const finish = () => setSheet(doneSetCount(session) === 0 ? { kind: 'empty' } : { kind: 'finish', at: Date.now() });
  const saveFinish = async (note: string) => {
    await healthStore.finishSession(session.id, note || undefined);
    timer.skip();
    ui.showToast({ text: 'Đã lưu buổi tập' });
    onBack();
  };

  const swapTo = (toId: string) => {
    if (!target) return;
    const next = swapTarget(plan, history, target, toId, { readiness: session.readiness, today: session.date, why: 'máy bận' }, scope);
    write((s) => swapLog(s, li, next));
    close();
  };

  let valueSheet = null;
  if (sheet?.kind === 'value') {
    const s = session.exercises[sheet.li]?.sets[sheet.j];
    if (s) {
      const isLoad = sheet.field === 'load';
      const isSec = target?.sec !== undefined;
      const { li: sli, j: sj, field } = sheet;
      // Mở từ ✓: Xong ghi mức đang hiện (kể cả khi chưa chạm −/+) rồi tích hiệp; đóng cách khác là thôi, không tích.
      const onDone = sheet.tick
        ? (v: number) => {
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
          onChange={(v) => write((cur) => setValue(cur, sli, sj, field, v))}
          doneLabel={sheet.tick ? 'Xong hiệp này' : undefined}
          onDone={onDone}
          onClose={close}
        />
      );
    }
  }

  return (
    <>
      <SessionFrame
        title={`Bài ${at + 1}/${visible.length}`}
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
            <RestPill timer={timer} />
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
          onUnskip={() => write((s) => unskipLog(s, li))}
        />
      </SessionFrame>

      {valueSheet}
      {sheet?.kind === 'setup' && <SetupSheet exercise={exercise} setups={setups} onClose={close} />}
      {sheet?.kind === 'menu' && (
        <MenuSheet
          canLater={canMoveToEnd(session, li)}
          alternatives={swapHint === null ? alternativesOf(plan, session, li) : []}
          swapHint={swapHint ?? undefined}
          onLater={() => {
            write((s) => moveToEnd(s, li));
            close();
          }}
          onSwap={swapTo}
          onSkip={(reason) => {
            write((s) => skipLog(s, li, reason));
            close();
            if (!isLast) setPos(at + 1);
          }}
          onDiscard={() => void discard()}
          onClose={close}
        />
      )}
      {sheet?.kind === 'finish' && <FinishSheet summary={statsLine(sessionStats(session, sheet.at))} onSave={saveFinish} onClose={close} />}
      {sheet?.kind === 'empty' && <DiscardSheet title="Chưa tích hiệp nào. Bỏ buổi này?" onDiscard={() => void discard()} onClose={close} />}
    </>
  );
}

/** Mức của hiệp gần nhất trước hiệp j có mức (hiệp sau thường giữ mức hiệp trước); không có thì bảng lấy mức lần trước. */
function lastLoad(sets: readonly { load: number | null }[], j: number): number | null {
  for (let k = j - 1; k >= 0; k -= 1) if (sets[k].load !== null) return sets[k].load;
  return null;
}
