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

/** Tiêu đề nhóm trong tờ giấy: tên đậm màu Đêm, phần phụ và tổng bên phải là chữ 13 màu phụ. */
export function GroupHeader({ title, detail, total }: { title: string; detail?: string; total?: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-5 pt-[18px] pb-1.5 text-[13px] leading-[18px] text-chu-phu tabular">
      <h2 className="m-0 min-w-0 truncate text-[13px] leading-[18px] font-normal">
        <span className="font-semibold text-muc">{title}</span>
        {detail ? ` · ${detail}` : ''}
      </h2>
      {total !== undefined && <span className="shrink-0">{total}</span>}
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

/**
 * Dòng danh sách: cao 56 (48 khi `compact`), lề 20. Hình 36, chữ 15, số tiền 15, cùng độ đậm 400; tiền vào màu Cực quang.
 * Kẻ 0,5 pt bắt đầu từ mép chữ. `trailing` thay cho số tiền khi dòng có nút ("Đã trả"); nút đó nằm ngoài nút của dòng.
 */
export function ListRow({
  glyph,
  title,
  sub,
  value,
  valueTone = 'plain',
  trailing,
  onClick,
  compact,
  testId,
}: {
  glyph?: { char: string; tone?: 'in' | 'plain' };
  title: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  valueTone?: 'in' | 'plain';
  trailing?: ReactNode;
  onClick?: () => void;
  compact?: boolean;
  testId?: string;
}) {
  const line = `not-first:before:absolute not-first:before:top-0 not-first:before:right-5 not-first:before:h-px not-first:before:origin-top not-first:before:scale-y-50 not-first:before:bg-ke-nhat ${glyph ? 'not-first:before:left-[68px]' : 'not-first:before:left-5'}`;
  const body = (
    <>
      {glyph && <Glyph char={glyph.char} tone={glyph.tone} />}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-[15px] leading-5">{title}</span>
        {sub ? <span className="truncate text-[13px] leading-[17px] text-chu-phu">{sub}</span> : null}
      </span>
      {value !== undefined && <span className={`shrink-0 text-right text-[15px] leading-5 whitespace-nowrap tabular ${valueTone === 'in' ? 'text-thu' : ''}`}>{value}</span>}
    </>
  );
  const height = compact ? 'h-12' : 'h-14';
  return (
    <div role="listitem" className={`relative flex w-full items-center text-muc ${height} ${line}`} data-testid={onClick ? undefined : testId}>
      {onClick ? (
        <button
          type="button"
          onClick={onClick}
          className={`flex h-full min-w-0 flex-1 items-center gap-3 pl-5 text-left active:bg-nen-phim ${trailing ? 'pr-3' : 'pr-5'}`}
          data-testid={testId}
        >
          {body}
        </button>
      ) : (
        <span className={`flex h-full min-w-0 flex-1 items-center gap-3 pl-5 ${trailing ? 'pr-3' : 'pr-5'}`}>{body}</span>
      )}
      {trailing && <span className="shrink-0 pr-5">{trailing}</span>}
    </div>
  );
}
