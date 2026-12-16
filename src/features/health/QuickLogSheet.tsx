/**
 * Ghi nhanh của tracker Sức khỏe (D-120), mở từ nút +: cân nặng một ngày (mặc định hôm nay), nhận dấu phẩy thập phân,
 * 20–300 kg, và vòng eo nếu muốn ("+ Vòng eo", v0.17.7; lần cân gần đây có đo eo thì ô mở sẵn). Vòng eo đi cùng cân nặng của ngày
 * đó: ngày đã có số cân thì chỉ nhập vòng eo cũng được. Ngày đã có số thì thay số đó; để trống ô eo thì số eo cũ giữ nguyên. Dưới ô nhập là 5 lần cân gần nhất, xóa được, có hoàn tác.
 * Thông báo nổi trên mép bảng (`toastAbove`, v0.17.4): ở chỗ thường nó che dòng cuối của danh sách, và khi xóa lần cân duy nhất
 * (bảng thấp lại) thì che cả ô cân nặng; khi bàn phím đang mở nó còn nằm khuất dưới bàn phím.
 */
import { useState } from 'react';
import { useOnce, useSaveFailed } from '../../app/once';
import { useUI } from '../../app/ui';
import type { BodyMetric } from '../../domain/health/types';
import { formatDayLabel, formatKg, formatMetric, kgError, parseKg, waistError } from '../../domain/health/view';
import { Button, IconButton, SectionTitle, TextAction, TextField } from '../../ui/controls';
import { Sheet } from '../../ui/Sheet';
import { useChanged } from '../../ui/useChanged';
import { healthStore, useHealth } from './store';

/** Số lần cân hiện ở cuối bảng. */
const RECENT = 5;

export function QuickLogSheet({ onClose }: { onClose: () => void }) {
  const ui = useUI();
  const { metrics } = useHealth();
  const [date, setDate] = useState(ui.today);
  const [kg, setKg] = useState('');
  const [waist, setWaist] = useState('');
  // Ai đang theo dõi vòng eo thì ô mở sẵn, không phải chạm "+ Vòng eo" mỗi lần.
  const [waistOpen, setWaistOpen] = useState<'sẵn' | 'vừa mở' | null>(() => (metrics.slice(0, RECENT).some((m) => m.waistCm !== undefined) ? 'sẵn' : null));
  const [tried, setTried] = useState(false);
  const dirty = useChanged({ date, kg, waist });
  const saving = useOnce();
  const failed = useSaveFailed();
  const before = metrics.find((m) => m.date === date);
  // Ngày đã có số cân thì được để trống ô cân nặng khi chỉ ghi vòng eo.
  const onlyWaist = !kg.trim() && !!waist.trim() && before !== undefined;
  const kgProblem = onlyWaist ? null : !kg.trim() && waist.trim() ? 'Nhập cả cân nặng: ngày này chưa cân.' : kgError(kg);
  const error = tried ? (kgProblem ?? (date ? undefined : 'Chọn ngày.')) : undefined;
  const waistProblem = waistError(waist);

  const save = () => {
    setTried(true);
    const value = onlyWaist ? before.kg : parseKg(kg);
    if (kgProblem || waistProblem || value === null || !date) return;
    const cm = parseKg(waist);
    void saving.run(async () => {
      const saved = await healthStore.addMetric({ date, kg: value, ...(cm === null ? {} : { waistCm: cm }) });
      // Hoàn tác: ngày đó trước chưa có số thì xóa, có rồi thì ghi lại số cũ.
      ui.showToast({ text: `Đã ghi ${formatMetric(saved)}`, undo: () => (before ? healthStore.addMetric({ ...before, waistCm: before.waistCm ?? null }).then(() => undefined) : healthStore.deleteMetric(saved.id)) });
      onClose();
    });
  };

  const remove = async (m: BodyMetric) => {
    try {
      await healthStore.deleteMetric(m.id);
      ui.showToast({ text: `Đã xóa ${formatMetric(m)}`, keep: true, undo: () => healthStore.addMetric(m).then(() => undefined) });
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
          {waistOpen ? 'Lưu' : 'Lưu cân nặng'}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <TextField label="Ngày" type="date" value={date} max={ui.today} onChange={setDate} />
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <TextField label="Cân nặng (kg)" value={kg} onChange={setKg} placeholder={waistOpen && before ? `Đã ghi ${formatKg(before.kg)}` : 'Ví dụ: 72,5'} inputMode="decimal" error={error} autoFocus />
          </div>
          {waistOpen && (
            <div className="min-w-0 flex-1" data-testid="health-waist-field">
              <TextField label="Vòng eo (cm)" value={waist} onChange={setWaist} placeholder="Ví dụ: 84" inputMode="decimal" error={tried ? (waistProblem ?? undefined) : undefined} autoFocus={waistOpen === 'vừa mở'} />
            </div>
          )}
        </div>
        {!waistOpen && (
          <div className="-mt-2 flex">
            <TextAction onClick={() => setWaistOpen('vừa mở')} data-testid="health-waist-add">
              + Vòng eo
            </TextAction>
          </div>
        )}
      </div>
      {metrics.length > 0 && (
        <section className="mt-5">
          <SectionTitle>Lần cân gần đây</SectionTitle>
          {/* D-133: các lần cân là một nhóm dòng trong thẻ trắng bo 20, không kẻ. */}
          <ul className="card m-0 flex list-none flex-col rounded-[20px] px-0 py-1" aria-label="Lần cân gần đây">
            {metrics.slice(0, RECENT).map((m) => (
              <li key={m.id} className="flex min-h-11 items-center gap-2 pr-1 pl-4" data-testid="health-kg-row">
                <span className="flex-1 text-[15px] leading-5">{formatDayLabel(m.date, ui.today)}</span>
                <span className="text-[15px] leading-5 font-semibold tabular">{formatMetric(m)}</span>
                <IconButton icon="trash" label={`Xóa ${formatMetric(m)} ngày ${formatDayLabel(m.date, ui.today)}`} onClick={() => void remove(m)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </Sheet>
  );
}
