/**
 * Cổng của v0.16 (gói F): ở 50.000 giao dịch, mỗi phím ở ô ghi chú của màn Thêm (gợi ý ghi chú + đoán danh mục + đọc
 * dòng, đúng như AddScreen gọi) và mỗi phím ở ô tìm của tab Giao dịch tốn dưới 2 ms tính toán (trung vị).
 *
 * In kèm số của cách cũ (hàm nhận cả mảng, quét cả lịch sử mỗi phím) trên cùng dữ liệu, và trường hợp xấu nhất (mọi ghi
 * chú đều khác nhau: số khóa nhóm bằng số giao dịch), không đặt ngưỡng cho hai loại số này. Số của cách mới là trung vị
 * tốt nhất của vài lượt gõ; sinh dữ liệu và dựng chỉ mục nằm ngoài phần đo mỗi phím.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES } from '../../src/domain/defaults';
import { NoteIndex } from '../../src/domain/noteIndex';
import { type History, guessCategory, parseLine } from '../../src/domain/parseLine';
import { noteSuggestions } from '../../src/domain/suggest';
import { normalizeText } from '../../src/domain/text';
import { createTextSearch } from '../../src/domain/textSearch';
import type { Transaction } from '../../src/domain/types';
import { type TxLookup, txName } from '../../src/features/ledger/txDisplay';
import { makeSeed } from './seed';

const categories = DEFAULT_CATEGORIES;
const expenseCats = categories.filter((c) => c.type === 'expense');
const lookup: TxLookup = { categories: new Map(categories.map((c) => [c.id, c])), goals: new Map(), debts: new Map() };
const TYPED_NOTES = ['trà sữa trân châu', 'phở bò tái', 'cơm văn phòng 35k', 'grab về nhà 45'];
const TYPED_SEARCH = ['tra sua', 'pho bo', 'grab', 'xang'];

/** Mọi tiền tố của mỗi chuỗi, theo thứ tự gõ. */
const keystrokes = (words: string[]) => words.flatMap((w) => [...w].map((_, i) => w.slice(0, i + 1)));

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/** Trung vị thời gian mỗi phím của một lượt gõ. */
function timeEach(inputs: string[], run: (s: string) => void): number {
  const out: number[] = [];
  for (const s of inputs) {
    const t0 = performance.now();
    run(s);
    out.push(performance.now() - t0);
  }
  return median(out);
}

/**
 * Trung vị tốt nhất của `rounds` lượt gõ: `pnpm test` chạy nhiều luồng song song, một lượt có thể bị bộ lập lịch chen
 * vào; cổng đo chi phí tính toán, không đo nhiễu đó.
 */
function bestOf(rounds: number, inputs: string[], run: (s: string) => void): number {
  let best = Infinity;
  for (let i = 0; i < rounds; i++) best = Math.min(best, timeEach(inputs, run));
  return best;
}

const ROUNDS = 7;

/** Một lần vẽ của AddScreen khi gõ ghi chú (khoản chi, chưa gõ số). */
function addScreenKeystroke(note: string, history: History, suggest: (note: string) => unknown[]): void {
  suggest(note).filter((s) => (s as { kind: string }).kind === 'expense');
  parseLine(note, categories, history);
  guessCategory(note, expenseCats, history);
}

const fmt = (ms: number) => `${ms.toFixed(3)} ms`;

function dataset(total: number, years: number, distinct = false): Transaction[] {
  const txs = makeSeed(total, years).txs;
  return distinct ? txs.map((t, i) => ({ ...t, note: `${t.note || 'khoản'} số ${i}` })) : txs;
}

function measure(label: string, txs: Transaction[], oldKeys: number) {
  const notes = keystrokes(TYPED_NOTES);
  const queries = keystrokes(TYPED_SEARCH).map(normalizeText);

  // Cách cũ: mỗi phím quét cả mảng (noteSuggestions, historyCategory hai lần; tìm: chuẩn hóa mọi dòng).
  const oldAdd = timeEach(notes.slice(0, oldKeys), (n) => addScreenKeystroke(n, txs, (s) => noteSuggestions(s, txs, categories, 3)));
  const oldSearch = timeEach(queries.slice(0, oldKeys), (q) => txs.filter((t) => normalizeText(`${t.note} ${txName(t, lookup)}`).includes(q)));

  // Cách mới.
  let t0 = performance.now();
  const index = new NoteIndex();
  for (const t of txs) index.add(t);
  const buildIndex = performance.now() - t0;
  // Làm nóng bằng một chuỗi khác (JIT), rồi đo.
  for (const n of keystrokes(['bánh mì'])) addScreenKeystroke(n, index, (s) => index.suggest(s, categories, 3));
  const newAdd = bestOf(ROUNDS, notes, (n) => addScreenKeystroke(n, index, (s) => index.suggest(s, categories, 3)));

  t0 = performance.now();
  const search = createTextSearch(txs, (t) => `${t.note} ${txName(t, lookup)}`);
  const buildSearch = performance.now() - t0;
  const filterSearch = (q: string) => {
    const hit = search.match(q);
    return txs.filter((_, i) => hit(i));
  };
  for (const q of keystrokes(['banh mi'])) filterSearch(q);
  const newSearch = bestOf(ROUNDS, queries, filterSearch);

  console.log(
    `${label}: màn Thêm cũ ${fmt(oldAdd)} → mới ${fmt(newAdd)} (dựng chỉ mục ${fmt(buildIndex)}); ` +
      `tìm cũ ${fmt(oldSearch)} → mới ${fmt(newSearch)} (dựng ${fmt(buildSearch)})`,
  );
  return { oldAdd, newAdd, oldSearch, newSearch };
}

describe('Cổng v0.16: mỗi phím dưới 2 ms', () => {
  it('5.000 giao dịch', () => {
    const r = measure('5.000', dataset(5_000, 2), 1_000);
    expect(r.newAdd).toBeLessThan(2);
    expect(r.newSearch).toBeLessThan(2);
  });

  it('50.000 giao dịch', () => {
    // Cách cũ chậm: chỉ đo 16 phím đầu.
    const r = measure('50.000', dataset(50_000, 10), 16);
    expect(r.newAdd).toBeLessThan(2);
    expect(r.newSearch).toBeLessThan(2);
  }, 60_000);

  it('xấu nhất: 50.000 ghi chú đều khác nhau (không đặt ngưỡng)', () => {
    measure('50.000 khác nhau', dataset(50_000, 10, true), 16);
  }, 60_000);
});
