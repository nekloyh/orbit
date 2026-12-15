/**
 * Bảng chỉnh một số của một hiệp (mức tạ, số lần, số giây): − / + theo bước của máy, hoặc gõ thẳng (nhận dấu phẩy).
 * Mỗi lần đổi ghi ngay vào buổi, nên đóng bảng bằng cách nào cũng không mất số.
 */
import { useState } from 'react';
import { formatNum, nudge, parseNum } from '../../../domain/health/sessionView';
import { Button } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';

export function ValueSheet({
  title,
  unitWord,
  value,
  step,
  onChange,
  doneLabel = 'Xong',
  onDone,
  onClose,
}: {
  title: string;
  /** "kg", "nấc", "lần", "giây". */
  unitWord: string;
  value: number;
  step: number;
  onChange: (v: number) => void;
  doneLabel?: string;
  /** Nút Xong (không phải vuốt đóng hay chạm nền): nhận số đang hiện. Có `onDone` thì số phải lớn hơn 0 mới bấm được. */
  onDone?: (v: number) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(formatNum(value));
  const bump = (d: number) => {
    const next = nudge(parseNum(text) ?? value, d);
    setText(formatNum(next));
    onChange(next);
  };
  const ring = 'press flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-muc/[0.06] ten-muc tabular leading-none text-muc';
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <Button
          block
          disabled={onDone !== undefined && !((parseNum(text) ?? 0) > 0)}
          onClick={() => {
            onDone?.(parseNum(text) ?? value);
            onClose();
          }}
          data-testid="value-done"
        >
          {doneLabel}
        </Button>
      }
    >
      <div className="flex items-center justify-between gap-3 py-2" role="group" aria-label={title}>
        <button type="button" className={ring} onClick={() => bump(-step)} aria-label={`Bớt ${formatNum(step)} ${unitWord}`} data-testid="value-minus">
          −
        </button>
        <label className="flex min-w-0 flex-1 flex-col items-center">
          <input
            value={text}
            inputMode="decimal"
            aria-label={`${title} (${unitWord})`}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              setText(e.target.value);
              const n = parseNum(e.target.value);
              if (n !== null) onChange(n);
            }}
            onBlur={() => setText(formatNum(value))}
            className="h-14 w-full rounded-2xl bg-nen-phim text-center text-[16px] font-semibold text-muc tabular outline-none focus:shadow-[0_0_0_2px_#17172b]"
            data-testid="value-input"
          />
          <span className="mt-1 text-[13px] leading-[18px] text-chu-phu">
            {unitWord} · mỗi lần chạm {formatNum(step)}
          </span>
        </label>
        <button type="button" className={ring} onClick={() => bump(step)} aria-label={`Thêm ${formatNum(step)} ${unitWord}`} data-testid="value-plus">
          +
        </button>
      </div>
    </Sheet>
  );
}
