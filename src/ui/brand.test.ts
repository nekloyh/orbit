/**
 * Cổng tĩnh D-67: icon app, màn chờ và favicon theo bản final v0.7 (nền Đêm, vòng Trăng, chấm Nắng; màn chờ nền Trăng).
 * Đọc kích thước PNG từ phần đầu file, không cần thư viện ảnh.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const pngSize = (f: string) => {
  const b = readFileSync(join(ROOT, 'public', 'icons', f));
  expect(b.subarray(1, 4).toString()).toBe('PNG');
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

describe('D-67 icon và màn chờ', () => {
  it.each([
    ['icon-192.png', 192, 192],
    ['icon-512.png', 512, 512],
    ['icon-maskable-512.png', 512, 512],
    ['apple-touch-icon.png', 180, 180],
    ['splash-1125x2436.png', 1125, 2436],
    ['splash-1290x2796.png', 1290, 2796],
  ])('%s đúng kích thước', (f, w, h) => {
    expect(pngSize(f)).toEqual([w, h]);
  });

  it('trang khai báo màn chờ cho iPhone 12 mini, iPhone 15 Plus dọc và icon cho màn hình chính', () => {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    expect(html).toMatch(/rel="apple-touch-startup-image"[^>]*device-width: 375px\)[^>]*device-height: 812px\)[^>]*pixel-ratio: 3\)[^>]*portrait[^>]*splash-1125x2436\.png/);
    expect(html).toMatch(/rel="apple-touch-startup-image"[^>]*device-width: 430px\)[^>]*device-height: 932px\)[^>]*pixel-ratio: 3\)[^>]*portrait[^>]*splash-1290x2796\.png/);
    expect(html).toContain('rel="apple-touch-icon"');
  });

  it('favicon cùng hình icon: nền Đêm, vòng Trăng, chấm Nắng', () => {
    const svg = readFileSync(join(ROOT, 'public', 'favicon.svg'), 'utf8');
    for (const c of ['#17172b', '#fff0bf', '#f2c94c']) expect(svg).toContain(c);
  });

  it('manifest: nền màn chờ Trăng, trùng màu thanh trạng thái', () => {
    const cfg = readFileSync(join(ROOT, 'vite.config.ts'), 'utf8');
    expect(cfg).toMatch(/background_color: '#fff0bf'/);
    expect(cfg).toMatch(/theme_color: '#fff0bf'/);
  });
});
