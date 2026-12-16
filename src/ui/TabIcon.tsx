/**
 * Icon thanh tab v0.7 (D-63, bản final mục 7): 24×24, nét 1,75. Tab chưa chọn dùng dạng nét, tab đang chọn dùng dạng đặc.
 * Phần khoét trên dạng đặc mặc định màu Giấy (thanh tab là kính trắng mờ); khung tên khi giữ ngón tay truyền màu Đêm.
 */
import type { ReactNode } from 'react';

const SHAPES = {
  /** Lịch (Tổng quan tài chính, Lịch thói quen). */
  calendar: (on: boolean, cut: string) =>
    on ? (
      <>
        <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" fill="currentColor" stroke="none" />
        <path d="M8 3v4M16 3v4" />
        <path d="M3.5 10h17" stroke={cut} strokeWidth="1.5" />
        <rect x="13.5" y="13" width="4" height="4" rx="1.2" fill={cut} stroke="none" />
      </>
    ) : (
      <>
        <rect x="3.5" y="5" width="17" height="15.5" rx="3.5" />
        <path d="M8 3v4M16 3v4M3.5 10h17" />
      </>
    ),
  /** Sổ giao dịch. */
  ledger: (on: boolean, cut: string) =>
    on ? (
      <>
        <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" fill="currentColor" stroke="none" />
        <path d="M8 9h8M8 12.5h8M8 16h5" stroke={cut} />
      </>
    ) : (
      <>
        <rect x="3.5" y="3.5" width="17" height="17" rx="4.5" />
        <path d="M8 9h8M8 12.5h8M8 16h5" />
      </>
    ),
  /** Ba cột. */
  stats: (on: boolean) => (
    <g fill={on ? 'currentColor' : 'none'}>
      <rect x="4" y="12" width="4" height="8" rx="1.4" />
      <rect x="10" y="7" width="4" height="13" rx="1.4" />
      <rect x="16" y="4" width="4" height="16" rx="1.4" />
    </g>
  ),
  /** Cái ví (Ngân sách). */
  wallet: (on: boolean, cut: string) => (
    <>
      <path d="M6.5 6.5l8.6-2.6a1.6 1.6 0 0 1 2.1 1.5v1.1" />
      <rect x="3.5" y="6.5" width="17" height="13.5" rx="3.5" fill={on ? 'currentColor' : 'none'} stroke={on ? 'none' : 'currentColor'} />
      <path d="M20.5 11.2h-3.6a2.1 2.1 0 0 0 0 4.2h3.6" stroke={on ? cut : 'currentColor'} strokeWidth={on ? 1.5 : undefined} />
    </>
  ),
  /** Vòng có dấu tích (Hôm nay của thói quen). */
  today: (on: boolean, cut: string) => (
    <>
      <circle cx="12" cy="12" r="8.5" fill={on ? 'currentColor' : 'none'} stroke={on ? 'none' : 'currentColor'} />
      <path d="M8.2 12.3l2.6 2.6 5-5.3" stroke={on ? cut : 'currentColor'} />
    </>
  ),
  /** Ba dòng có chấm đầu dòng (danh sách thói quen, D-129: thay ngọn lửa, để mỗi icon tab một nghĩa). */
  list: (on: boolean) =>
    on ? (
      <>
        <g fill="currentColor">
          <circle cx="6" cy="7" r="2.4" />
          <circle cx="6" cy="12" r="2.4" />
          <circle cx="6" cy="17" r="2.4" />
        </g>
        <path d="M10.5 7h9M10.5 12h9M10.5 17h9" strokeWidth="2.4" />
      </>
    ) : (
      <>
        <circle cx="6" cy="7" r="1.9" />
        <circle cx="6" cy="12" r="1.9" />
        <circle cx="6" cy="17" r="1.9" />
        <path d="M10.5 7h9M10.5 12h9M10.5 17h9" />
      </>
    ),
  /** Bìa kẹp có dấu tích (Kế hoạch của Sức khỏe, D-129: không dùng lại tờ sổ của Giao dịch). */
  plan: (on: boolean, cut: string) =>
    on ? (
      <>
        <path d="M7.5 5.5h9a3 3 0 0 1 3 3V18a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3V8.5a3 3 0 0 1 3-3z" fill="currentColor" stroke="none" />
        <rect x="8.5" y="3" width="7" height="4.5" rx="1.6" fill="currentColor" stroke={cut} strokeWidth="1.5" />
        <path d="M8.8 14l2.2 2.2 4.2-4.5" stroke={cut} />
      </>
    ) : (
      <>
        <path d="M8.5 5.5H7.5a3 3 0 0 0-3 3V18a3 3 0 0 0 3 3h9a3 3 0 0 0 3-3V8.5a3 3 0 0 0-3-3h-1" />
        <rect x="8.5" y="3" width="7" height="4.5" rx="1.6" />
        <path d="M8.8 14l2.2 2.2 4.2-4.5" />
      </>
    ),
} satisfies Record<string, (on: boolean, cut: string) => ReactNode>;

export type TabIconName = keyof typeof SHAPES;

export function TabIcon({ name, on, size = 26, cut = 'var(--color-giay)' }: { name: TabIconName; on: boolean; size?: number; cut?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon={name}
      data-on={on ? 'true' : 'false'}
    >
      {SHAPES[name](on, cut)}
    </svg>
  );
}
