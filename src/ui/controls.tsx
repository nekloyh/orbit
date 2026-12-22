/**
 * Component theo trang "Component" của thiết kế. Màn hình chỉ ghép từ các khối ở đây;
 * cần khối mới thì thêm vào đây trước. Hình khối: vuông là nội dung, tròn là thứ chạm được.
 */
import { type ButtonHTMLAttributes, type ReactNode, useState } from 'react';
import { formatNumber } from '../domain/money';
import { Icon, type IconName } from './Icon';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<Variant, string> = {
  // D-69: nút chính là nút Đêm (ánh sáng tỏa từ mép trên), nút phụ là núm trắng nổi nhẹ.
  // Nút tắt: Đêm 10% (Kẻ nhạt gần như trùng nền đất, D-69).
  primary: 'ink active:brightness-90 disabled:bg-none disabled:bg-muc/10 disabled:text-chu-phu disabled:shadow-none',
  secondary: 'knob text-muc active:brightness-95 disabled:opacity-40',
  // D-133: nút chữ 13/600, không gạch chân (thay chữ gạch chân kiểu đường link web); vùng chạm cao 44.
  ghost: 'bg-transparent text-muc disabled:text-chu-phu',
  danger: 'bg-vuot text-giay active:opacity-90 disabled:bg-muc/10 disabled:text-chu-phu',
};

/** Nút chính (nút Đêm), phụ (núm trắng, không viền, D-69). Chưa bấm được: nút chính nền Kẻ nhạt, nút phụ mờ 40%. Cỡ lg cao 48, md cao 40 với vùng chạm 44 (D-53). */
export function Button({
  variant = 'primary',
  size = 'lg',
  block,
  className = '',
  ...rest
}: { variant?: Variant; size?: 'lg' | 'md'; block?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const sizing =
    variant === 'ghost'
      ? 'min-h-11 px-1 text-[13px]'
      : size === 'lg'
        ? 'h-12 px-6 text-[15px]'
        : 'relative h-10 px-4 text-[15px] before:absolute before:inset-x-0 before:-inset-y-[3px]';
  return (
    <button
      type="button"
      className={`press no-select inline-flex items-center justify-center gap-2 rounded-full font-semibold ${sizing} ${VARIANTS[variant]} ${block ? 'w-full' : ''} ${className}`}
      {...rest}
    />
  );
}

export function IconButton({ icon, label, className = '', ...rest }: { icon: Parameters<typeof Icon>[0]['name']; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-label={label} className={`press flex h-11 w-11 items-center justify-center text-muc ${className}`} {...rest}>
      <Icon name={icon} />
    </button>
  );
}

/** Chip cao 36, vùng chạm 44 (D-53): đang chọn (nền Mực), thường (nền Nền phím, không viền), thêm mới (viền đứt mảnh). */
export function Chip({
  selected,
  dashed,
  action,
  className = '',
  ...rest
}: {
  selected?: boolean;
  dashed?: boolean;
  /** Chip bấm để làm một việc (câu mẫu, mở thêm), không phải lựa chọn bật/tắt: không có aria-pressed. */
  action?: boolean;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  const look = dashed
    ? 'border-dashed border-vien-dut bg-giay text-chu-phu'
    : selected
      ? 'border-muc bg-muc text-giay'
      : 'border-transparent bg-nen-phim text-muc';
  return (
    <button
      type="button"
      aria-pressed={dashed || action ? undefined : !!selected}
      className={`press no-select relative h-9 shrink-0 rounded-full border px-3 text-[13px] font-semibold whitespace-nowrap before:absolute before:inset-x-0 before:-inset-y-[5px] ${look} ${className}`}
      {...rest}
    />
  );
}

/** Bộ đếm − số + (số phần khi chia tiền): nút tròn nền nhạt 32, vùng chạm 44. */
export function Stepper({ value, onChange, label, min = 1, max = 20 }: { value: number; onChange: (v: number) => void; label: string; min?: number; max?: number }) {
  const step = (d: number) => onChange(Math.min(max, Math.max(min, value + d)));
  const btn = 'press flex h-11 w-11 items-center justify-center disabled:opacity-35';
  const ring = 'flex h-8 w-8 items-center justify-center rounded-full bg-muc/[0.06] text-[15px] leading-none font-semibold';
  return (
    <span className="flex shrink-0 items-center" role="group" aria-label={label}>
      <button type="button" className={btn} disabled={value <= min} onClick={() => step(-1)} aria-label={`Bớt một phần: ${label}`}>
        <span className={ring}>−</span>
      </button>
      <span className="w-5 text-center text-[15px] font-semibold tabular" aria-live="polite">
        {value}
      </span>
      <button type="button" className={btn} disabled={value >= max} onClick={() => step(1)} aria-label={`Thêm một phần: ${label}`}>
        <span className={ring}>+</span>
      </button>
    </span>
  );
}

/**
 * Thanh chuyển lựa chọn, cao 36 (vùng chạm 44), nền nhạt không viền. Hai lựa chọn: rộng 208, chia đều.
 * `fit`: rộng hết hàng, mỗi ô rộng theo chữ (5 loại giao dịch ở màn Thêm, D-55).
 */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  fit,
  className = '',
}: {
  /** null: chưa chọn ô nào. */
  value: T | null;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  fit?: boolean;
  className?: string;
}) {
  const layout = fit ? 'flex w-full' : `grid ${options.length <= 2 ? 'w-[208px]' : 'w-full'}`;
  return (
    <div
      className={`${layout} h-9 shrink-0 gap-[3px] rounded-full bg-muc/[0.07] p-[3px] ${className}`}
      style={fit ? undefined : { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      role="radiogroup"
      aria-label={label}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`press no-select relative rounded-full text-[13px] font-semibold whitespace-nowrap before:absolute before:inset-x-0 before:-inset-y-[7px] ${fit ? 'flex-auto px-2' : ''} ${o.value === value ? 'bg-muc text-giay' : 'text-muc'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Chip "+ Người mới" / "+ Quỹ mới" (D-55): chạm thì thành ô gõ tên ngay trong hàng chip, không mở bảng.
 * Bấm Xong trên bàn phím hoặc rời ô thì báo tên đã gõ (bỏ khoảng trắng thừa); để trống thì thôi.
 */
export function InlineNameChip({ label, placeholder, onSubmit }: { label: string; placeholder: string; onSubmit: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  if (!editing) {
    return (
      <Chip dashed onClick={() => setEditing(true)}>
        {label}
      </Chip>
    );
  }
  const done = () => {
    const name = value.trim().replace(/\s+/g, ' ');
    setEditing(false);
    setValue('');
    if (name) onSubmit(name);
  };
  return (
    <input
      // Người dùng vừa chạm vào chip để gõ tên, nên mở bàn phím ngay.
      autoFocus
      value={value}
      onChange={(e) => setValue(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      enterKeyHint="done"
      autoCapitalize="words"
      placeholder={placeholder}
      aria-label={placeholder}
      className="h-9 w-40 shrink-0 rounded-full border border-muc bg-giay px-3 text-[16px] text-muc outline-none placeholder:text-chu-phu"
    />
  );
}

/** Chip mở bộ chọn ngày của iOS (ô ngày ẩn phủ lên chip). Vùng chạm 44. Bấm "Xóa" trong bộ chọn thì báo chuỗi rỗng. */
export function DateChip({
  value,
  max,
  min,
  onChange,
  selected,
  label,
  children,
}: {
  value: string;
  max?: string;
  min?: string;
  onChange: (d: string) => void;
  selected?: boolean;
  label: string;
  children: ReactNode;
}) {
  return (
    <label
      className={`press no-select relative flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold whitespace-nowrap ${selected ? 'border-muc bg-muc text-giay' : 'border-transparent bg-nen-phim text-muc'}`}
    >
      {children}
      <input
        type="date"
        aria-label={label}
        value={value}
        max={max}
        min={min}
        onClick={(e) => {
          try {
            e.currentTarget.showPicker();
          } catch {
            /* Safari cũ: chạm vào ô là mở */
          }
        }}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-x-0 -inset-y-[5px] h-[calc(100%+10px)] w-full cursor-pointer opacity-0"
      />
    </label>
  );
}

/** Công tắc 50 × 30, vùng chạm 50 × 47,5: dòng công tắc có hai dòng chữ cách nhau 47,5 nên không nới hết 48 (D-108). */
export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      // Lúc tắt: rãnh Kẻ nhạt chỉ tương phản 1,28:1 với nền trắng (M-25), nên có viền trong 2px màu chữ phụ 60% (khoảng 3,2:1),
      // đạt mức 3:1 cho thành phần giao diện (WCAG 1.4.11). Lúc bật: rãnh Mực đã đủ tương phản.
      className={`press hit h-[30px] w-[50px] shrink-0 [--hit-h:47.5px] rounded-full transition-colors disabled:opacity-40 ${checked ? 'bg-muc' : 'bg-ke-nhat ring-2 ring-chu-phu/60 ring-inset'}`}
    >
      {/* D-133: núm gạt là một núm nổi (thứ chạm được), như mọi núm của hệ soft. */}
      <span className={`knob absolute top-[3px] left-[3px] h-6 w-6 rounded-full transition-transform motion-reduce:transition-none ${checked ? 'translate-x-5' : ''}`} />
    </button>
  );
}

type Tone = 'primary' | 'ink' | 'sun' | 'warn' | 'bad' | 'good' | 'muted';
const BAR: Record<Tone, string> = {
  primary: 'bg-muc',
  ink: 'bg-muc',
  // Quỹ đang góp (bản final: tiến độ quỹ màu Nắng).
  sun: 'bg-vang-dam',
  warn: 'bg-nhiet-4',
  bad: 'bg-vuot',
  good: 'bg-thu',
  muted: 'bg-tab-nghi',
};

/** Thanh tiến độ: cao 6, rãnh Đêm 8%, hai đầu bo tròn (D-62). */
export function ProgressBar({ value, tone = 'ink', label, height = 6 }: { value: number; tone?: Tone; label?: string; height?: number }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    // span khối để đặt được trong dòng chữ phụ của một nút (ListRow).
    <span className="block w-full overflow-hidden rounded-full bg-muc/[0.08]" style={{ height }} role="progressbar" aria-label={label} aria-valuenow={Math.round(pct)}>
      <span className={`block h-full rounded-full ${BAR[tone]}`} style={{ width: `${pct}%` }} />
    </span>
  );
}

/**
 * Thanh tổng: rãnh nhạt bo tròn, phần đã xong màu Hoàng hôn đậm (3,26:1 trở lên với rãnh trên khối đầu); vượt thì Sao Hỏa (D-62,
 * không viền). Chỉ Thói quen dùng (Hôm nay), nên không dùng vàng (D-129).
 */
export function TotalBar({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  const over = value > 1;
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-muc/[0.08]" role="img" aria-label={label}>
      <div className={`h-full rounded-full ${over ? 'bg-vuot' : 'bg-hoang-hon-dam'}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** D-133: một nhóm nội dung của trang chồng và bảng trượt là thẻ trắng bo 20 trên Nền đất, lề trong 16; không kẻ. */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card flex flex-col rounded-[20px] p-4 ${className}`}>{children}</section>;
}

/** Số dư có thể âm (ví): âm hiện "−" và màu Vượt, kèm ₫. */
export function Balance({ value, className = '' }: { value: number; className?: string }) {
  return (
    <span className={`tabular ${value < 0 ? 'text-vuot' : ''} ${className}`}>
      {value < 0 ? '−' : ''}
      {formatNumber(Math.abs(value))} ₫
    </span>
  );
}

/** Tiêu đề nhóm: chữ 13 đậm 600 màu Đêm, không kẻ dưới (D-62: Big Shoulders chỉ cho số và tên màn). */
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex h-8 shrink-0 items-end justify-between pb-1.5">
      <h2 className="m-0 text-[13px] leading-[18px] font-semibold">{children}</h2>
      {/* M-34: nút chữ (TextAction cao 36) canh giữa trong một hộp cao bằng dòng tên mục, nên chữ hai bên cùng một dòng;
          trước đây canh đáy làm nút cao hơn tên mục 5 px. Nút tràn hộp đều hai phía, vùng chạm giữ nguyên. */}
      {action && <div className="flex h-[18px] items-center">{action}</div>}
    </div>
  );
}

/** Nút văn bản nhỏ đặt cạnh tên mục ("Sửa", "+ Quỹ"). */
export function TextAction({ children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    // Chữ cao 36 cho gọn dòng; vùng chạm 48 × 48 bằng lớp `hit` (D-108), chữ ngắn như "Sửa" cũng đủ rộng.
    <button
      type="button"
      className="press hit -my-1 flex h-9 items-center px-1 text-[13px] font-semibold text-muc"
      {...rest}
    >
      {children}
    </button>
  );
}


/** Nút chọn tháng: "Tháng 11 ▾", đặt trong hàng đầu chung. Hai độ đậm của thang chữ D-61: 400 hoặc 600. */
export function DropButton({ children, onClick, label, weight = 600 }: { children: ReactNode; onClick: () => void; label: string; weight?: 400 | 600 }) {
  return (
    // D-129: điều khiển của màn trong hàng đầu chung (TrackerHeader): chữ 13/600, mũi tên 14, cao 44.
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="press flex h-11 items-center gap-1 rounded-full px-1 text-[13px] leading-[18px] whitespace-nowrap text-muc tabular"
      style={{ fontWeight: weight }}
    >
      <span>{children}</span>
      <Icon name="down" size={14} stroke={2.5} />
    </button>
  );
}



/** Nhãn trạng thái: Đang dùng (nền Vàng), Sắp có, Sắp hết (đậm), Vượt (đỏ). */
export function StatusLabel({ tone, children }: { tone: 'active' | 'soon' | 'warn' | 'bad' | 'ok'; children: ReactNode }) {
  if (tone === 'active') return <span className="flex h-[26px] items-center rounded-full bg-vang px-2.5 text-[13px] font-semibold">{children}</span>;
  const cls = { soon: 'text-chu-phu', ok: 'text-chu-phu', warn: 'font-semibold', bad: 'font-semibold text-vuot' }[tone];
  return <span className={`phu tabular ${cls}`}>{children}</span>;
}

/**
 * Dòng danh sách bấm được: nhãn, giá trị phụ, mũi tên. D-133: dòng nằm trong thẻ nhóm (bo 20), lề trái 16, cao từ 52, tách nhau
 * bằng khoảng trống, không kẻ; vùng chạm 47,5 của hai công tắc ở hai dòng liền nhau không chồng.
 */
export function Row({ children, onClick, className = '', ariaLabel }: { children: ReactNode; onClick?: () => void; className?: string; ariaLabel?: string }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-label={ariaLabel}
      className={`flex min-h-[52px] w-full items-center gap-2 py-1 pr-3.5 pl-4 text-left text-muc ${onClick ? 'active:bg-muc/[0.05]' : ''} ${className}`}
    >
      {children}
    </Tag>
  );
}

/** Dòng mở trang con (mũi tên). `icon`: việc khác mở trang, ví dụ chia sẻ một file, thì thay mũi tên bằng icon nói đúng việc đó (M-25). */
export function LinkRow({
  label,
  value,
  onClick,
  danger,
  testId,
  icon = 'forward',
}: {
  label: string;
  value?: ReactNode;
  onClick?: () => void;
  danger?: boolean;
  testId?: string;
  icon?: IconName;
}) {
  return (
    <Row onClick={onClick}>
      <span className={`flex-1 text-[15px] ${danger ? 'text-vuot' : ''}`} data-testid={testId}>
        {label}
      </span>
      {value !== undefined && <span className="text-[13px] text-chu-phu">{value}</span>}
      {onClick && <Icon name={icon} size={18} className="text-muc" />}
    </Row>
  );
}

/**
 * D-133: ô nhập là rãnh lõm (lõm là chỗ để gõ), bo 14, không gạch chân. Mép 1px Bụi sao 70% vẽ trên Rãnh ra #7e7e8a: 3,3:1 với
 * Nền đất, 4,0:1 với thẻ trắng (WCAG 1.4.11, như đoạn "chưa" của thanh bài ở D-132); đang nhập mép Đêm; lỗi mép Sao Hỏa.
 * Chữ gợi ý Bụi sao trên Rãnh 5,2:1. Ghép với màu mép: `FIELD` (thường), `FIELD_BASE` + `border-vuot` (lỗi).
 */
export const FIELD_BASE = 'well h-11 w-full min-w-0 appearance-none rounded-[14px] border px-3.5 text-[16px] text-muc outline-none placeholder:text-chu-phu';
export const FIELD = `${FIELD_BASE} border-chu-phu/70 focus:border-muc`;
/** Nhãn của ô nhập: 13/600, cách ô 4. */
const FIELD_LABEL = 'text-[13px] leading-[18px] font-semibold';

/** Ô nhập: nhãn 13/600 trên một rãnh lõm; lỗi mép đỏ kèm câu giải thích. */
export function TextField({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  max,
  min,
  error,
  autoFocus,
  inputMode,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  /** Bàn phím của máy: `decimal` cho số có phần lẻ (cân nặng). */
  inputMode?: 'decimal' | 'numeric';
  /** password: ô dán key, không tự sửa chữ, không gợi ý. */
  type?: 'text' | 'date' | 'password';
  max?: string;
  min?: string;
  error?: string;
  autoFocus?: boolean;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className={FIELD_LABEL}>{label}</span>
      <input
        type={type}
        value={value}
        max={max}
        min={min}
        autoFocus={autoFocus}
        inputMode={inputMode}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        autoComplete={type === 'password' ? 'off' : undefined}
        autoCapitalize={type === 'password' ? 'none' : undefined}
        autoCorrect={type === 'password' ? 'off' : undefined}
        spellCheck={type === 'password' ? false : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={error ? `${FIELD_BASE} border-vuot` : FIELD}
      />
      {error && <span className="mt-1 chu-thich text-vuot">{error}</span>}
    </label>
  );
}

export function SelectField<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <label className="relative flex min-w-0 flex-col gap-1">
      <span className={FIELD_LABEL}>{label}</span>
      <select
        value={String(value)}
        onChange={(e) => {
          const hit = options.find((o) => String(o.value) === e.target.value);
          if (hit) onChange(hit.value);
        }}
        className={`${FIELD} truncate pr-9`}
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
      <Icon name="down" size={16} className="pointer-events-none absolute right-3.5 bottom-3.5" />
    </label>
  );
}

/** Trạng thái trống: tiêu đề chữ 15 đậm, câu phụ, một nút. Không kẻ trên (D-133: tách bằng khoảng trống). */
export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <section className="flex flex-col items-start gap-2.5 pt-4">
      <h2 className="m-0 text-[15px] leading-[22px] font-semibold">{title}</h2>
      {text && <p className="m-0 text-[13px] leading-5 text-chu-phu">{text}</p>}
      {action}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-4 text-[13px] leading-5 text-chu-phu">{children}</p>;
}

/** `letterClass`: màu chữ cái (mặc định Nắng; tracker Sức khỏe dùng Cực quang, D-120). */
export function Avatar({ name, size = 40, letterClass = 'text-vang-dam' }: { name?: string; size?: number; letterClass?: string }) {
  const letter = (name?.trim()[0] ?? 'O').toUpperCase();
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full bg-muc font-semibold ${letterClass}`}
      style={{ width: size, height: size, fontSize: size >= 44 ? 17 : 15 }}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}
