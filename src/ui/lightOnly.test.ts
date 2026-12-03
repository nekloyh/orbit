/**
 * Cổng tĩnh D-65: thiết kế chỉ có giao diện sáng (D-52). Không chỗ nào trong mã đổi theo chế độ tối của hệ thống,
 * nên test giao diện chỉ cần đi qua mọi màn một lần ở chế độ sáng; lượt tối chỉ mở ba màn đại diện.
 * Muốn thêm giao diện tối thì phải bỏ cổng này và cho lượt tối đi lại đủ mọi màn.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(__dirname, '..');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.(tsx?|css)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe('D-65 chỉ giao diện sáng', () => {
  const files = sources(SRC);

  it('quét đủ mã nguồn', () => {
    expect(files.length).toBeGreaterThan(80);
  });

  it('không có media query, biến thể dark: hay matchMedia theo chế độ tối', () => {
    const hits = files.filter((f) => {
      const src = readFileSync(f, 'utf8');
      return /prefers-color-scheme/.test(src) || /(^|[\s"'`])dark:[a-z\[!-]/m.test(src) || /@custom-variant\s+dark/.test(src);
    });
    expect(hits.map((f) => relative(SRC, f))).toEqual([]);
  });

  it('trang và CSS khai báo color-scheme sáng để điều khiển của trình duyệt cũng sáng', () => {
    expect(readFileSync(join(SRC, '..', 'index.html'), 'utf8')).toMatch(/<meta name="color-scheme" content="light"\s*\/?>/);
    expect(readFileSync(join(SRC, 'index.css'), 'utf8')).toMatch(/color-scheme:\s*light;/);
  });
});
