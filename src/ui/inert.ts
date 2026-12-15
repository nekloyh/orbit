/**
 * Phần "trơ" (inert) dưới lớp phủ: VoiceOver và phím Tab chỉ đi trong lớp trên cùng. Hai nguồn, chung một lần áp:
 *
 * 1. Nền: tab đang mở và thanh tab (khung `backgroundRef` ở src/app/App.tsx) trơ khi có trang chồng (`useHoldBackground` ở
 *    src/app/Overlays.tsx) hay có lớp nào ở mục 2.
 * 2. Ngăn lớp (M-34): trang chồng (src/ui/Page.tsx, màn Đang tập), màn Ghi, bảng trượt và Hết vòng đăng ký phần tử gốc kèm
 *    tầng (bằng z-index của chúng). Lớp trên cùng là lớp tầng cao nhất, cùng tầng thì lớp mở sau. Mọi thứ ngoài lớp đó trơ: đi
 *    từ body xuống, nhánh không chứa lớp trên cùng hay vùng giữ nào thì trơ cả nhánh, nhánh có chứa thì đi tiếp vào con. Bảng
 *    mở trên trang, trên màn Ghi hay trên bảng khác thì trang, màn Ghi, bảng bên dưới đều trơ; trang mở trên trang (Cài đặt rồi
 *    Sao lưu) thì trang dưới trơ (v0.17.4). Bảng và trang nằm ở cổng ra body nên thường chỉ là các con của body (cả #root) trơ.
 *    Các trang cùng tầng nên trang mở sau thắng: trang chỉ được mở từ trang đang trên cùng (đã vẽ xong), nên thứ tự đăng ký
 *    trùng thứ tự chồng. Thứ gì một trang vẽ ra ngoài gốc của nó phải là một lớp (bảng trượt) hay vùng giữ, không thì trơ.
 *
 * Vùng giữ, không bao giờ trơ vì lớp: phần tử có `data-inert-keep`, gồm thanh thông báo và vùng đọc "Hết giờ nghỉ" của màn
 * Đang tập: vùng trơ thì trình đọc màn hình không đọc chữ mới trong đó. Không giữ mọi `aria-live`: số tiền trên màn Ghi hay bộ
 * đếm của một bảng bên dưới là chữ thường, giữ thì VoiceOver vuốt tới được cả chúng và các nhánh cha của chúng. Không giữ theo role="status"/"alert": vài vùng
 * như thế có nút (thẻ hoàn tác khôi phục, thẻ lỗi nhập lịch), giữ là để lọt nút ra sau bảng. Màn "Orbit gặp lỗi" và màn kho
 * dữ liệu không cần giữ: chúng thay cả cây app, mọi lớp đã gỡ đăng ký.
 *
 * Chỉ đặt `inert` lên phần tử chưa trơ và chỉ gỡ phần tử chính module này đã đặt (`ours`), nên đóng lớp theo thứ tự nào cũng trả
 * đúng trạng thái cũ: mỗi lần đổi là tính lại từ ngăn lớp. Có lớp thì theo dõi DOM: trang dựng dưới bảng, dải "Hết giờ nghỉ" hiện
 * cạnh vùng đọc cũng trơ.
 *
 * Đặt thuộc tính thẳng lên phần tử, không qua lần vẽ của React: bảng trượt đóng thì nhả lớp rồi trả tiêu điểm về nút đã mở nó
 * ngay sau đó, nút đó phải hết trơ trước khi được focus().
 *
 * Nền trơ thì trình duyệt bỏ tiêu điểm của nút trong nền (nút + vừa mở màn Ghi). Hết mọi lớp phủ thì trả tiêu điểm về nút đó, như
 * Popover và bảng trượt, trừ ô gõ chữ (bật bàn phím máy) và khi tiêu điểm đã ở chỗ khác.
 */
import { type RefObject, useEffect, useState } from 'react';

/** Tầng của lớp, trùng z-index: trang chồng z-30, màn Ghi z-35 (sửa khoản z-37), bảng trượt z-40, Hết vòng z-45. */
export const LAYER = { page: 30, add: 35, sheet: 40, round: 45 } as const;

/** Vùng giữ (xem đầu file). */
const KEEP = '[data-inert-keep]';
/** Thẻ không vẽ gì: không đặt inert. */
const NO_BOX = new Set(['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE', 'NOSCRIPT']);

/** Nút cây tối thiểu: hàm thuần ở dưới chạy được trên DOM thật và trên đối tượng giả trong unit test (môi trường node). */
export interface TreeNode<T> {
  readonly children: ArrayLike<T>;
  contains(other: T): boolean;
}

/** Lớp trên cùng: tầng cao nhất; cùng tầng thì lớp đăng ký sau (mảng theo thứ tự đăng ký). */
export function topOf<T extends { level: number }>(layers: readonly T[]): T | undefined {
  return layers.reduce<T | undefined>((top, l) => (!top || l.level >= top.level ? l : top), undefined);
}

/**
 * Các nhánh phải trơ để chỉ còn `top` và vùng giữ dùng được: đi từ `root` xuống, nhánh không chứa `top` hay vùng giữ nào thì lấy
 * cả nhánh, nhánh có chứa thì đi tiếp vào con; chính `top` và vùng giữ thì để yên. `skip`: bỏ qua hẳn, không lấy, không đi vào.
 */
export function outside<T extends TreeNode<T>>(root: T, top: T, keep: readonly T[], skip: (el: T) => boolean): T[] {
  const inner = [top, ...keep];
  const out: T[] = [];
  const visit = (parent: T) => {
    for (const child of Array.from(parent.children) as T[]) {
      if (skip(child) || inner.includes(child)) continue;
      if (inner.some((k) => child.contains(k))) visit(child);
      else out.push(child);
    }
  };
  visit(root);
  return out;
}

/**
 * Đặt `inert` cho đúng tập `want`. `ours`: phần tử module đã đặt; ra khỏi `want` thì gỡ. Phần tử đã trơ từ trước mà không phải của
 * mình thì để yên, nên gỡ hết lớp là về đúng trạng thái cũ.
 */
export function syncInert<E extends { inert: boolean }>(want: ReadonlySet<E>, ours: Set<E>): void {
  for (const el of ours) {
    if (want.has(el)) continue;
    el.inert = false;
    ours.delete(el);
  }
  for (const el of want) {
    if (ours.has(el) || el.inert) continue;
    el.inert = true;
    ours.add(el);
  }
}

const holders = new Set<symbol>();
const targets = new Set<HTMLElement>();
const layers: { el: HTMLElement; level: number }[] = [];
const ours = new Set<HTMLElement>();
let saved: HTMLElement | null = null;
let observer: MutationObserver | null = null;

/** Ô gõ chữ: trả tiêu điểm về đó là bật bàn phím máy (Android), nên không trả. */
export function isTextEntry(el: Element): boolean {
  return (
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    (el instanceof HTMLElement && el.isContentEditable) ||
    (el instanceof HTMLInputElement && !['button', 'checkbox', 'radio', 'submit', 'reset'].includes(el.type))
  );
}

/**
 * Sau lượt dọn của lần vẽ này, trả tiêu điểm về `opener` (nút đã mở lớp, lấy lúc lớp vẽ lần đầu) nếu tiêu điểm đang lạc về body.
 * Chờ một microtask: lớp khác đóng cùng lúc (bảng hỏi "Bỏ thay đổi?") phải gỡ xong thì `opener` mới hết trơ. Tiêu điểm đã được
 * đặt chỗ khác (màn tự focus một ô, hay StrictMode gắn lại lớp) thì thôi; ô gõ chữ thì không trả (bật bàn phím máy).
 */
export function returnFocusLater(opener: Element | null): void {
  queueMicrotask(() => {
    const now = document.activeElement;
    if (now && now !== document.body) return;
    if (opener instanceof HTMLElement && opener !== document.body && opener.isConnected && !isTextEntry(opener)) opener.focus({ preventScroll: true });
  });
}

/** Lớp trên cùng còn trong trang. Phần tử đã gỡ khỏi trang mà hiệu ứng dọn chưa chạy (vừa đóng) thì không tính. */
function topLayer(): HTMLElement | undefined {
  return topOf(layers.filter((l) => l.el.isConnected))?.el;
}

function wanted(): Set<HTMLElement> {
  const top = topLayer();
  const want = new Set<HTMLElement>(holders.size > 0 || top ? targets : []);
  if (!top) return want;
  // Vùng giữ nằm trong nền đã trơ hay trong chính lớp trên cùng thì không cần đi tìm.
  const keep = Array.from(document.querySelectorAll<HTMLElement>(KEEP)).filter((k) => !top.contains(k) && ![...want].some((t) => t.contains(k)));
  const skip = (el: Element) => !(el instanceof HTMLElement) || NO_BOX.has(el.tagName) || want.has(el) || (el.inert && !ours.has(el));
  for (const el of outside<Element>(document.body, top, keep, skip)) want.add(el as HTMLElement);
  return want;
}

/** Có lớp thì tính lại khi DOM ngoài lớp trên cùng thêm, bớt phần tử; đổi bên trong lớp trên cùng (đang gõ, đang chọn) thì thôi. */
function watch(on: boolean) {
  if (on && !observer) {
    observer = new MutationObserver((records) => {
      const top = topLayer();
      if (records.some((r) => !top?.contains(r.target))) apply();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  } else if (!on && observer) {
    observer.disconnect();
    observer = null;
  }
}

function apply() {
  const on = holders.size > 0 || layers.length > 0;
  const want = wanted();
  const active = document.activeElement;
  if (on && !saved && active instanceof HTMLElement && [...want].some((t) => t.contains(active))) saved = active;
  syncInert(want, ours);
  watch(layers.length > 0);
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
  apply();
  return () => {
    targets.delete(el);
    if (ours.delete(el)) el.inert = false;
  };
}

/**
 * Đăng ký một lớp phủ: mọi thứ ngoài lớp trên cùng (và vùng giữ) trơ, kể cả nền, cho tới khi gọi hàm trả về. Gỡ không theo thứ
 * tự mở vẫn đúng: lớp trên cùng tính lại từ ngăn.
 */
export function holdLayer(el: HTMLElement, level: number): () => void {
  const layer = { el, level };
  layers.push(layer);
  apply();
  return () => {
    const i = layers.indexOf(layer);
    if (i >= 0) layers.splice(i, 1);
    apply();
  };
}

/**
 * Đăng ký phần tử của `ref` làm một lớp tầng `level` suốt đời thành phần: trang chồng, màn Đang tập, màn Ghi, Hết vòng. Đăng
 * ký trong hiệu ứng: lúc gỡ, lớp đã ra khỏi trang. Đóng thì tiêu điểm về nút đã mở lớp (lấy lúc vẽ lần đầu, trước khi lớp làm
 * nút đó trơ), như bảng trượt: nút "Sao lưu và khôi phục" ở trang Cài đặt mất tiêu điểm vì trang đó trơ suốt lúc trang Sao lưu
 * mở. Nút nằm trong nền (tab) thì `holdBackground` trả tiêu điểm như trước, lần trả này thấy tiêu điểm đã có chỗ và thôi.
 * `focusIn` (trang): mở xong thì tiêu điểm vào gốc lớp (cần tabIndex -1), như bảng trượt, trừ khi bên trong đã tự focus một ô
 * hay lớp không ở trên cùng (trang mở dưới một bảng). Không chuyển thì nút đã mở trang vẫn giữ tiêu điểm dù đã trơ: WebKit chỉ
 * bỏ tiêu điểm của phần tử vừa trơ ở lần vẽ kế tiếp, nên trong khoảng đó Enter còn bấm lại được nút ở trang dưới.
 */
export function useLayer(ref: RefObject<HTMLElement | null>, level: number, focusIn = false): void {
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const release = holdLayer(el, level);
    if (focusIn && isTopLayer(el) && !el.contains(document.activeElement)) el.focus({ preventScroll: true });
    return () => {
      release();
      returnFocusLater(opener);
    };
  }, [ref, level, focusIn, opener]);
}

/** `el` là lớp trên cùng: chỉ lớp đó giữ phím Tab và Esc. */
export function isTopLayer(el: Element | null | undefined): boolean {
  return !!el && topLayer() === el;
}
