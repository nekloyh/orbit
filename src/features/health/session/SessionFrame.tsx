/**
 * Khung toàn màn hình của màn Đang tập, cùng cách dựng với ui/Page (trượt từ phải, vuốt mép trái để quay lại, Quay lại của
 * Android) nhưng thanh trên khác: ✕ · "Bài 2/5" trên dòng phụ "9/18 hiệp · 21 phút" · ⋯, rồi hàng thanh tiến độ mỗi bài một
 * đoạn. Hai dòng chữ (20 + 18 px) vẫn nằm gọn trong thanh cao 44 px. Đóng không cần hỏi: buổi vẫn đang tập, mở lại từ Hôm nay
 * là tiếp tục. Chân màn (viên nghỉ, nút Đêm) nằm ngoài vùng cuộn nên không che gì: cuộn hết cỡ thì hàng cuối và "+ Thêm hiệp"
 * nằm trọn trên chân màn.
 * Chặng 4 (D-132), hệ soft: cả màn trên Nền đất (thanh trạng thái cùng màu suốt lúc mở), ✕ và ⋯ là núm tròn 44, mỗi đoạn tiến độ
 * là một nút thật cao 44 ngay dưới hàng đó (không nới vùng chạm bằng lớp `hit`, nên không vùng chạm nào chồng lên nhau).
 * Là một lớp tầng trang như ui/Page (src/ui/inert.ts, v0.17.4): mọi thứ bên dưới trơ, trừ thanh thông báo; vùng đọc "Hết giờ
 * nghỉ" nằm trong màn nên luôn đọc được. Các bảng của màn (số lần, tùy chọn bài) là lớp bảng, nằm trên màn.
 *
 * `mode` (chặng 1 mục 7): 'live' là màn Đang tập; 'edit' là bộ sửa một buổi đã lưu (EditSessionPage dựng trên chính khung này):
 * vùng tên "Sửa buổi", nút ⋯ là tùy chọn của cả buổi, và `dirty` (đã sửa mà chưa Lưu) thì mọi đường thoát (✕, vuốt mép, Quay
 * lại) hỏi "Bỏ thay đổi?" trước (D-115).
 *
 * Thông báo ("Đã bớt hiệp 4 · Hoàn tác") nổi ngay trên chân màn, không che viên nghỉ hay nút Đêm: khung đặt `--toast-bottom`
 * (đọc ở ToastView, src/app/Overlays.tsx) bằng chiều cao chân màn + 8 px suốt lúc mở. Bảng trượt bật `toastAbove` đặt biến này
 * khi mở và gỡ khi đóng; gỡ xong thì khung đặt lại số của mình.
 */
import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBackClose } from '../../../app/backStack';
import { useDragDismiss } from '../../../ui/gestures';
import { Icon } from '../../../ui/Icon';
import { LAYER, useLayer } from '../../../ui/inert';
import { useAskClose } from '../../../ui/Sheet';

export type SegmentState = 'xong' | 'hiện tại' | 'chưa' | 'bỏ';

/** Màn Đang tập ('live') hay bộ sửa buổi đã lưu ('edit'): SessionFrame, ExercisePane và SetTable cùng nhận. */
export type SessionMode = 'live' | 'edit';

/**
 * Đoạn tiến độ cũng là nút nên cần tương phản 3:1 với nền (WCAG 1.4.11, v0.17.2). Rãnh gần trùng nền nên đoạn "chưa" giữ nền Rãnh
 * và có viền trong 1px màu chữ phụ 70% (vẽ trên Rãnh ra #7f7e8a: 4,0:1 với trắng, 3,3:1 với Nền đất từ D-132); "bỏ" là Đêm 50%
 * (trên Nền đất ra #82818a, 3,2:1).
 */
const SEG: Record<SegmentState, string> = {
  xong: 'bg-muc',
  'hiện tại': 'bg-thu',
  chưa: 'bg-ranh ring-1 ring-chu-phu/70 ring-inset',
  bỏ: 'bg-muc/50',
};

/**
 * Đặt `--toast-bottom` trên <html> bằng chiều cao của `el` + 8 px (đo lại khi chân màn cao thấp: viên nghỉ hiện, ẩn) suốt lúc
 * khung mở. Bảng có `toastAbove` gỡ biến khi đóng (src/ui/Sheet.tsx): thấy biến mất thì đặt lại. Đóng khung thì gỡ.
 */
function useToastAboveFooter(footer: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = footer.current;
    if (!el) return;
    const root = document.documentElement;
    let value = '';
    const apply = () => {
      value = `${Math.round(el.offsetHeight) + 8}px`;
      root.style.setProperty('--toast-bottom', value);
    };
    apply();
    const size = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(apply);
    size?.observe(el);
    const gone = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => root.style.getPropertyValue('--toast-bottom') === '' && apply());
    gone?.observe(root, { attributes: true, attributeFilter: ['style'] });
    return () => {
      size?.disconnect();
      gone?.disconnect();
      if (root.style.getPropertyValue('--toast-bottom') === value) root.style.removeProperty('--toast-bottom');
    };
  }, [footer]);
}

/** Nền đất (--color-nen): nền của cả khung từ D-132. */
const GROUND = '#eceae4';

/**
 * Màu vùng thanh trạng thái suốt lúc khung (hay trang) mở, đóng thì trả màu cũ (D-52: iOS 26 lấy màu này từ nền html/body, các
 * máy khác đọc theme-color). Khung Đang tập và bộ sửa buổi không phải trang trong ui.pages của mọi lối mở, nên vỏ tracker không đặt
 * đúng màu này. `color` null: không đổi gì.
 */
export function useBarColor(color: string | null) {
  useEffect(() => {
    if (color === null) return;
    const meta = document.querySelector('meta[name="theme-color"]');
    const html = document.documentElement.style;
    const body = document.body.style;
    const before = { meta: meta?.getAttribute('content') ?? null, html: html.backgroundColor, body: body.backgroundColor };
    meta?.setAttribute('content', color);
    html.backgroundColor = color;
    body.backgroundColor = color;
    return () => {
      if (before.meta !== null) meta?.setAttribute('content', before.meta);
      html.backgroundColor = before.html;
      body.backgroundColor = before.body;
    };
  }, [color]);
}

export function SessionFrame({
  title,
  subtitle,
  segments,
  onBack,
  onMenu,
  onJump,
  scrollKey,
  footer,
  children,
  mode = 'live',
  dirty = false,
}: {
  title: string;
  /** Dòng phụ dưới tên (13 px, chữ phụ): "9/18 hiệp · 21 phút" khi tập, "thứ Ba 8/12" khi sửa buổi. */
  subtitle?: ReactNode;
  segments: { state: SegmentState; label: string }[];
  onBack: () => void;
  onMenu: () => void;
  onJump: (pos: number) => void;
  /** Đổi bài thì vùng cuộn dựng lại từ đầu trang. */
  scrollKey: string;
  footer: ReactNode;
  children: ReactNode;
  mode?: SessionMode;
  /** Chỉ cho 'edit': đã sửa mà chưa lưu, thoát thì hỏi "Bỏ thay đổi?". */
  dirty?: boolean;
}) {
  const edit = mode === 'edit';
  const [leave, ask] = useAskClose(edit && dirty, onBack);
  const drag = useDragDismiss('x', leave, () => window.innerWidth, true, edit && dirty);
  useBackClose(leave);
  const root = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLElement>(null);
  useLayer(root, LAYER.page, true);
  useToastAboveFooter(foot);
  useBarColor(GROUND);
  return (
    <>
      {createPortal(
        <div
          ref={root}
          tabIndex={-1}
          className="anim-page-in fixed inset-0 z-30 flex flex-col bg-nen outline-none"
          role="region"
          aria-label={edit ? 'Sửa buổi' : 'Đang tập'}
          data-mode={mode}
          style={drag.style}
        >
          <header className="pt-safe shrink-0 bg-nen px-4">
            <div className="mx-auto max-w-lg">
              <div className="flex h-11 items-center justify-between gap-2">
                <button type="button" onClick={leave} aria-label="Quay lại" className="knob press no-select flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muc">
                  <Icon name="close" size={22} />
                </button>
                {/* Hai dòng trong một tiêu đề: VoiceOver đọc một lần "Bài 3/6, 9/18 hiệp · 21 phút"; dòng phút không phải vùng tự đọc. */}
                <h1 className="m-0 flex min-w-0 flex-col items-center text-center">
                  <span className="max-w-full truncate text-[15px] leading-5 font-semibold tabular" data-testid="session-title">
                    {title}
                  </span>
                  {subtitle ? (
                    <span className="max-w-full truncate text-[13px] leading-[18px] font-normal text-chu-phu tabular" data-testid="session-subtitle">
                      {subtitle}
                    </span>
                  ) : null}
                </h1>
                <button
                  type="button"
                  onClick={onMenu}
                  aria-label={edit ? 'Tùy chọn buổi này' : 'Tùy chọn bài này'}
                  aria-haspopup="dialog"
                  className="knob press no-select flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muc"
                  data-testid="session-menu"
                >
                  <Icon name="more" size={22} stroke={2.6} />
                </button>
              </div>
              {/* Mỗi đoạn là nút cao 44 nằm ngay dưới hàng ✕ ⋯: hai hàng chỉ chạm mép, không chồng. */}
              <ol className="m-0 flex list-none gap-1.5 p-0" aria-label="Các bài trong buổi">
                {segments.map((s, i) => (
                  <li key={i} className="min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onJump(i)}
                      aria-label={`${s.label}${s.state === 'xong' ? ', đã xong' : s.state === 'bỏ' ? ', đã bỏ' : ''}`}
                      aria-current={s.state === 'hiện tại' ? 'step' : undefined}
                      className="press no-select flex h-11 w-full items-center"
                      data-testid="session-seg"
                      data-state={s.state}
                    >
                      <span className={`block h-1 w-full rounded-full ${SEG[s.state]}`} />
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          </header>
          <main key={scrollKey} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-1" data-testid="session-scroll">
            <div className="mx-auto max-w-lg pb-4">{children}</div>
          </main>
          <footer ref={foot} className="pb-home shrink-0 bg-nen px-4 pt-2">
            <div className="mx-auto max-w-lg pb-2">{footer}</div>
          </footer>
          {/* Vùng mép trái: vuốt sang phải để quay lại, như iOS. */}
          <div className="absolute inset-y-0 left-0 z-10 w-5 touch-none" {...drag.handlers} data-testid="page-edge" aria-hidden="true" />
        </div>,
        document.body,
      )}
      {ask}
    </>
  );
}
