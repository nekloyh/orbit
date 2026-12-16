/**
 * Vòng ngày của Thói quen (chặng 3 "Vòng", D-131): một ngày là một vòng, như một tháng là một vòng ở Tổng quan (D-64).
 * Tới 8 thói quen: mỗi thói quen một điểm trên vòng (như vòng bốn bước của màn chào), thói quen i đứng ở t = i / n và sở hữu
 * khúc [i / n, (i + 1) / n]; xong thì khúc đó sáng. Chấm đứng ở thói quen kế tiếp (chưa xong đầu tiên). Hơn 8: không vẽ từng
 * điểm, một cung liền bằng phần đã xong và một chấm ở đầu cung, như vòng tháng. Đủ hết: cung khép kín, không còn chấm.
 * Thuần: không React, không DOM. Vẽ ở src/ui/SceneOrbit.tsx.
 */

import { diffDays, formatDMShort } from './dates';

/** Một đoạn trên vòng, [đầu, cuối] trong 0..1 (1 = trọn vòng). */
export type Span = readonly [number, number];

/** Quá số này thì vòng ngày thành một cung và một chấm. */
export const DAY_POINTS_MAX = 8;

export interface DayRing {
  /** Số thói quen của ngày. */
  n: number;
  /** Số đã xong. */
  done: number;
  /** 'points': mỗi thói quen một điểm (t theo độ dài cung, xem `evenT`); 'arc': một cung, một chấm (t như vòng tháng). */
  mode: 'points' | 'arc';
  /** Chỗ của chấm; 1 khi đủ (chấm đi tới chỗ khép vòng rồi tan); null khi ngày không có thói quen. */
  head: number | null;
  /** Xong hết. */
  full: boolean;
  /** Các khúc sáng, đã gộp, theo thứ tự. */
  lit: Span[];
  /** Thói quen kế tiếp (chưa xong đầu tiên); null khi đủ hay trống. */
  next: number | null;
}

/** `done[i]`: thói quen thứ i của ngày (theo thứ tự trên màn) đã xong. */
export function dayRing(done: readonly boolean[]): DayRing {
  const n = done.length;
  const count = done.filter(Boolean).length;
  const full = n > 0 && count === n;
  const first = done.indexOf(false);
  const next = n === 0 || first < 0 ? null : first;
  if (n === 0) return { n, done: 0, mode: 'points', head: null, full: false, lit: [], next: null };
  if (n > DAY_POINTS_MAX) return { n, done: count, mode: 'arc', head: full ? 1 : count / n, full, lit: count > 0 ? [[0, count / n]] : [], next };
  const lit: Span[] = [];
  for (let i = 0; i < n; i++) {
    if (!done[i]) continue;
    let j = i;
    while (j + 1 < n && done[j + 1]) j++;
    lit.push([i / n, (j + 1) / n]);
    i = j;
  }
  return { n, done: count, mode: 'points', head: full ? 1 : (next as number) / n, full, lit, next };
}

// ───────────────────────── Đoạn trên vòng ─────────────────────────

const EPS = 1e-9;

/** Gộp các đoạn chồng hay liền nhau, bỏ đoạn rỗng, xếp theo đầu đoạn. */
export function normalize(spans: readonly Span[]): Span[] {
  const sorted = spans.filter(([a, b]) => b - a > EPS).sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const [a, b] of sorted) {
    const last = out.at(-1);
    if (last && a <= last[1] + EPS) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

export function intersect(a: readonly Span[], b: readonly Span[]): Span[] {
  const out: Span[] = [];
  for (const [a0, a1] of a) for (const [b0, b1] of b) if (Math.min(a1, b1) - Math.max(a0, b0) > EPS) out.push([Math.max(a0, b0), Math.min(a1, b1)]);
  return normalize(out);
}

export function minus(a: readonly Span[], b: readonly Span[]): Span[] {
  let rest: Span[] = normalize(a);
  for (const [b0, b1] of normalize(b)) {
    rest = rest.flatMap(([a0, a1]): Span[] => {
      if (b1 <= a0 || b0 >= a1) return [[a0, a1]];
      const parts: Span[] = [];
      if (b0 > a0) parts.push([a0, b0]);
      if (b1 < a1) parts.push([b1, a1]);
      return parts;
    });
  }
  return normalize(rest);
}

export function sameSpans(a: readonly Span[], b: readonly Span[]): boolean {
  const x = normalize(a);
  const y = normalize(b);
  return x.length === y.length && x.every((s, i) => Math.abs(s[0] - y[i][0]) < EPS && Math.abs(s[1] - y[i][1]) < EPS);
}

/**
 * Các khúc sáng lúc chấm đang trượt tới `g` (từ hình `from` sang hình `to`): phần hai hình cùng sáng giữ nguyên; phần chỉ một
 * hình có (khúc vừa xong, hay khúc vừa bỏ) chỉ sáng ở phía sau chấm. Đi tới thì khúc mới dài ra sau chấm; lùi (bỏ tích, Hoàn tác)
 * thì khúc bị bỏ thu lại sau chấm.
 */
export function litDuring(from: readonly Span[], to: readonly Span[], g: number): Span[] {
  const changed = [...minus(from, to), ...minus(to, from)];
  return normalize([...intersect(from, to), ...intersect(changed, [[0, Math.max(0, g)]])]);
}

// ───────────────────────── Điểm cách đều ─────────────────────────

const tables = new Map<string, number[]>();
const STEPS = 720;

/** Độ dài cung tích lũy (chuẩn hóa về 1) theo tham số của orbitPoint (góc π + 2πu), cho elip có tỉ lệ rx : ry. */
function table(e: { rx: number; ry: number }): number[] {
  const key = (e.rx / e.ry).toFixed(4);
  const hit = tables.get(key);
  if (hit) return hit;
  const L = [0];
  for (let i = 1; i <= STEPS; i++) {
    const a = Math.PI + ((i - 0.5) / STEPS) * 2 * Math.PI;
    L.push(L[i - 1] + Math.hypot(e.rx * Math.sin(a), e.ry * Math.cos(a)));
  }
  const total = L[STEPS];
  const out = L.map((x) => x / total);
  tables.set(key, out);
  return out;
}

/**
 * Vị trí `t` tính theo độ dài cung (0..1, phần nguyên là số vòng) đổi sang tham số của `orbitPoint`: các điểm của vòng ngày
 * cách đều nhau cả ở hai đầu elip lẫn ở đỉnh. Ở t = 0, ¼, ½, ¾ hai cách tính trùng nhau.
 */
export function evenT(t: number, e: { rx: number; ry: number }): number {
  const turns = Math.floor(t);
  const f = t - turns;
  if (f < EPS) return t;
  const L = table(e);
  let lo = 0;
  let hi = L.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (L[mid] < f) lo = mid;
    else hi = mid;
  }
  return turns + (lo + (f - L[lo]) / (L[hi] - L[lo] || 1)) / STEPS;
}

// ───────────────────────── Chữ ─────────────────────────

/**
 * Nhãn trên số của Lịch Thói quen: "Hôm nay đã xong", "Hôm qua đã xong", "Ngày 27/11 đã xong". Không lặp tên ngày đầy đủ của
 * tiêu đề danh sách bên dưới.
 */
export function calendarDayLabel(date: string, today: string): string {
  const diff = diffDays(today, date);
  return `${diff === 0 ? 'Hôm nay' : diff === 1 ? 'Hôm qua' : `Ngày ${formatDMShort(date, today)}`} đã xong`;
}

/**
 * Câu dưới số của Lịch Thói quen cho ngày đang xem (cùng hai số với ô lịch của ngày đó): "Còn 2 thói quen" (hôm nay), "Thiếu 2
 * thói quen" (ngày đã qua), "Đủ hết"; ngày chưa có thói quen thì nói vậy.
 */
export function calendarDayLine(done: number, total: number, isToday: boolean): string {
  if (total === 0) return 'Ngày này chưa có thói quen nào';
  if (done >= total) return 'Đủ hết';
  return `${isToday ? 'Còn' : 'Thiếu'} ${total - done} thói quen`;
}
