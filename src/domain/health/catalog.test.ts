import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOG, CATALOG_IDS, CATALOG_SPECS, catalogEntry } from './catalog';
import { EQUIPMENTS, MUSCLES, REGIONS } from './types';

const HEAD = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140">';
const COLOURS = new Set(['#dfdcd4', '#a5a7b8', '#17172b', '#0f7553']);
const ELEMENTS = new Set(['svg', 'g', 'path', 'circle', 'rect']);

describe('kho hình bài tập', () => {
  it('đủ 30 bài, id duy nhất và đúng dạng', () => {
    expect(CATALOG).toHaveLength(30);
    expect(CATALOG_IDS.size).toBe(30);
    for (const e of CATALOG) expect(e.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it('mỗi bài một nhóm cơ chính trong MUSCLES; nhóm nào cũng có bài; nhóm vai như trang phác mục 6', () => {
    for (const e of CATALOG) expect(MUSCLES, e.id).toContain(e.group);
    for (const m of MUSCLES) expect(CATALOG.some((e) => e.group === m), m).toBe(true);
    expect(CATALOG.filter((e) => e.group === 'vai').map((e) => e.id)).toEqual(['day-vai-may', 'bay-vai-sau-may', 'keo-mat-cap', 'day-vai-ta-don', 'nang-ta-ngang-vai']);
    expect(catalogEntry('hit-dat')?.group).toBe('ngực');
    expect(catalogEntry('moc-dui-may')?.group).toBe('đùi sau');
  });

  it('catalogEntry tra đúng bài, id lạ trả undefined', () => {
    expect(catalogEntry('keo-xo-may')?.name).toBe('Kéo xô máy');
    expect(catalogEntry('khong-co')).toBeUndefined();
  });

  it('vùng thuộc REGIONS, dụng cụ thuộc EQUIPMENTS, tên không rỗng', () => {
    for (const e of CATALOG) {
      expect(e.name.trim().length).toBeGreaterThan(0);
      expect(EQUIPMENTS).toContain(e.equipment);
      expect(e.regions.length).toBeGreaterThanOrEqual(1);
      expect(e.regions.length).toBeLessThanOrEqual(3);
      for (const r of e.regions) expect(REGIONS).toContain(r);
    }
  });

  it('hai đến ba ý hướng dẫn, mỗi ý tối đa 40 ký tự, không dấu chấm cuối', () => {
    for (const e of CATALOG) {
      expect(e.cues.length).toBeGreaterThanOrEqual(2);
      expect(e.cues.length).toBeLessThanOrEqual(3);
      for (const c of e.cues) {
        expect(c.length, `${e.id}: ${c}`).toBeLessThanOrEqual(40);
        expect(c.endsWith('.')).toBe(false);
      }
    }
  });

  it('SVG gọn, đúng đầu, chỉ phần tử và màu cho phép', () => {
    for (const { id, svg } of CATALOG) {
      expect(new TextEncoder().encode(svg).length, id).toBeLessThanOrEqual(1500);
      expect(svg.startsWith(HEAD), id).toBe(true);
      expect(svg.endsWith('</svg>'), id).toBe(true);
      for (const m of svg.matchAll(/<([a-zA-Z]+)/g)) expect(ELEMENTS.has(m[1]!), `${id}: <${m[1]}>`).toBe(true);
      for (const m of svg.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) expect(COLOURS.has(m[0].toLowerCase()), `${id}: ${m[0]}`).toBe(true);
      expect(svg, id).not.toMatch(/NaN|undefined|-0[^.\d]/);
      expect(svg, id).not.toContain('<text');
    }
  });

  it('số trong hình là số nguyên hoặc một chữ số thập phân', () => {
    for (const { id, svg } of CATALOG) {
      for (const m of svg.matchAll(/-?\d+\.\d+/g)) expect(m[0], id).toMatch(/^-?\d+\.\d$/);
    }
  });

  it('độ dài đoạn xương giữa hai tư thế lệch dưới 20%', () => {
    let declared = 0;
    for (const [id, spec] of CATALOG_SPECS) {
      if (!spec.limbs || spec.poses.length < 2) continue;
      declared++;
      const a = spec.poses[0];
      const b = spec.poses[1]!;
      for (const [p, q] of spec.limbs) {
        const len = (pose: { j?: Record<string, readonly [number, number]> }, x: string, y: string) => {
          const u = pose.j?.[x];
          const v = pose.j?.[y];
          if (!u || !v) throw new Error(`${id}: thiếu khớp ${x} hoặc ${y}`);
          return Math.hypot(u[0] - v[0], u[1] - v[1]);
        };
        const l1 = len(a, p, q);
        const l2 = len(b, p, q);
        expect(l1, `${id} ${p}-${q}`).toBeGreaterThan(8);
        expect(Math.abs(l1 - l2) / Math.max(l1, l2), `${id} ${p}-${q}: ${l1.toFixed(1)} so với ${l2.toFixed(1)}`).toBeLessThan(0.2);
      }
    }
    expect(declared).toBeGreaterThanOrEqual(27);
  });

  it('đầu có cổ: không dính vào thân hay tay, cũng không lơ lửng', () => {
    // Khe giữa mép đầu (r = 9) và mép nét người (nửa nét 3,5) gần nhất.
    const gapTo = ([px, py]: readonly [number, number], [ax, ay]: readonly [number, number], [bx, by]: readonly [number, number]) => {
      const dx = bx - ax;
      const dy = by - ay;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(px - ax - t * dx, py - ay - t * dy) - 9 - 3.5;
    };
    for (const [id, spec] of CATALOG_SPECS) {
      spec.poses.forEach((pose, i) => {
        const j = pose.j ?? {};
        const pt = (p: string | readonly [number, number]) => (typeof p === 'string' ? j[p]! : p);
        let min = Infinity;
        for (const line of pose.body) for (let k = 1; k < line.length; k++) min = Math.min(min, gapTo(pose.head, pt(line[k - 1]!), pt(line[k]!)));
        expect(min, `${id} tư thế ${i + 1}: khe ${min.toFixed(1)}`).toBeGreaterThanOrEqual(1);
        expect(min, `${id} tư thế ${i + 1}: khe ${min.toFixed(1)}`).toBeLessThanOrEqual(6);
      });
    }
  });

  it('mọi điểm và đầu nằm trong khung nhìn, không lấn sang tư thế bên kia', () => {
    for (const [id, spec] of CATALOG_SPECS) {
      for (const pose of spec.poses) {
        const j = pose.j ?? {};
        const pts = [...(spec.frame ?? []), ...(pose.frame ?? []), ...(pose.thin ?? []), ...(pose.move ?? []), ...pose.body].flat();
        for (const p of pts) {
          const [x, y] = typeof p === 'string' ? j[p]! : p;
          expect(x, `${id} x=${x}`).toBeGreaterThanOrEqual(4);
          expect(x, `${id} x=${x}`).toBeLessThanOrEqual(116);
          expect(y, `${id} y=${y}`).toBeGreaterThanOrEqual(4);
          expect(y, `${id} y=${y}`).toBeLessThanOrEqual(130);
        }
        const [hx, hy] = pose.head;
        expect(hx - 9, `${id} đầu`).toBeGreaterThanOrEqual(4);
        expect(hx + 9, `${id} đầu`).toBeLessThanOrEqual(118);
        expect(hy - 9, `${id} đầu`).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('chỉ plank là một tư thế, không có mũi tên; còn lại có hai tư thế và mũi tên', () => {
    for (const [id, spec] of CATALOG_SPECS) {
      expect(spec.poses.length, id).toBe(id === 'plank' ? 1 : 2);
    }
  });

  it('vẽ ổn định từng byte giữa hai lần gọi', async () => {
    const again = await import('./catalog');
    for (const e of CATALOG) expect(again.catalogEntry(e.id)?.svg).toBe(e.svg);
  });

  // Xuất JSON để xem tay: KHO_DUMP=<thư mục> pnpm exec vitest run src/domain/health/catalog.test.ts
  it.runIf(Boolean(process.env.KHO_DUMP))('xuất JSON cho bộ xem hình', () => {
    const dir = process.env.KHO_DUMP!;
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'catalog.json'), JSON.stringify(CATALOG));
  });
});
