/**
 * Cổng thiết kế D-61: app chỉ dùng một thang chữ nhỏ, để mắt biết ngay đâu là chính, đâu là phụ.
 * - Be Vietnam Pro: 15 (chữ), 13 (phụ, chip, nút nhỏ); 16 chỉ cho ô nhập (dưới 16 Safari iOS tự phóng to);
 *   11 chỉ cho lịch, trục biểu đồ, thanh điều hướng. 18 chỉ cho emoji trong vòng hình đầu dòng (ui/List.tsx).
 * - Big Shoulders qua lớp có sẵn: so-lon 64 (D-69), ten-man 28, ten-muc 20 (định nghĩa trong index.css).
 * - Hai độ đậm cho Be Vietnam Pro: 400 và 600 (font-semibold). Không font-medium, không font-bold.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..');
const GLYPH_OK = ['ui/List.tsx'];
const SMALL_OK = ['ui/HeatCalendar.tsx', 'features/overview/DayStrip.tsx', 'features/stats/StatsScreen.tsx', 'features/habits/HabitCalendar.tsx'];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.tsx') ? [p] : [];
  });
}

const sources = files(ROOT).map((p) => ({ file: p.slice(ROOT.length + 1), lines: readFileSync(p, 'utf8').split('\n') }));

describe('D-61 thang chữ', () => {
  it('chỉ dùng cỡ 13, 15; 16 cho ô nhập; 11 cho lịch và biểu đồ', () => {
    const bad: string[] = [];
    for (const { file, lines } of sources) {
      lines.forEach((line, i) => {
        for (const m of line.matchAll(/text-\[(\d+)px\]/g)) {
          const n = Number(m[1]);
          const ok = n === 13 || n === 15 || (n === 16 && /outline-none/.test(line)) || (n === 11 && SMALL_OK.includes(file)) || (n === 18 && GLYPH_OK.includes(file));
          if (!ok) bad.push(`${file}:${i + 1} text-[${n}px]`);
        }
      });
    }
    expect(bad).toEqual([]);
  });

  it('Be Vietnam Pro chỉ có 400 và 600', () => {
    const bad: string[] = [];
    for (const { file, lines } of sources) {
      lines.forEach((line, i) => {
        if (/\bfont-(medium|bold|black)\b/.test(line) && !/\bfont-so\b/.test(line)) bad.push(`${file}:${i + 1}`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('Big Shoulders 20 (ten-muc) chỉ cho số phụ, tên bảng trượt và phím số; không đặt độ đậm khác 400/600 bằng style', () => {
    const bad: string[] = [];
    for (const { file, lines } of sources) {
      lines.forEach((line, i) => {
        if (/\bten-muc\b/.test(line) && !/\btabular\b/.test(line) && !['ui/Sheet.tsx', 'ui/Keypad.tsx'].includes(file)) bad.push(`${file}:${i + 1} ten-muc`);
        if (/fontWeight:\s*(500|700|800|900)/.test(line) || /weight=\{(500|700)\}/.test(line)) bad.push(`${file}:${i + 1} weight`);
      });
    }
    expect(bad).toEqual([]);
  });

  it('cỡ chữ Tailwind có sẵn (text-sm, text-lg…) không được dùng thay thang chữ', () => {
    const bad: string[] = [];
    for (const { file, lines } of sources) {
      lines.forEach((line, i) => {
        if (/\btext-(xs|sm|base|lg|xl|[2-9]xl)\b/.test(line)) bad.push(`${file}:${i + 1}`);
      });
    }
    expect(bad).toEqual([]);
  });
});

/**
 * Cổng D-62: không viền đen. Nút phụ, chip, nhãn, thanh tiến độ dùng nền nhạt; đường kẻ là Kẻ nhạt.
 * Viền Đêm chỉ còn ở: ô đang nhập (focus:; ô chọn ngày, danh mục bọc ô nhập trong suốt thì focus-within:, D-133), chip đang chọn
 * (nền Đêm), ô gõ tên đang mở. Ô tick thói quen là rãnh lõm (D-131).
 */
describe('D-62 không viền đen', () => {
  const ALLOWED = [/focus(-within)?:border-muc/, /border-muc bg-muc/, /'border-muc bg-muc/, /rounded-full border border-muc bg-giay px-3 text-\[16px\]/];
  it('không dùng viền dày 1.5px', () => {
    const bad: string[] = [];
    for (const { file, lines } of sources) lines.forEach((line, i) => /border-\[1\.5px\]|border-r-\[1\.5px\]/.test(line) && bad.push(`${file}:${i + 1}`));
    expect(bad).toEqual([]);
  });
  it('viền Đêm chỉ ở chỗ được phép', () => {
    const bad: string[] = [];
    for (const { file, lines } of sources) {
      lines.forEach((line, i) => {
        const rest = ALLOWED.reduce((l, re) => l.replace(new RegExp(re.source, 'g'), ''), line);
        if (/\bborder(-[btlrxy])?-muc\b/.test(rest)) bad.push(`${file}:${i + 1}`);
      });
    }
    expect(bad).toEqual([]);
  });
});
