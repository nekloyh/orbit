/**
 * Cổng khung D-63 (v0.7 chặng Khung): mọi tab mở đầu bằng dải Trăng và một tờ giấy, kết thúc bằng khoảng đệm cho thanh tab nổi;
 * thanh tab chỉ có icon; thông báo nổi trên thanh tab (không tính theo vùng Home cũ).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const read = (f: string) => readFileSync(join(ROOT, f), 'utf8');

const TAB_SCREENS = [
  'features/overview/OverviewScreen.tsx',
  'features/transactions/TransactionsScreen.tsx',
  'features/stats/StatsScreen.tsx',
  'features/budget/BudgetScreen.tsx',
  'features/habits/TodayScreen.tsx',
  'features/habits/HabitCalendarScreen.tsx',
  'features/habits/HabitStatsScreen.tsx',
  'features/habits/HabitListScreen.tsx',
];

describe('D-63 khung tab', () => {
  it.each(TAB_SCREENS)('%s: dải Trăng, tờ giấy, khoảng đệm cho thanh tab', (f) => {
    const src = read(f);
    const framed = src.includes('<TabScroll') || (src.includes('band-top-vang') && src.includes('<Paper') && src.includes('<NavSpacer'));
    expect(framed).toBe(true);
    // Dải trắng cũ (band-top) và đệm Home cũ không còn ở tab nào.
    expect(src).not.toMatch(/\bband-top\b(?!-)/);
    expect(src).not.toMatch(/\bpt-safe\b/);
  });

  it('tờ giấy của khung tab kết thúc bằng khoảng đệm', () => {
    const src = read('ui/TabFrame.tsx');
    expect(src).toMatch(/<NavSpacer \/>\s*<\/Paper>/);
  });

  it('thanh tab chỉ có icon: không vẽ tên tab thành chữ, tên chỉ nằm ở aria-label và ô giữ ngón tay', () => {
    const src = read('ui/BottomNav.tsx');
    expect(src).not.toMatch(/>\{t\.label\}</);
    expect(src).toMatch(/aria-label=\{t\.dot \? `\$\{t\.label\}, \$\{t\.dot\}` : t\.label\}/);
    expect(src).toContain('HOLD_MS = 500');
  });

  it('thông báo nổi cách thanh tab 10 pt: đáy = --nav-bottom + 56 + 10 (trừ khi bảng bật toastAbove đặt --toast-bottom)', () => {
    const src = read('app/Overlays.tsx');
    expect(src).toContain("bottom: 'var(--toast-bottom, calc(var(--nav-bottom) + 66px))'");
    expect(src).not.toContain('insight-card');
    const css = read('index.css');
    expect(css).toMatch(/--nav-bottom: max\(22px, calc\(var\(--safe-bottom\) - 12px\)\);/);
    expect(css).toMatch(/@utility h-nav \{\s*height: calc\(var\(--nav-bottom\) \+ 80px\);/);
  });
});
