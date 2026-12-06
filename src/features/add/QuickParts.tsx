/** Nhập nhanh trên màn Ghi (D-81): khối Trăng lúc đang chạy, và bảng hỏi trước khi gửi giọng nói hay ảnh lên OpenAI. */
import { formatNumber } from '../../domain/money';
import { Button } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';
import type { Busy, QuickWhat } from './useQuickInput';

/**
 * Khối Trăng lúc Nhập nhanh đang chạy. Đang nghe chỉ là một vòng tròn thở nhẹ (không đếm giây, chủ dự án chỉnh khi
 * duyệt); chuyển chữ và tách câu thì vòng đứng yên kèm câu nghe được; đọc ảnh thì hiện ảnh thu nhỏ có vệt quét.
 * Cao bằng phần số tiền, ngày, ghi chú để màn không nhảy.
 */
export function QuickHero({ busy }: { busy: NonNullable<Busy> }) {
  const caption =
    busy.step === 'listen'
      ? 'Nói tên món và số tiền, nhiều khoản cũng được'
      : busy.step === 'hear'
        ? 'Đang nghe lại…'
        : busy.step === 'split'
          ? 'AI đang tách…'
          : busy.urls.length > 1
            ? `AI đang đọc ${busy.urls.length} ảnh…`
            : 'AI đang đọc ảnh…';
  return (
    <div className="flex min-h-[184px] flex-col items-center justify-center gap-3" role="status" aria-live="polite" data-testid="quick-hero" data-step={busy.step}>
      {busy.step === 'photo' ? (
        <div className="flex gap-2">
          {busy.urls.map((u) => (
            <span key={u} className="quick-scan relative h-[72px] w-[56px] overflow-hidden rounded-xl bg-giay shadow-[0_6px_14px_-8px_rgba(23,23,43,0.5)]">
              <img src={u} alt="" className="h-full w-full object-cover" />
            </span>
          ))}
        </div>
      ) : (
        <span className={`relative flex h-[88px] w-[88px] items-center justify-center rounded-full bg-giay text-muc ${busy.step === 'listen' ? 'quick-breathe' : ''}`} aria-hidden="true">
          <Icon name="mic" size={32} stroke={1.9} />
        </span>
      )}
      {busy.step === 'split' && (
        <p className="m-0 max-w-full truncate text-[15px] leading-[22px] font-semibold" data-testid="quick-heard">
          “{busy.text}”{busy.draft ? <span className="font-normal text-chu-phu tabular"> · {formatNumber(busy.draft)}</span> : null}
        </p>
      )}
      <p className="m-0 text-center text-[13px] leading-[18px] text-chu-phu">{caption}</p>
    </div>
  );
}

/** Lần đầu dùng Nói hay Ảnh: nói rõ gửi gì lên OpenAI, tính phí ra sao, rồi mới bật. */
export function ConsentSheet({ what, onAllow, onClose }: { what: QuickWhat; onAllow: () => void; onClose: () => void }) {
  const voice = what === 'voice';
  return (
    <Sheet title={voice ? 'Nhập bằng giọng nói' : 'Đọc ảnh hóa đơn'} onClose={onClose}>
      <p className="chu m-0" data-testid="quick-consent">
        {voice
          ? 'Đoạn ghi âm sẽ được gửi tới OpenAI để chuyển thành chữ. Model chuyển giọng nói tính phí theo giá thường, không nằm trong phần token miễn phí; mỗi câu rất nhỏ. Ghi âm không lưu trong Orbit.'
          : 'Ảnh sẽ được gửi tới OpenAI để đọc số tiền. Ảnh chuyển khoản có thể có tên và số tài khoản; nếu tài khoản OpenAI đang chia sẻ dữ liệu để nhận token miễn phí, OpenAI có thể dùng ảnh để huấn luyện. Ảnh không lưu trong Orbit.'}
      </p>
      <div className="mt-4 flex gap-2">
        <Button block onClick={onAllow} data-testid="quick-allow">
          {voice ? 'Bật và nói' : 'Bật và chọn ảnh'}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          Để sau
        </Button>
      </div>
    </Sheet>
  );
}
