/**
 * Bảng chỉnh một số của một hiệp (mức tạ, số lần, số giây): − / + theo bước của máy, hoặc gõ thẳng (nhận dấu phẩy).
 * Mỗi lần đổi ghi ngay vào buổi, nên đóng bảng bằng cách nào cũng không mất số.
 * `unitChoice` (trang phác chặng 1, mục 6): bài kho chưa tập bao giờ, hỏi mức hiệp 1. Đầu bảng có kg | nấc; đổi đơn vị thì chữ
 * và bước − / + đổi theo, số giữ nguyên. Đơn vị chỉ nhớ khi bấm Xong (`onDone` nhận cả đơn vị): đóng cách khác là thôi, lần sau
 * vẫn hỏi.
 */
import { useState } from 'react';
import { formatNum, nudge, parseNum } from '../../../domain/health/sessionView';
import { Button, Segmented } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';

export type ChosenUnit = 'kg' | 'nấc';

const UNIT_OPTIONS: { value: ChosenUnit; label: string }[] = [
  { value: 'kg', label: 'kg' },
  { value: 'nấc', label: 'nấc' },
];

export function ValueSheet({
  title,
  unitWord,
  value,
  step,
  unitChoice,
  onChange,
  doneLabel = 'Xong',
  onDone,
  onClose,
}: {
  title: string;
  /** "kg", "nấc", "lần", "giây". Có `unitChoice` thì bảng dùng đơn vị đang chọn thay chữ này. */
  unitWord: string;
  value: number;
  step: number;
  /**
   * Hỏi đơn vị của bài kho lần đầu: đơn vị chọn sẵn và bước − / + của từng đơn vị (library.ts libraryStep: kg theo dụng cụ,
   * nấc 1). Có thì `step` bị bỏ qua.
   */
  unitChoice?: { initial: ChosenUnit; steps: Record<ChosenUnit, number> };
  onChange: (v: number) => void;
  doneLabel?: string;
  /**
   * Nút Xong (không phải vuốt đóng hay chạm nền): nhận số đang hiện, và đơn vị đang chọn khi có `unitChoice`. Có `onDone` thì
   * số phải lớn hơn 0 mới bấm được.
   */
  onDone?: (v: number, unit?: ChosenUnit) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(formatNum(value));
  const [unit, setUnit] = useState<ChosenUnit | null>(unitChoice?.initial ?? null);
  const word = unit ?? unitWord;
  const by = unit && unitChoice ? unitChoice.steps[unit] : step;
  const bump = (d: number) => {
    const next = nudge(parseNum(text) ?? value, d);
    setText(formatNum(next));
    onChange(next);
  };
  // D-133: − và + là núm (thứ chạm được), ô số là rãnh lõm (chỗ để gõ).
  const ring = 'knob press flex h-14 w-14 shrink-0 items-center justify-center rounded-full ten-muc tabular leading-none text-muc';
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <Button
          block
          disabled={onDone !== undefined && !((parseNum(text) ?? 0) > 0)}
          onClick={() => {
            onDone?.(parseNum(text) ?? value, unit ?? undefined);
            onClose();
          }}
          data-testid="value-done"
        >
          {doneLabel}
        </Button>
      }
    >
      {unit && <Segmented value={unit} options={UNIT_OPTIONS} onChange={setUnit} label="Đơn vị mức tạ" className="mb-1.5 w-full!" />}
      <div className="flex items-center justify-between gap-3 py-2" role="group" aria-label={title}>
        <button type="button" className={ring} onClick={() => bump(-by)} aria-label={`Bớt ${formatNum(by)} ${word}`} data-testid="value-minus">
          −
        </button>
        <label className="flex min-w-0 flex-1 flex-col items-center">
          <input
            value={text}
            inputMode="decimal"
            aria-label={`${title} (${word})`}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => {
              setText(e.target.value);
              const n = parseNum(e.target.value);
              if (n !== null) onChange(n);
            }}
            onBlur={() => setText(formatNum(value))}
            className="well h-14 w-full rounded-2xl border border-chu-phu/70 text-center text-[16px] font-semibold text-muc tabular outline-none focus:border-muc"
            data-testid="value-input"
          />
          <span className="mt-1 text-[13px] leading-[18px] text-chu-phu" data-testid="value-step">
            {word} · mỗi lần chạm {formatNum(by)}
          </span>
        </label>
        <button type="button" className={ring} onClick={() => bump(by)} aria-label={`Thêm ${formatNum(by)} ${word}`} data-testid="value-plus">
          +
        </button>
      </div>
      {unit && <p className="m-0 mt-1 text-[13px] leading-[18px] text-chu-phu">Lần đầu tập bài này. Chọn kg hay nấc một lần, lần sau không hỏi.</p>}
    </Sheet>
  );
}
