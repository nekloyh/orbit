/**
 * Khối danh sách v0.7 (D-62, trang "Orbit v0.7 bản final" mục 7): mỗi tab có một tờ giấy trắng liền gối lên dải Trăng;
 * nội dung chia bằng tiêu đề nhóm và khoảng trắng, không chia thành nhiều khối nổi.
 */
import type { ReactNode } from 'react';

/** Tờ giấy: trắng, bo 28 hai góc trên, gối 28 pt lên dải Trăng phía trên và kéo tới đáy vùng cuộn. */
export function Paper({ children, className = '', testId }: { children: ReactNode; className?: string; testId?: string }) {
  return (
    <div className={`relative -mt-7 flex flex-1 flex-col rounded-t-[28px] bg-giay pt-2 shadow-[0_-0.5px_0_rgba(23,23,43,0.06)] ${className}`} data-testid={testId}>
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

/** Hình đầu dòng: emoji danh mục trong vòng 36 nền ấm; tiền kiếm được có vòng xanh nhạt. */
export function Glyph({ char, tone = 'plain' }: { char: string; tone?: 'in' | 'plain' }) {
  return (
    <span
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[18px] leading-none ${tone === 'in' ? 'bg-thu-nhat' : 'bg-nen-phim'}`}
      aria-hidden="true"
    >
      {char}
    </span>
  );
}

export interface RowContent {
  /** Emoji trong vòng 36, hoặc một dấu nhỏ (hình thoi hóa đơn, chấm tiền vào) đứng giữa ô 36 không nền. */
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
          <span className="flex h-9 w-9 shrink-0 items-center justify-center" aria-hidden="true">
            {glyph.mark}
          </span>
        ) : (
          <Glyph char={glyph.char} tone={glyph.tone} />
        ))}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] leading-5">{title}</span>
        {/* Ngoài span tên để chữ của dòng chính vẫn đúng như hiện ra; VoiceOver đọc ngay sau tên. */}
        {label && <span className="sr-only">, {label}</span>}
        {sub ? <span className="truncate text-[13px] leading-[17px] text-chu-phu">{sub}</span> : null}
      </span>
      {value !== undefined && <span className={`shrink-0 text-right text-[15px] leading-5 whitespace-nowrap tabular ${valueTone === 'in' ? 'text-thu' : ''}`}>{value}</span>}
    </>
  );
}

/** Kẻ 0,5 pt trên dòng, bắt đầu từ mép chữ (sau hình 36 là 68). Bản `not-first` cho nhóm thường; bản luôn có cho danh sách cuộn ảo. */
const RULE_BASE = 'before:absolute before:top-0 before:right-5 before:h-px before:origin-top before:scale-y-50 before:bg-ke-nhat';
export const ROW_RULE = { glyph: `${RULE_BASE} before:left-[68px]`, plain: `${RULE_BASE} before:left-5` } as const;
const RULE_NOT_FIRST = {
  glyph: 'not-first:before:absolute not-first:before:top-0 not-first:before:right-5 not-first:before:h-px not-first:before:origin-top not-first:before:scale-y-50 not-first:before:bg-ke-nhat not-first:before:left-[68px]',
  plain: 'not-first:before:absolute not-first:before:top-0 not-first:before:right-5 not-first:before:h-px not-first:before:origin-top not-first:before:scale-y-50 not-first:before:bg-ke-nhat not-first:before:left-5',
} as const;

/**
 * Dòng danh sách: cao 56 (48 khi `compact`), lề 20. Hình 36, chữ 15, số tiền 15, cùng độ đậm 400; tiền vào màu Cực quang.
 * Kẻ 0,5 pt bắt đầu từ mép chữ. `trailing` thay cho số tiền khi dòng có nút ("Đã trả"); nút đó nằm ngoài nút của dòng.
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
  const line = RULE_NOT_FIRST[content.glyph ? 'glyph' : 'plain'];
  const height = compact ? 'h-12' : 'h-14';
  return (
    <div role="listitem" className={`relative flex w-full items-center text-muc ${height} ${line}`} data-testid={onClick ? undefined : testId}>
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          aria-label={ariaLabel}
          className={`flex h-full min-w-0 flex-1 items-center gap-3 pl-5 text-left active:bg-nen-phim ${trailing ? 'pr-3' : 'pr-5'}`}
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
