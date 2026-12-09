/**
 * Màu Cực quang của tracker Sức khỏe (D-120; tracker này không dùng Trăng, Nắng). Nằm ở đây, trong gói tải sau, chứ không ở
 * src/ui: gói chính chỉ biết màu Trăng mặc định (trần 160 kB gzip).
 */
import type { TabTone } from '../../ui/TabFrame';

/** Màu thanh trạng thái khi đang ở một tab; trùng --color-cuc-quang-nen và mép trên của hero-suc-khoe (src/index.css). */
export const HEALTH_TOP = '#e3f4ec';

/** Khối đầu mỗi tab: <TabScroll tone={HEALTH_TONE}>. */
export const HEALTH_TONE: TabTone = { scroll: 'band-top-cuc-quang nen-cuc-quang-tren', band: 'hero-suc-khoe' };

/** Ô nút + của thanh tab. */
export const HEALTH_FAB = 'bg-cuc-quang shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_4px_8px_-4px_rgba(15,117,83,0.6)]';
