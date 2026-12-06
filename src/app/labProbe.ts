/**
 * Đầu đo của bộ thử v0.17 (C7b, C7c).
 *
 * - Khởi động nguội: chỉ có trong bản native (`vite build --mode native`), main.tsx nạp file này (một chunk nhỏ, từ
 *   assets trong APK) rồi mới dựng app; thời gian nạp đó tính vào số đo. Dùng lại
 *   bộ đếm của e2e/perf.spec.ts (`instrument` ở bench/hieu-nang/measure.ts) để "yên" cùng một định nghĩa: không còn yêu
 *   cầu đọc IndexedDB nào đang chờ và 1,2 s không có sự kiện IndexedDB hay long task nào kết thúc. Thời điểm hiện và yên
 *   đổi sang đồng hồ của Android (elapsedRealtime) nhờ plugin OrbitLab (android/app/.../OrbitLabPlugin.java), trừ đi lúc
 *   tiến trình bắt đầu (Process.getStartElapsedRealtime). Chỉ ghi lần đầu trong một tiến trình (tải lại trang không
 *   phải khởi động nguội).
 * - Lưu → thông báo: bắt sự kiện bấm nút Lưu (pha capture, trước React) và lúc thông báo hiện.
 * Bản web không nhập file này ở gói khởi đầu: chỉ màn Phép thử máy (gói riêng) gọi installSaveProbe.
 */
import { instrument } from '../../bench/hieu-nang/measure';
import { keepRecent, prestartSkip } from '../domain/lab';
import { readDataInfo } from './labData';
import { updateResults } from './labStore';

export interface LabTiming {
  /** SystemClock.elapsedRealtime() lúc tiến trình bắt đầu và lúc trả lời (ms). */
  processStart: number;
  now: number;
  /** Lần gọi đầu trong tiến trình này. */
  firstInProcess: boolean;
  /** PackageInfo.lastUpdateTime: đổi khi cài hoặc cập nhật APK. */
  lastUpdateTime: number;
}

export interface LabInfo {
  android: string;
  sdk: number;
  model: string;
  webView: string;
  totalRam: number;
  displayHz: number;
  fontScale: number;
  textZoom: number;
}

export interface OrbitLabPlugin {
  timing(): Promise<LabTiming>;
  info(): Promise<LabInfo>;
}

/**
 * Bọc trong một object: proxy của registerPlugin trả lời mọi thuộc tính, kể cả `then`, nên trả thẳng nó từ hàm async thì
 * Promise coi nó là thenable và gọi `OrbitLab.then()` (lỗi "not implemented on android").
 */
export async function labPlugin(): Promise<{ lab: OrbitLabPlugin }> {
  const { registerPlugin } = await import('@capacitor/core');
  return { lab: registerPlugin<OrbitLabPlugin>('OrbitLab') };
}

const QUIET_MS = 1200;
const INSTALL_SEEN = 'orbit.lab.installSeen';

export function installColdStartProbe(): void {
  instrument();
  let shown = 0;
  let screen: 'overview' | 'onboarding' = 'overview';
  const check = () => {
    const sub = document.querySelector('[data-testid="overview-sub"]');
    if (document.querySelector('[data-testid="overview-left"]') && sub?.textContent) screen = 'overview';
    else if (document.querySelector('[data-testid="onboarding-step"]')) screen = 'onboarding';
    else return false;
    shown = performance.now();
    return true;
  };
  const mo = new MutationObserver(() => {
    if (!check()) return;
    mo.disconnect();
    waitSettled();
  });
  mo.observe(document.body, { childList: true, subtree: true, characterData: true });
  // Chạm hay gõ phím sau khi màn đầu hiện mà trước khi yên: việc của người dùng sẽ lọt vào số "yên". Dừng đo, chỉ giữ
  // thời điểm hiện ("chạm trước khi yên"); lần đó không vào trung vị tới lúc yên.
  const waitSettled = () => {
    let done = false;
    const stop = () => {
      if (done) return;
      done = true;
      window.clearInterval(id);
      window.removeEventListener('pointerdown', onInput, true);
      window.removeEventListener('keydown', onInput, true);
    };
    const onInput = () => {
      if (done) return;
      stop();
      void report(null);
    };
    window.addEventListener('pointerdown', onInput, true);
    window.addEventListener('keydown', onInput, true);
    const id = window.setInterval(() => {
      const p = window.__perf;
      if (p.pending !== 0 || performance.now() - p.last <= QUIET_MS) return;
      stop();
      void report(Math.max(p.last, shown));
    }, 150);
  };
  const report = async (settled: number | null) => {
    try {
      const { lab } = await labPlugin();
      const t0 = performance.now();
      const t = await lab.timing();
      const t1 = performance.now();
      if (!t.firstInProcess) return;
      // elapsedRealtime tại performance.now() = 0, lấy giữa lượt gọi.
      const origin = t.now - (t0 + t1) / 2;
      const seen = localStorage.getItem(INSTALL_SEEN);
      localStorage.setItem(INSTALL_SEEN, String(t.lastUpdateTime));
      const data = await readDataInfo();
      // Hệ thống có thể khởi động sẵn tiến trình từ trước (chạy nền): khi đó lần mở sau trông như khởi động nguội mà mất
      // cả phút. origin - processStart = lúc trang bắt đầu tải, tính từ lúc tiến trình bắt đầu.
      const skip = prestartSkip(origin - t.processStart);
      updateResults((r) => ({
        ...r,
        cold: keepRecent(r.cold, {
          at: Date.now(),
          screen,
          shownMs: origin + shown - t.processStart,
          settledMs: settled === null ? null : origin + settled - t.processStart,
          firstAfterInstall: seen !== String(t.lastUpdateTime),
          dataset: data.label,
          set: data.kind.set,
          ...(skip ? { skip } : {}),
        }),
      }));
    } catch (e) {
      console.warn('Phép thử máy: không đo được khởi động nguội', e);
    }
  };
}

let saveProbe = false;

export function installSaveProbe(): void {
  if (saveProbe) return;
  saveProbe = true;
  let t0 = 0;
  // Thông báo đang hiện từ trước lúc bấm (cùng phần tử, cùng chữ) không tính.
  let before: { el: Element | null; text: string } = { el: null, text: '' };
  const toast = () => document.querySelector('[data-testid="toast"]');
  document.addEventListener(
    'click',
    (e) => {
      if (!(e.target as Element | null)?.closest?.('[data-testid="add-save"]')) return;
      t0 = performance.now();
      const el = toast();
      before = { el, text: el?.textContent ?? '' };
    },
    true,
  );
  new MutationObserver(() => {
    if (!t0) return;
    const el = toast();
    if (!el || (el === before.el && el.textContent === before.text)) return;
    const took = performance.now() - t0;
    t0 = 0;
    // Quá 10 s thì không phải thông báo của lần Lưu này.
    if (took > 10_000) return;
    void readDataInfo().then((data) => updateResults((r) => ({ ...r, save: keepRecent(r.save, { at: Date.now(), ms: took, dataset: data.label }) })));
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
