/**
 * Dòng của tab Kế hoạch và trang Nhập lịch: dòng tóm tắt (nhãn trái, giá trị phải) và dòng việc bấm được. D-133: dòng nằm trong
 * thẻ nhóm (GROUP của src/ui/Group.tsx), lề trái 16, tách nhau bằng khoảng trống, không kẻ.
 */
import type { ReactNode } from 'react';
import { Icon, type IconName } from '../../../ui/Icon';
import { Row } from '../../../ui/controls';

/** Nhãn bên trái, giá trị bên phải (xuống dòng được khi dài). */
export function SummaryRow({ label, value, testId }: { label: string; value: ReactNode; testId?: string }) {
  return (
    <Row className="items-start py-2.5">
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
      className="press flex min-h-[52px] w-full items-center gap-3 py-2 pr-3.5 pl-4 text-left text-muc active:bg-muc/[0.05]"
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
