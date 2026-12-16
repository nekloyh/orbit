import { useState } from 'react';
import { useSettings } from '../../app/hooks';
import { useOnce } from '../../app/once';
import { chooseTracker, useActiveTracker } from '../../app/tracker';
import { useUI } from '../../app/ui';
import { updateSettings } from '../../db/repo';
import { Button, StatusLabel, TextField } from '../../ui/controls';
import { GROUP } from '../../ui/Group';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';
import { useChanged } from '../../ui/useChanged';

export const TRACKERS = [
  { id: 'finance', name: 'Tài chính', sub: 'Thu chi, ngân sách, thống kê', ready: true },
  { id: 'habits', name: 'Thói quen', sub: 'Check-in hằng ngày, chuỗi ngày', ready: true },
  { id: 'health', name: 'Sức khỏe', sub: 'Lịch tập, cân nặng', ready: true },
  { id: 'time', name: 'Thời gian', sub: 'Giờ làm việc, dự án', ready: false },
] as const;

/** Thiết kế "Chọn tracker" (H-01): chạm tracker đã có để chuyển; lựa chọn được nhớ khi mở lại app. */
export function TrackerSheet({ onClose }: { onClose: () => void }) {
  const { popAll } = useUI();
  const switching = useOnce();
  const active = useActiveTracker();
  return (
    <Sheet title="Chọn tracker" onClose={onClose}>
      {/* D-133: các tracker là một nhóm dòng trong thẻ trắng, tách nhau bằng khoảng trống. */}
      <ul className={`m-0 list-none ${GROUP}`}>
        {TRACKERS.map((t) => {
          const body = (
            <>
              <div className={t.ready ? '' : 'text-chu-phu'}>
                <div className={`text-[15px] leading-[22px] ${t.ready ? 'font-semibold' : 'font-semibold'}`}>{t.name}</div>
                <div className="text-[13px] leading-4">{t.sub}</div>
              </div>
              {t.id === active ? (
                // Dấu chọn trắng trên Đêm: bảng mở được từ cả ba tracker, Thói quen và Sức khỏe không dùng vàng.
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muc text-giay" aria-label="Đang chọn">
                  <Icon name="check" size={16} stroke={2.5} />
                </span>
              ) : t.ready ? (
                <StatusLabel tone="ok">Đang dùng được</StatusLabel>
              ) : (
                <StatusLabel tone="soon">Sắp có</StatusLabel>
              )}
            </>
          );
          return (
            <li key={t.id}>
              {t.ready ? (
                <button
                  type="button"
                  aria-pressed={t.id === active}
                  onClick={() =>
                    void switching.run(async () => {
                      if (t.id !== active) {
                        await chooseTracker(t.id);
                        popAll(); // D-64: đổi từ Cài đặt thì về thẳng màn chính của tracker mới
                      }
                      onClose();
                    })
                  }
                  className="flex min-h-[61px] w-full items-center justify-between gap-3 py-2 pr-3.5 pl-4 text-left text-muc active:bg-muc/[0.05]"
                >
                  {body}
                </button>
              ) : (
                <div className="flex min-h-[61px] items-center justify-between gap-3 py-2 pr-3.5 pl-4">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

export function ProfileSheet({ onClose }: { onClose: () => void }) {
  const settings = useSettings();
  const [name, setName] = useState(settings?.name ?? '');
  const dirty = useChanged(name);
  const { showToast } = useUI();
  const saving = useOnce(); // chạm hai lần: một lần lưu, một thông báo; lỗi thì bảng giữ nguyên
  return (
    <Sheet
      title="Hồ sơ"
      onClose={onClose}
      dirty={dirty}
      footer={
        <Button
          block
          disabled={saving.busy}
          onClick={() =>
            void saving.run(async () => {
              await updateSettings({ name: name.trim() || undefined });
              showToast({ text: 'Đã lưu hồ sơ' });
              onClose();
            })
          }
        >
          Lưu
        </Button>
      }
    >
      <TextField label="Tên của bạn" value={name} onChange={setName} placeholder="Ví dụ: Minh" autoFocus />
      <p className="phu mt-2 text-chu-phu">Chữ đầu của tên hiện ở góc Tổng quan. Tên chỉ lưu trên máy này.</p>
    </Sheet>
  );
}
