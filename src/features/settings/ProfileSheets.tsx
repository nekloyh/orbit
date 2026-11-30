import { useState } from 'react';
import { useSettings } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { updateSettings } from '../../db/repo';
import { Button, StatusLabel, TextField } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';

export const TRACKERS = [
  { id: 'finance', name: 'Tài chính', sub: 'Thu chi, ngân sách, thống kê', ready: true },
  { id: 'habit', name: 'Thói quen', sub: 'Check-in hằng ngày, chuỗi ngày', ready: false },
  { id: 'health', name: 'Sức khỏe', sub: 'Cân nặng, giấc ngủ, tập luyện', ready: false },
  { id: 'time', name: 'Thời gian', sub: 'Giờ làm việc, dự án', ready: false },
] as const;

/** Thiết kế "Chọn tracker": Tài chính đang dùng, các tracker khác sắp có. */
export function TrackerSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Chọn tracker" onClose={onClose}>
      <ul className="m-0 list-none border-t-2 border-muc p-0">
        {TRACKERS.map((t) => (
          <li key={t.id} className="flex min-h-[61px] items-center justify-between gap-3 border-b border-ke-nhat py-2 last:border-b-0">
            <div className={t.ready ? '' : 'text-chu-phu'}>
              <div className={`text-[15px] leading-[22px] font-bold ${t.ready ? '' : 'font-semibold'}`}>{t.name}</div>
              <div className="text-[12px] leading-4">{t.sub}</div>
            </div>
            {t.ready ? (
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muc text-vang" aria-label="Đang chọn">
                <Icon name="check" size={16} stroke={2.5} />
              </span>
            ) : (
              <StatusLabel tone="soon">Sắp có</StatusLabel>
            )}
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

export function ProfileSheet({ onClose }: { onClose: () => void }) {
  const settings = useSettings();
  const [name, setName] = useState(settings?.name ?? '');
  const { showToast } = useUI();
  return (
    <Sheet
      title="Hồ sơ"
      onClose={onClose}
      footer={
        <Button
          block
          onClick={async () => {
            await updateSettings({ name: name.trim() || undefined });
            showToast({ text: 'Đã lưu hồ sơ' });
            onClose();
          }}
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
