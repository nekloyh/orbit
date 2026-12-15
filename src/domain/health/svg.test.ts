import { describe, expect, it } from 'vitest';
import { sanitizeSvg, svgDataUrl } from './svg';
import { LIMITS } from './types';

const HEAD = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140">';

/** Hình đúng kiểu nhà: nền, người que, khung máy, mũi tên. */
const HOUSE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140"><path d="M4 131H236" stroke="#DFDCD4" stroke-width="3"/>' +
  '<g fill="none" stroke="#17172B" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M22 74L38 110L62 82L88 100"/></g>' +
  '<circle cx="18" cy="60" r="9" fill="#17172B"/></svg>';

const TWO_POSES =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140">' +
  '<rect x="10" y="20" width="12" height="100" rx="3" fill="#DFDCD4"/>' +
  '<line x1="22" y1="30" x2="100" y2="30" stroke="#17172B" stroke-width="4"/>' +
  '<ellipse cx="60" cy="40" rx="8" ry="10" fill="#17172B"/>' +
  '<polyline points="40,60 60,90 80,60" fill="none" stroke="#17172B" stroke-width="6" stroke-dasharray="4 2"/>' +
  '<polygon points="200,60 220,70 200,80" fill="#FF6A3D" fill-rule="evenodd" opacity="0.8"/>' +
  '<path d="M120 70h40m-6-6l6 6-6 6" stroke="currentColor" stroke-width="3" stroke-opacity=".6" fill="none"/>' +
  '</svg>';

function ok(input: string): string {
  const r = sanitizeSvg(input);
  if (!r.ok) throw new Error(`bị từ chối: ${r.reason}`);
  return r.svg;
}

function rejected(input: string): string {
  const r = sanitizeSvg(input);
  expect(r.ok, `phải bị từ chối: ${input.slice(0, 120)}`).toBe(false);
  return r.ok ? '' : r.reason;
}

describe('sanitizeSvg: hình hợp lệ', () => {
  it('giữ nguyên hình kiểu nhà đã ở dạng chuẩn', () => {
    expect(ok(HOUSE)).toBe(HOUSE);
  });

  it('nhận đủ các hình khối và viết lại theo thứ tự thuộc tính cố định', () => {
    const out = ok(TWO_POSES);
    expect(out.startsWith(HEAD)).toBe(true);
    expect(out).toContain('<polyline points="40,60 60,90 80,60" fill="none" stroke="#17172B" stroke-width="6" stroke-dasharray="4 2"/>');
    expect(out).toContain('<polygon points="200,60 220,70 200,80" fill="#FF6A3D" fill-rule="evenodd" opacity="0.8"/>');
    expect(ok(out)).toBe(out);
  });

  it('nhận dấu nháy đơn và viết lại bằng nháy kép', () => {
    expect(ok(HOUSE.replaceAll('"', "'"))).toBe(HOUSE);
  });

  it('bỏ khai báo xml, chú thích, BOM, width/height và thuộc tính hay gặp của LLM', () => {
    const input =
      '﻿  <?xml version="1.0" encoding="UTF-8"?>\n<!-- Kéo xô máy: hai tư thế -->\n' +
      '<svg width="240" height="140" viewBox="0 0 240 140" xmlns="http://www.w3.org/2000/svg" version="1.1" role="img" aria-label="Kéo xô" id="hinh" class="bai">\n' +
      '  <!-- nền -->\n  <path d="M4 131H236" stroke="#DFDCD4" stroke-width="3" />\n' +
      '  <g fill="none" stroke="#17172B" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">\n' +
      '    <path d="M22 74L38 110L62 82L88 100"></path>\n  </g>\n' +
      '  <circle cx="18" cy="60" r="9" fill="#17172B"/>\n</svg>\n';
    expect(ok(input)).toBe(HOUSE);
  });

  it('nhận transform với translate, scale, rotate, matrix', () => {
    const input =
      `${HEAD}<g transform="translate(120 0) scale(-1, 1)"><path d="M0 0L10 10" stroke="black"/></g>` +
      '<rect x="0" y="0" width="10" height="10" transform="rotate(45 5 5) matrix(1 0 0 1 2 2)"/></svg>';
    const out = ok(input);
    expect(out).toContain('transform="translate(120 0) scale(-1, 1)"');
    expect(out).toContain('transform="rotate(45 5 5) matrix(1 0 0 1 2 2)"');
    expect(ok(out)).toBe(out);
  });

  it('thêm xmlns khi thiếu, gộp khoảng trắng trong giá trị, chuẩn hóa tên màu', () => {
    const out = ok('<svg viewBox=" 0 0\n24  24 "><path d="M1 1\n  L5 5" stroke="Black" fill="CurrentColor"/></svg>');
    expect(out).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M1 1 L5 5" fill="currentColor" stroke="black"/></svg>');
  });

  it('nhận số có mũ, số dính nhau trong d và cờ cung viết gọn', () => {
    ok(`${HEAD}<path d="M1e1 2.5.5-3a10 10 0 0110 10z"/></svg>`);
  });

  it('nhận svg tự đóng (hình rỗng)', () => {
    expect(ok('<svg viewBox="0 0 10 10"/>')).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>');
  });

  it('none viết hoa cũng là none, như tên màu', () => {
    expect(ok(`${HEAD}<path d="M0 0" fill="NONE"/></svg>`)).toBe(`${HEAD}<path d="M0 0" fill="none"/></svg>`);
  });

  it('dấu phẩy đơn giữa các số vẫn nhận, kể cả có khoảng trắng hai bên', () => {
    const input = `<svg viewBox="0 , 0,240 ,140"><path d="M1 , 2L3,4"/><g transform="translate(1 ,2) , scale(2)"/></svg>`;
    expect(ok(input)).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 , 0,240 ,140"><path d="M1 , 2L3,4"/><g transform="translate(1 ,2) , scale(2)"/></svg>',
    );
  });

  it('svgDataUrl mã hóa đầu ra để đặt vào img', () => {
    const url = svgDataUrl(ok(HOUSE));
    expect(url.startsWith('data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns%3D%22http')).toBe(true);
    expect(url).not.toMatch(/[<>"#]/);
  });
});

describe('sanitizeSvg: bộ thù địch', () => {
  const deep = (n: number) => `${HEAD}${'<g>'.repeat(n)}${'</g>'.repeat(n)}</svg>`;
  const cases: [string, string][] = [
    ['thẻ script', `${HEAD}<script>alert(1)</script></svg>`],
    ['script tự đóng', `${HEAD}<script href="x.js"/></svg>`],
    ['onload trên svg', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="alert(1)"/>'],
    ['onclick trên hình', `${HEAD}<circle cx="1" cy="1" r="1" onclick="alert(1)"/></svg>`],
    ['onmouseover viết hoa', `${HEAD}<rect width="1" height="1" ONMOUSEOVER="alert(1)"/></svg>`],
    ['thẻ a với javascript:', `${HEAD}<a href="javascript:alert(1)"><circle r="5"/></a></svg>`],
    ['javascript: trong giá trị', `${HEAD}<path d="javascript:alert(1)"/></svg>`],
    ['use href', `${HEAD}<use href="#x"/></svg>`],
    ['image href http', `${HEAD}<image href="http://evil.example/x.png" width="10" height="10"/></svg>`],
    ['foreignObject có HTML', `${HEAD}<foreignObject width="10" height="10"><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject></svg>`],
    ['thẻ style', `${HEAD}<style>circle{fill:url(http://evil.example)}</style></svg>`],
    ['thuộc tính style', `${HEAD}<circle r="5" style="fill:red"/></svg>`],
    ['fill url(#x)', `${HEAD}<circle r="5" fill="url(#x)"/></svg>`],
    ['fill url(http)', `${HEAD}<circle r="5" fill="url(http://evil.example/a.svg#x)"/></svg>`],
    ['stroke var()', `${HEAD}<circle r="5" stroke="var(--x)"/></svg>`],
    ['fill rgb() phần trăm', `${HEAD}<circle r="5" fill="rgb(10%,20%,30%)"/></svg>`],
    ['fill rgb() quá 255', `${HEAD}<circle r="5" fill="rgb(1,2,256)"/></svg>`],
    ['fill rgb() có url(', `${HEAD}<circle r="5" fill="rgb(1,2,url(x))"/></svg>`],
    ['fill rgba()', `${HEAD}<circle r="5" fill="rgba(1,2,3,0.5)"/></svg>`],
    ['animate attributeName=href', `${HEAD}<animate attributeName="href" to="javascript:alert(1)"/></svg>`],
    ['set attributeName=href', `${HEAD}<set attributeName="href" to="javascript:alert(1)"/></svg>`],
    ['DOCTYPE billion laughs', '<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;">]><svg viewBox="0 0 1 1">&lol2;</svg>'],
    ['DOCTYPE không thực thể', '<!DOCTYPE svg><svg viewBox="0 0 1 1"/>'],
    ['ENTITY trong thân', `${HEAD}<!ENTITY x "y"></svg>`],
    ['XInclude', `${HEAD}<xi:include xmlns:xi="http://www.w3.org/2001/XInclude" href="file:///etc/passwd"/></svg>`],
    ['CDATA có script', `${HEAD}<![CDATA[<script>alert(1)</script>]]></svg>`],
    ['tên thẻ mã hóa thực thể', `${HEAD}&lt;script&gt;alert(1)&lt;/script&gt;</svg>`],
    ['thực thể số', `${HEAD}<path d="M0 0&#x4C;1 1"/></svg>`],
    ['SCRIPT viết hoa', `${HEAD}<SCRIPT>alert(1)</SCRIPT></svg>`],
    ['Svg viết hoa ở gốc', '<Svg viewBox="0 0 1 1"/>'],
    ['viewbox viết thường', '<svg viewbox="0 0 1 1"/>'],
    ['xlink:href', `${HEAD}<path d="M0 0" xlink:href="javascript:alert(1)"/></svg>`],
    ['svg:script', `${HEAD}<svg:script>alert(1)</svg:script></svg>`],
    ['xmlns:xlink', '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 1 1"/>'],
    ['xmlns lạ', '<svg xmlns="http://www.w3.org/1999/xhtml" viewBox="0 0 1 1"/>'],
    ['data-*', `${HEAD}<path d="M0 0" data-x="1"/></svg>`],
    ['ký tự null', `${HEAD}<scr\u0000ipt/></svg>`],
    ['null trong giá trị', `${HEAD}<path d="M0 0\u0000"/></svg>`],
    ['ký tự điều khiển', `${HEAD}<path d="M0 0\u0001"/></svg>`],
    ['thẻ không đóng', `${HEAD}<g><path d="M0 0"/></svg>`],
    ['svg không đóng', `${HEAD}<path d="M0 0"/>`],
    ['thẻ đóng không khớp', `${HEAD}<g></path></svg>`],
    ['thuộc tính không nháy', `${HEAD}<circle r=5/></svg>`],
    ['thuộc tính không giá trị', `${HEAD}<circle r/></svg>`],
    ['thuộc tính dính nhau', `${HEAD}<circle cx="1"cy="1"/></svg>`],
    ['thuộc tính lặp', `${HEAD}<circle r="1" r="2"/></svg>`],
    ['thuộc tính bỏ lặng lẽ cũng không được lặp', `${HEAD}<circle id="a" id="b"/></svg>`],
    ['svg lồng', `${HEAD}<svg viewBox="0 0 1 1"/></svg>`],
    ['lồng 10 000 tầng', deep(10_000)],
    ['lồng 9 tầng', deep(8)],
    ['100 000 thẻ g', `${HEAD}${'<g/>'.repeat(100_000)}</svg>`],
    ['201 thẻ dưới trần byte', `<svg viewBox="0 0 1 1">${'<g/>'.repeat(200)}</svg>`],
    ['vượt trần byte', `${HEAD}<path d="M0 0${' L1 1'.repeat(2000)}"/></svg>`],
    ['vượt trần byte vì chữ nhiều byte', `<!--${'ệ'.repeat(2700)}-->${HEAD}</svg>`],
    ['d có chữ ngoài bộ lệnh', `${HEAD}<path d="M0 0 X10 10"/></svg>`],
    ['d có e lẻ', `${HEAD}<path d="M0 0e"/></svg>`],
    ['d không bắt đầu bằng M', `${HEAD}<path d="L0 0"/></svg>`],
    ['d quá dài', `${HEAD}<path d="M0 0${'L1 1'.repeat(1001)}"/></svg>`],
    ['số tràn 1e999 trong d', `${HEAD}<path d="M1e999 0"/></svg>`],
    ['số tràn trong r', `${HEAD}<circle r="1e999"/></svg>`],
    ['số có đơn vị em', `${HEAD}<circle r="5em"/></svg>`],
    ['số có đơn vị %', `${HEAD}<circle r="5%"/></svg>`],
    ['chỉ có px', `${HEAD}<circle r="px"/></svg>`],
    ['px hai lần', `${HEAD}<circle r="5pxpx"/></svg>`],
    ['px ở viewBox', '<svg viewBox="0 0 10px 10px"/>'],
    ['px ở tọa độ đường', `${HEAD}<path d="M0 0L5px 5px"/></svg>`],
    ['title có thẻ con', `${HEAD}<title><script>alert(1)</script></title></svg>`],
    ['title có chú thích', `${HEAD}<title><!-- x --></title></svg>`],
    ['title có thực thể', `${HEAD}<title>&lt;script&gt;</title></svg>`],
    ['title có CDATA', `${HEAD}<title><![CDATA[x]]></title></svg>`],
    ['title có thuộc tính', `${HEAD}<title onclick="alert(1)">x</title></svg>`],
    ['title không đóng', `${HEAD}<title>x</svg>`],
    ['title lồng svg', `${HEAD}<title><svg viewBox="0 0 1 1"/></title></svg>`],
    ['title ngoài cùng', '<title>x</title>'],
    ['bán kính âm', `${HEAD}<circle r="-5"/></svg>`],
    ['opacity vượt 1', `${HEAD}<circle r="5" opacity="2"/></svg>`],
    ['viewBox NaN', '<svg viewBox="0 0 NaN 10"/>'],
    ['viewBox cỡ âm', '<svg viewBox="0 0 -10 10"/>'],
    ['viewBox cỡ 0', '<svg viewBox="0 0 0 10"/>'],
    ['viewBox quá to', '<svg viewBox="0 0 5000 10"/>'],
    ['viewBox thiếu số', '<svg viewBox="0 0 10"/>'],
    ['thiếu viewBox', '<svg xmlns="http://www.w3.org/2000/svg"/>'],
    ['chữ trong thân', `${HEAD}hello<path d="M0 0"/></svg>`],
    ['thẻ text', `${HEAD}<text x="1" y="1">Hi</text></svg>`],
    ['chú thích giấu thẻ kiểu HTML', `${HEAD}<!--><script>alert(1)</script>--></svg>`],
    ['chú thích --->', `${HEAD}<!--->< script>--></svg>`],
    ['chú thích có --', `${HEAD}<!-- a -- b --></svg>`],
    ['chú thích không đóng', `${HEAD}<!-- </svg>`],
    ['UTF-7 dạng chữ', `${HEAD}+ADw-script+AD4-alert(1)+ADw-/script+AD4-</svg>`],
    ['UTF-7 trong giá trị', `${HEAD}<circle r="5" fill="+ADw-script+AD4-"/></svg>`],
    ['nội dung sau </svg>', `${HEAD}</svg><script>alert(1)</script>`],
    ['chú thích sau </svg>', `${HEAD}</svg><!-- x -->`],
    ['hai gốc', `${HEAD}</svg>${HEAD}</svg>`],
    ['chỉ thị xử lý stylesheet', '<?xml-stylesheet href="http://evil.example/a.css"?><svg viewBox="0 0 1 1"/>'],
    ['chỉ thị xử lý trong thân', `${HEAD}<?php echo 1 ?></svg>`],
    ['khai báo xml không ở đầu', `<!-- x --><?xml version="1.0"?>${HEAD}</svg>`],
    ['defs và gradient', `${HEAD}<defs><linearGradient id="a"/></defs></svg>`],
    ['filter', `${HEAD}<filter id="f"/></svg>`],
    ['transform lạ', `${HEAD}<g transform="skewX(10)"/></svg>`],
    ['transform sai số đối số', `${HEAD}<g transform="rotate(1 2)"/></svg>`],
    ['transform có url', `${HEAD}<g transform="translate(url(#x))"/></svg>`],
    ['backslash trong giá trị', `${HEAD}<circle r="5" fill="\\72 ed"/></svg>`],
    ['dấu < trong giá trị', `${HEAD}<circle r="5" fill="<x>"/></svg>`],
    ['gốc không phải svg', '<g/>'],
    ['rỗng', ''],
    ['chỉ khoảng trắng', '   \n '],
    ['< đứng lẻ', `${HEAD}< g/></svg>`],
    // Ngữ pháp số: các dạng trình duyệt bỏ cả thuộc tính, nên không được lọt ra đầu ra.
    ['viewBox có dấu phẩy đầu, cuối, kép', "<svg viewBox=',0,,0 240 140,'/>"],
    ['points có dấu phẩy cuối', `${HEAD}<polyline points="0,0 10,10,"/></svg>`],
    ['transform có dấu phẩy đầu và cuối', `${HEAD}<g transform=",scale(2),"/></svg>`],
    ['transform rỗng đối số', `${HEAD}<g transform="scale()"/></svg>`],
    ['d có hai dấu phẩy liền', `${HEAD}<path d="M0,,0"/></svg>`],
    ['d có dấu phẩy trước lệnh', `${HEAD}<path d="M0 0,L1 1"/></svg>`],
    ['số kết thúc bằng dấu chấm', `${HEAD}<circle r="5."/></svg>`],
    ['tọa độ quá xa khung hình', `${HEAD}<path d="M0 0L20000 0"/></svg>`],
    ['nét đứt quá mịn', `${HEAD}<path d="M0 0L9999 9999" stroke="black" stroke-dasharray="0.001 0.001"/></svg>`],
  ];

  it('có ít nhất 40 ca', () => {
    expect(cases.length).toBeGreaterThanOrEqual(40);
  });

  it.each(cases)('%s', (_name, input) => {
    const reason = rejected(input);
    expect(reason.length).toBeGreaterThan(0);
    expect(reason.length).toBeLessThan(80);
  });

  it('lý do nói bằng lời dễ hiểu', () => {
    expect(rejected(`${HEAD}<script/></svg>`)).toBe('có thẻ không được phép: script');
    expect(rejected(`${HEAD}<circle onload="x"/></svg>`)).toBe('có thuộc tính không được phép: onload');
    expect(rejected(`${HEAD}<g/>`)).toBe('thẻ chưa đóng: svg');
    expect(rejected(`${HEAD}<circle r="5" fill="url(#x)"/></svg>`)).toBe('giá trị không hợp lệ ở thuộc tính fill');
  });

  it('thuộc tính bỏ lặng lẽ không còn ở đầu ra', () => {
    const out = ok('<svg width="100%" height="10em" version="1.1" xml:space="preserve" role="img" aria-hidden="true" id="x" class="y" viewBox="0 0 1 1"><g id="a" class="b" aria-label="Người"/></svg>');
    expect(out).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><g/></svg>');
  });

  it('đúng 8 tầng và đúng 200 thẻ thì nhận', () => {
    ok(`${HEAD}${'<g>'.repeat(7)}${'</g>'.repeat(7)}</svg>`);
    ok(`<svg viewBox="0 0 1 1">${'<g/>'.repeat(199)}</svg>`);
  });

  it('không nhận đầu vào không phải chữ', () => {
    expect(sanitizeSvg(undefined as unknown as string).ok).toBe(false);
    expect(sanitizeSvg({ length: 3 } as unknown as string).ok).toBe(false);
  });

  it('chạy tuyến tính trên đầu vào xấu dài', () => {
    const t0 = performance.now();
    for (let k = 0; k < 200; k++) {
      sanitizeSvg(`${HEAD}<path d="M${'1'.repeat(LIMITS.svgBytes - 100)}"/></svg>`);
      sanitizeSvg(`${HEAD}<!--${'-'.repeat(LIMITS.svgBytes - 100)}`);
      sanitizeSvg(`<svg ${'a="1" '.repeat(1100)}`);
      sanitizeSvg(`${HEAD}${'<!---->'.repeat(1100)}</svg>`);
      sanitizeSvg(`${HEAD}<g transform="${'scale(1)'.repeat(490)}"/></svg>`);
      sanitizeSvg(`${HEAD}<g transform="${'scale(1'.repeat(490)}"/></svg>`);
      sanitizeSvg(`${HEAD}<path d="M${'1,'.repeat(1990)}"/></svg>`);
      sanitizeSvg(`${HEAD}${'<g>'.repeat(7)}${'<path d="M0 0"/>'.repeat(180)}${'</g>'.repeat(7)}</svg>`);
    }
    expect(performance.now() - t0).toBeLessThan(5000);
  });
});

/** PRNG có hạt (mulberry32) để bộ thử ngẫu nhiên lặp lại được. */
function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SNIPPETS = [
  '<script>',
  '</script>',
  ' onload="x"',
  ' href="javascript:x"',
  ' style="a"',
  'url(#a)',
  '&amp;',
  '&#60;',
  '<!--',
  '-->',
  '<![CDATA[',
  ']]>',
  '<!DOCTYPE x>',
  '<?xml ?>',
  '<g>',
  '</g>',
  '<g/>',
  '<path d="M0 0"/>',
  ' fill="red"',
  ' fill="none"',
  ' transform="scale(2)"',
  '"',
  "'",
  '<',
  '>',
  '/',
  '=',
  ' ',
  '\n',
  '\u0000',
  'x',
  '1e999',
  '<svg viewBox="0 0 1 1">',
  '</svg>',
  ' xlink:href="a"',
  '<use/>',
  '<a>',
  '</a>',
];

function checkProperties(input: string) {
  let r: ReturnType<typeof sanitizeSvg>;
  expect(() => {
    r = sanitizeSvg(input);
  }).not.toThrow();
  r = sanitizeSvg(input);
  if (!r.ok) {
    expect(typeof r.reason).toBe('string');
    return false;
  }
  const out = r.svg;
  // Gốc có thể mang thêm thuộc tính trình bày (fill, stroke…) hoặc tự đóng, nên sau viewBox là `>`, `/` hoặc khoảng trắng.
  expect(out).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="[^"]+"[ >/]/);
  for (const bad of ['script', 'href', 'url(', '&', '<!', 'style', '<?']) expect(out).not.toContain(bad);
  expect(out).not.toMatch(/\son[a-z]*=/i);
  expect(out).toMatch(/^[\x20-\x7e]*$/);
  expect(sanitizeSvg(out)).toEqual({ ok: true, svg: out });
  expect(() => svgDataUrl(out)).not.toThrow();
  return true;
}

describe('sanitizeSvg: tính chất trên đầu vào ngẫu nhiên', () => {
  it('500 biến dạng ngẫu nhiên của hình hợp lệ', () => {
    const rand = prng(20261209);
    const pick = <T>(xs: readonly T[]) => xs[Math.floor(rand() * xs.length)];
    const bases = [HOUSE, TWO_POSES, HOUSE.replaceAll('"', "'")];
    let accepted = 0;
    for (let n = 0; n < 500; n++) {
      let s = pick(bases);
      const edits = 1 + Math.floor(rand() * 3);
      for (let e = 0; e < edits; e++) {
        const at = Math.floor(rand() * (s.length + 1));
        const op = Math.floor(rand() * 5);
        if (op === 0) s = s.slice(0, at) + pick(SNIPPETS) + s.slice(at);
        else if (op === 1) s = s.slice(0, at) + s.slice(at + 1 + Math.floor(rand() * 8));
        else if (op === 2) s = s.slice(0, at) + s.slice(at, at + 20) + s.slice(at);
        else if (op === 3) s = s.slice(0, at) + String.fromCharCode(Math.floor(rand() * 128)) + s.slice(at + 1);
        else s = s.slice(0, at) + ' ' + s.slice(at);
      }
      if (checkProperties(s)) accepted++;
    }
    // Bộ thử phải chạm cả hai nhánh, không chỉ toàn từ chối.
    expect(accepted).toBeGreaterThan(20);
  });

  it('500 chuỗi ngẫu nhiên trên bảng ký tự hiểm', () => {
    const rand = prng(42);
    const alphabet = `<>/="' svgpathonload&;!-[]?:#()xmlnsviewBox0123456789.\n`;
    for (let n = 0; n < 500; n++) {
      const len = Math.floor(rand() * 200);
      let s = '';
      for (let k = 0; k < len; k++) s += alphabet[Math.floor(rand() * alphabet.length)];
      checkProperties(s);
    }
  });

  it('500 chuỗi ghép từ mẩu thẻ ngẫu nhiên', () => {
    const rand = prng(7);
    let accepted = 0;
    for (let n = 0; n < 500; n++) {
      let s = rand() < 0.7 ? '<svg viewBox="0 0 1 1">' : '';
      const parts = Math.floor(rand() * 12);
      for (let k = 0; k < parts; k++) s += SNIPPETS[Math.floor(rand() * SNIPPETS.length)];
      if (rand() < 0.7) s += '</svg>';
      if (checkProperties(s)) accepted++;
    }
    expect(accepted).toBeGreaterThan(5);
  });
});

describe('sanitizeSvg: sửa lỗi thường gặp của LLM', () => {
  it('bỏ lặng lẽ title và desc cùng chữ bên trong', () => {
    const out = ok(`${HEAD}<title>Kéo xô</title><desc>Người tập kéo thanh</desc><circle cx="5" cy="5" r="2"/></svg>`);
    expect(out).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140"><circle cx="5" cy="5" r="2"/></svg>');
    expect(out).not.toContain('title');
    expect(out).not.toContain('Kéo');
  });

  it('title nằm trong g cũng được bỏ, thân chỉ có title thì ra thẻ svg trống', () => {
    expect(ok(`${HEAD}<g><title>a</title><path d="M0 0L1 1"/></g></svg>`)).toContain('<g><path d="M0 0L1 1"/></g>');
    expect(ok(`${HEAD}<title></title></svg>`)).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140"/>');
  });

  it('đuôi px ở thuộc tính độ dài được bỏ khi viết lại', () => {
    const out = ok(`${HEAD}<g stroke="#000" stroke-width="7px"><circle cx="18px" cy="60px" r='9px'/><rect x="1px" y="2px" width="3px" height="4px" rx="1px"/></g></svg>`);
    expect(out).toContain('stroke-width="7"');
    expect(out).toContain('r="9"');
    expect(out).toContain('width="3" height="4"');
    expect(out).not.toContain('px');
    expect(sanitizeSvg(out)).toEqual({ ok: true, svg: out });
  });

  it('rgb(r,g,b) hợp lệ đổi thành hex', () => {
    expect(ok(`${HEAD}<circle r="5" fill="rgb(1, 2, 255)" stroke="RGB(0,0,0)"/></svg>`)).toContain('fill="#0102ff" stroke="#000000"');
  });
});
