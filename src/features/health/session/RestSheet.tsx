/**
 * Bảng "Giờ nghỉ" của một bài (chặng 1 mục 3): mở từ chữ giờ trên viên nghỉ ("Nghỉ 1:12 ›") hay ⋯ → Giờ nghỉ. Số 20 px giữa
 * − và + (mỗi chạm 15 giây), dưới là bốn mức 1:00 · 1:30 · 2:00 · 3:00. Chạm một mức là lưu và đóng; chỉnh bằng −/+ thì bấm Lưu.
 * Số mới nhớ cho bài (`MachineSetup.restSec`, savePrefs) và màn cha áp ngay cho lần nghỉ đang chạy. Chỉ khi số khác lịch, cuối
 * bảng có dòng "Lịch: 1:30 · Về 1:30": về số của lịch là quên số đã nhớ (lịch thắng). Lưu đúng số của lịch cũng là quên.
 */
import { useState } from 'react';
import { useOnce } from '../../../app/once';
import { formatClock } from '../../../domain/health/sessionView';
import { PREF_REST_MAX } from '../../../domain/health/storeCore';
import { Button, Chip, TextAction } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';

/** Một chạm − / + đổi bấy nhiêu giây. */
export const REST_STEP_SEC = 15;
/** Bốn mức chạm nhanh. */
export const REST_PRESETS = [60, 90, 120, 180] as const;
/** Ngắn nhất chỉnh được bằng −: nghỉ 0 giây không phải là nghỉ. */
const REST_MIN_SEC = REST_STEP_SEC;

export function RestSheet({
  planSec,
  savedSec,
  onSave,
  onClose,
}: {
  /** Giờ nghỉ của lịch cho bài này (đề bài). */
  planSec: number;
  /** Số đã nhớ cho bài (null: đang theo lịch). */
  savedSec: number | null;
  /** Lưu số mới (null: quên số đã nhớ, theo lịch). Màn cha ghi vào kho, áp cho lần nghỉ đang chạy, rồi đóng bảng. */
  onSave: (sec: number | null) => Promise<void>;
  onClose: () => void;
}) {
  const initial = savedSec ?? planSec;
  const [sec, setSec] = useState(initial);
  const saving = useOnce();
  const save = (v: number) => void saving.run(() => onSave(v === planSec ? null : v));
  const bump = (d: number) => setSec((cur) => Math.min(PREF_REST_MAX, Math.max(REST_MIN_SEC, Math.round(cur / REST_STEP_SEC) * REST_STEP_SEC + d)));
  // D-133: − và + là núm (thứ chạm được), số giờ nghỉ nằm trong rãnh lõm như bộ đếm của bảng hiệp.
  const ring = 'knob press flex h-14 w-14 shrink-0 items-center justify-center rounded-full ten-muc tabular leading-none text-muc disabled:opacity-35';
  return (
    <Sheet
      title="Giờ nghỉ"
      onClose={onClose}
      dirty={sec !== initial && !saving.busy}
      footer={
        <Button block disabled={saving.busy} onClick={() => save(sec)} data-testid="rest-save">
          Lưu
        </Button>
      }
    >
      <div className="flex items-center justify-between gap-3 py-2" role="group" aria-label="Giờ nghỉ giữa hai hiệp">
        <button type="button" className={ring} onClick={() => bump(-REST_STEP_SEC)} disabled={sec <= REST_MIN_SEC} aria-label="Bớt 15 giây" data-testid="rest-sheet-minus">
          −
        </button>
        <output className="well ten-muc flex h-14 min-w-0 flex-1 items-center justify-center rounded-2xl tabular text-muc" aria-live="polite" data-testid="rest-sheet-value">
          {formatClock(sec)}
        </output>
        <button type="button" className={ring} onClick={() => bump(REST_STEP_SEC)} disabled={sec >= PREF_REST_MAX} aria-label="Thêm 15 giây" data-testid="rest-sheet-plus">
          +
        </button>
      </div>
      {/* Chip trắng trên Nền đất của bảng (chip thường nền Nền phím gần trùng nền). */}
      <div className="mt-1 flex flex-wrap gap-2" role="group" aria-label="Mức nhanh: chạm là lưu">
        {REST_PRESETS.map((p) => (
          <Chip key={p} selected={sec === p} disabled={saving.busy} onClick={() => save(p)} className={sec === p ? '' : 'bg-giay!'} data-testid={`rest-preset-${p}`}>
            {formatClock(p)}
          </Chip>
        ))}
      </div>
      {sec !== planSec && (
        <div className="mt-3 flex items-center justify-between pt-1" data-testid="rest-plan">
          <p className="m-0 text-[13px] leading-[18px] text-chu-phu tabular">Lịch: {formatClock(planSec)}</p>
          <TextAction onClick={() => save(planSec)} disabled={saving.busy} data-testid="rest-plan-reset">
            Về {formatClock(planSec)}
          </TextAction>
        </div>
      )}
    </Sheet>
  );
}
