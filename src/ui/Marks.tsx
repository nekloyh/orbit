/**
 * Hai dấu của bản final v0.7 (D-64): chấm Cực quang = có tiền vào; hình thoi trắng viền Đêm = hóa đơn tới hạn.
 * Cùng một hình ở góc ô lịch (8 pt) và đầu dòng "Sắp tới" ở Ngân sách (12 pt, D-66).
 */
export function IncomeMark({ size = 8 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 8 8" aria-hidden="true" data-mark="income">
      <circle cx="4" cy="4" r="2.6" fill="var(--color-thu)" />
    </svg>
  );
}

export function BillMark({ size = 8 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 8 8" aria-hidden="true" data-mark="bill">
      <rect x="1.7" y="1.7" width="4.6" height="4.6" rx="0.8" transform="rotate(45 4 4)" fill="#fff" stroke="var(--color-muc)" strokeWidth={8 / size} />
    </svg>
  );
}
