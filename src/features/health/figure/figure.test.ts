/**
 * Luật màu của tượng cơ thể (D-130): trong Sức khỏe, mệt là đậm hơn trên một dải Cực quang; không đỏ, không vàng, không cam ở tượng,
 * bộ đọc số, bảng "cách tính" và dòng hồi phục của Hôm nay. Và: bộ vẽ cùng lưới không nằm trong gói nào được nhập tĩnh.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = __dirname;
const FILES = [...readdirSync(DIR).filter((n) => /\.tsx?$/.test(n) && !n.endsWith('.test.ts')).map((n) => join(DIR, n)), join(DIR, '..', 'useRecovery.ts')];
const WARM = /\b(?:bg|text|border|fill|stroke|from|to|via|shadow)-(?:vang|vang-dam|nhiet-\d|vuot|cham-bao|lich-trong|lich-vuot|hoang-hon[a-z-]*|warn[a-z-]*|bad[a-z-]*|red-\d+|orange-\d+|yellow-\d+|amber-\d+)\b/;
const HEX = /#([0-9a-f]{6})\b/gi;

/** Sắc độ (0–360) của một màu hex; màu gần xám (độ bão hòa thấp) trả null. */
function hue(hex: string): number | null {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max - min < 0.08) return null;
  const d = max - min;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

describe('tượng cơ thể: màu', () => {
  it('không dùng lớp màu đỏ, vàng, cam của app', () => {
    const bad: string[] = [];
    for (const f of FILES) readFileSync(f, 'utf8').split('\n').forEach((l, i) => WARM.test(l) && bad.push(`${f}:${i + 1}`));
    expect(bad).toEqual([]);
  });

  it('mọi mã màu hex trong mã của tượng là xanh lá – xanh ngọc, hoặc trung tính', () => {
    const bad: string[] = [];
    for (const f of FILES) {
      for (const m of readFileSync(f, 'utf8').matchAll(HEX)) {
        const h = hue(m[1]);
        if (h !== null && (h < 90 || h > 200)) bad.push(`${f}: #${m[1]} (${Math.round(h)}°)`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('bộ vẽ chỉ nạp động; lưới là file tĩnh, không nhập vào mã', () => {
    const src = readFileSync(join(DIR, 'BodyFigure.tsx'), 'utf8');
    expect(src).not.toMatch(/^import [^t].*from '\.\/renderer'/m);
    expect(src).toMatch(/import\('\.\/renderer'\)/);
    for (const f of FILES) expect(readFileSync(f, 'utf8'), f).not.toMatch(/tuong\.json['"]\s*(with|assert)|from ['"][^'"]*tuong\.json/);
  });
});
