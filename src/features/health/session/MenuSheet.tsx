/**
 * Menu ⋯ của bài đang tập (trang phác chặng 1, mục 3, 4, 6): chỉ là danh sách việc, không nhãn "mới", không dòng phụ; xóa ở
 * cuối, màu đỏ. Thứ tự: làm bài này sau (máy bận), Đổi bài, Ghi chú bài này (chỉ bài không có số chỉnh máy: bài có số chỉnh
 * ghi chú ở bảng Chỉnh máy), Lịch sử bài này (v0.17.7), Giờ nghỉ, Bỏ bài này (kèm lý do), Bỏ cả buổi (xác nhận).
 * Bỏ bài và Bỏ cả buổi hỏi lại ngay trong bảng này (một "màn" khác của cùng bảng). Đổi bài, Ghi chú, Giờ nghỉ mở bảng riêng:
 * màn cha đóng menu rồi mới mở bảng kia, không bao giờ chồng hai bảng. Mục không làm được vẫn hiện, mờ đi, kèm lý do
 * ("Đã tích 1 hiệp"): người dùng biết vì sao, không phải đi tìm một mục biến mất.
 * `EditMenuSheet`: menu ⋯ của chế độ sửa buổi đã lưu (mục 7), "Buổi này": Đổi ngày, Xóa buổi này.
 */
import { type ReactNode, useState } from 'react';
import { Button } from '../../../ui/controls';
import { GROUP } from '../../../ui/Group';
import { Sheet } from '../../../ui/Sheet';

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

type View = 'menu' | 'skip' | 'discard';

/**
 * Chân bảng rỗng: Sheet đặt nút ✕ (tên "Đóng") ở hàng tiêu đề và bỏ nút Đóng ở cuối, như trang phác. Menu ⋯ của màn tập và của
 * bộ sửa, bảng Đổi bài dùng chung, để các bảng danh sách trông như nhau.
 */
export const CLOSE_IN_TITLE = <></>;

/** Mục mờ: chỉ tên mục nhạt đi; lý do bên dưới giữ màu chữ phụ cho đọc được (mờ cả hai thì lý do chỉ còn 2:1). */
function Item({ children, onClick, disabled, danger, hint, testId }: { children: ReactNode; onClick: () => void; disabled?: boolean; danger?: boolean; hint?: string; testId?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      className={`press flex min-h-[52px] w-full flex-col items-start justify-center py-1.5 pr-3.5 pl-4 text-left active:bg-muc/[0.05] ${danger ? 'text-vuot' : 'text-muc'}`}
    >
      <span className={`text-[15px] leading-5 font-semibold ${disabled ? 'opacity-40' : ''}`}>{children}</span>
      {hint && <span className="text-[13px] leading-[18px] text-chu-phu">{hint}</span>}
    </button>
  );
}

export function MenuSheet({
  canLater,
  swapHint,
  showNote,
  onLater,
  onSwap,
  onNote,
  canHistory,
  onHistory,
  onRest,
  onSkip,
  onDiscard,
  onClose,
}: {
  /** Còn bài chưa xong phía sau: "làm bài này sau" bấm được. */
  canLater: boolean;
  /** Vì sao không đổi được bài (swapBlock): "Đã tích 1 hiệp", "Đã bỏ bài này". null: đổi được. */
  swapHint: string | null;
  /** Bài không có chỗ chỉnh máy (tạ đơn, thân người, bài kho): hiện "Ghi chú bài này". */
  showNote: boolean;
  onLater: () => void;
  /** Mở bảng Đổi bài (SwapSheet). Màn cha đóng menu trước. */
  onSwap: () => void;
  /** Mở bảng ghi chú (SetupSheet với ô ghi chú). Màn cha đóng menu trước. */
  onNote: () => void;
  /** Bài đã tập ít nhất một buổi trước buổi này. */
  canHistory: boolean;
  /** Mở bảng Từng buổi tập của bài. Màn cha đóng menu trước. */
  onHistory: () => void;
  /** Mở bảng Giờ nghỉ. Màn cha đóng menu trước. */
  onRest: () => void;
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
      <Sheet title="Bỏ bài này vì sao?" onClose={onClose} footer={CLOSE_IN_TITLE}>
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

  return (
    <Sheet title="Bài này" onClose={onClose} footer={CLOSE_IN_TITLE}>
      {/* D-133: các mục là một nhóm dòng trong thẻ trắng bo 20, tách nhau bằng khoảng trống. */}
      <div className={GROUP}>
        <Item onClick={onLater} disabled={!canLater} hint={canLater ? undefined : 'Đây là bài cuối của buổi'} testId="menu-later">
          Máy đang bận: làm bài này sau
        </Item>
        <Item onClick={onSwap} disabled={swapHint !== null} hint={swapHint ?? undefined} testId="menu-swap">
          Đổi bài
        </Item>
        {showNote && (
          <Item onClick={onNote} testId="menu-note">
            Ghi chú bài này
          </Item>
        )}
        <Item onClick={onHistory} disabled={!canHistory} hint={canHistory ? undefined : 'Chưa có buổi nào trước buổi này'} testId="menu-history">
          Lịch sử bài này
        </Item>
        <Item onClick={onRest} testId="menu-rest">
          Giờ nghỉ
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

/**
 * Menu ⋯ của bộ sửa buổi đã lưu: "Buổi này" với Đổi ngày và Xóa buổi này. Cả hai mở bảng riêng ở màn cha (DateSheet, bảng hỏi
 * xóa của Nhật ký buổi); màn cha đóng menu trước.
 */
export function EditMenuSheet({ onDate, onDelete, onClose }: { onDate: () => void; onDelete: () => void; onClose: () => void }) {
  return (
    <Sheet title="Buổi này" onClose={onClose} footer={CLOSE_IN_TITLE}>
      <div className={GROUP}>
        <Item onClick={onDate} testId="menu-date">
          Đổi ngày
        </Item>
        <Item onClick={onDelete} danger testId="menu-delete">
          Xóa buổi này
        </Item>
      </div>
    </Sheet>
  );
}
