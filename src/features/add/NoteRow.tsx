/**
 * Màn Ghi: ghi chú, một dòng chữ trên khối Trăng. Đang gõ thì có gợi ý theo lịch sử (F-43), "Điền" cho một dòng
 * "phở 45k" (F-63), và nút lưu nằm ngay trong dòng này (N9: bàn phím iOS che bàn phím số và nút Lưu).
 */
import { type RefObject, useEffect, useRef } from 'react';
import { formatNumber } from '../../domain/money';
import type { ParsedLine } from '../../domain/parseLine';
import type { NoteSuggestion } from '../../domain/suggest';
import { Icon } from '../../ui/Icon';

const ROW = 'flex h-12 w-full items-center gap-2 rounded-xl px-3 text-left active:bg-muc/[0.05]';

/** Chạm gợi ý không làm ô ghi chú mất tiêu điểm trước khi kịp bấm. */
const keepFocus = (e: { preventDefault: () => void }) => e.preventDefault();

export function NoteRow({
  note,
  onNote,
  inputRef,
  focus,
  setFocus,
  onLeave,
  bar,
  parsed,
  suggestions,
  catName,
  onParsed,
  onSuggest,
}: {
  note: string;
  onNote: (v: string) => void;
  inputRef: RefObject<HTMLInputElement | null>;
  focus: boolean;
  setFocus: (f: boolean) => void;
  /** Rời ô (sau khi React cập nhật ghi chú mới): đoán danh mục từ ghi chú. */
  onLeave: () => void;
  /** Nút lưu trong hàng: `text` null là chưa lưu được (nút "Xong" chỉ đóng bàn phím). */
  bar: { text: string | null; busy: boolean; onSave: () => void };
  parsed: ParsedLine | null;
  suggestions: NoteSuggestion[];
  catName: (id: string) => string | undefined;
  onParsed: (p: ParsedLine) => void;
  onSuggest: (s: NoteSuggestion) => void;
}) {
  // Hẹn ẩn nút lưu trong hàng ghi chú sau khi rời ô (để kịp bấm nút). Quay lại ô trước hạn thì hủy hẹn, nếu không nút biến mất dù ô đang gõ.
  const blurTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
    },
    [],
  );
  const pick = (run: () => void) => () => {
    run();
    inputRef.current?.blur();
  };
  return (
    <div className="relative -mt-1.5">
      <div className="flex h-11 items-center gap-2">
        <Icon name="pen" size={16} stroke={1.9} className="shrink-0 text-chu-phu" />
        <input
          ref={inputRef}
          value={note}
          onChange={(e) => onNote(e.target.value)}
          onFocus={() => {
            if (blurTimer.current !== null) window.clearTimeout(blurTimer.current);
            blurTimer.current = null;
            setFocus(true);
          }}
          onBlur={() => {
            blurTimer.current = window.setTimeout(() => {
              blurTimer.current = null;
              setFocus(false);
            }, 150);
            // Ô mất tiêu điểm ngay trong lúc bấm "Điền"/gợi ý, trước khi React cập nhật ghi chú mới: đoán sau khi cập nhật xong.
            window.setTimeout(onLeave, 0);
          }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          enterKeyHint="done"
          placeholder="Ghi chú"
          aria-label="Ghi chú"
          className="h-11 min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] text-muc outline-none placeholder:text-chu-phu"
        />
        {focus && (
          <button
            type="button"
            onPointerDown={keepFocus}
            onClick={() => (bar.text ? bar.onSave() : inputRef.current?.blur())}
            disabled={bar.busy}
            // Cắt chữ ở span trong: overflow-hidden trên chính nút sẽ cắt luôn vùng chạm 48 (D-108).
            className="press ink hit h-9 max-w-[60%] shrink-0 rounded-full px-3 text-[13px] font-semibold"
            data-testid="keyboard-save"
          >
            <span className="block truncate">{bar.text ?? 'Xong'}</span>
          </button>
        )}
      </div>
      {focus && (parsed || suggestions.length > 0) && (
        <div
          className="absolute inset-x-0 bottom-full z-30 mb-1 rounded-[18px] bg-giay p-1 shadow-[0_0_0_0.5px_rgba(74,62,30,0.08),0_16px_32px_-12px_rgba(74,62,30,0.4)]"
          data-testid="note-suggestions"
        >
          {parsed && (
            <button
              type="button"
              onPointerDown={keepFocus}
              onClick={pick(() => onParsed(parsed))}
              className={ROW}
              // Số đọc chưa chắc ("lẩu 1.200"): viền cam và "kiểm lại" như trang Kiểm tra (D-100, M-23).
              aria-label={parsed.unsure ? `Điền ${parsed.note || 'Không ghi chú'}, ${formatNumber(parsed.amount)} đồng, nên kiểm lại` : undefined}
              data-testid="note-fill"
              data-unsure={parsed.unsure || undefined}
            >
              <span className="text-[13px] font-semibold">Điền</span>
              <span className="min-w-0 flex-1 truncate text-[15px]">
                {parsed.note || 'Không ghi chú'}
                {parsed.categoryId && <span className="text-chu-phu"> {catName(parsed.categoryId)}</span>}
                {parsed.unsure && <b className="font-semibold"> · kiểm lại</b>}
              </span>
              <span className={`text-[15px] font-semibold tabular ${parsed.unsure ? 'rounded-md px-1 outline-2 outline-offset-[3px] outline-nhiet-4 outline-solid' : ''}`}>
                {formatNumber(parsed.amount)}
              </span>
            </button>
          )}
          {suggestions.map((s) => (
            <button key={s.note + s.categoryId} type="button" onPointerDown={keepFocus} onClick={pick(() => onSuggest(s))} className={ROW}>
              <span className="min-w-0 flex-1 truncate text-[15px]">
                {s.note} <span className="text-[13px] text-chu-phu">{catName(s.categoryId)}</span>
              </span>
              <span className="text-[15px] font-semibold tabular">{formatNumber(s.amount)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
