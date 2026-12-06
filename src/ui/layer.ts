/**
 * Tiêu điểm và trình đọc màn hình cho mọi lớp chồng (bảng, trang, màn Ghi, thẻ chọn, Hết vòng; M-26).
 * - Mở: tiêu điểm vào khung của lớp (tabIndex −1 chỉ trong lúc đặt tiêu điểm, không viền), không vào ô nhập để khỏi bật
 *   bàn phím. Lớp tự đặt tiêu điểm vào ô nhập (Gõ câu, ô tên) thì giữ nguyên.
 * - Đang gõ (ô chữ giữ tiêu điểm, bàn phím đang lên) lúc mở: lớp đó đứng ngoài, không dời tiêu điểm, không làm gì inert,
 *   y như trước đây; ô chữ vẫn giữ tiêu điểm nên nút lưu trên bàn phím vẫn còn.
 * - Đang mở: mọi thứ dưới lớp trên cùng là `inert` (Chrome 102, Safari/iOS 15.5); trình duyệt thiếu thì `aria-hidden`.
 *   Lớp trên cùng tính theo thứ chồng (z-index), không theo thứ tự gắn: trang tải chậm gắn sau màn Ghi vẫn nằm dưới.
 *   Phần tử có `data-layer-keep` (thanh thông báo) luôn chạm và đọc được.
 * - Đóng: tiêu điểm về nút đã mở lớp nếu nút còn đó, không bao giờ về ô nhập (bàn phím sẽ bật lại mà ô không biết mình
 *   đang được gõ); không được thì về lớp bên dưới.
 */
import { type RefObject, useLayoutEffect, useState } from 'react';

interface Layer {
  root: HTMLElement;
  target: HTMLElement;
}

let stack: Layer[] = [];
let marked: HTMLElement[] = [];
const INERT = typeof HTMLElement !== 'undefined' && 'inert' in HTMLElement.prototype;
const NO_KEYBOARD = /^(button|checkbox|radio|range|color|file|submit|reset|image|hidden|date|month|week|time|datetime-local)$/;

/** Ô đang giữ bàn phím điện thoại. */
function typing(el: Element | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
  return el instanceof HTMLInputElement && !NO_KEYBOARD.test(el.type);
}
/** Ô nhập nói chung: không trả tiêu điểm về đây. */
function field(el: Element | null): boolean {
  return el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

function setHidden(el: HTMLElement, on: boolean) {
  if (INERT) el.inert = on;
  else if (on) el.setAttribute('aria-hidden', 'true');
  else el.removeAttribute('aria-hidden');
}

/** Các z-index (khác auto) từ ngoài vào trong. */
function zPath(el: HTMLElement): number[] {
  const out: number[] = [];
  for (let n: HTMLElement | null = el; n && n !== document.body; n = n.parentElement) {
    const z = getComputedStyle(n).zIndex;
    if (z !== 'auto') out.unshift(Number(z) || 0);
  }
  return out;
}

/** Âm: a nằm dưới b. */
function below(a: Layer, b: Layer): number {
  if (a.root.contains(b.root)) return -1;
  if (b.root.contains(a.root)) return 1;
  const pa = zPath(a.root);
  const pb = zPath(b.root);
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  if (pa.length !== pb.length) return pa.length - pb.length;
  return a.root.compareDocumentPosition(b.root) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
}

/** Xếp lại theo thứ chồng rồi đánh dấu phần nằm dưới lớp trên cùng: chỉ những nhánh không chứa lớp hay phần giữ lại. */
function apply() {
  for (const el of marked) setHidden(el, false);
  marked = [];
  stack = stack.filter((l) => l.root.isConnected).sort(below);
  const top = stack[stack.length - 1]?.root;
  if (!top) return;
  const keep: Element[] = [top, ...document.querySelectorAll('[data-layer-keep]')];
  const walk = (parent: Element) => {
    for (const child of parent.children) {
      if (!(child instanceof HTMLElement) || keep.includes(child)) continue;
      if (keep.some((k) => child.contains(k))) walk(child);
      else if (!child.inert && child.getAttribute('aria-hidden') !== 'true' && !/^(SCRIPT|STYLE|TEMPLATE)$/.test(child.tagName)) {
        setHidden(child, true);
        marked.push(child);
      }
    }
  };
  walk(document.body);
}

/** Đặt tiêu điểm vào lớp nếu tiêu điểm chưa ở trong đó. Khung không tự nhận tiêu điểm thì gắn tabIndex −1 tới lúc rời. */
function focusIn({ root, target }: Layer) {
  if (root.contains(document.activeElement)) return;
  if (!target.hasAttribute('tabindex') && !target.matches('a[href], button, input, select, textarea')) {
    target.tabIndex = -1;
    target.addEventListener('blur', () => target.removeAttribute('tabindex'), { once: true });
  }
  target.focus({ preventScroll: true });
}

/**
 * `root`: phần tử ngoài cùng của lớp (gồm cả nền tối, để chạm nền vẫn đóng được). `focus`: chỗ nhận tiêu điểm khi mở,
 * mặc định là `root`. `returnTo`: nút nhận lại tiêu điểm khi đóng, khi nút mở đã tự bỏ tiêu điểm trước lúc mở (ô số tiền).
 */
export function useLayer(root: RefObject<HTMLElement | null>, focus?: RefObject<HTMLElement | null>, active = true, returnTo?: RefObject<HTMLElement | null>) {
  // Lấy nút đang giữ tiêu điểm ngay lúc vẽ, trước khi ô nhập con có autoFocus lấy mất.
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  useLayoutEffect(() => {
    const el = root.current;
    if (!active || !el || typing(opener)) return;
    const layer: Layer = { root: el, target: focus?.current ?? el };
    stack.push(layer);
    apply();
    if (stack[stack.length - 1] === layer) focusIn(layer);
    return () => {
      stack = stack.filter((l) => l !== layer);
      apply();
      const top = stack[stack.length - 1];
      const back = returnTo?.current ?? opener;
      if (back instanceof HTMLElement && back.isConnected && !field(back) && (!top || top.root.contains(back))) back.focus({ preventScroll: true });
      else if (top && (el.contains(document.activeElement) || document.activeElement === document.body)) focusIn(top);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}
