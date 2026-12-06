/**
 * Khối Trăng của màn Ghi (D-71), phần trên: hàng đầu (đóng, tên việc đang sửa, Nhân bản hay Gõ câu), loại khoản "Chi ⌄"
 * (5 loại và Chia tiền trong một thẻ chọn), con số 64 căn trái không ₫ và dòng dưới số (AI điền, "Hay là …?").
 */
import type { AddTab, Filled } from '../../domain/addForm';
import { formatNumber } from '../../domain/money';
import { AltAmountButton, amountSize, FRESH_TINT, FreshCaption } from '../../ui/AmountParts';
import { Icon } from '../../ui/Icon';
import { Popover, PopoverItem } from '../../ui/Popover';

export const TABS: { value: AddTab; label: string }[] = [
  { value: 'chi', label: 'Chi' },
  { value: 'thu', label: 'Thu' },
  { value: 'chuyen', label: 'Chuyển ví' },
  { value: 'quy', label: 'Quỹ' },
  { value: 'no', label: 'Vay nợ' },
];

const ICON_BUTTON = 'press flex h-11 w-11 shrink-0 items-center justify-center text-muc';

/**
 * Hàng đầu. `back`: sửa một khoản của trang Kiểm tra (‹ quay lại danh sách). `busy`: Nhập nhanh đang chạy, ✕ là Hủy.
 * `right`: Nhân bản (sửa giao dịch), Gõ câu (khoản mới), hay để trống.
 */
export function AddHeader({
  back,
  busy,
  title,
  right,
  copying,
  onClose,
  onCancel,
  onCopy,
  onType,
}: {
  back: boolean;
  busy: boolean;
  title: string | null;
  right: 'copy' | 'type' | null;
  copying: boolean;
  onClose: () => void;
  onCancel: () => void;
  onCopy: () => void;
  onType: () => void;
}) {
  return (
    <header className="flex h-11 items-center justify-between gap-2">
      {back ? (
        <button type="button" aria-label="Quay lại danh sách" onClick={onClose} className={`${ICON_BUTTON} -ml-2.5`}>
          <Icon name="back" size={24} />
        </button>
      ) : (
        <button
          type="button"
          aria-label={busy ? 'Hủy' : 'Đóng'}
          onClick={busy ? onCancel : onClose}
          className={`${ICON_BUTTON} -ml-2.5`}
          data-testid={busy ? 'quick-cancel' : undefined}
        >
          <Icon name="close" size={24} />
        </button>
      )}
      {title !== null && (
        <span className="min-w-0 truncate text-[13px] font-semibold" data-testid="add-context">
          {title}
        </span>
      )}
      {right === 'copy' ? (
        <button type="button" aria-label="Nhân bản sang hôm nay" onClick={onCopy} disabled={copying} className={`${ICON_BUTTON} -mr-2.5`}>
          <Icon name="copy" size={22} />
        </button>
      ) : right === 'type' ? (
        <button type="button" onClick={onType} className="press -mr-1 flex h-11 shrink-0 items-center px-1 text-[15px] font-semibold" data-testid="open-type">
          Gõ câu
        </button>
      ) : (
        // Khoản gắn khoản vay hay lần chia không nhân bản được (F-42, v0.16.3): không có nút.
        <span className="h-11 w-11 shrink-0" aria-hidden="true" />
      )}
    </header>
  );
}

/**
 * Loại khoản "Chi ⌄" và thẻ chọn mở ngay dưới chỗ chạm (D-71). `tabs`: các tab chọn được. `fixed`: sửa giao dịch không đổi
 * được loại, chỉ hiện tên. `split`: dòng Chia tiền (null là không hiện; `can` false là chưa gõ số).
 */
export function TypeMenu({
  tab,
  tabs,
  fixed,
  open,
  onToggle,
  onClose,
  onPick,
  split,
}: {
  tab: AddTab;
  tabs: AddTab[];
  fixed: boolean;
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  onPick: (t: AddTab) => void;
  split: null | { can: boolean; onOpen: () => void };
}) {
  const label = TABS.find((t) => t.value === tab)!.label;
  return (
    <div className="relative">
      {fixed ? (
        <div className="-mb-1.5 flex h-11 items-center text-[15px] font-semibold" data-testid="add-type">
          {label}
        </div>
      ) : (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-label={`Loại khoản: ${label}, chạm để đổi`}
          className="press -mb-1.5 -ml-1 flex h-11 items-center gap-1 px-1 text-[15px] font-semibold"
          data-testid="add-type"
        >
          {label}
          <Icon name="down" size={18} stroke={2.5} className={open ? 'rotate-180 text-muc' : 'text-chu-phu'} />
        </button>
      )}
      {open && (
        <Popover onClose={onClose} className="top-full left-0" testId="type-menu">
          <div role="radiogroup" aria-label="Loại giao dịch">
            {TABS.filter((t) => tabs.includes(t.value)).map((o) => (
              <PopoverItem
                key={o.value}
                role="radio"
                checked={o.value === tab}
                onClick={() => {
                  onPick(o.value);
                  onClose();
                }}
              >
                {o.label}
              </PopoverItem>
            ))}
          </div>
          {/* Chia tiền là một cách ghi khoản chi: đọc số đã gõ và ghi chú (câu "trà sữa 120 chia 3" cũng được). */}
          {/* Đang trả một hóa đơn thì không chia tiền: dòng này không hiện. */}
          {split && (
            <>
              <div className="mx-3 my-1 h-px bg-ke-nhat" />
              <PopoverItem
                disabled={!split.can}
                onClick={() => {
                  onClose();
                  split.onOpen();
                }}
                testId="open-split"
              >
                {split.can ? 'Chia tiền' : 'Chia tiền (gõ số trước)'}
              </PopoverItem>
            </>
          )}
        </Popover>
      )}
    </div>
  );
}

/** Con số (D-71: không ₫, VoiceOver vẫn đọc đơn vị) và dòng dưới: số này từ đâu ra (D-81), hay "Hay là …?" (B-01). */
export function AmountLine({
  amount,
  fresh,
  alt,
  cursor,
  filled,
}: {
  amount: number;
  fresh: boolean;
  alt: { amount: number; apply: () => void } | null;
  cursor: boolean;
  filled: Filled | null;
}) {
  const text = formatNumber(amount);
  return (
    <>
      <div className="flex items-center gap-2 whitespace-nowrap" aria-live="polite">
        <span
          className={`font-so font-extrabold tracking-[-1px] tabular ${amount ? '' : 'text-muc/35'} ${fresh ? FRESH_TINT : ''}`}
          style={{ fontSize: amountSize(text), lineHeight: 1 }}
          data-testid="amount-preview"
          data-fresh={fresh || undefined}
        >
          {text}
        </span>
        <span className="sr-only"> đồng</span>
        {/* Con trỏ: số gõ trên bàn phím vào đây. Đứng yên, không nhấp nháy. */}
        {cursor && <span aria-hidden="true" className="h-[46px] w-[2.5px] shrink-0 rounded-sm bg-muc" />}
      </div>
      {filled && fresh ? (
        // Gõ số mới vẫn thay được như mọi số điền sẵn.
        <p className="m-0 mt-1.5 flex min-w-0 items-baseline gap-1.5 text-[13px] leading-[18px]" data-testid="quick-filled">
          <span className={`shrink-0 rounded-full px-2 font-semibold ${filled.unsure ? 'bg-nhiet-1' : 'bg-vang'}`}>
            {filled.ai ? 'AI điền' : 'Tách trên máy'}
            {filled.unsure ? ' · kiểm lại' : ''}
          </span>
          {filled.heard && <span className="min-w-0 truncate text-chu-phu">Nghe được: “{filled.heard}”</span>}
        </p>
      ) : (
        (alt || fresh) && (
          <div className="flex">
            <AltAmountButton alt={alt} />
            {!alt && fresh && <FreshCaption />}
          </div>
        )
      )}
    </>
  );
}
