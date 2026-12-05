// Cổng kích thước gói (SPEC-v0.14 mục 2, phép đo 3): JavaScript tải lúc khởi đầu không vượt 160 KB gzip.
// "Khởi đầu" = các script module trong dist/index.html, các file index.html modulepreload, và mọi chunk chúng nhập tĩnh
// (đệ quy). Chunk nạp bằng import() động không tính. Chạy ở cuối `pnpm build`; vượt ngưỡng thì thoát mã 1.
// Nén bằng zlib mức mặc định (6, như máy chủ tĩnh thường dùng). Bảng của Vite in số lớn hơn khoảng 1,4 kB cho cùng file
// (bộ nén của rolldown khác zlib); ngưỡng xét theo số của script này.
import { readFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const LIMIT_KB = 160;
const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const base = '/orbit/';

/** Đường dẫn trong index.html (`/orbit/assets/x.js`) → đường dẫn trong dist (`assets/x.js`). */
const local = (href) => (href.startsWith(base) ? href.slice(base.length) : href.replace(/^\//, ''));

const roots = [
  ...[...html.matchAll(/<script[^>]*type="module"[^>]*src="([^"]+)"/g)].map((m) => local(m[1])),
  ...[...html.matchAll(/<link[^>]*rel="modulepreload"[^>]*href="([^"]+)"/g)].map((m) => local(m[1])),
];
if (roots.length === 0) {
  console.error('bundle-size: không thấy script module nào trong dist/index.html');
  process.exit(1);
}

// Lệnh import tĩnh trong chunk đã rút gọn: `import{a as b}from"./x.js"`, `import"./x.js"`. `import(` (động) không khớp.
const STATIC_IMPORT = /(?:^|[;\n}])\s*import\s*(?:[\w$*{][^"'();]*?\s*from\s*)?["'](\.{1,2}\/[^"']+\.js)["']/g;

const seen = new Set();
const queue = [...roots];
while (queue.length > 0) {
  const file = queue.shift();
  if (seen.has(file)) continue;
  seen.add(file);
  const code = readFileSync(join(dist, file), 'utf8');
  for (const m of code.matchAll(STATIC_IMPORT)) queue.push(posix.join(posix.dirname(file), m[1]));
}

let total = 0;
const rows = [...seen].map((file) => {
  const gz = gzipSync(readFileSync(join(dist, file))).length;
  total += gz;
  return [file, gz];
});
for (const [file, gz] of rows) console.log(`  ${file}  ${(gz / 1000).toFixed(2)} kB gzip`);
const kb = total / 1000;
console.log(`bundle-size: JavaScript khởi đầu ${kb.toFixed(2)} kB gzip (ngưỡng ${LIMIT_KB} kB, ${rows.length} file)`);
if (kb > LIMIT_KB) {
  console.error(`bundle-size: VƯỢT NGƯỠNG ${LIMIT_KB} kB gzip`);
  process.exit(1);
}
