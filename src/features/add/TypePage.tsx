/**
 * Gõ câu (D-81): một câu nhiều khoản, bấm Tách. Kết quả đi cùng đường với giọng nói: một khoản về màn Ghi,
 * nhiều khoản sang trang Kiểm tra. Cũng là chỗ nhận câu đã nghe được khi đọc lỗi (mất mạng, hết token, nghe chưa rõ),
 * để sửa tay mà không mất gì. Không có key vẫn dùng được (tách trên máy).
 */
import { useEffect, useRef, useState } from 'react';
import { useBackClose } from '../../app/backStack';
import { Button } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { useLayer } from '../../ui/layer';

export function TypePage({ initial, note, onSubmit, onClose }: { initial: string; note: string | null; onSubmit: (text: string) => void; onClose: () => void }) {
  useBackClose(onClose);
  const [text, setText] = useState(initial);
  const ref = useRef<HTMLTextAreaElement>(null);
  const root = useRef<HTMLDivElement>(null);
  // Gõ câu mở là để gõ: ô chữ nhận tiêu điểm (bàn phím lên) như trước; lớp chỉ lo phần nền và trả tiêu điểm khi đóng.
  useLayer(root, ref);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const submit = () => text.trim() && onSubmit(text.trim());
  return (
    <div ref={root} className="anim-sheet-in fixed inset-0 z-[36] flex flex-col bg-giay" role="dialog" aria-modal="true" aria-label="Gõ câu" data-testid="type-page">
      <header className="pt-safe flex shrink-0 items-center gap-1 px-4">
        <button type="button" aria-label="Quay lại màn Ghi" onClick={onClose} className="press -ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center text-muc">
          <Icon name="back" size={24} />
        </button>
        <h1 className="m-0 text-[15px] leading-5 font-semibold">Gõ câu</h1>
      </header>
      <div className="flex min-h-0 flex-1 flex-col px-4 pt-2">
        <textarea
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          enterKeyHint="go"
          rows={3}
          aria-label="Một câu, nhiều khoản"
          placeholder="sáng phở 45, grab 60, tối siêu thị 320"
          className="min-h-[96px] w-full resize-none rounded-none border-0 border-b border-ke-nhat bg-transparent px-0 py-2 text-[16px] leading-6 text-muc outline-none placeholder:text-chu-phu focus:border-b-2 focus:border-muc"
          data-testid="type-text"
        />
        {note && (
          <p className="chu-thich m-0 mt-2 text-chu-phu" role="status" data-testid="type-note">
            {note}
          </p>
        )}
        <p className="chu-thich m-0 mt-2 text-chu-phu">Nhiều khoản thì cách bằng dấu phẩy. "hôm qua", "tối qua" đổi ngày cho phần sau.</p>
        <div className="mt-4">
          <Button block disabled={!text.trim()} onClick={submit} data-testid="type-split">
            Tách
          </Button>
        </div>
      </div>
    </div>
  );
}
