/**
 * Khối danh sách v0.8 (D-69, nối tiếp D-62): nội dung nằm thẳng trên nền đất dưới khối Trăng; dòng tách bằng khoảng trống,
 * không kẻ. Hình đầu dòng là một núm tròn 40 có hình nét (danh mục mặc định) hoặc emoji người dùng chọn.
 */
import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/** Phần nội dung dưới khối Trăng: nền đất, kéo tới đáy vùng cuộn. */
export function Paper({ children, className = '', testId }: { children: ReactNode; className?: string; testId?: string }) {
  return (
    <div className={`relative flex flex-1 flex-col pt-2 ${className}`} data-testid={testId}>
      {children}
    </div>
  );
}

/**
 * Tiêu đề nhóm trong tờ giấy: tên đậm màu Đêm, phần phụ và tổng bên phải là chữ 13 màu phụ.
 * `action` là nút chữ nhỏ ("Sửa ví", "+ Quỹ") đứng sau tổng; vùng chạm 36 không làm tiêu đề cao thêm.
 */
export function GroupHeader({ title, detail, total, action }: { title: string; detail?: string; total?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-5 pt-[18px] pb-1.5 text-[13px] leading-[18px] text-chu-phu tabular">
      <h2 className="m-0 min-w-0 truncate text-[13px] leading-[18px] font-normal">
        <span className="font-semibold text-muc">{title}</span>
        {detail ? ` · ${detail}` : ''}
      </h2>
      {(total !== undefined || action) && (
        <span className="flex shrink-0 items-baseline gap-3">
          {total !== undefined && <span>{total}</span>}
          {action && <span className="-my-[9px] -mr-1 flex">{action}</span>}
        </span>
      )}
    </div>
  );
}

/** Nhóm dòng: dòng đầu không có kẻ trên. */
export function ListGroup({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <div role="list" aria-label={label}>
      {children}
    </div>
  );
}

/**
 * D-69: emoji của danh mục mặc định và loại giao dịch vẽ bằng hình nét cùng bộ với icon của app. Emoji khác (người dùng tự chọn)
 * và chữ cái đầu vẫn hiện như chữ, trong cùng cái núm, nên hai kiểu vẫn chung một khuôn.
 */
const GLYPH_ICON: Record<string, IconName> = {
  '🍜': 'bowl',
  '☕': 'cup',
  '🛵': 'scooter',
  '🛍': 'bag',
  '🏠': 'home',
  '💊': 'pill',
  '🎮': 'game',
  '📚': 'book',
  '🎁': 'gift',
  '📦': 'box',
  '💼': 'briefcase',
  '🏆': 'trophy',
  '💰': 'coins',
  '🤝': 'people',
  '✨': 'sparkle',
  '🎯': 'target',
  '⇄': 'transfer',
  '🧾': 'receipt',
};

/** Hình nét cho một emoji, nếu có trong bộ (bỏ ký tự chọn kiểu U+FE0F). */
export function glyphIcon(char: string): IconName | undefined {
  return GLYPH_ICON[char.replace(/\uFE0F/g, '')];
}

/** Hình trong núm: hình nét nếu có, không thì emoji hoặc chữ cái. Tiền kiếm được thì hình màu Cực quang. */
export function GlyphMark({ char, size = 22, tone = 'plain' }: { char: string; size?: number; tone?: 'in' | 'plain' }) {
  const icon = glyphIcon(char);
  if (icon) return <Icon name={icon} size={size} stroke={1.9} className={tone === 'in' ? 'text-thu' : undefined} />;
  return <span className="text-[18px] leading-none">{char}</span>;
}

/** Hình đầu dòng: núm tròn 40 (nổi nhẹ trên nền đất). */
export function Glyph({ char, tone = 'plain' }: { char: string; tone?: 'in' | 'plain' }) {
  return (
    <span className="knob flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muc" aria-hidden="true">
      <GlyphMark char={char} tone={tone} />
    </span>
  );
}

export interface RowContent {
  /** Hình trong núm 40, hoặc một dấu nhỏ (hình thoi hóa đơn, chấm tiền vào) đứng giữa ô 40 không nền. */
  glyph?: { char: string; tone?: 'in' | 'plain' } | { mark: ReactNode };
  title: ReactNode;
  /** Chữ chỉ cho VoiceOver, đọc sau dòng chính (vd. tên danh mục khi hình đã thay cho chữ). */
  label?: string;
  sub?: ReactNode;
  value?: ReactNode;
  valueTone?: 'in' | 'plain';
}

/** Ruột một dòng: hình, chữ (một dòng chính, một dòng phụ), số tiền bên phải. Dùng chung cho `ListRow` và dòng vuốt ở Giao dịch. */
export function RowBody({ glyph, title, label, sub, value, valueTone = 'plain' }: RowContent) {
  return (
    <>
      {glyph &&
        ('mark' in glyph ? (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center" aria-hidden="true">
            {glyph.mark}
          </span>
        ) : (
          <Glyph char={glyph.char} tone={glyph.tone} />
        ))}
      <span className="flex min-w-0 flex-1 flex-col">
        {/* Có tên danh mục chỉ để đọc: đọc một cụm "tên, danh mục" từ phần ẩn, dòng hiện ra thì ẩn với trình đọc. Hai phần
            tách nhau thì trình duyệt chèn khoảng trắng trước dấu phẩy ("phở , Ăn uống", U-16). */}
        <span className="truncate text-[15px] leading-5" aria-hidden={label ? true : undefined}>
          {title}
        </span>
        {label && (
          <span className="sr-only">
            {title}, {label}
          </span>
        )}
        {sub ? <span className="truncate text-[13px] leading-[17px] text-chu-phu">{sub}</span> : null}
      </span>
      {value !== undefined && <span className={`shrink-0 text-right text-[15px] leading-5 whitespace-nowrap tabular ${valueTone === 'in' ? 'text-thu' : ''}`}>{value}</span>}
    </>
  );
}

/** D-69: dòng không còn kẻ (tách bằng khoảng trống). Giữ tên để dòng vuốt ở Giao dịch dùng chung một chỗ. */
export const ROW_RULE = { glyph: '', plain: '' } as const;

/**
 * Dòng danh sách: cao 56 (48 khi `compact`), lề 20. Núm 40, chữ 15, số tiền 15; tiền vào màu Cực quang. Không kẻ.
 * `trailing` thay cho số tiền khi dòng có nút ("Đã trả"); nút đó nằm ngoài nút của dòng.
 */
export function ListRow({
  trailing,
  onClick,
  compact,
  testId,
  ariaLabel,
  ...content
}: RowContent & {
  trailing?: ReactNode;
  onClick?: () => void;
  compact?: boolean;
  testId?: string;
  ariaLabel?: string;
}) {
  const height = compact ? 'h-12' : 'h-14';
  return (
    <div role="listitem" className={`relative flex w-full items-center text-muc ${height}`} data-testid={onClick ? undefined : testId}>
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-label={ariaLabel}
          className={`flex h-full min-w-0 flex-1 items-center gap-3 pl-5 text-left active:bg-muc/[0.04] ${trailing ? 'pr-3' : 'pr-5'}`}
          data-testid={testId}
        >
          <RowBody {...content} />
        </button>
      ) : (
        <span className={`flex h-full min-w-0 flex-1 items-center gap-3 pl-5 ${trailing ? 'pr-3' : 'pr-5'}`} aria-label={ariaLabel}>
          <RowBody {...content} />
        </span>
      )}
      {trailing && <span className="shrink-0 pr-5">{trailing}</span>}
    </div>
  );
}
