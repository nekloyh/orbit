/**
 * Component theo trang "Component" của thiết kế. Màn hình chỉ ghép từ các khối ở đây;
 * cần khối mới thì thêm vào đây trước. Hình khối: vuông là nội dung, tròn là thứ chạm được.
 */
import { type ButtonHTMLAttributes, type ReactNode, useState } from 'react';
import { formatNumber } from '../domain/money';
import { Icon } from './Icon';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';
const VARIANTS: Record<Variant, string> = {
  primary: 'bg-muc text-giay active:bg-black disabled:bg-ke-nhat disabled:text-chu-phu',
  secondary: 'bg-muc/[0.06] text-muc active:bg-muc/10 disabled:opacity-40',
  ghost: 'bg-transparent text-muc underline decoration-1 underline-offset-4 disabled:text-chu-phu',
  danger: 'bg-vuot text-giay active:opacity-90 disabled:bg-ke-nhat disabled:text-chu-phu',
};

/** Nút chính (Mực), phụ (nền Đêm 6%, không viền, D-62). Chưa bấm được: nút chính nền Kẻ nhạt, nút phụ mờ 40%. Cỡ lg cao 48, md cao 40 với vùng chạm 44 (D-53). */
export function Button({
  variant = 'primary',
  size = 'lg',
  block,
  className = '',
  ...rest
}: { variant?: Variant; size?: 'lg' | 'md'; block?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  const sizing =
    variant === 'ghost'
      ? 'min-h-11 px-0 text-[15px]'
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

/** Thanh tiến độ: cao 6, rãnh Đêm 8%, hai đầu bo tròn (D-62). */
export function ProgressBar({ value, tone = 'ink', label, height = 6 }: { value: number; tone?: Tone; label?: string; height?: number }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="w-full overflow-hidden rounded-full bg-muc/[0.08]" style={{ height }} role="progressbar" aria-label={label} aria-valuenow={Math.round(pct)}>
      <div className={`h-full rounded-full ${BAR[tone]}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Thanh tổng tháng: rãnh nhạt bo tròn, phần đã dùng màu Nắng; vượt thì Sao Hỏa (D-62, không viền). */
export function TotalBar({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  const over = value > 1;
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-muc/[0.08]" role="img" aria-label={label}>
      <div className={`h-full rounded-full ${over ? 'bg-vuot' : 'bg-vang-dam'}`} style={{ width: `${pct}%` }} />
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

/** Tiêu đề nhóm: chữ 13 đậm 600 màu Đêm, không kẻ dưới (D-62: Big Shoulders chỉ cho số và tên màn). */
export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex h-8 shrink-0 items-end justify-between pb-1.5">
      <h2 className="m-0 text-[13px] leading-[18px] font-semibold">{children}</h2>
      {action}
    </div>
  );
}

// Trạng thái mở/gập của các mục gập, giữ trong phiên để chuyển tab rồi quay lại không bị gập lại.
const foldState = new Map<string, boolean>();

/**
 * Mục gập (D-60): chỉ hiện tên và một dòng tóm tắt; chạm mới xổ nội dung. `open` ép mở (có việc cần làm);
 * người dùng chạm thì theo lựa chọn của họ.
 */
export function Fold({ id, title, summary, open, action, testId, children }: { id: string; title: string; summary?: ReactNode; open?: boolean; action?: ReactNode; testId?: string; children: ReactNode }) {
  const [, force] = useState(0);
  const chosen = foldState.get(id);
  const shown = chosen ?? open ?? false;
  return (
    <section className="mt-3 flex flex-col" data-testid={testId}>
      {/* Giữ tiêu đề mục là heading để VoiceOver nhảy theo mục được; nút gập nằm trong heading. */}
      <h2 className="m-0 font-[inherit]">
        <button
          type="button"
          aria-expanded={shown}
          onClick={() => {
            foldState.set(id, !shown);
            force((n) => n + 1);
          }}
          className="press flex h-11 w-full shrink-0 items-center justify-between gap-3 border-b border-ke-nhat text-left"
        >
          <span className="text-[15px] font-semibold">{title}</span>
          <span className="flex min-w-0 items-center gap-1 text-[13px] text-chu-phu tabular">
            <span className="truncate">{summary}</span>
            <Icon name={shown ? 'up' : 'down'} size={16} className="shrink-0 text-muc" />
          </span>
        </button>
      </h2>
      {shown && (
        <div className="flex flex-col">
          {children}
          {action && <div className="flex justify-end">{action}</div>}
        </div>
      )}
    </section>
  );
}

/** Nút văn bản nhỏ đặt cạnh tên mục ("Sửa", "+ Quỹ"). */
export function TextAction({ children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className="press -my-1 flex h-9 items-center px-1 text-[13px] font-semibold text-muc" {...rest}>
      {children}
    </button>
  );
}


/** Nút chọn tháng: "Tháng 11 ▾". Hai độ đậm của thang chữ D-61: 400 hoặc 600. */
export function DropButton({ children, onClick, label, weight = 600 }: { children: ReactNode; onClick: () => void; label: string; weight?: 400 | 600 }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="press flex h-11 items-center gap-1.5 text-[15px] text-muc"
      style={{ fontWeight: weight }}
    >
      <span>{children}</span>
      <Icon name="down" size={weight === 400 ? 14 : 16} stroke={2.5} />
    </button>
  );
}



/** Nhãn trạng thái: Đang dùng (nền Vàng), Sắp có, Sắp hết (đậm), Vượt (đỏ). */
export function StatusLabel({ tone, children }: { tone: 'active' | 'soon' | 'warn' | 'bad' | 'ok'; children: ReactNode }) {
  if (tone === 'active') return <span className="flex h-[26px] items-center rounded-full bg-vang px-2.5 text-[13px] font-semibold">{children}</span>;
  const cls = { soon: 'text-chu-phu', ok: 'text-chu-phu', warn: 'font-semibold', bad: 'font-semibold text-vuot' }[tone];
  return <span className={`phu tabular ${cls}`}>{children}</span>;
}

/** Dòng danh sách bấm được: nhãn, giá trị phụ, mũi tên. Cao 44. */
export function Row({ children, onClick, className = '', ariaLabel }: { children: ReactNode; onClick?: () => void; className?: string; ariaLabel?: string }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      aria-label={ariaLabel}
      className={`flex min-h-11 w-full items-center gap-2 border-b border-ke-nhat py-1 text-left text-muc last:border-b-0 ${onClick ? 'active:bg-nen-phim' : ''} ${className}`}
    >
      {children}
    </Tag>
  );
}

export function LinkRow({ label, value, onClick, danger, testId }: { label: string; value?: ReactNode; onClick?: () => void; danger?: boolean; testId?: string }) {
  return (
    <Row onClick={onClick}>
      <span className={`flex-1 text-[15px] ${danger ? 'text-vuot' : ''}`} data-testid={testId}>
        {label}
      </span>
      {value !== undefined && <span className="text-[13px] text-chu-phu">{value}</span>}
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
        className={`h-11 w-full appearance-none rounded-none border-0 bg-transparent px-0 text-[16px] text-muc outline-none placeholder:text-chu-phu ${error ? 'border-b-2 border-vuot' : 'border-b border-ke-nhat focus:border-b-2 focus:border-muc'}`}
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
        className="h-11 w-full appearance-none rounded-none border-0 border-b border-ke-nhat bg-transparent px-0 pr-6 text-[16px] text-muc outline-none focus:border-b-2 focus:border-muc"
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

/** Trạng thái trống: tiêu đề chữ 15 đậm, câu phụ, một nút. */
export function EmptyState({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <section className="flex flex-col items-start gap-2.5 border-t border-ke-nhat pt-4">
      <h2 className="m-0 text-[15px] leading-[22px] font-semibold">{title}</h2>
      {text && <p className="m-0 text-[13px] leading-5 text-chu-phu">{text}</p>}
      {action}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-4 text-[13px] leading-5 text-chu-phu">{children}</p>;
}

export function Avatar({ name, size = 40 }: { name?: string; size?: number }) {
  const letter = (name?.trim()[0] ?? 'O').toUpperCase();
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full bg-muc font-semibold text-vang-dam"
      style={{ width: size, height: size, fontSize: size >= 44 ? 17 : 15 }}
      aria-hidden="true"
    >
      {letter}
    </span>
  );
}
