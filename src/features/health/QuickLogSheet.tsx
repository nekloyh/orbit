/**
 * Ghi nhanh của tracker Sức khỏe (D-120), mở từ nút +: cân nặng một ngày (mặc định hôm nay), nhận dấu phẩy thập phân,
 * 20–300 kg. Ngày đã có số thì thay số đó. Dưới ô nhập là 5 lần cân gần nhất, xóa được, có hoàn tác.
 * Thông báo nổi trên mép bảng (`toastAbove`, v0.17.4): ở chỗ thường nó che dòng cuối của danh sách, và khi xóa lần cân duy nhất
 * (bảng thấp lại) thì che cả ô cân nặng; khi bàn phím đang mở nó còn nằm khuất dưới bàn phím.
 */
import { useState } from 'react';
import { useOnce, useSaveFailed } from '../../app/once';
import { useUI } from '../../app/ui';
import type { BodyMetric } from '../../domain/health/types';
import { formatDayLabel, formatKg, kgError, parseKg } from '../../domain/health/view';
import { Button, IconButton, SectionTitle, TextField } from '../../ui/controls';
import { Sheet } from '../../ui/Sheet';
import { useChanged } from '../../ui/useChanged';
import { healthStore, useHealth } from './store';

export function QuickLogSheet({ onClose }: { onClose: () => void }) {
  const ui = useUI();
  const { metrics } = useHealth();
  const [date, setDate] = useState(ui.today);
  const [kg, setKg] = useState('');
  const [tried, setTried] = useState(false);
  const dirty = useChanged({ date, kg });
  const saving = useOnce();
  const failed = useSaveFailed();
  const error = tried ? (kgError(kg) ?? (date ? undefined : 'Chọn ngày.')) : undefined;

  const save = () => {
    setTried(true);
    const value = parseKg(kg);
    if (kgError(kg) || value === null || !date) return;
    void saving.run(async () => {
      const before = metrics.find((m) => m.date === date);
      const saved = await healthStore.addMetric({ date, kg: value });
      // Hoàn tác: ngày đó trước chưa có số thì xóa, có rồi thì ghi lại số cũ.
      ui.showToast({ text: `Đã ghi ${formatKg(saved.kg)}`, undo: () => (before ? healthStore.addMetric(before).then(() => undefined) : healthStore.deleteMetric(saved.id)) });
      onClose();
    });
  };

  const remove = async (m: BodyMetric) => {
    try {
      await healthStore.deleteMetric(m.id);
      ui.showToast({ text: `Đã xóa ${formatKg(m.kg)}`, keep: true, undo: () => healthStore.addMetric(m).then(() => undefined) });
    } catch (e) {
      failed(e);
    }
  };

  return (
    <Sheet
      title="Ghi nhanh"
      onClose={onClose}
      dirty={dirty}
      toastAbove
      footer={
        <Button block disabled={saving.busy} onClick={save} data-testid="health-kg-save">
          Lưu cân nặng
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField label="Ngày" type="date" value={date} max={ui.today} onChange={setDate} />
        <TextField label="Cân nặng (kg)" value={kg} onChange={setKg} placeholder="Ví dụ: 72,5" inputMode="decimal" error={error} autoFocus />
      </div>
      {metrics.length > 0 && (
        <section className="mt-5">
          <SectionTitle>Lần cân gần đây</SectionTitle>
          <ul className="m-0 list-none p-0" aria-label="Lần cân gần đây">
            {metrics.slice(0, 5).map((m) => (
              <li key={m.id} className="flex min-h-11 items-center gap-2 border-b border-ke-nhat last:border-b-0" data-testid="health-kg-row">
                <span className="flex-1 text-[15px] leading-5">{formatDayLabel(m.date, ui.today)}</span>
                <span className="text-[15px] leading-5 font-semibold tabular">{formatKg(m.kg)}</span>
                <IconButton icon="trash" label={`Xóa ${formatKg(m.kg)} ngày ${formatDayLabel(m.date, ui.today)}`} className="-mr-2.5" onClick={() => void remove(m)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </Sheet>
  );
}
