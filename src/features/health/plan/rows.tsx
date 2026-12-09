/** Dòng của tab Kế hoạch và trang Nhập lịch: dòng tóm tắt (nhãn trái, giá trị phải) và dòng việc bấm được. */
import type { ReactNode } from 'react';
import { Icon, type IconName } from '../../../ui/Icon';
import { Row } from '../../../ui/controls';

/** Nhãn bên trái, giá trị bên phải (xuống dòng được khi dài). */
export function SummaryRow({ label, value, testId }: { label: string; value: ReactNode; testId?: string }) {
  return (
    <Row className="items-start py-2.5" >
      <span className="shrink-0 text-[15px] leading-5">{label}</span>
      <span className="min-w-0 flex-1 text-right text-[15px] leading-5 text-chu-phu tabular [overflow-wrap:anywhere]" data-testid={testId}>
        {value}
      </span>
    </Row>
  );
}

/** Dòng việc: tên 15, chữ phụ 13 bên dưới, giá trị hay icon bên phải. `danger`: tên đỏ Sao Hỏa. */
export function ActionRow({
  label,
  sub,
  icon,
  value,
  danger,
  onClick,
  testId,
}: {
  label: string;
  sub?: string;
  icon: IconName;
  value?: ReactNode;
  danger?: boolean;
  onClick: () => void;
  testId?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      className="press flex min-h-12 w-full items-center gap-3 border-b border-ke-nhat py-2 text-left text-muc last:border-b-0 active:bg-muc/[0.05]"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={`text-[15px] leading-5 ${danger ? 'text-vuot' : ''}`}>{label}</span>
        {sub && <span className="text-[13px] leading-[18px] text-chu-phu">{sub}</span>}
      </span>
      {value !== undefined && <span className="shrink-0 text-[13px] leading-[18px] font-semibold text-thu">{value}</span>}
      <Icon name={icon} size={18} className={`shrink-0 ${danger ? 'text-vuot' : 'text-muc'}`} />
    </button>
  );
}
