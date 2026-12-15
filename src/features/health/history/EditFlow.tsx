/**
 * Sửa một buổi đã lưu (chặng 1 mục 7, D-120): lớp tại chỗ của màn tab, không phải route. Đi giữa hai lớp: Nhật ký buổi (bảng,
 * ./SessionLogSheet.tsx) và bộ sửa (trang, ../EditSessionPage.tsx, gói riêng tải sau). Bảng nằm tầng trên trang (z-40 trên
 * z-30, src/ui/inert.ts), nên mở bộ sửa là đóng bảng; không bao giờ để bảng mở dưới bộ sửa.
 *
 * Lối vào: Lịch → chạm buổi (mở Nhật ký buổi), chạm một dòng bài hay "Sửa buổi" (bài đầu); Hôm nay, Đã xong → chạm một dòng của
 * "Buổi vừa tập" (mở thẳng bộ sửa ở bài đó). Thoát bộ sửa (đã hỏi "Bỏ thay đổi?" nếu đã sửa) thì về chỗ đã mở nó. Lưu xong thì
 * về Nhật ký buổi, đầu bảng là khối "Buổi sau đổi theo bản sửa" (view.ts editEffects), kèm thông báo "Đã lưu bản sửa · Hoàn
 * tác" (healthStore.revertEdit; không hoàn tác được thì nói lý do).
 */
import { Suspense, lazy, useEffect, useState } from 'react';
import { useSaveFailed } from '../../../app/once';
import { UNDO_FAILED, useUI } from '../../../app/ui';
import type { Session } from '../../../domain/health/types';
import { type EditEffect, editEffects } from '../../../domain/health/view';
import { type HealthState, healthStore } from '../store';
import { SessionLogSheet } from './SessionLogSheet';

const loadEditor = () => import('../EditSessionPage');
const EditSessionPage = lazy(() => loadEditor().then((m) => ({ default: m.EditSessionPage })));

/** Tải sẵn gói bộ sửa (Nhật ký buổi vừa mở, Hôm nay ở Đã xong): chạm một dòng bài thì trang trượt vào ngay. Lỗi thì bỏ qua. */
export function prefetchEditor(): void {
  void loadEditor().catch(() => undefined);
}

/** Lớp đang hiện: Nhật ký buổi, hay bộ sửa ở dòng nhật ký `li` (`from`: thoát thì về Nhật ký buổi hay đóng hẳn). */
type View = { kind: 'log' } | { kind: 'edit'; li: number; from: 'log' | 'outside' };

export type EditStart = { kind: 'log' } | { kind: 'edit'; li: number };

export function EditFlow({ health, sessionId, start, onClose }: { health: HealthState; sessionId: string; start: EditStart; onClose: () => void }) {
  const ui = useUI();
  const failed = useSaveFailed();
  const [view, setView] = useState<View>(() => (start.kind === 'log' ? start : { ...start, from: 'outside' }));
  /** Hệ quả của bản sửa vừa lưu, gắn với `editedAt` của bản đó: Hoàn tác đúng lần sửa này thì khối biến mất. */
  const [effects, setEffects] = useState<{ editedAt: number; list: EditEffect[] } | null>(null);
  useEffect(() => prefetchEditor(), []);

  const plan = health.livePlan;
  const session = health.sessions.find((s) => s.id === sessionId && s.status === 'xong');
  if (!plan || !session) return null;
  // Đang tập dở một buổi (bất kể lịch nào): storeCore.editSession từ chối, nên màn không mở bộ sửa.
  const blocked = health.current !== null;

  const leaveEditor = () => (view.kind === 'edit' && view.from === 'log' ? setView({ kind: 'log' }) : onClose());

  const saved = ({ before, after }: { before: Session; after: Session }) => {
    const editedAt = after.editedAt;
    if (editedAt === undefined || editedAt === before.editedAt) {
      // Không có gì đổi (storeCore không ghi): về chỗ cũ, không thông báo.
      leaveEditor();
      return;
    }
    setEffects({ editedAt, list: editEffects(plan, health.history, before, after, ui.today, health.liveScope) });
    setView({ kind: 'log' });
    ui.showToast({
      text: 'Đã lưu bản sửa',
      undo: async () => {
        try {
          if (await healthStore.revertEdit(before, editedAt)) {
            setEffects((e) => (e?.editedAt === editedAt ? null : e));
            return;
          }
        } catch (e) {
          failed(e);
          return UNDO_FAILED;
        }
        // Hiếm: buổi đã xóa, đã sửa lần nữa, hay vừa bắt đầu một buổi (đề bài của buổi đó tính theo bản sửa).
        ui.showToast({ text: 'Không hoàn tác được: buổi đã đổi sau lúc sửa' });
        return UNDO_FAILED;
      },
    });
  };

  if (view.kind === 'log') {
    return (
      <SessionLogSheet
        plan={plan}
        session={session}
        sessions={health.sessions}
        effects={effects?.list ?? null}
        blocked={blocked}
        onEdit={(li) => {
          // Sửa tiếp ngay sau khi lưu: thông báo "Đã lưu bản sửa · Hoàn tác" của lần trước tắt, không còn Hoàn tác đè lên bản đang sửa.
          ui.hideToast();
          setView({ kind: 'edit', li, from: 'log' });
        }}
        onClose={onClose}
      />
    );
  }
  return (
    <Suspense fallback={null}>
      <EditSessionPage
        plan={plan}
        session={session}
        sessions={health.sessions}
        history={health.history}
        scope={health.liveScope}
        setups={health.setups}
        startAt={view.li}
        onCancel={leaveEditor}
        onSaved={saved}
        onDeleted={onClose}
      />
    </Suspense>
  );
}
