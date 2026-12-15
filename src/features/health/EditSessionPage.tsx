/**
 * Bộ sửa một buổi đã lưu (chặng 1 mục 7, D-120): chính màn Đang tập ở `mode='edit'` (session/SessionFrame, ExercisePane,
 * SetTable), mở từ history/EditFlow.tsx ở đúng bài đã chạm. Gói riêng, tải sau (EditFlow dùng lazy), nên gói của tab không lớn thêm.
 *
 * Khác màn Đang tập: không hình to, không đồng hồ nghỉ, không giữ màn sáng, không dòng Máy, không khối ghim, không hiệp hiện tại;
 * mọi ô chạm để sửa, ô khác bản đã lưu có viền Đêm; ✓ bật tắt; "+ Thêm hiệp", Bớt, bảng của hiệp thêm như lúc tập. Không dựng
 * useRestTimer: đồng hồ nghỉ nhớ lần nghỉ của buổi đang tập ở localStorage, dựng với id của buổi khác là xóa mất lần nghỉ đó.
 * Đầu màn "Sửa buổi 4" và ngày tập; ⋯ có Đổi ngày (trong storeCore.editableDates) và Xóa buổi này. Chân màn: "Bài tiếp ›", "Lưu".
 *
 * Mọi chạm chỉ sửa bản nháp trong màn, kho chưa đổi gì; chỉ "Lưu" mới ghi (healthStore.editSession), một lần cho cả buổi. Thoát
 * khi đã sửa (✕, vuốt mép, Quay lại) thì hỏi "Bỏ thay đổi?" (D-115, SessionFrame `dirty`). Lưu không được (bộ nhớ đầy, IndexedDB
 * lỗi, số hay ngày bị từ chối): dòng đỏ "Chưa lưu được. Số vừa sửa vẫn ở đây.", nút thành "Thử lại", màn không đóng, số không mất.
 * Bỏ tích mọi hiệp rồi Lưu: bảng "Buổi này không còn hiệp nào" (Tiếp tục sửa, Xóa buổi này), vì storeCore không lưu buổi rỗng.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useUI } from '../../app/ui';
import { formatDayHeading } from '../../domain/dates';
import type { HistoryScope } from '../../domain/health/engine';
import { sessionRecords } from '../../domain/health/records';
import {
  addSet,
  doneSetCount,
  logStatus,
  nudgeReps,
  removeLastExtra,
  removeSet,
  setEffort,
  setValue,
  stepOf,
  targetsForLogs,
  toggleSet,
  visibleIndexes,
} from '../../domain/health/sessionView';
import { editableDates } from '../../domain/health/storeCore';
import type { Effort, MachineSetup, Plan, Session } from '../../domain/health/types';
import { exerciseIn } from '../../domain/health/view';
import { Button, EmptyState } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Page } from '../../ui/Page';
import { PAPER } from '../../ui/theme';
import { DeleteSessionSheet, dayNameOf, useDeleteSession } from './history/useDeleteSession';
import { DateSheet } from './session/DateSheet';
import { EmptyEditSheet } from './session/EmptyEditSheet';
import { ExercisePane } from './session/ExercisePane';
import { EditMenuSheet } from './session/MenuSheet';
import { type SegmentState, SessionFrame } from './session/SessionFrame';
import { SetSheet } from './session/SetSheet';
import { ValueSheet } from './session/ValueSheet';
import { HealthDataError, healthStore } from './store';

const SAVE_FAILED = 'Chưa lưu được. Số vừa sửa vẫn ở đây.';

/** `tick`: bảng mức tạ mở từ ✓ của một hiệp chưa có mức; bấm Xong thì ghi mức rồi tích luôn hiệp đó (như màn Đang tập). */
type SheetState =
  | null
  | { kind: 'value'; li: number; j: number; field: 'load' | 'reps'; tick?: boolean }
  | { kind: 'set'; li: number; j: number }
  | { kind: 'menu' }
  | { kind: 'date' }
  | { kind: 'delete' }
  | { kind: 'empty' };

/** Phần sửa được của buổi (ngày, hiệp, câu còn sức), để biết đã sửa chưa. Cờ `entered` không tính: sửa rồi trả số cũ là chưa sửa. */
function editKey(s: Session): string {
  return JSON.stringify([s.date, s.exercises.map((l) => [l.effort ?? null, l.sets.map((x) => [x.reps, x.load, x.done, x.extra === true])])]);
}

/**
 * Bộ sửa là trang nền trắng mà không phải route (ui.pages không đổi), nên HealthShell vẫn đặt màu thanh trạng thái theo khối Cực
 * quang: đặt màu giấy suốt lúc mở, đóng thì trả màu cũ.
 */
function usePaperTheme() {
  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const html = document.documentElement.style;
    const body = document.body.style;
    const before = { meta: meta?.getAttribute('content') ?? null, html: html.backgroundColor, body: body.backgroundColor };
    meta?.setAttribute('content', PAPER);
    html.backgroundColor = PAPER;
    body.backgroundColor = PAPER;
    return () => {
      if (before.meta !== null) meta?.setAttribute('content', before.meta);
      html.backgroundColor = before.html;
      body.backgroundColor = before.body;
    };
  }, []);
}

/** Mức của hiệp gần nhất trước hiệp j có mức; không có thì bảng lấy mức lần trước (như màn Đang tập). */
function lastLoad(sets: readonly { load: number | null }[], j: number): number | null {
  for (let k = j - 1; k >= 0; k -= 1) if (sets[k].load !== null) return sets[k].load;
  return null;
}

export function EditSessionPage({
  plan,
  session,
  sessions,
  history,
  scope,
  setups,
  startAt,
  onCancel,
  onSaved,
  onDeleted,
}: {
  /** Lịch kèm bài kho (useHealth().livePlan). */
  plan: Plan;
  /** Buổi trong kho (bản mới nhất; bộ sửa giữ bản lúc mở làm gốc so). Xóa buổi thì Hoàn tác đưa lại đúng bản này. */
  session: Session;
  /** Buổi của lịch đang dùng (lời hỏi xóa buổi). */
  sessions: readonly Session[];
  /** Buổi đã xong của mọi lịch và phạm vi kèm bài kho (useHealth().history, liveScope). */
  history: readonly Session[];
  scope: HistoryScope;
  setups: readonly MachineSetup[];
  /** Dòng nhật ký mở đầu tiên (bài đã chạm). */
  startAt: number;
  /** Thoát không lưu (đã hỏi "Bỏ thay đổi?" nếu đã sửa), hay Lưu khi chưa sửa gì. */
  onCancel: () => void;
  onSaved: (r: { before: Session; after: Session }) => void;
  onDeleted: () => void;
}) {
  const { today } = useUI();
  usePaperTheme();
  // Bản đã lưu lúc mở: gốc để so (ô đã sửa, "Bỏ thay đổi?"), kể cả khi kho đổi trong lúc sửa.
  const [original] = useState(session);
  const [draft, setDraft] = useState(session);
  const visible = useMemo(() => visibleIndexes(original), [original]);
  const [pos, setPos] = useState(() => Math.max(0, visible.indexOf(startAt)));
  const [sheet, setSheet] = useState<SheetState>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Chặn chạm Lưu hai lần trước khi `saving` kịp vẽ lại. */
  const savingRef = useRef(false);
  const remove = useDeleteSession(onDeleted);
  // Đề bài như lúc buổi này bắt đầu (historyBefore): cột "Lần trước" là buổi trước buổi này, không phải buổi gần nhất.
  const targets = useMemo(() => targetsForLogs(plan, history, original, scope.plans), [plan, history, original, scope.plans]);
  const records = useMemo(() => sessionRecords(plan, history, draft, scope.plans ?? [], setups), [plan, history, draft, scope.plans, setups]);
  const dirty = useMemo(() => editKey(draft) !== editKey(original), [draft, original]);

  const close = () => setSheet(null);
  const edit = (fn: (s: Session) => Session) => setDraft(fn);

  if (visible.length === 0) {
    return (
      <Page title="Sửa buổi" onBack={onCancel}>
        <EmptyState title="Không còn bài nào để sửa" text="Mọi bài của buổi này đã bị bỏ lúc bắt đầu." action={<Button onClick={onCancel}>Đóng</Button>} />
      </Page>
    );
  }

  const at = Math.min(pos, visible.length - 1);
  const li = visible[at];
  const log = draft.exercises[li];
  const exercise = exerciseIn(plan, log.exercise);
  const target = targets[li];
  const isSec = target?.sec !== undefined;
  const isLast = at === visible.length - 1;
  const nextName = isLast ? null : exerciseIn(plan, draft.exercises[visible[at + 1]].exercise).name;
  const { name: dayName } = dayNameOf(plan, original);

  const segments = visible.map((i, k) => {
    const st = logStatus(draft.exercises[i]);
    const state: SegmentState = k === at ? 'hiện tại' : st === 'xong' ? 'xong' : st === 'bỏ' ? 'bỏ' : 'chưa';
    return { state, label: `Bài ${k + 1}: ${exerciseIn(plan, draft.exercises[i].exercise).name}` };
  });

  const tick = (j: number) => {
    const set = log.sets[j];
    if (!set) return;
    // Bài có mức tạ mà hiệp chưa có mức: hỏi mức trước, như màn Đang tập (không lưu một hiệp đã tích mà thiếu mức).
    if (!set.done && set.load === null && exercise.unit !== 'thân' && !isSec) {
      setSheet({ kind: 'value', li, j, field: 'load', tick: true });
      return;
    }
    edit((s) => toggleSet(s, li, j));
  };

  const save = async () => {
    if (savingRef.current) return;
    if (!dirty) {
      onCancel();
      return;
    }
    if (doneSetCount(draft) === 0 && doneSetCount(original) > 0) {
      setSheet({ kind: 'empty' });
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const r = await healthStore.editSession(draft);
      // EditFlow đóng bộ sửa ngay (về Nhật ký buổi): không đặt lại trạng thái của màn đã gỡ.
      onSaved(r);
    } catch (e) {
      console.error('Orbit: lưu bản sửa buổi không thành', e);
      savingRef.current = false;
      setSaving(false);
      // Lời từ chối của luật (đang tập dở một buổi, ngày lệch thứ tự…) nói thẳng lý do; lỗi bộ nhớ thì câu chung.
      setError(e instanceof HealthDataError && e.message ? `Chưa lưu được: ${e.message.charAt(0).toLowerCase()}${e.message.slice(1).replace(/\.$/, '')}. Số vừa sửa vẫn ở đây.` : SAVE_FAILED);
    }
  };

  let valueSheet = null;
  if (sheet?.kind === 'value') {
    const s = draft.exercises[sheet.li]?.sets[sheet.j];
    if (s) {
      const { li: sli, j: sj, field } = sheet;
      const isLoad = field === 'load';
      const onDone = sheet.tick
        ? (v: number) =>
            edit((cur) => {
              const withLoad = cur.exercises[sli].sets[sj].load !== v ? setValue(cur, sli, sj, 'load', v) : cur;
              return toggleSet(withLoad, sli, sj);
            })
        : undefined;
      valueSheet = (
        <ValueSheet
          title={sheet.tick ? `Mức tạ hiệp ${sj + 1} là bao nhiêu?` : `${isLoad ? 'Mức tạ' : isSec ? 'Số giây' : 'Số lần'} · hiệp ${sj + 1}`}
          unitWord={isLoad ? (exercise.unit === 'nấc' ? 'nấc' : 'kg') : isSec ? 'giây' : 'lần'}
          value={isLoad ? (s.load ?? lastLoad(log.sets, sj) ?? target?.previous[sj]?.load ?? 0) : s.reps}
          step={stepOf(exercise, isLoad ? 'load' : isSec ? 'sec' : 'reps')}
          onChange={(v) => edit((cur) => setValue(cur, sli, sj, field, v))}
          doneLabel={sheet.tick ? 'Xong hiệp này' : undefined}
          onDone={onDone}
          onClose={close}
        />
      );
    }
  }

  const setSheetOf = sheet?.kind === 'set' ? draft.exercises[sheet.li]?.sets[sheet.j] : undefined;

  return (
    <>
      <SessionFrame
        mode="edit"
        dirty={dirty}
        title={`Sửa buổi ${original.index + 1}`}
        subtitle={formatDayHeading(draft.date, today)}
        segments={segments}
        onBack={onCancel}
        onMenu={() => setSheet({ kind: 'menu' })}
        onJump={setPos}
        scrollKey={`${li}-${log.exercise}`}
        footer={
          <>
            {error && (
              <p className="m-0 mb-2 text-[13px] leading-[18px] text-vuot" role="alert" data-testid="edit-error">
                {error}
              </p>
            )}
            <div className="flex gap-2">
              {!isLast && (
                <Button variant="secondary" className="shrink-0 gap-1! px-5" onClick={() => setPos(at + 1)} aria-label={`Bài tiếp: ${nextName}`} data-testid="edit-next">
                  Bài tiếp
                  <Icon name="forward" size={16} stroke={2.4} />
                </Button>
              )}
              <Button className="min-w-0 flex-1" aria-disabled={saving || undefined} onClick={() => void save()} data-testid="edit-save">
                {error ? 'Thử lại' : 'Lưu'}
              </Button>
            </div>
          </>
        }
      >
        <ExercisePane
          mode="edit"
          exercise={exercise}
          log={log}
          target={target}
          setups={setups}
          warmup={null}
          step={stepOf(exercise, isSec ? 'sec' : 'reps')}
          record={records.find((r) => r.li === li)?.j ?? null}
          baseline={original.exercises[li]?.sets}
          onTick={tick}
          onEdit={(j, field) => setSheet({ kind: 'value', li, j, field })}
          onStep={(j, delta) => edit((s) => nudgeReps(s, li, j, delta))}
          onEffort={(e: Effort) => edit((s) => setEffort(s, li, e))}
          onAdd={() => edit((s) => addSet(s, li))}
          onRemove={() => {
            // Hai cú chạm "Bớt" nhanh chỉ bớt một hàng: hàng màn đang thấy (sessionView.removeLastExtra `count`).
            const count = log.sets.length;
            edit((s) => removeLastExtra(s, li, count).session);
          }}
          onSetMenu={(j) => setSheet({ kind: 'set', li, j })}
          onSetup={() => undefined}
          onUnskip={() => undefined}
        />
      </SessionFrame>

      {valueSheet}
      {sheet?.kind === 'set' && setSheetOf && (
        <SetSheet
          setNo={sheet.j + 1}
          set={setSheetOf}
          unit={exercise.unit}
          isSec={isSec}
          onDelete={() => {
            const { li: sli, j: sj } = sheet;
            edit((s) => removeSet(s, sli, sj));
            close();
          }}
          onClose={close}
        />
      )}
      {sheet?.kind === 'menu' && <EditMenuSheet onDate={() => setSheet({ kind: 'date' })} onDelete={() => setSheet({ kind: 'delete' })} onClose={close} />}
      {sheet?.kind === 'date' && (
        <DateSheet
          value={draft.date}
          range={editableDates({ sessions: [...history] }, original, today)}
          today={today}
          onPick={(date) => edit((s) => ({ ...s, date }))}
          onClose={close}
        />
      )}
      {sheet?.kind === 'delete' && (
        <DeleteSessionSheet plan={plan} session={session} sessions={sessions} dayName={dayName} busy={remove.busy} onConfirm={() => void remove.run(session)} onClose={close} />
      )}
      {sheet?.kind === 'empty' && <EmptyEditSheet sessionNo={original.index + 1} busy={remove.busy} onDelete={() => void remove.run(session)} onClose={close} />}
    </>
  );
}
