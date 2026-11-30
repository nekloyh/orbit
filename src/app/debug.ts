/** Console gỡ lỗi trên iPhone (eruda): bật bằng ?debug=1 hoặc trong Cài đặt; tắt bằng ?debug=0. */
const KEY = 'orbit.debug';

export function debugEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

export function setDebug(on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    /* bỏ qua */
  }
}

export function initDebug(): void {
  const flag = new URLSearchParams(location.search).get('debug');
  if (flag === '1') setDebug(true);
  if (flag === '0') setDebug(false);
  if (debugEnabled()) {
    void import('eruda').then(({ default: eruda }) => eruda.init());
  }
}
