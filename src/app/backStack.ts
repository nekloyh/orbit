/**
 * Nút Quay lại của Android (D-75). Mỗi lớp đang mở (bảng, thẻ chọn, màn Ghi, trang chồng, tab khác Tổng quan) đăng ký một
 * hàm đóng, và app giữ đúng số mục lịch sử bằng số lớp: mở lớp thì thêm một mục (pushState, không đổi địa chỉ), Quay lại
 * của hệ thống (popstate) đóng lớp trên cùng, đóng lớp bằng nút trong app thì lùi lịch sử đúng số lớp vừa đóng.
 * Không còn lớp nào thì Quay lại thoát app như mọi app Android.
 * iPhone không có nút Quay lại và app đã cài không có cử chỉ lùi trang, nên ở đó tắt hẳn: không thêm mục lịch sử nào.
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { isIOS } from './env';

interface Layer {
  close: () => void;
}

const layers: Layer[] = [];
/** Số mục lịch sử app đã thêm và chưa lùi. */
let pushed = 0;
/** Số lần popstate do chính app gây ra (history.go khi đóng lớp bằng nút trong app), cần bỏ qua. */
let ownPops = 0;
let queued = false;
let enabled = false;
/** U-12: đang lùi qua các mục cũ còn sót sau khi tải lại trang; chưa thêm mục mới cho tới khi lùi xong. */
let settling = false;

function onPop() {
  if (ownPops > 0) {
    ownPops -= 1;
    if (settling) {
      settling = false;
      queue();
    }
    return;
  }
  // Hệ thống đã lùi một mục: đóng lớp trên cùng. Lớp đóng xong tự gỡ đăng ký, số lớp lại bằng số mục.
  pushed = Math.max(0, pushed - 1);
  layers[layers.length - 1]?.close();
  queue();
}

/** Khớp số mục lịch sử với số lớp, gom mọi thay đổi trong cùng một lượt (mở một trang và đóng một bảng cùng lúc). */
function sync() {
  queued = false;
  if (settling) return;
  const want = layers.length;
  if (want > pushed) {
    for (; pushed < want; pushed += 1) history.pushState({ orbit: pushed + 1 }, '');
  } else if (want < pushed) {
    const n = pushed - want;
    pushed = want;
    ownPops += 1;
    history.go(-n);
  }
}

function queue() {
  if (queued) return;
  queued = true;
  queueMicrotask(sync);
}

/** Gọi một lần khi app khởi động. */
export function initBackButton() {
  if (enabled || isIOS()) return;
  enabled = true;
  window.addEventListener('popstate', onPop);
  // U-12: tải lại trang thì các mục app đã thêm vẫn còn trong lịch sử nhưng lớp thì không, nên mấy lần Quay lại đầu
  // không làm gì. Lùi một lần qua hết các mục đó để Quay lại như lúc mở app mới.
  const stale = (history.state as { orbit?: unknown } | null)?.orbit;
  if (typeof stale === 'number' && stale > 0) {
    settling = true;
    ownPops += 1;
    history.go(-stale);
    // Lịch sử ngắn hơn số mục ghi trong state (state giả, trình duyệt bỏ bớt) thì go() không làm gì và không có popstate:
    // sau 1 giây thôi chờ, để lần Quay lại thật không bị nuốt và lớp mới vẫn thêm được mục.
    window.setTimeout(() => {
      if (!settling) return;
      settling = false;
      ownPops = Math.max(0, ownPops - 1);
      queue();
    }, 1000);
  }
}

/** Lớp đang mở: Quay lại của hệ thống gọi `onClose`. `active = false` thì không đăng ký (ví dụ đang ở tab Tổng quan). */
export function useBackClose(onClose: () => void, active = true) {
  const latest = useRef(onClose);
  useLayoutEffect(() => {
    latest.current = onClose;
  });
  useEffect(() => {
    if (!active || !enabled) return;
    const layer: Layer = { close: () => latest.current() };
    layers.push(layer);
    queue();
    return () => {
      const i = layers.indexOf(layer);
      if (i >= 0) layers.splice(i, 1);
      queue();
    };
  }, [active]);
}
