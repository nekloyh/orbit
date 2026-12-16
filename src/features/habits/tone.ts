/**
 * Màu trời Hoàng hôn nhạt của tracker Thói quen (D-129; tracker này thôi dùng Trăng, Nắng như Sức khỏe ở D-120). Nằm ở đây, trong
 * gói tải sau, chứ không ở src/ui: gói chính chỉ biết màu Trăng mặc định (trần 160 kB gzip).
 */
import type { TabTone } from '../../ui/TabFrame';

/** Màu thanh trạng thái khi đang ở một tab; trùng --color-hoang-hon-nen và mép trên của hero-thoi-quen (src/index.css). */
export const HABIT_TOP = '#fdebdc';

/** Khối đầu mỗi tab: <TabScroll tone={HABIT_TONE}>. */
export const HABIT_TONE: TabTone = { scroll: 'band-top-hoang-hon nen-hoang-hon-tren', band: 'hero-thoi-quen' };

/** Ô nút + của thanh tab: nhiet-3, bóng ngả cam. */
export const HABIT_FAB = 'bg-nhiet-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_4px_8px_-4px_rgba(178,92,0,0.55)]';
