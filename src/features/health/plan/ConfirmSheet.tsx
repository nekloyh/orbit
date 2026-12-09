/** Bảng hỏi lại trước việc khó đảo ngược của tracker Sức khỏe: chữ giải thích, nút hủy và nút làm. */
import type { ReactNode } from 'react';
import { Button } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';

export function ConfirmSheet({
  title,
  children,
  confirmLabel,
  cancelLabel = 'Hủy',
  danger,
  busy,
  onConfirm,
  onClose,
  testId,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
  testId?: string;
}) {
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" block onClick={onClose}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} block disabled={busy} onClick={onConfirm} data-testid={testId}>
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-2 text-[15px] leading-[22px]">{children}</div>
    </Sheet>
  );
}
