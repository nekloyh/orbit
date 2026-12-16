/**
 * Vòng nhỏ 28 pt của một tracker ở hàng đầu (D-129): đúng hình MiniRing (rãnh Đêm 16% dày 2, cung dày 4 bắt đầu từ đỉnh), thêm
 * chấm đầu cung viền kem như vòng lớn, icon nét của tracker ở giữa, và chấm báo 6 pt viền kem ở góc trên phải, ngoài vòng.
 * Tracker đang đóng: cung và chấm màu Đêm 70% (không theo màu trạng thái), icon theo màu chữ của nút. Cách vẽ (cung, chấm, màu)
 * tính ở src/domain/trackerStatus.ts (ringView).
 */
import type { ReactNode } from 'react';
import type { RingTone, RingView } from '../domain/trackerStatus';
import type { TrackerId } from '../domain/types';

const COLOR: Record<RingTone, string> = {
  on: 'var(--color-vang-dam)',
  fast: 'var(--color-nhiet-4)',
  over: 'var(--color-vuot)',
  habit: 'var(--color-hoang-hon-dam)',
  done: 'var(--color-thu)',
  closed: 'var(--color-muc)',
};

/** Icon giữa vòng, tâm (0, 0): cái ví (đúng nét icon tab Ngân sách thu về 0,6), dấu tích, tạ đơn. */
const ICON: Record<TrackerId, ReactNode> = {
  finance: (
    <g transform="scale(0.6) translate(-12 -12.2)" strokeWidth={2.5}>
      <path d="M6.5 6.5l8.6-2.6a1.6 1.6 0 0 1 2.1 1.5v1.1" />
      <rect x="3.5" y="6.5" width="17" height="13.5" rx="3.5" />
      <path d="M20.5 11.2h-3.6a2.1 2.1 0 0 0 0 4.2h3.6" />
    </g>
  ),
  habits: <path d="M-4.3 0.3l2.8 2.8 5.7-5.9" />,
  health: <path d="M-3 0h6M-4.6 -3.3v6.6M4.6 -3.3v6.6M-6.5 -1.6v3.2M6.5 -1.6v3.2" />,
};

const R = 10.5;

export function TrackerRing({ id, view }: { id: TrackerId; view: RingView }) {
  const color = COLOR[view.tone];
  const head = view.head === null ? null : ((view.head * 360 - 90) * Math.PI) / 180;
  return (
    <svg
      width={28}
      height={28}
      viewBox="0 0 28 28"
      overflow="visible"
      aria-hidden="true"
      className="block shrink-0"
      data-testid="tracker-ring"
      data-tone={view.tone}
      data-arc={Math.round(view.arc * 100)}
    >
      <circle cx={14} cy={14} r={R} fill="none" stroke="var(--color-muc)" strokeOpacity={0.16} strokeWidth={2} />
      <g transform="translate(14 14)" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
        {ICON[id]}
      </g>
      {/* Đang đóng: cả nhóm cung và chấm mờ 70% một lần, chấm không làm đậm thêm phần cung nó đè lên. */}
      <g opacity={view.tone === 'closed' ? 0.7 : undefined}>
        {view.arc > 0 && (
          <circle
            cx={14}
            cy={14}
            r={R}
            fill="none"
            stroke={color}
            strokeWidth={4}
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${Math.max(view.arc * 100, 1)} 100`}
            transform="rotate(-90 14 14)"
          />
        )}
        {head !== null && <circle cx={14 + R * Math.cos(head)} cy={14 + R * Math.sin(head)} r={3} fill={color} stroke="#fff8dc" strokeWidth={1.25} />}
      </g>
      {/* Chấm báo màu Sao Hỏa (4,55:1 trên rãnh; cham-bao chỉ 2,04), viền kem như chấm đầu cung để tách khỏi cung nằm dưới. */}
      {view.alert && <circle cx={28.5} cy={-0.5} r={3} fill="var(--color-vuot)" stroke="#fff8dc" strokeWidth={1.25} data-testid="tracker-alert" />}
    </svg>
  );
}
