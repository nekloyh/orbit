/**
 * Màn Ghi, đáy nền đất: bàn phím số v0.7, câu còn thiếu gì (v0.16.3: nút xám không bao giờ im lặng), và hàng nút.
 * D-81: có key và chưa gõ số thì chỗ nút Lưu là Nói, núm Ảnh bên trái; đang Nhập nhanh thì là Xong hoặc chờ.
 */
import type { KeypadKey } from '../../domain/money';
import type { TxKind } from '../../domain/types';
import { Button } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Keypad } from '../../ui/Keypad';
import type { Busy, QuickWhat } from './useQuickInput';

const SAVE_LABEL: Record<TxKind, string> = {
  expense: 'Lưu khoản chi',
  income: 'Lưu khoản thu',
  refund: 'Lưu tiền hoàn',
  save: 'Lưu khoản góp quỹ',
  lend: 'Lưu khoản cho vay',
  borrow: 'Lưu khoản đi vay',
  repay: 'Lưu khoản trả nợ',
  collect: 'Lưu khoản thu nợ',
  transfer: 'Lưu chuyển tiền',
};

/** Chữ trên nút Lưu: nói đúng việc sẽ ghi (trả hóa đơn N5, nhận thu nhập dự kiến N10, thu thêm khi tháng đã có khoản thu). */
export function saveLabel(o: { drafting: boolean; editing: boolean; kind: TxKind; bill: boolean; incomeFor: boolean; incomeAlready: boolean }): string {
  if (o.drafting) return 'Xong';
  if (o.editing) return 'Lưu thay đổi';
  if (o.bill && o.kind === 'expense') return 'Lưu đã trả';
  if (o.incomeFor && o.kind === 'income') return o.incomeAlready ? 'Lưu thu thêm' : 'Lưu đã nhận';
  return SAVE_LABEL[o.kind];
}

export function SaveBar({
  busy,
  quick,
  missing,
  onKey,
  onStop,
  onWant,
  left,
  save,
}: {
  busy: Busy;
  /** Hiện Nói và Ảnh thay cho nút Lưu. */
  quick: boolean;
  missing: string | null;
  onKey: (k: KeypadKey) => void;
  onStop: () => void;
  onWant: (what: QuickWhat) => void;
  /** Nút bên trái nút Lưu: Xóa giao dịch đang sửa, Xóa hay Bỏ một khoản của trang Kiểm tra. */
  left: null | { label: string; onClick: () => void; disabled?: boolean; testId?: string };
  save: { label: string; disabled: boolean; onSave: () => void };
}) {
  return (
    <>
      <div className={`shrink-0 ${busy ? 'pointer-events-none opacity-40' : ''}`} aria-hidden={busy ? true : undefined}>
        <Keypad onKey={onKey} ground />
      </div>
      {missing && !busy && (
        <p className="chu-thich m-0 pb-1.5 text-center text-chu-phu" role="status" data-testid="save-missing">
          {missing}
        </p>
      )}
      <div className="flex shrink-0 gap-2">
        {busy ? (
          busy.step === 'listen' ? (
            <Button block onClick={onStop} data-testid="quick-done">
              Xong
            </Button>
          ) : (
            <Button block disabled data-testid="quick-wait">
              {busy.step === 'photo' ? 'Đang đọc ảnh…' : busy.step === 'hear' ? 'Đang nghe lại…' : 'Đang tách…'}
            </Button>
          )
        ) : quick ? (
          <>
            <button
              type="button"
              aria-label="Ảnh: chụp hoặc chọn tới 5 ảnh hóa đơn, chuyển khoản"
              onClick={() => onWant('photo')}
              // Cao bằng nút Lưu (h-12): hàng dưới giữ nguyên chiều cao khi Nói đổi thành Lưu, bàn phím không xê dịch.
              className="press knob flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-muc"
              data-testid="quick-photo"
            >
              <Icon name="camera" size={22} stroke={1.9} />
            </button>
            <Button block onClick={() => onWant('voice')} data-testid="quick-voice">
              <Icon name="mic" size={20} /> Nói
            </Button>
          </>
        ) : (
          <>
            {left && (
              <Button variant="secondary" disabled={left.disabled} onClick={left.onClick} className="w-24 shrink-0 text-vuot" data-testid={left.testId}>
                {left.label}
              </Button>
            )}
            <Button block disabled={save.disabled} onClick={save.onSave} data-testid="add-save">
              {save.label}
            </Button>
          </>
        )}
      </div>
    </>
  );
}
