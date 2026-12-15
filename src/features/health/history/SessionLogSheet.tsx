/**
 * Nhật ký buổi (D-120): chạm một buổi đã tập ở tab Lịch. Ngày, tên buổi, sẵn sàng, ghi chú, rồi từng bài. Chân bảng: nút phụ
 * "Sửa buổi" (mở bộ sửa ở bài đầu) và "Xóa buổi này" (tập nhầm, ghi nhầm), có hỏi lại nói rõ tiến độ sẽ đổi thế nào
 * (./useDeleteSession.tsx). Xóa xong thì thông báo "Đã xóa buổi 4" có Hoàn tác.
 * Dòng tên buổi không lặp chữ "buổi" (v0.17.4, view.ts sessionDayLine): "Buổi A · 4/18", "Thân trên · buổi 4/18".
 * Chặng 1 mục 7 (sửa buổi đã lưu): mỗi dòng bài chạm được, mở bộ sửa đúng bài đó (./EditFlow.tsx). Buổi đã sửa thì dòng số đếm
 * thêm "· đã sửa". Vừa lưu bản sửa thì đầu bảng có khối xanh "Buổi sau đổi theo bản sửa" (view.ts editEffects), mỗi thay đổi một
 * dòng kèm đúng chữ lý do của luật; không đổi gì thì "Buổi sau không đổi". Đang tập dở một buổi thì không sửa được (đề bài của
 * buổi đó đã tính theo nhật ký cũ): dòng bài không chạm được, "Sửa buổi" mờ kèm "Xong buổi đang tập rồi sửa.".
 * Thông báo hiện lúc bảng mở ("Đã lưu bản sửa · Hoàn tác") nằm đè lên hàng nút chân bảng (Sheet `toastOverFooter`), như trang
 * phác: ở chỗ thường nó che dòng bài cuối, nổi trên mép bảng thì che ngày và số đếm ở đầu bảng.
 */
import { useMemo, useState } from 'react';
import { useUI } from '../../../app/ui';
import { formatDayHeading } from '../../../domain/dates';
import { cycleProgress } from '../../../domain/health/engine';
import { readinessLabel, sessionLines, sessionStatsText } from '../../../domain/health/progress';
import { visibleIndexes } from '../../../domain/health/sessionView';
import type { Plan, Session } from '../../../domain/health/types';
import { type EditEffect, sessionDayLine } from '../../../domain/health/view';
import { Button } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';
import { EditEffects, LogLines } from './LogLines';
import { DeleteSessionSheet, dayNameOf, useDeleteSession } from './useDeleteSession';

/** Lời giải thích khi không sửa được vì đang tập dở một buổi (trùng lời từ chối của storeCore.editSession). */
export const EDIT_BLOCKED_TEXT = 'Xong buổi đang tập rồi sửa.';

export function SessionLogSheet({
  plan,
  session,
  sessions,
  effects,
  blocked,
  onEdit,
  onClose,
}: {
  /** Lịch kèm bài kho (useHealth().livePlan): bài đổi từ kho có tên. */
  plan: Plan;
  session: Session;
  sessions: readonly Session[];
  /** Hệ quả của bản sửa vừa lưu (khối xanh đầu bảng); null khi không vừa sửa. */
  effects: EditEffect[] | null;
  /** Đang tập dở một buổi: không mở bộ sửa. */
  blocked: boolean;
  /** Mở bộ sửa ở dòng nhật ký `li`. */
  onEdit: (li: number) => void;
  onClose: () => void;
}) {
  const ui = useUI();
  const lines = useMemo(() => sessionLines(plan, session), [plan, session]);
  const visible = useMemo(() => visibleIndexes(session), [session]);
  const editable = useMemo(() => new Set(visible), [visible]);
  const [asking, setAsking] = useState(false);
  const remove = useDeleteSession(onClose);
  const tag = readinessLabel(session.readiness);
  const { name: dayName, position } = dayNameOf(plan, session);
  const total = cycleProgress(plan, []).total;
  const first = visible[0];
  const canEdit = !blocked && first !== undefined;
  return (
    <>
      <Sheet
        title="Nhật ký buổi"
        onClose={onClose}
        // Bảng gần cao kín màn: thông báo ("Đã lưu bản sửa · Hoàn tác") đè lên hàng nút chân bảng, không che đầu bảng hay khối xanh.
        toastOverFooter
        footer={
          // Thông báo đang đè lên hàng nút: ẩn hàng nút (vẫn giữ chỗ) cho khỏi lộ mép gạch chân đỏ ở góc bo của thông báo, và để Tab
          // không tới hai nút đang bị che.
          <div className={`flex flex-col gap-2 ${ui.toast ? 'invisible' : ''}`} data-testid="health-log-footer">
            <div className="flex items-center gap-4">
              <Button variant="secondary" className="min-w-0 flex-1" disabled={!canEdit} aria-describedby={blocked ? 'health-log-blocked' : undefined} onClick={() => onEdit(first)} data-testid="health-log-edit">
                Sửa buổi
              </Button>
              <Button variant="ghost" className="shrink-0 text-vuot!" onClick={() => setAsking(true)} data-testid="health-log-delete">
                Xóa buổi này
              </Button>
            </div>
            {blocked && (
              <p id="health-log-blocked" className="m-0 text-[13px] leading-[18px] text-chu-phu" data-testid="health-log-blocked">
                {EDIT_BLOCKED_TEXT}
              </p>
            )}
          </div>
        }
      >
        <div className="flex flex-col gap-0.5" data-testid="health-log-head">
          <p className="m-0 text-[15px] leading-5 font-semibold">{formatDayHeading(session.date, ui.today)}</p>
          <p className="m-0 text-[13px] leading-[18px] text-chu-phu tabular">{sessionDayLine(dayName, position, session.index + 1, total)}</p>
          <p className="m-0 text-[13px] leading-[18px] text-chu-phu tabular">
            {sessionStatsText(session)}
            {session.editedAt !== undefined && <span data-testid="health-log-edited"> · đã sửa</span>}
          </p>
          {tag && <p className="m-0 text-[13px] leading-[18px] font-semibold">{tag}</p>}
          {session.note && <p className="m-0 mt-1 text-[13px] leading-5 [overflow-wrap:anywhere]">{session.note}</p>}
        </div>
        {effects && <EditEffects effects={effects} />}
        <div className="mt-1">
          <LogLines lines={lines} onOpen={canEdit ? onEdit : undefined} canOpen={(li) => editable.has(li)} />
        </div>
      </Sheet>
      {asking && (
        <DeleteSessionSheet
          plan={plan}
          session={session}
          sessions={sessions}
          dayName={dayName}
          busy={remove.busy}
          onConfirm={() => void remove.run(session)}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}
