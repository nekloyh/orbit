/**
 * Chấm bộ tách câu trên máy với bộ câu có đáp án. Chạy đúng đường của app khi không có mạng:
 * normalizeSpokenAmounts → parseSentence → danh mục trống thành "Khác" → markUnsure.
 * Một câu đúng khi số khoản khớp và mọi khoản đúng số tiền, loại, ngày. "Sai ngầm" là khoản sai mà không có viền cam.
 */
import { DEFAULT_CATEGORIES } from '../../src/domain/defaults';
import { otherCategoryId, parseSentence } from '../../src/domain/parseSentence';
import { markUnsure } from '../../src/domain/quick';
import { normalizeSpokenAmounts } from '../../src/domain/spokenAmount';
import { normalizeText } from '../../src/domain/text';

export interface GoldItem {
  amount: number;
  kind: string;
  date: string;
  /** Chữ không dấu phải có trong ghi chú của khoản, dùng để ghép khoản dự đoán với đáp án. */
  key: string;
}
export interface GoldSentence {
  id: number;
  text: string;
  items: GoldItem[];
  tags: string[];
}
interface Pred {
  amount: number;
  kind: string;
  date: string;
  note: string;
  unsure: boolean;
}
export interface Fail {
  text: string;
  silent: boolean;
  gold: string;
  pred: string;
}
export interface Score {
  sentences: number;
  exact: number;
  predItems: number;
  silentWrongItems: number;
  silentWrongSentences: number;
  fails: Fail[];
}

/** Ngày mà đáp án lấy làm "hôm nay". */
export const BENCH_TODAY = '2026-12-05';

export function run(text: string, today = BENCH_TODAY): { items: Pred[]; skipped: string[] } {
  const cats = DEFAULT_CATEGORIES;
  const r = parseSentence(normalizeSpokenAmounts(text), cats, [], today);
  const filled = r.items.map((i) => ({ ...i, categoryId: i.categoryId ?? otherCategoryId(cats, i.kind) }));
  return { items: markUnsure(filled, null, cats), skipped: r.skipped };
}

/** Ghép theo thứ tự (LCS): cùng số tiền 2 điểm, ghi chú chứa khóa 1 điểm. */
function align(g: GoldItem[], p: Pred[]): [number, number][] {
  const sc = (a: GoldItem, b: Pred) => (a.amount === b.amount ? 2 : 0) + (normalizeText(b.note).includes(a.key) ? 1 : 0);
  const n = g.length;
  const m = p.length;
  const D = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const s = sc(g[i]!, p[j]!);
      D[i]![j] = Math.max(D[i + 1]![j]!, D[i]![j + 1]!, s ? D[i + 1]![j + 1]! + s : -1);
    }
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    const s = sc(g[i]!, p[j]!);
    if (s && D[i]![j] === D[i + 1]![j + 1]! + s) pairs.push([i++, j++]);
    else if (D[i]![j] === D[i + 1]![j]) i++;
    else j++;
  }
  return pairs;
}

const itemOk = (a: GoldItem, b: Pred) => a.amount === b.amount && a.kind === b.kind && a.date === b.date;
const show = (i: { amount: number; kind: string; date: string }, label: string) => `${i.amount} ${i.kind[0]} ${i.date.slice(5)} ${label}`;

export function score(gold: GoldSentence[]): Score {
  const out: Score = { sentences: gold.length, exact: 0, predItems: 0, silentWrongItems: 0, silentWrongSentences: 0, fails: [] };
  for (const g of gold) {
    const p = run(g.text);
    const pairs = align(g.items, p.items);
    const goldOf = new Map(pairs.map(([gi, pi]) => [pi, gi]));
    const exact = g.items.length === p.items.length && pairs.length === g.items.length && pairs.every(([gi, pi]) => itemOk(g.items[gi]!, p.items[pi]!));
    const flagged = p.items.some((i) => i.unsure) || p.skipped.length > 0;
    out.predItems += p.items.length;
    p.items.forEach((item, pi) => {
      const gi = goldOf.get(pi);
      if (!item.unsure && !(gi !== undefined && itemOk(g.items[gi]!, item))) out.silentWrongItems++;
    });
    if (exact) out.exact++;
    else {
      if (!flagged) out.silentWrongSentences++;
      out.fails.push({
        text: g.text,
        silent: !flagged,
        gold: g.items.map((i) => show(i, i.key)).join('; '),
        pred: p.items.map((i) => show(i, i.note) + (i.unsure ? '?' : '')).join('; ') + (p.skipped.length ? `  bỏ=${JSON.stringify(p.skipped)}` : ''),
      });
    }
  }
  return out;
}
