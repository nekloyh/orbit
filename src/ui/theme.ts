/**
 * D-52, D-53: màu dải trên cùng và vùng thanh trạng thái iOS. Trùng --color-vang (kem) và --color-nen trong index.css.
 * Đổi màu ở đây thì đổi cả theme-color trong index.html và theme_color trong vite.config.ts, nếu không iOS hiện một sọc khác màu dưới thanh trạng thái.
 */
export const SURFACE_TOP = '#fff0bf';
/** D-133: Nền đất, nền của trang chồng (src/ui/Page.tsx) và màn Đang tập: thanh trạng thái cùng màu suốt lúc trang mở. */
export const GROUND = '#eceae4';
