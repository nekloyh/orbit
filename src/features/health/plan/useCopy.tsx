/**
 * Chép chữ vào bộ nhớ tạm cho tracker Sức khỏe (lời nhắc cho Claude, nhật ký, lời nhờ sửa lỗi). `copy` gọi ngay trong lúc chạm
 * (iOS chỉ cho chép khi đang có cú chạm). Chép được thì `copied` mang khóa của nút 2 giây; bị từ chối thì mở bảng có sẵn chữ
 * đã chọn để người dùng giữ vào chữ mà chép tay. `done` (không bắt buộc) chạy khi chữ đã tới tay người dùng: chép được, hoặc
 * bảng chép tay đã mở; bảng Chép nhật ký và Nhờ Claude sửa lịch dùng nó để hiện bước kế ("Nhập lịch Claude gửi").
 */
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Sheet } from '../../../ui/Sheet';

const COPIED_MS = 2000;

export function useCopy(): { copied: string | null; copy: (key: string, text: string, sheetTitle: string, done?: () => void) => void; sheet: ReactNode } {
  const [copied, setCopied] = useState<string | null>(null);
  const [fallback, setFallback] = useState<{ title: string; text: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = useCallback((key: string, text: string, sheetTitle: string, done?: () => void) => {
    // Không dùng async/await trước lệnh chép: writeText phải được gọi đồng bộ trong cú chạm.
    const write = typeof navigator.clipboard?.writeText === 'function' ? navigator.clipboard.writeText(text) : Promise.reject(new Error('Không có bộ nhớ tạm'));
    write.then(
      () => {
        setCopied(key);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => setCopied(null), COPIED_MS);
        done?.();
      },
      () => {
        setFallback({ title: sheetTitle, text });
        done?.();
      },
    );
  }, []);

  return { copied, copy, sheet: fallback && <CopyFallbackSheet title={fallback.title} text={fallback.text} onClose={() => setFallback(null)} /> };
}

/** Bảng khi bộ nhớ tạm từ chối: chữ nằm trong ô chỉ đọc, đã chọn sẵn. */
function CopyFallbackSheet({ title, text, onClose }: { title: string; text: string; onClose: () => void }) {
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.focus();
    el.select();
    el.setSelectionRange(0, text.length);
  }, [text]);
  return (
    <Sheet title={title} onClose={onClose}>
      <p className="m-0 mb-2 text-[13px] leading-[18px] text-chu-phu">Giữ vào chữ để chép</p>
      <textarea
        ref={area}
        readOnly
        value={text}
        rows={10}
        aria-label={title}
        data-testid="health-copy-fallback"
        className="well block max-h-[40dvh] w-full resize-none rounded-2xl border border-chu-phu/70 p-3 font-mono text-[16px] leading-5 text-muc outline-none focus:border-muc"
      />
    </Sheet>
  );
}
