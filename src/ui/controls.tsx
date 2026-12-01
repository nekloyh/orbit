/**
 * Component theo trang "Component" của thiết kế. Màn hình chỉ ghép từ các khối ở đây;
 * cần khối mới thì thêm vào đây trước. Hình khối: vuông là nội dung, tròn là thứ chạm được.
 */
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { formatNumber } from '../domain/money';
import { Icon } from './Icon';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-muc text-giay active:bg-black disabled:bg-ke-nhat disabled:text-chu-phu',
  secondary: 'border-[1.5px] border-muc bg-giay text-muc active:bg-nen-phim disabled:border-ke-nhat disabled:text-chu-phu',
  ghost: 'bg-transparent text-muc underline decoration-1 underline-offset-4 disabled:text-chu-phu',
  danger: 'bg-vuot text-giay active:opacity-90 disabled:bg-ke-nhat disabled:text-chu-phu',
};

/** Nút chính (Mực), phụ (viền Mực), chưa bấm được (Kẻ nhạt). Cỡ lg cao 52, md cao 44. */
export function Button({
  variant = 'primary',
  size = 'lg',
  block,
  className = '',
  ...rest
}: { variant?: Variant; size?: 'lg' | 'md'; block?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const sizing = variant === 'ghost' ? 'min-h-11 px-0 text-[15px]' : size === 'lg' ? 'h-[52px] px-6 text-[16px]' : 'h-11 px-[18px] text-[14px]';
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

/** Chip: đang chọn (nền Mực), thường (viền Mực), thêm mới (viền đứt). */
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
    ? 'border-dashed border-chu-phu bg-giay text-chu-phu'
    : selected
      ? 'border-muc bg-muc text-giay'
      : 'border-muc bg-giay text-muc';
  return (
    <button
      type="button"
      aria-pressed={dashed || action ? undefined : !!selected}
      className={`press no-select h-11 shrink-0 rounded-full border-[1.5px] px-[14px] text-[13px] font-semibold whitespace-nowrap ${look} ${className}`}
      {...rest}
    />
  );
}

/** Bộ đếm − số + (số phần khi chia tiền): nút tròn viền Mực 32, vùng chạm 44. */
export function Stepper({ value, onChange, label, min = 1, max = 20 }: { value: number; onChange: (v: number) => void; label: string; min?: number; max?: number }) {
  const step = (d: number) => onChange(Math.min(max, Math.max(min, value + d)));
  const btn = 'press flex h-11 w-11 items-center justify-center disabled:opacity-35';
  const ring = 'flex h-8 w-8 items-center justify-center rounded-full border-[1.5px] border-muc text-[18px] leading-none font-bold';
  return (
    <span className="flex shrink-0 items-center" role="group" aria-label={label}>
      <button type="button" className={btn} disabled={value <= min} onClick={() => step(-1)} aria-label={`Bớt một phần: ${label}`}>
        <span className={ring}>−</span>
      </button>
      <span className="w-5 text-center text-[15px] font-bold tabular" aria-live="polite">
        {value}
      </span>
      <button type="button" className={btn} disabled={value >= max} onClick={() => step(1)} aria-label={`Thêm một phần: ${label}`}>
        <span className={ring}>+</span>
      </button>
    </span>
  );
}

/** Thanh chuyển hai lựa chọn, rộng 208. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className = '',
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div
      className={`grid h-11 gap-[3px] rounded-full border-[1.5px] border-muc p-[3px] ${options.length <= 2 ? 'w-[208px]' : 'w-full'} ${className}`}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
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
          className={`press no-select rounded-full text-[14px] font-semibold ${o.value === value ? 'bg-muc text-giay' : 'text-muc'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`press relative h-[30px] w-[50px] shrink-0 rounded-full transition-colors disabled:opacity-40 ${checked ? 'bg-muc' : 'bg-ke-nhat'}`}
    >
      <span className={`absolute top-[3px] left-[3px] h-6 w-6 rounded-full bg-giay transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </button>
  );
}

type Tone = 'primary' | 'ink' | 'warn' | 'bad' | 'good' | 'muted';
const BAR: Record<Tone, string> = {
  primary: 'bg-muc',
  ink: 'bg-muc',
  warn: 'bg-nhiet-4',
  bad: 'bg-vuot',
  good: 'bg-thu',
  muted: 'bg-tab-nghi',
};

/** Thanh tiến độ của danh mục: cao 8, nền Nền phím, khối vuông. */
export function ProgressBar({ value, tone = 'ink', label, height = 8 }: { value: number; tone?: Tone; label?: string; height?: number }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="w-full bg-nen-phim" style={{ height }} role="progressbar" aria-label={label} aria-valuenow={Math.round(pct)}>
      <div className={`h-full ${BAR[tone]}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Thanh tổng tháng: viền Mực 2px, phần đã dùng màu Vàng; vượt thì đỏ. */
export function TotalBar({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  const over = value > 1;
  return (
    <div className="h-4 border-2 border-muc bg-giay" role="img" aria-label={label}>
      <div className={`h-3 border-muc ${over ? 'bg-vuot' : 'bg-vang'} ${pct > 0 && pct < 100 ? 'border-r-2' : ''}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Thiết kế không dùng thẻ nổi: nhóm nội dung chỉ bằng khoảng trắng và đường kẻ. */
export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`flex flex-col ${className}`}>{children}</section>;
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

/** Tên mục trong màn hình: Big Shoulders 26/30, kẻ Mực 2px bên dưới. */
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex h-9 shrink-0 items-start justify-between border-b-2 border-muc">
      <h2 className="ten-muc m-0">{children}</h2>
      {action}
    </div>
  );
}

/** Nút văn bản nhỏ đặt cạnh tên mục ("Sửa", "+ Quỹ"). */
export function TextAction({ children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="press -my-1 flex h-9 items-center px-1 text-[14px] font-semibold text-muc" {...rest}>
      {children}
    </button>
  );
}


/** Nút chọn tháng: "Tháng 11 ▾". */
export function DropButton({ children, onClick, label, weight = 700 }: { children: ReactNode; onClick: () => void; label: string; weight?: 500 | 700 }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="press flex h-11 items-center gap-1.5 text-[15px] text-muc"
      style={{ fontWeight: weight }}
    >
      <span>{children}</span>
      <Icon name="down" size={weight === 500 ? 14 : 16} stroke={2.5} />
    </button>
  );
}



/** Nhãn trạng thái: Đang dùng (nền Vàng), Sắp có, Sắp hết (đậm), Vượt (đỏ). */
export function StatusLabel({ tone, children }: { tone: 'active' | 'soon' | 'warn' | 'bad' | 'ok'; children: ReactNode }) {
  if (tone === 'active') return <span className="flex h-[26px] items-center rounded-full bg-vang px-2.5 text-[12px] font-bold">{children}</span>;
  const cls = { soon: 'text-chu-phu', ok: 'text-chu-phu', warn: 'font-bold', bad: 'font-bold text-vuot' }[tone];
  return <span className={`phu tabular ${cls}`}>{children}</span>;
}

/** Dòng danh sách bấm được: nhãn, giá trị phụ, mũi tên. Cao 48. */
export function Row({ children, onClick, className = '' }: { children: ReactNode; onClick?: () => void; className?: string }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`flex min-h-12 w-full items-center gap-2 border-b border-ke-nhat py-1.5 text-left text-muc last:border-b-0 ${onClick ? 'active:bg-nen-phim' : ''} ${className}`}
    >
      {children}
    </Tag>
  );
}

export function LinkRow({ label, value, onClick, danger, testId }: { label: string; value?: ReactNode; onClick?: () => void; danger?: boolean; testId?: string }) {
  return (
    <Row onClick={onClick}>
      <span className={`flex-1 text-[15px] font-medium ${danger ? 'text-vuot' : ''}`} data-testid={testId}>
        {label}
      </span>
      {value !== undefined && <span className="text-[14px] text-chu-phu">{value}</span>}
      {onClick && <Icon name="forward" size={18} className="text-muc" />}
    </Row>
  );
}

/** Ô nhập: nhãn 13/600, kẻ dưới 1px; đang nhập kẻ 2px; lỗi kẻ đỏ kèm câu giải thích. */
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
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  /** password: ô dán key, không tự sửa chữ, không gợi ý. */
  type?: 'text' | 'date' | 'password';
  max?: string;
  min?: string;
  error?: string;
  autoFocus?: boolean;
}) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[13px] leading-[18px] font-semibold">{label}</span>
      <input
        type={type}
        value={value}
        max={max}
        min={min}
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-invalid={error ? true : undefined}
        autoComplete={type === 'password' ? 'off' : undefined}
        autoCapitalize={type === 'password' ? 'none' : undefined}
        autoCorrect={type === 'password' ? 'off' : undefined}
        spellCheck={type === 'password' ? false : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={`h-11 w-full appearance-none rounded-none border-0 bg-transparent px-0 text-[16px] text-muc outline-none placeholder:text-chu-phu ${error ? 'border-b-2 border-vuot' : 'border-b border-muc focus:border-b-2'}`}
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
    <label className="relative flex flex-col gap-0.5">
      <span className="text-[13px] leading-[18px] font-semibold">{label}</span>
      <select
        value={String(value)}
        onChange={(e) => {
          const hit = options.find((o) => String(o.value) === e.target.value);
          if (hit) onChange(hit.value);
        }}
        className="h-11 w-full appearance-none rounded-none border-0 border-b border-muc bg-transparent px-0 pr-6 text-[16px] text-muc outline-none focus:border-b-2"
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
      <Icon name="down" size={16} className="pointer-events-none absolute right-0 bottom-3.5" />
    </label>
  );
}

/** Trạng thái trống: tiêu đề 28 Big Shoulders, câu phụ, một nút viền. */
export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <section className="flex flex-col items-start gap-2.5 border-t-2 border-muc pt-4">
      <h2 className="m-0 font-so text-[28px] leading-8 font-extrabold">{title}</h2>
      {text && <p className="m-0 text-[14px] leading-5 text-chu-phu">{text}</p>}
      {action}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-4 text-[14px] leading-5 text-chu-phu">{children}</p>;
}

export function Avatar({ name, size = 40 }: { name?: string; size?: number }) {
  const letter = (name?.trim()[0] ?? 'O').toUpperCase();
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full bg-muc font-bold text-vang"
      style={{ width: size, height: size, fontSize: size >= 44 ? 17 : 15 }}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}
