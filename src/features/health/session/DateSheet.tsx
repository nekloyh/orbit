/**
 * Đổi ngày tập của một buổi đã lưu (trang phác chặng 1, mục 7; ⋯ của bộ sửa → Đổi ngày). Ô "Ngày tập" hiện thứ và ngày
 * ("Thứ Ba 8/12"); chạm mở bộ chọn ngày của máy, giới hạn trong khoảng storeCore.editableDates (giữa buổi trước và buổi sau,
 * không sau hôm nay). Dòng dưới nói khoảng đó và vì sao. Xong thì báo ngày đã chọn cho bộ sửa; đóng cách khác là thôi.
 */
import { useState } from 'react';
import { formatDayHeading } from '../../../domain/dates';
import type { EditableDates } from '../../../domain/health/storeCore';
import { dayDate } from '../../../domain/health/view';
import { Button } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';

type Range = Pick<EditableDates, 'min' | 'max'> & { prev: { index: number } | null; next: { index: number } | null };

/**
 * "Từ thứ Bảy 5/12 tới thứ Năm 10/12, giữa buổi 3 và buổi 5, để thứ tự buổi giữ nguyên." Không có buổi trước: "Tới …, trước
 * buổi 5, …"; không có buổi sau: "…, sau buổi 3, …" (ngày muộn nhất là hôm nay); không có cả hai: không sau hôm nay.
 */
export function dateRangeText(r: Range, today: string): string {
  const day = (d: string) => dayDate(d, today);
  const where = r.prev && r.next ? `giữa buổi ${r.prev.index + 1} và buổi ${r.next.index + 1}` : r.prev ? `sau buổi ${r.prev.index + 1}` : r.next ? `trước buổi ${r.next.index + 1}` : null;
  if (!where) return 'Ngày nào cũng được, miễn không sau hôm nay.';
  if (r.min === r.max) return `Chỉ được ${day(r.max)}: buổi này nằm ${where}, để thứ tự buổi giữ nguyên.`;
  const span = r.min === null ? `Tới ${day(r.max)}` : `Từ ${day(r.min)} tới ${day(r.max)}`;
  return `${span}, ${where}, để thứ tự buổi giữ nguyên.`;
}

export function DateSheet({
  value,
  range,
  today,
  onPick,
  onClose,
}: {
  /** Ngày đang có của buổi (YYYY-MM-DD), kể cả ngày vừa đổi mà chưa lưu. */
  value: string;
  /** storeCore.editableDates của buổi (luôn chứa `value`). */
  range: Range;
  today: string;
  /** Bấm Xong với ngày khác `value`. */
  onPick: (date: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(value);
  const inside = (range.min === null || draft >= range.min) && draft <= range.max;
  return (
    <Sheet
      title="Đổi ngày tập"
      onClose={onClose}
      footer={
        <Button
          block
          disabled={!inside}
          onClick={() => {
            if (draft !== value) onPick(draft);
            onClose();
          }}
          data-testid="date-done"
        >
          Xong
        </Button>
      }
    >
      <label className="relative flex flex-col gap-1">
        <span className="text-[13px] leading-[18px] font-semibold">Ngày tập</span>
        {/* Chữ hiện thứ và ngày; ô ngày của máy nằm trùng lên, trong suốt: chạm là mở bộ chọn ngày (như DateChip). */}
        {/* D-133: ô chọn ngày là rãnh lõm như ô nhập. */}
        <span className="well flex h-11 items-center rounded-[14px] border border-chu-phu/70 px-3.5 text-[15px] text-muc tabular focus-within:border-muc" data-testid="date-value">
          {formatDayHeading(draft, today)}
          <input
            type="date"
            aria-label="Ngày tập"
            value={draft}
            min={range.min ?? undefined}
            max={range.max}
            onClick={(e) => {
              try {
                e.currentTarget.showPicker();
              } catch {
                /* Safari cũ: chạm vào ô là mở */
              }
            }}
            onChange={(e) => e.target.value && setDraft(e.target.value)}
            className="absolute inset-x-0 bottom-0 h-11 w-full cursor-pointer opacity-0"
            data-testid="date-input"
          />
        </span>
      </label>
      <p className={`m-0 mt-2 text-[13px] leading-[18px] ${inside ? 'text-chu-phu' : 'text-vuot'}`} data-testid="date-range">
        {dateRangeText(range, today)}
      </p>
    </Sheet>
  );
}
