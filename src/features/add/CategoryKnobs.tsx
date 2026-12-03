/**
 * Danh mục ở màn Ghi v0.8 (D-71): năm núm tròn 52 có tên ngắn bên dưới. Bốn danh mục hay dùng và núm "Tất cả"
 * (không gọi là "Khác" vì đã có danh mục tên Khác), luôn ở cuối. Danh mục đang chọn tô Nắng. Chọn một danh mục ngoài
 * bốn núm (trong "Tất cả", hoặc đoán từ ghi chú) thì nó thay chỗ núm thứ tư, để luôn thấy danh mục sẽ lưu.
 */
import { type ReactNode, useId } from 'react';
import type { Category } from '../../domain/types';
import { Icon } from '../../ui/Icon';
import { GlyphMark } from '../../ui/List';
import { glyphOf } from '../ledger/txDisplay';

/** Tên ngắn dưới núm: phần trước dấu "/" hoặc "&" ("Cà phê/Đồ uống" → "Cà phê"). VoiceOver vẫn đọc tên đầy đủ. */
export function shortName(name: string): string {
  return name.split(/[/&]/)[0]!.trim() || name;
}

export function Knob({
  label,
  short,
  selected,
  onClick,
  children,
  testId,
  describedBy,
}: {
  label: string;
  short: string;
  selected?: boolean;
  onClick: () => void;
  children: ReactNode;
  testId?: string;
  describedBy?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-describedby={describedBy}
      aria-pressed={selected === undefined ? undefined : selected}
      onClick={onClick}
      className="press no-select flex w-full min-w-0 flex-col items-center gap-1.5"
      data-testid={testId}
    >
      <span
        aria-hidden="true"
        className={`flex h-[52px] w-[52px] items-center justify-center rounded-full text-muc ${
          selected ? 'bg-vang-dam shadow-[inset_0_1px_0_rgba(255,255,255,0.6),0_6px_10px_-4px_rgba(168,116,0,0.6)]' : 'knob'
        }`}
      >
        {children}
      </span>
      <span aria-hidden="true" className={`max-w-full truncate text-[13px] leading-[18px] ${selected ? 'font-semibold text-muc' : 'text-chu-phu'}`}>
        {short}
      </span>
    </button>
  );
}

export function CategoryKnobs({
  cats,
  selected,
  onPick,
  onMore,
  aiGuess,
}: {
  /** Theo thứ tự hay dùng. */
  cats: Category[];
  selected: string | null;
  onPick: (c: Category) => void;
  onMore: () => void;
  aiGuess: string | null;
}) {
  const other = selected && !cats.slice(0, 4).some((c) => c.id === selected) ? cats.find((c) => c.id === selected) : undefined;
  const shown = other ? [...cats.slice(0, 3), other] : cats.slice(0, 4);
  const aiId = useId();
  const guessed = aiGuess && aiGuess === selected ? aiGuess : null;
  return (
    <div className="grid grid-cols-5 gap-1" role="group" aria-label="Danh mục">
      {shown.map((c) => (
        <Knob key={c.id} label={c.name} short={shortName(c.name)} selected={c.id === selected} onClick={() => onPick(c)} describedBy={c.id === guessed ? aiId : undefined}>
          <GlyphMark char={glyphOf(c.icon, c.name)} size={24} />
        </Knob>
      ))}
      <Knob label="Tất cả danh mục" short="Tất cả" onClick={onMore} testId="cat-more">
        <Icon name="more" size={24} stroke={1.9} />
      </Knob>
      {guessed && (
        <p id={aiId} className="col-span-5 m-0 mt-1 text-center text-[13px] leading-[18px] text-chu-phu" data-testid="ai-guess">
          AI đoán
        </p>
      )}
    </div>
  );
}
