/**
 * D-52, D-53: màu dải trên cùng và vùng thanh trạng thái iOS. Trùng --color-vang (kem) và --color-giay trong index.css.
 * Đổi màu ở đây thì đổi cả theme-color trong index.html và theme_color trong vite.config.ts, nếu không iOS hiện một sọc khác màu dưới thanh trạng thái.
 */
export const SURFACE_TOP = '#fff0bf';
export const PAPER = '#ffffff';
/** D-120: màu thanh trạng thái khi tracker Sức khỏe đang ở một tab; trùng --color-cuc-quang-nen và mép trên của hero-suc-khoe. */
export const HEALTH_TOP = '#e3f4ec';
