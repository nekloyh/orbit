/**
 * Menu ⋯ của bài đang tập: làm bài này sau (máy bận), đổi bài thay thế, bỏ bài (kèm lý do), bỏ cả buổi (xác nhận).
 * Mỗi nhánh là một "màn" trong cùng một bảng; Quay lại của hệ thống đóng bảng. Mục không làm được vẫn hiện, mờ đi, kèm lý do
 * ("Cầu mông đã có trong buổi"): người dùng biết vì sao, không phải đi tìm một mục biến mất.
 */
import { type ReactNode, useState } from 'react';
import type { Exercise } from '../../../domain/health/types';
import { Button } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';
import { ExerciseThumb } from '../ExerciseThumb';

/** Hỏi bỏ buổi: "Tiếp tục tập" hoặc "Bỏ buổi". */
export function DiscardSheet({ title, text, onDiscard, onClose }: { title: string; text?: string; onDiscard: () => void; onClose: () => void }) {
  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" block onClick={onClose} data-testid="discard-keep">
            Tiếp tục tập
          </Button>
          <Button variant="danger" block onClick={onDiscard} data-testid="discard-confirm">
            Bỏ buổi
          </Button>
        </div>
      }
    >
      {text ? <p className="m-0 text-[15px] leading-[22px]">{text}</p> : null}
    </Sheet>
  );
}

type View = 'menu' | 'swap' | 'skip' | 'discard';

/** Mục mờ: chỉ tên mục nhạt đi; lý do bên dưới giữ màu chữ phụ cho đọc được (mờ cả hai thì lý do chỉ còn 2:1). */
function Item({ children, onClick, disabled, danger, hint, testId }: { children: ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean; hint?: string; testId?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      className={`press flex min-h-12 w-full flex-col items-start justify-center border-b border-ke-nhat py-1.5 text-left last:border-b-0 ${danger ? 'text-vuot' : 'text-muc'}`}
    >
      <span className={`text-[15px] leading-5 font-semibold ${disabled ? 'opacity-40' : ''}`}>{children}</span>
      {hint && <span className="text-[13px] leading-[18px] text-chu-phu">{hint}</span>}
    </button>
  );
}

export function MenuSheet({
  canLater,
  alternatives,
  swapHint,
  onLater,
  onSwap,
  onSkip,
  onDiscard,
  onClose,
}: {
  canLater: boolean;
  /** Rỗng: mục "Đổi bài thay thế" mờ đi, kèm `swapHint`. */
  alternatives: Exercise[];
  /** Vì sao không đổi được (swapBlock): "Cầu mông đã có trong buổi", "Lịch không có bài thay thế", "Đã tích 1 hiệp". */
  swapHint?: string;
  onLater: () => void;
  onSwap: (toId: string) => void;
  onSkip: (reason: 'đau' | 'khác') => void;
  onDiscard: () => void;
  onClose: () => void;
}) {
  const [view, setView] = useState<View>('menu');

  if (view === 'discard') {
    return <DiscardSheet title="Bỏ cả buổi?" text="Các hiệp đã tích trong buổi này sẽ không được lưu." onDiscard={onDiscard} onClose={onClose} />;
  }

  if (view === 'skip') {
    return (
      <Sheet title="Bỏ bài này vì sao?" onClose={onClose}>
        <div className="flex flex-col gap-2">
          <Button variant="secondary" block onClick={() => onSkip('đau')} data-testid="skip-pain">
            Đau
          </Button>
          <Button variant="secondary" block onClick={() => onSkip('khác')} data-testid="skip-other">
            Lý do khác
          </Button>
        </div>
      </Sheet>
    );
  }

  if (view === 'swap') {
    return (
      <Sheet title="Đổi bài thay thế" onClose={onClose}>
        <ul className="m-0 list-none p-0" aria-label="Bài thay thế">
          {alternatives.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => onSwap(a.id)} className="press flex min-h-14 w-full items-center gap-3 border-b border-ke-nhat py-1.5 text-left last:border-b-0" data-testid="swap-option">
                <ExerciseThumb exercise={a} size={44} decorative />
                <span className="text-[15px] leading-5 font-semibold">{a.name}</span>
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    );
  }

  return (
    <Sheet title="Bài này" onClose={onClose}>
      <div>
        <Item onClick={onLater} disabled={!canLater} hint={canLater ? undefined : 'Đây là bài cuối của buổi'} testId="menu-later">
          Máy đang bận: làm bài này sau
        </Item>
        <Item onClick={() => setView('swap')} disabled={alternatives.length === 0} hint={alternatives.length === 0 ? (swapHint ?? 'Không có bài thay thế') : undefined} testId="menu-swap">
          Đổi bài thay thế
        </Item>
        <Item onClick={() => setView('skip')} testId="menu-skip">
          Bỏ bài này
        </Item>
        <Item onClick={() => setView('discard')} danger testId="menu-discard">
          Bỏ cả buổi
        </Item>
      </div>
    </Sheet>
  );
}
