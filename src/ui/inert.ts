/**
 * Nền "trơ" (inert) khi có lớp phủ: trang chồng, màn Ghi, Hết vòng, bảng trượt. Phần nền là tab đang mở và thanh tab
 * (khung `backgroundRef` ở src/app/App.tsx); lớp phủ nằm ngoài khung đó (cổng ra body, hay Overlays đứng cạnh khung), nên
 * VoiceOver và phím Tab chỉ đi trong lớp phủ.
 *
 * Đặt thuộc tính thẳng lên phần tử, không qua lần vẽ của React: bảng trượt đóng thì nhả nền rồi trả tiêu điểm về nút đã mở nó
 * ngay sau đó, nút đó phải hết trơ trước khi được focus().
 *
 * Nền trơ thì trình duyệt bỏ tiêu điểm của nút trong nền (nút + vừa mở màn Ghi). Hết lớp phủ thì trả tiêu điểm về nút đó, như
 * Popover và bảng trượt, trừ ô gõ chữ (bật bàn phím máy) và khi tiêu điểm đã ở chỗ khác.
 */
import { useEffect } from 'react';

const holders = new Set<symbol>();
const targets = new Set<HTMLElement>();
let saved: HTMLElement | null = null;

/** Ô gõ chữ: trả tiêu điểm về đó là bật bàn phím máy (Android), nên không trả. */
export function isTextEntry(el: Element): boolean {
  return (
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    (el instanceof HTMLElement && el.isContentEditable) ||
    (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'submit', 'reset'].includes(el.type))
  );
}

function apply() {
  const on = holders.size > 0;
  const active = document.activeElement;
  if (on && !saved && active instanceof HTMLElement && [...targets].some((t) => t.contains(active))) saved = active;
  for (const el of targets) el.inert = on;
  if (on) return;
  const back = saved;
  saved = null;
  const now = document.activeElement;
  if (back?.isConnected && !isTextEntry(back) && (!now || now === document.body)) back.focus({ preventScroll: true });
}

/** Giữ nền trơ cho tới khi gọi hàm trả về. */
export function holdBackground(): () => void {
  const token = Symbol('lop-phu');
  holders.add(token);
  apply();
  return () => {
    holders.delete(token);
    apply();
  };
}

/** Giữ nền trơ khi `on`. */
export function useHoldBackground(on: boolean): void {
  useEffect(() => (on ? holdBackground() : undefined), [on]);
}

/** Ref (hàm cố định) cho khung nền: tab và thanh tab. */
export function backgroundRef(el: HTMLElement | null): (() => void) | void {
  if (!el) return;
  targets.add(el);
  el.inert = holders.size > 0;
  return () => {
    targets.delete(el);
    el.inert = false;
  };
}
