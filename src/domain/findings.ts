/**
 * Phát hiện (SPEC-v0.10 mục 5, D-79): mỗi tuần một câu có số về thói quen tiêu, tính trên máy, hiện ở đầu Xem lại tuần.
 * Năm mẫu P-01 … P-05, mỗi mẫu có ngưỡng riêng; chọn mẫu lệch mạnh nhất, cùng một mẫu không lặp trong 4 tuần liền.
 *
 * Tiền tiêu ở đây là chi linh hoạt (isFlexSpend: chi − hoàn tiền, bỏ khoản trả cho khoản cố định và chi từ quỹ): tiền nhà ngày 5
 * không nên thành "ngày 5 bạn tiêu gấp 20 lần". Ngày trước khi bắt đầu dùng Orbit không tính.
 * Không có cột giờ tiêu (chỉ có giờ ghi), nên không có mẫu theo giờ. Câu nói rõ tên tháng ("tháng 11"), không nói "tháng này":
 * Xem lại tuần thường mở vào tuần sau, có khi đã sang tháng mới.
 */
import { type FixedIdsOf, fixedIdsOf, flexAmount, isFlexSpend } from './budget';
import { addDays, monthOf, monthStart, weekday, WEEKDAYS_VI } from './dates';
import { formatCompact, formatPercent } from './money';
import { normalizeText } from './text';
import type { Category, Transaction } from './types';

export type FindingCode = 'P-01' | 'P-02' | 'P-03' | 'P-04' | 'P-05';

export interface Finding {
  code: FindingCode;
  /** Câu chính, có số. */
  text: string;
  /** Câu nhỏ nói số làm căn cứ. */
  detail: string;
  /** Độ lệch để so giữa các mẫu (càng lớn càng đáng nói). */
  strength: number;
  /** Danh mục để mở Giao dịch đã lọc, nếu mẫu nói về một danh mục. */
  categoryId?: string;
}

/** Không lặp cùng một mẫu trong ngần này tuần. */
export const FINDING_GAP_WEEKS = 4;
/** Tính lại chuỗi phát hiện từ tối đa ngần này tuần trước, để kết quả mỗi tuần ổn định mà không cần lưu. */
const CHAIN_WEEKS = 12;

interface Day {
  date: string;
  spend: number;
}

/** Tiền tiêu của một giao dịch: chi linh hoạt theo kế hoạch của tháng chứa nó (isFlexSpend). */
function spendable(t: Transaction, fixedIds: FixedIdsOf): number {
  return flexAmount(t, fixedIds(monthOf(t.date)));
}

/** Tiền tiêu từng ngày trong [from, to], bỏ ngày trước `start`. */
function days(txs: Transaction[], from: string, to: string, start: string, fixedIds: FixedIdsOf): Day[] {
  const lo = from < start ? start : from;
  const map = new Map<string, number>();
  for (const t of txs) if (t.date >= lo && t.date <= to) map.set(t.date, (map.get(t.date) ?? 0) + spendable(t, fixedIds));
  const out: Day[] = [];
  for (let d = lo; d <= to; d = addDays(d, 1)) out.push({ date: d, spend: Math.max(0, map.get(d) ?? 0) });
  return out;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const times = (r: number) => r.toFixed(1).replace(/\.0$/, '').replace('.', ',');

/** P-01: một thứ trong tuần (từ 3 mẫu trong 4 tuần gần nhất) tiêu từ 1,5 lần các ngày khác, và từ 50k mỗi ngày. */
function p01(txs: Transaction[], weekEnd: string, start: string, fixedIds: FixedIdsOf): Finding | null {
  const ds = days(txs, addDays(weekEnd, -27), weekEnd, start, fixedIds);
  let best: Finding | null = null;
  for (let wd = 0; wd < 7; wd++) {
    const on = ds.filter((d) => weekday(d.date) === wd).map((d) => d.spend);
    const off = ds.filter((d) => weekday(d.date) !== wd).map((d) => d.spend);
    if (on.length < 3 || off.length < 6) continue;
    const a = mean(on);
    const b = mean(off);
    if (a < 50_000 || b <= 0 || a < b * 1.5) continue;
    const name = WEEKDAYS_VI[wd];
    const f: Finding = {
      code: 'P-01',
      text: `${name} bạn tiêu gấp ${times(a / b)} lần ngày thường.`,
      detail: `Trung bình ${on.length} ${name.toLowerCase()} gần nhất ${formatCompact(a)}, các ngày khác ${formatCompact(b)}.`,
      strength: a / b,
    };
    if (!best || f.strength > best.strength) best = f;
  }
  return best;
}

/** P-02: 3 ngày tiêu nhiều nhất chiếm từ 50% một danh mục trong tháng (danh mục từ 300k, có từ 5 ngày tiêu). */
function p02(txs: Transaction[], weekEnd: string, start: string, name: (id: string) => string, fixedIds: FixedIdsOf): Finding | null {
  const from = monthStart(monthOf(weekEnd));
  const byCat = new Map<string, Map<string, number>>();
  for (const t of txs) {
    if (t.date < from || t.date > weekEnd || t.date < start || !t.categoryId) continue;
    const v = spendable(t, fixedIds);
    if (!v) continue;
    const m = byCat.get(t.categoryId) ?? new Map<string, number>();
    m.set(t.date, (m.get(t.date) ?? 0) + v);
    byCat.set(t.categoryId, m);
  }
  let best: Finding | null = null;
  for (const [categoryId, m] of byCat) {
    const vals = [...m.values()].filter((v) => v > 0).sort((a, b) => b - a);
    const total = vals.reduce((a, b) => a + b, 0);
    if (vals.length < 5 || total < 300_000) continue;
    const share = (vals[0] + vals[1] + vals[2]) / total;
    if (share < 0.5) continue;
    const f: Finding = {
      code: 'P-02',
      text: `${formatPercent(share)} tiền ${name(categoryId)} tháng ${Number(weekEnd.slice(5, 7))} rơi vào 3 ngày.`,
      detail: `${formatCompact(total)} trong ${vals.length} ngày; 3 ngày nhiều nhất ${formatCompact(vals[0] + vals[1] + vals[2])}.`,
      strength: 1 + share,
      categoryId,
    };
    if (!best || f.strength > best.strength) best = f;
  }
  return best;
}

/** P-03: một danh mục tuần này cao hơn trung bình 4 tuần trước của chính nó từ 40% và từ 100k. Cần đủ 4 tuần lịch sử. */
function p03(txs: Transaction[], weekEnd: string, start: string, name: (id: string) => string, fixedIds: FixedIdsOf): Finding | null {
  const weekStart = addDays(weekEnd, -6);
  if (addDays(weekStart, -28) < start) return null;
  const now = new Map<string, number>();
  const before = new Map<string, number>();
  for (const t of txs) {
    if (!t.categoryId || t.date > weekEnd || t.date < addDays(weekStart, -28)) continue;
    const v = spendable(t, fixedIds);
    if (!v) continue;
    const m = t.date >= weekStart ? now : before;
    m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + v);
  }
  let best: Finding | null = null;
  for (const [categoryId, cur] of now) {
    const usual = (before.get(categoryId) ?? 0) / 4;
    if (usual <= 0 || cur < usual * 1.4 || cur - usual < 100_000) continue;
    const f: Finding = {
      code: 'P-03',
      text: `${name(categoryId)} tuần này ${formatCompact(cur)}, thường là ${formatCompact(usual)}.`,
      detail: `Trung bình 4 tuần trước: ${formatCompact(usual)} mỗi tuần.`,
      strength: cur / usual,
      categoryId,
    };
    if (!best || f.strength > best.strength) best = f;
  }
  return best;
}

/** P-04: cùng một ghi chú (không phân biệt hoa thường, dấu) từ 4 lần trong tháng. */
function p04(txs: Transaction[], weekEnd: string, start: string, fixedIds: FixedIdsOf): Finding | null {
  const from = monthStart(monthOf(weekEnd));
  const by = new Map<string, { note: string; n: number; sum: number; categoryId?: string }>();
  for (const t of txs) {
    if (t.date < from || t.date > weekEnd || t.date < start || t.kind !== 'expense' || !isFlexSpend(t, fixedIds(monthOf(t.date)))) continue;
    const note = t.note.trim();
    if (note.length < 2) continue;
    const k = normalizeText(note);
    const e = by.get(k) ?? { note, n: 0, sum: 0, categoryId: t.categoryId ?? undefined };
    e.n++;
    e.sum += t.amount;
    by.set(k, e);
  }
  let best: Finding | null = null;
  for (const e of by.values()) {
    if (e.n < 4) continue;
    const f: Finding = {
      code: 'P-04',
      text: `"${e.note}" ${e.n} lần trong tháng ${Number(weekEnd.slice(5, 7))}, tổng ${formatCompact(e.sum)}.`,
      detail: `Trung bình ${formatCompact(e.sum / e.n)} mỗi lần.`,
      strength: 1 + Math.min(e.n, 10) / 10,
      categoryId: e.categoryId,
    };
    if (!best || f.strength > best.strength) best = f;
  }
  return best;
}

/** P-05: thứ Bảy và Chủ nhật chiếm từ 50% tiền tiêu của 3 tuần trọn gần nhất. */
function p05(txs: Transaction[], weekEnd: string, start: string, fixedIds: FixedIdsOf): Finding | null {
  const from = addDays(weekEnd, -20);
  if (from < start) return null;
  const ds = days(txs, from, weekEnd, start, fixedIds);
  const total = ds.reduce((a, d) => a + d.spend, 0);
  const end = ds.filter((d) => weekday(d.date) === 0 || weekday(d.date) === 6).reduce((a, d) => a + d.spend, 0);
  if (total < 300_000 || end / total < 0.5) return null;
  return {
    code: 'P-05',
    text: `Cuối tuần bạn tiêu ${formatPercent(end / total)} tiền cả tuần.`,
    detail: `3 tuần gần nhất: thứ Bảy và Chủ nhật ${formatCompact(end)} trên ${formatCompact(total)}.`,
    strength: 1 + end / total,
  };
}

/**
 * Mọi mẫu đạt ngưỡng ở tuần kết thúc `weekEnd`, xếp từ mạnh nhất. `fixedIds`: khoản cố định theo kế hoạch của từng tháng
 * (isFlexSpend); tháng không có kế hoạch trong tay thì tin dấu gắn.
 */
export function findingCandidates(txs: Transaction[], categories: Category[], weekEnd: string, start: string, fixedIds: FixedIdsOf = fixedIdsOf([])): Finding[] {
  const name = (id: string) => categories.find((c) => c.id === id)?.name ?? 'Khác';
  const f = fixedIds;
  return [p01(txs, weekEnd, start, f), p02(txs, weekEnd, start, name, f), p03(txs, weekEnd, start, name, f), p04(txs, weekEnd, start, f), p05(txs, weekEnd, start, f)]
    .filter((f): f is Finding => f !== null)
    .sort((a, b) => b.strength - a.strength);
}

/**
 * Phát hiện của tuần bắt đầu `weekStart`: mẫu mạnh nhất chưa được chọn ở 4 tuần trước đó. Các tuần trước được tính lại theo
 * cùng quy tắc (tối đa 12 tuần, không trước tuần bắt đầu dùng Orbit), nên không phải lưu đã nói gì.
 */
export function weekFinding(txs: Transaction[], categories: Category[], weekStart: string, start: string, fixedIds: FixedIdsOf = fixedIdsOf([])): Finding | null {
  let first = addDays(weekStart, -7 * CHAIN_WEEKS);
  while (addDays(first, 6) < start) first = addDays(first, 7);
  const chosen: (FindingCode | null)[] = [];
  let pick: Finding | null = null;
  for (let w = first; w <= weekStart; w = addDays(w, 7)) {
    const recent = new Set(chosen.slice(-FINDING_GAP_WEEKS));
    pick = findingCandidates(txs, categories, addDays(w, 6), start, fixedIds).find((f) => !recent.has(f.code)) ?? null;
    chosen.push(pick?.code ?? null);
  }
  return pick;
}
