import { describe, expect, it } from 'vitest';
import {
  type PersonNet,
  type SplitInput,
  defaultGroupName,
  knownPeople,
  reminderText,
  settleLines,
  splitDebts,
  splitNets,
  splitProblem,
  splitRowText,
  splitShares,
  splitTotals,
  suggestedGroups,
} from './split';
import { extractSplits, mentionsSplitWord, parseSplitSentence } from './splitSentence';
import { debtNetTotals } from './ledgers';
import { tx } from './testing';
import type { Debt, Split, SplitGroup } from './types';

const others = (...names: string[]) => names.map((name) => ({ name, parts: 1 }));
const equal = (total: number, names: string[], payer: string | null = null): SplitInput => ({ total, mode: 'equal', myParts: 1, others: others(...names), payer });

describe('G-10 chia lẻ và làm tròn (D-43)', () => {
  it('chia đều chẵn: 120k chia 3, mình trả → mỗi người 40k', () => {
    const p = splitShares(equal(120_000, ['Minh', 'Lan']));
    expect(p).toEqual({ myShare: 40_000, shares: [40_000, 40_000], extra: 0, step: 1_000 });
  });

  it('mình trả, chia lẻ: người khác làm tròn xuống tới 1.000 ₫, phần lẻ mình chịu', () => {
    const p = splitShares(equal(100_000, ['Minh', 'Lan']));
    expect(p.shares).toEqual([33_000, 33_000]);
    expect(p.myShare).toBe(34_000);
    expect(p.extra).toBe(667); // 34.000 − 33.333
    const q = splitShares(equal(95_500, ['A', 'B', 'C']));
    expect(q.shares).toEqual([23_000, 23_000, 23_000]);
    expect(q.myShare).toBe(26_500);
  });

  it('người khác trả: phần mình làm tròn lên tới 1.000 ₫, người trả nhận phần còn lại', () => {
    const p = splitShares(equal(100_000, ['Lan', ''], 'Lan'));
    expect(p.myShare).toBe(34_000);
    expect(p.shares).toEqual([33_000, 33_000]);
    const q = splitShares(equal(150_000, ['Lan', ''], 'Lan'));
    expect(q.myShare).toBe(50_000);
    expect(q.extra).toBe(0);
  });

  it('mỗi phần dưới 1.000 ₫ thì chia tới đồng, không làm tròn mất cả phần', () => {
    const mine = splitShares(equal(2_500, ['A', 'B']));
    expect(mine).toMatchObject({ step: 1, shares: [833, 833], myShare: 834 });
    const theirs = splitShares(equal(2_500, ['A', 'B'], 'A'));
    expect(theirs.myShare).toBe(834);
  });

  it('chia theo phần: số phần của từng người, phần lẻ vẫn về mình', () => {
    const p = splitShares({ total: 300_000, mode: 'parts', myParts: 2, others: [{ name: 'Minh', parts: 1 }, { name: 'Lan', parts: 3 }], payer: null });
    expect(p).toMatchObject({ myShare: 100_000, shares: [50_000, 150_000] });
    const q = splitShares({ total: 100_000, mode: 'parts', myParts: 1, others: [{ name: 'Minh', parts: 2 }], payer: null });
    expect(q).toMatchObject({ myShare: 34_000, shares: [66_000] });
    const r = splitShares({ total: 100_000, mode: 'parts', myParts: 1, others: [{ name: 'Minh', parts: 2 }], payer: 'Minh' });
    expect(r).toMatchObject({ myShare: 34_000, shares: [66_000] });
    // Chia đều thì bỏ qua số phần đã nhập.
    expect(splitShares({ ...equal(90_000, ['Minh']), myParts: 5 }).myShare).toBe(45_000);
  });

  it('bất biến: tổng các phần đúng bằng hóa đơn, phần người khác là bội của bước, mình không bao giờ trả ít hơn phần chính xác', () => {
    let seed = 7;
    const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let k = 0; k < 400; k++) {
      const total = 1 + rand(5_000_000);
      const n = 1 + rand(6);
      const mode = rand(2) ? 'parts' : 'equal';
      const people = Array.from({ length: n }, (_, i) => ({ name: `P${i}`, parts: 1 + rand(4) }));
      const myParts = 1 + rand(4);
      const payer = rand(2) ? null : `P${rand(n)}`;
      const p = splitShares({ total, mode, myParts, others: people, payer });
      const all = (mode === 'equal' ? 1 : myParts) + people.reduce((s, o) => s + (mode === 'equal' ? 1 : o.parts), 0);
      const exact = (total * (mode === 'equal' ? 1 : myParts)) / all;
      expect(p.myShare + p.shares.reduce((s, x) => s + x, 0)).toBe(total);
      expect(p.myShare).toBeGreaterThanOrEqual(Math.floor(exact));
      expect(p.myShare - exact).toBeLessThan(p.step * all);
      for (const [i, s] of p.shares.entries()) {
        expect(s).toBeGreaterThanOrEqual(0);
        if (payer === null || people[i]!.name !== payer) expect(s % p.step).toBe(0);
      }
    }
  });

  it('khoản nợ tạo ra: mình trả thì mỗi người nợ mình phần của họ; người khác trả thì mình nợ người đó phần mình', () => {
    const mine = equal(100_000, ['Minh', 'Lan']);
    expect(splitDebts(mine, splitShares(mine))).toEqual([
      { person: 'Minh', direction: 'lent', amount: 33_000 },
      { person: 'Lan', direction: 'lent', amount: 33_000 },
    ]);
    const theirs = equal(150_000, ['Lan', ''], 'Lan');
    expect(splitDebts(theirs, splitShares(theirs))).toEqual([{ person: 'Lan', direction: 'borrowed', amount: 50_000 }]);
  });

  it('kiểm tra trước khi lưu: tên trống khi mình trả, trùng tên, "mình", người trả không có trong danh sách', () => {
    expect(splitProblem(equal(0, ['Minh']))).toBe('Nhập tổng số tiền.');
    expect(splitProblem(equal(90_000, []))).toBe('Thêm ít nhất một người cùng chia.');
    expect(splitProblem(equal(90_000, ['Minh', '']))).toBe('Nhập tên người còn lại để biết ai nợ mình.');
    expect(splitProblem(equal(90_000, ['', '']))).toBe('Nhập tên 2 người còn lại để biết ai nợ mình.');
    expect(splitProblem(equal(90_000, ['Minh', ' minh ']))).toBe('Tên "minh" bị trùng.');
    expect(splitProblem(equal(90_000, ['Minh', 'Mình']))).toBe('"Mình" là mình, không cần thêm.');
    expect(splitProblem(equal(90_000, ['Lan', ''], 'Lan'))).toBeNull(); // người khác trả: người còn lại không cần tên
    expect(splitProblem(equal(90_000, ['Lan'], 'Hoa'))).toBe('Chọn người đã trả.');
    expect(splitProblem(equal(90_000, ['Minh', 'Lan']))).toBeNull();
  });
});

describe('G-10 gộp ròng theo người (D-46)', () => {
  const debt = (id: string, person: string, direction: Debt['direction'], split = true, createdAt = 1): Debt => ({ id, person, direction, note: '', createdAt, split });

  it('nhiều lần chia hai chiều gộp thành một số ròng; khoản lẻ cũ trước', () => {
    const debts = [debt('mL', 'Minh', 'lent'), debt('mB', 'minh', 'borrowed', true, 2), debt('lL', 'Lan', 'lent')];
    const txs = [
      tx({ kind: 'lend', amount: 40_000, date: '2026-12-01', debtId: 'mL', note: 'Trà sữa' }),
      tx({ kind: 'lend', amount: 45_000, date: '2026-12-03', debtId: 'mL', note: 'Grab' }),
      tx({ kind: 'borrow', amount: 50_000, date: '2026-12-02', debtId: 'mB', note: 'Cơm' }),
      tx({ kind: 'lend', amount: 40_000, date: '2026-12-01', debtId: 'lL', note: 'Trà sữa' }),
    ];
    const nets = splitNets(debts, txs);
    expect(nets.map((p) => [p.person, p.owedToMe, p.iOwe, p.net])).toEqual([
      ['Lan', 40_000, 0, 40_000],
      ['minh', 85_000, 50_000, 35_000], // tên theo khoản mới nhất
    ]);
    expect(nets[1]!.items.map((i) => [i.date, i.note, i.direction, i.remaining])).toEqual([
      ['2026-12-01', 'Trà sữa', 'lent', 40_000],
      ['2026-12-02', 'Cơm', 'borrowed', 50_000],
      ['2026-12-03', 'Grab', 'lent', 45_000],
    ]);
    expect(splitTotals(nets)).toEqual({ owedToMe: 75_000, iOwe: 0 });
    expect(settleLines(nets[1]!)).toEqual([
      { debtId: 'mL', kind: 'collect', amount: 85_000 },
      { debtId: 'mB', kind: 'repay', amount: 50_000 },
    ]);
  });

  it('trả một phần trừ vào khoản cũ trước; trả đủ thì người đó ra khỏi danh sách; khoản vay thường không tính', () => {
    const debts = [debt('a', 'Minh', 'lent'), debt('b', 'Lan', 'borrowed'), debt('n', 'Minh', 'lent', false)];
    const txs = [
      tx({ kind: 'lend', amount: 40_000, date: '2026-12-01', debtId: 'a', note: 'Trà sữa' }),
      tx({ kind: 'lend', amount: 30_000, date: '2026-12-02', debtId: 'a', note: 'Bánh' }),
      tx({ kind: 'collect', amount: 50_000, date: '2026-12-03', debtId: 'a' }),
      tx({ kind: 'borrow', amount: 20_000, date: '2026-12-01', debtId: 'b' }),
      tx({ kind: 'repay', amount: 20_000, date: '2026-12-02', debtId: 'b' }),
      tx({ kind: 'lend', amount: 1_000_000, date: '2026-12-01', debtId: 'n' }),
    ];
    const nets = splitNets(debts, txs);
    expect(nets).toHaveLength(1);
    expect(nets[0]).toMatchObject({ person: 'Minh', owedToMe: 20_000, iOwe: 0, net: 20_000 });
    expect(nets[0]!.items).toEqual([expect.objectContaining({ note: 'Bánh', amount: 30_000, remaining: 20_000 })]);
  });

  it('trả dư (hoặc lần chia đã trả bị xóa): phần dư thành mình nợ lại, bù trừ với chiều kia; tất toán trả lại phần dư', () => {
    const debts = [debt('a', 'Minh', 'lent'), debt('b', 'Minh', 'borrowed')];
    const txs = [
      tx({ kind: 'collect', amount: 30_000, date: '2026-12-02', debtId: 'a' }), // khoản cho vay đã bị xóa
      tx({ kind: 'borrow', amount: 50_000, date: '2026-12-03', debtId: 'b', note: 'Cơm' }),
    ];
    const [minh] = splitNets(debts, txs);
    expect(minh).toMatchObject({ owedToMe: 0, iOwe: 80_000, net: -80_000 });
    expect(minh!.items.map((i) => [i.note, i.direction, i.remaining, !!i.credit])).toEqual([
      ['Tiền trả dư', 'borrowed', 30_000, true],
      ['Cơm', 'borrowed', 50_000, false],
    ]);
    expect(settleLines(minh!)).toEqual([
      { debtId: 'a', kind: 'lend', amount: 30_000 },
      { debtId: 'b', kind: 'repay', amount: 50_000 },
    ]);
    // Mình trả dư khoản đi vay: họ nợ lại mình, tất toán là họ trả lại (đi vay thêm trên cùng khoản).
    const [lan] = splitNets([debt('c', 'Lan', 'borrowed')], [tx({ kind: 'borrow', amount: 20_000, date: '2026-12-01', debtId: 'c' }), tx({ kind: 'repay', amount: 25_000, date: '2026-12-02', debtId: 'c' })]);
    expect(lan).toMatchObject({ owedToMe: 5_000, iOwe: 0, net: 5_000 });
    expect(settleLines(lan!)).toEqual([{ debtId: 'c', kind: 'borrow', amount: 5_000 }]);
  });

  it('nợ hai chiều bằng nhau: số ròng 0 nhưng vẫn hiện để bù trừ', () => {
    const nets = splitNets(
      [debt('a', 'Minh', 'lent'), debt('b', 'Minh', 'borrowed')],
      [tx({ kind: 'lend', amount: 30_000, date: '2026-12-01', debtId: 'a' }), tx({ kind: 'borrow', amount: 30_000, date: '2026-12-02', debtId: 'b' })],
    );
    expect(nets[0]).toMatchObject({ net: 0, owedToMe: 30_000, iOwe: 30_000 });
    expect(splitTotals(nets)).toEqual({ owedToMe: 0, iOwe: 0 });
  });

  it('tin nhắn nhắc: tổng và các khoản lẻ, khoản người đó trả trước ghi trừ', () => {
    const p: PersonNet = {
      person: 'Minh',
      owedToMe: 105_000,
      iOwe: 50_000,
      net: 55_000,
      open: [],
      items: [
        { txId: '1', date: '2026-12-01', note: 'Trà sữa', direction: 'lent', amount: 40_000, remaining: 20_000 },
        { txId: '2', date: '2026-12-02', note: 'Cơm', direction: 'borrowed', amount: 50_000, remaining: 50_000 },
        { txId: '3', date: '2026-12-03', note: '', direction: 'lent', amount: 85_000, remaining: 85_000 },
      ],
    };
    expect(reminderText(p)).toBe(
      [
        'Minh ơi, mình gửi lại mấy khoản chia tiền nhé:',
        '• 01/12 Trà sữa: 20.000 ₫ (còn lại của 40.000 ₫)',
        '• 02/12 Cơm (Minh trả trước): −50.000 ₫',
        '• 03/12 Chia tiền: 85.000 ₫',
        'Tổng: 55.000 ₫. Khi nào tiện thì chuyển mình nha, cảm ơn nhiều!',
      ].join('\n'),
    );
  });
});

describe('G-10 nhóm hay đi cùng (D-47)', () => {
  const split = (names: string[], createdAt: number): Split => ({
    id: `s${createdAt}`,
    date: '2026-12-01',
    note: '',
    total: 90_000,
    categoryId: 'an-uong',
    mode: 'equal',
    payer: null,
    myParts: 1,
    myShare: 30_000,
    members: names.map((name) => ({ name, parts: 1, amount: 30_000 })),
    createdAt,
  });

  it('cùng nhóm từ 2 lần trở lên mới gợi ý, không kể thứ tự và hoa thường; nhóm 1 người hay chưa tên không tính', () => {
    const splits = [split(['Minh', 'Lan'], 1), split(['lan', 'minh'], 2), split(['Minh', 'Hoa'], 3), split(['Minh'], 4), split(['Minh'], 5), split(['Minh', ''], 6), split(['Minh', ''], 7)];
    expect(suggestedGroups(splits, [])).toEqual([['lan', 'minh']]);
    expect(suggestedGroups([...splits, split(['Hoa', 'Minh'], 8)], [])).toEqual([['Hoa', 'Minh'], ['lan', 'minh']]);
  });

  it('nhóm đã lưu thì không gợi ý lại', () => {
    const saved: SplitGroup[] = [{ id: 'g', name: 'Cà phê', members: ['Minh', 'Lan'], createdAt: 9 }];
    expect(suggestedGroups([split(['Minh', 'Lan'], 1), split(['Lan', 'Minh'], 2)], saved)).toEqual([]);
  });

  it('người quen: gần đây trước, không trùng, bỏ "mình"; tên nhóm đặt sẵn', () => {
    const debts: Debt[] = [{ id: 'd', person: 'Chị Hoa', direction: 'lent', note: '', createdAt: 0 }];
    expect(knownPeople(debts, [split(['Minh', 'Lan'], 1), split(['Tú', 'minh', 'mình'], 5)], [])).toEqual(['Tú', 'minh', 'Lan', 'Chị Hoa']);
    expect(defaultGroupName(['Minh', 'Lan'])).toBe('Minh, Lan');
    expect(defaultGroupName(['A', 'B', 'C', 'D'])).toBe('A, B +2');
  });
});

describe('G-10 tách câu chia tiền trên máy (D-48)', () => {
  it('ba câu mẫu', () => {
    expect(parseSplitSentence('trà sữa 120 chia 3')).toEqual({ total: 120_000, note: 'trà sữa', count: 3, people: [], payer: null, dayOffset: 0 });
    expect(parseSplitSentence('grab 90 chia với Minh')).toEqual({ total: 90_000, note: 'grab', count: 2, people: ['Minh'], payer: null, dayOffset: 0 });
    expect(parseSplitSentence('Lan trả cơm 150 chia 3')).toEqual({ total: 150_000, note: 'cơm', count: 3, people: ['Lan'], payer: 'Lan', dayOffset: 0 });
  });

  it('cách nói khác: chia đôi, chia 4 người, nhiều tên, mình trả, người trả ở giữa câu, hôm qua', () => {
    expect(parseSplitSentence('lẩu 600k chia đôi')).toMatchObject({ total: 600_000, count: 2 });
    expect(parseSplitSentence('pizza 1tr2 chia 4 người')).toMatchObject({ total: 1_200_000, note: 'pizza', count: 4 });
    expect(parseSplitSentence('grab 90 chia với minh, Lan và chị Hoa')).toMatchObject({ count: 4, people: ['Minh', 'Lan', 'Chị Hoa'] });
    expect(parseSplitSentence('mình trả cơm 150 chia 3')).toMatchObject({ payer: null, note: 'cơm', count: 3 });
    expect(parseSplitSentence('cơm 150 Lan trả chia 3')).toMatchObject({ payer: 'Lan', note: 'cơm', total: 150_000, count: 3 });
    expect(parseSplitSentence('Lan trả trước cơm 150 chia với Minh')).toMatchObject({ payer: 'Lan', people: ['Lan', 'Minh'], count: 3 });
    expect(parseSplitSentence('hôm qua lẩu 600 chia 4')).toMatchObject({ dayOffset: -1, note: 'lẩu', count: 4 });
    expect(parseSplitSentence('trà sữa 120 chia đều')).toMatchObject({ count: null, people: [] });
    expect(parseSplitSentence('trà sữa 120 chia')).toBeNull(); // "chia" cuối câu: như "150 bộ chia", không phải câu chia tiền
    expect(parseSplitSentence('bánh 60 chia 2 với Minh')).toMatchObject({ count: 2, people: ['Minh'] });
    expect(parseSplitSentence('bánh 60 chia 2 với Minh, Lan')).toMatchObject({ count: 3 }); // tên nhiều hơn số người: theo tên
  });

  it('câu gõ không dấu: "tra sua" là trà sữa, "Lan tra com" là Lan trả', () => {
    expect(parseSplitSentence('tra sua 120 chia 3')).toMatchObject({ payer: null, note: 'tra sua' });
    expect(parseSplitSentence('Lan tra com 150 chia 3')).toMatchObject({ payer: 'Lan', note: 'com' });
  });

  it('không phải câu chia tiền: không có "chia", không có số tiền, chữ lạ sau "chia"', () => {
    expect(parseSplitSentence('phở 45')).toBeNull();
    expect(parseSplitSentence('chia 3')).toBeNull();
    expect(parseSplitSentence('cơm 50 chia tay với ai 3 lần')).toBeNull();
  });

  it('người trả ở cuối câu: "…chia với Minh, Lan trả", "…chia 3, Lan trả", "…chia 3 Lan trả"', () => {
    expect(parseSplitSentence('lẩu 600 chia với Minh, Lan trả')).toMatchObject({ payer: 'Lan', people: ['Lan', 'Minh'], count: 3 });
    expect(parseSplitSentence('lẩu 600 chia 3, Lan trả')).toMatchObject({ payer: 'Lan', people: ['Lan'], count: 3 });
    expect(parseSplitSentence('cơm 150 chia 3 Lan trả')).toMatchObject({ payer: 'Lan', count: 3, total: 150_000 });
    expect(parseSplitSentence('cơm 150 chia đôi với Lan, Lan trả trước')).toMatchObject({ payer: 'Lan', people: ['Lan'], count: 2 });
    expect(parseSplitSentence('lẩu 600 chia 4, mình trả')).toMatchObject({ payer: null, count: 4 });
  });

  it('người trả phải là tên người: chữ thường, tên đồ uống không dấu không thành người trả', () => {
    expect(parseSplitSentence('tiền nhà trả 6tr chia 3')).toMatchObject({ payer: null, total: 6_000_000, note: 'tiền nhà trả' });
    expect(parseSplitSentence('Tiền nhà trả 6tr chia 3')).toMatchObject({ payer: null });
    expect(parseSplitSentence('hong tra 60 chia 2')).toMatchObject({ payer: null, note: 'hong tra' });
    expect(parseSplitSentence('luc tra 45 chia 2')).toMatchObject({ payer: null });
    expect(parseSplitSentence('Lan mua tra 50 chia 2')).toMatchObject({ payer: null });
    expect(parseSplitSentence('chị Lan trả cơm 150 chia 3')).toMatchObject({ payer: 'Chị Lan', note: 'cơm' });
    expect(parseSplitSentence('lan trả cơm 150 chia 3')).toMatchObject({ payer: null });
    expect(parseSplitSentence('lan trả cơm 150 chia 3', { known: ['Lan'] })).toMatchObject({ payer: 'Lan', note: 'cơm' });
  });

  it('không có "với": chỉ nhận khi là tên người; "chia tay", "bộ chia" không phải câu chia tiền', () => {
    expect(parseSplitSentence('lẩu 600 chia Minh và Lan')).toMatchObject({ people: ['Minh', 'Lan'], count: 3 });
    expect(parseSplitSentence('lẩu 600 chia Minh, Lan')).toMatchObject({ people: ['Minh', 'Lan'], count: 3 });
    expect(parseSplitSentence('lẩu 500 chia tay')).toBeNull();
    expect(parseSplitSentence('150 bộ chia')).toBeNull();
    expect(parseSplitSentence('mua bộ chia 150')).toBeNull();
  });

  it('câu nhiều khoản: phần có chữ "chia" mà không phải chia tiền vẫn là khoản chi; ngày trong câu chia tiền áp cho phần sau', () => {
    expect(extractSplits('phở 45, mua bộ chia 150, grab 60')).toEqual({ rest: 'phở 45, mua bộ chia 150, grab 60', clauses: [], skipped: [] });
    expect(extractSplits('tiệc chia tay 500')).toEqual({ rest: 'tiệc chia tay 500', clauses: [], skipped: [] });
    expect(extractSplits('hôm qua lẩu 600 chia 4, grab 60')).toEqual({ rest: 'hôm qua grab 60', clauses: [{ text: 'hôm qua lẩu 600 chia 4', dayOffset: -1 }], skipped: [] });
    expect(extractSplits('lẩu 600 chia với Minh rồi về')).toEqual({ rest: 'về', clauses: [{ text: 'lẩu 600 chia với Minh', dayOffset: 0 }], skipped: [] });
    expect(extractSplits('lẩu 600 chia với Minh, cà phê')).toEqual({ rest: 'cà phê', clauses: [{ text: 'lẩu 600 chia với Minh', dayOffset: 0 }], skipped: [] });
    expect(extractSplits('lẩu 600 chia 3, Lan trả, phở 45')).toEqual({ rest: 'phở 45', clauses: [{ text: 'lẩu 600 chia 3, Lan trả', dayOffset: 0 }], skipped: [] });
    expect(extractSplits('Lan trả cơm 150, chia 3')).toEqual({ rest: '', clauses: [{ text: 'Lan trả cơm 150 chia 3', dayOffset: 0 }], skipped: [] });
    expect(extractSplits('lẩu 600 chia với minh, lan', { known: ['Minh', 'Lan'] }).clauses).toEqual([{ text: 'lẩu 600 chia với minh, lan', dayOffset: 0 }]);
  });

  it('ngày nằm ở phần ghép vào câu chia tiền vẫn áp cho câu đó và các phần sau; "chia 3" đứng riêng không thành khoản chi', () => {
    expect(extractSplits('Cơm 150, chia đôi hôm qua')).toEqual({ rest: '', clauses: [{ text: 'Cơm 150 chia đôi hôm qua', dayOffset: -1 }], skipped: [] });
    expect(extractSplits('Hôm qua cơm 150, chia 3, grab 60')).toEqual({
      rest: 'hôm qua grab 60',
      clauses: [{ text: 'Hôm qua cơm 150 chia 3', dayOffset: -1 }],
      skipped: [],
    });
    expect(extractSplits('Hôm qua cơm và canh 50 chia 2, grab 60').rest).toBe('hôm qua grab 60');
    expect(extractSplits('Hôm qua lẩu 600 chia 4, cơm 150, chia 3, grab 60')).toEqual({
      rest: 'hôm qua grab 60',
      clauses: [
        { text: 'Hôm qua lẩu 600 chia 4', dayOffset: -1 },
        { text: 'hôm qua cơm 150 chia 3', dayOffset: -1 },
      ],
      skipped: [],
    });
    expect(extractSplits('phở và, chia 3')).toMatchObject({ skipped: ['chia 3'] });
  });

  it('iOS viết hoa chữ đầu câu không dính vào tên người trả; câu có hai chữ "chia"', () => {
    expect(parseSplitSentence('Lẩu Minh trả 600 chia 4')).toMatchObject({ payer: 'Minh', note: 'Lẩu', total: 600_000 });
    expect(parseSplitSentence('Cơm Lan trả 150 chia 3')).toMatchObject({ payer: 'Lan', note: 'Cơm' });
    expect(parseSplitSentence('Minh Anh trả cơm 150 chia 3')).toMatchObject({ payer: 'Minh Anh' });
    expect(parseSplitSentence('Lẩu Minh Anh trả 600 chia 4', { known: ['Minh Anh'] })).toMatchObject({ payer: 'Minh Anh' });
    expect(parseSplitSentence('Tiệc chia tay 2tr chia 5')).toMatchObject({ total: 2_000_000, note: 'Tiệc chia tay', count: 5 });
    expect(parseSplitSentence('Mua bộ chia 150 chia 2')).toMatchObject({ total: 150_000, note: 'Mua bộ chia', count: 2 });
  });

  it('chữ "chia" sát dấu câu vẫn bị nhận ra để không gửi lên AI', () => {
    expect(mentionsSplitWord('lẩu 600k (chia với Minh)')).toBe(true);
    expect(mentionsSplitWord('lẩu 600 Chia: Minh, Lan')).toBe(true);
    expect(mentionsSplitWord('chìa khóa 50')).toBe(false);
    expect(mentionsSplitWord('phở 45')).toBe(false);
  });

  it('câu nhiều khoản: tách câu chia tiền ra, tên sau "chia với" không thành khoản lạ', () => {
    expect(extractSplits('phở 45, grab 90 chia với Minh, Lan')).toEqual({ rest: 'phở 45', clauses: [{ text: 'grab 90 chia với Minh, Lan', dayOffset: 0 }], skipped: [] });
    expect(extractSplits('grab 90 chia với Minh và Lan, tối phở 45')).toEqual({ rest: 'tối phở 45', clauses: [{ text: 'grab 90 chia với Minh, Lan', dayOffset: 0 }], skipped: [] });
    expect(extractSplits('cơm và canh 50 chia 2, cà phê 30')).toEqual({ rest: 'cà phê 30', clauses: [{ text: 'cơm và canh 50 chia 2', dayOffset: 0 }], skipped: [] });
    expect(extractSplits('hôm qua phở 45, lẩu 600 chia 4')).toEqual({ rest: 'hôm qua phở 45', clauses: [{ text: 'lẩu 600 chia 4', dayOffset: -1 }], skipped: [] });
    expect(extractSplits('sáng phở 45 và bánh mì 20, grab 60')).toEqual({ rest: 'sáng phở 45 và bánh mì 20, grab 60', clauses: [], skipped: [] });
    expect(parseSplitSentence(extractSplits('grab 90 chia với Minh và Lan').clauses[0]!.text)).toMatchObject({ people: ['Minh', 'Lan'], count: 3 });
  });
});

describe('D-60 tổng vay nợ dùng chung', () => {
  const debt = (id: string, person: string, direction: Debt['direction'], split: boolean): Debt => ({ id, person, direction, note: '', createdAt: 1, split });
  it('khoản vay thường tính từng khoản; chia tiền tính số ròng theo người như trang Chia tiền', () => {
    const debts = [debt('mL', 'Minh', 'lent', true), debt('mB', 'Minh', 'borrowed', true), debt('mo', 'MoMo', 'borrowed', false)];
    const txs = [
      tx({ kind: 'lend', amount: 85_000, date: '2026-12-01', debtId: 'mL' }),
      tx({ kind: 'borrow', amount: 50_000, date: '2026-12-02', debtId: 'mB' }),
      tx({ kind: 'borrow', amount: 20_000_000, date: '2026-12-02', debtId: 'mo' }),
    ];
    // Minh: cho 85k, nợ 50k → Minh còn nợ mình 35k; mình không nợ Minh. MoMo: nợ 20tr.
    expect(debtNetTotals(debts, txs, '2026-12-02')).toEqual({ lent: 35_000, borrowed: 20_000_000 });
  });

  it('khớp số của trang Chia tiền, cả khi trả dư thành nợ ngược', () => {
    const debts = [debt('a', 'Minh', 'lent', true), debt('b', ' minh ', 'borrowed', true), debt('c', 'Lan', 'borrowed', true), debt('d', 'Hà', 'lent', true)];
    const txs = [
      tx({ kind: 'lend', amount: 40_000, date: '2026-12-01', debtId: 'a' }),
      tx({ kind: 'borrow', amount: 70_000, date: '2026-12-01', debtId: 'b' }),
      tx({ kind: 'repay', amount: 10_000, date: '2026-12-02', debtId: 'b' }),
      tx({ kind: 'borrow', amount: 20_000, date: '2026-12-01', debtId: 'c' }),
      tx({ kind: 'repay', amount: 25_000, date: '2026-12-02', debtId: 'c' }),
      tx({ kind: 'lend', amount: 30_000, date: '2026-12-01', debtId: 'd' }),
      tx({ kind: 'collect', amount: 30_000, date: '2026-12-02', debtId: 'd' }),
    ];
    const page = splitTotals(splitNets(debts, txs));
    expect(debtNetTotals(debts, txs, '2026-12-02')).toEqual({ lent: page.owedToMe, borrowed: page.iOwe });
    expect(page).toEqual({ owedToMe: 5_000, iOwe: 20_000 });
  });
});

describe('v0.16.3: hàng "Chia tiền" ở đầu trang Vay nợ', () => {
  const debt = (id: string, person: string, direction: Debt['direction']): Debt => ({ id, person, direction, note: '', createdAt: 1, split: true });

  it('chưa chia lần nào: chỉ cách ghi', () => {
    expect(splitRowText(false, [])).toBe('Ghi khoản chung rồi bấm Chia ở màn Ghi');
  });

  it('số người và hai số ròng lấy đúng từ splitNets, splitTotals như trang Chia tiền', () => {
    const debts = [debt('m', 'Minh', 'lent'), debt('l', 'Lan', 'lent'), debt('h', 'Hà', 'lent')];
    const txs = [
      tx({ kind: 'lend', amount: 100_000, date: '2026-12-01', debtId: 'm' }),
      tx({ kind: 'lend', amount: 100_000, date: '2026-12-01', debtId: 'l' }),
      tx({ kind: 'lend', amount: 50_000, date: '2026-12-01', debtId: 'h' }),
    ];
    const nets = splitNets(debts, txs);
    expect(splitRowText(true, nets)).toBe('3 người · người khác nợ mình 250k');
    // Mình nợ: chỉ chiều mình nợ.
    expect(splitRowText(true, splitNets([debt('b', 'Lan', 'borrowed')], [tx({ kind: 'borrow', amount: 120_000, date: '2026-12-01', debtId: 'b' })]))).toBe(
      '1 người · mình nợ 120k',
    );
  });

  it('hai chiều với hai người khác nhau: nói cả hai số, như hai số đầu trang Chia tiền', () => {
    const debts = [debt('m', 'Minh', 'lent'), debt('l', 'Lan', 'borrowed')];
    const txs = [tx({ kind: 'lend', amount: 250_000, date: '2026-12-01', debtId: 'm' }), tx({ kind: 'borrow', amount: 120_000, date: '2026-12-01', debtId: 'l' })];
    const nets = splitNets(debts, txs);
    expect(splitTotals(nets)).toEqual({ owedToMe: 250_000, iOwe: 120_000 });
    expect(splitRowText(true, nets)).toBe('2 người · người khác nợ mình 250k · mình nợ 120k');
  });

  it('đã trả đủ hết: "Đã xong"; còn khoản hai chiều bằng nhau: "bù trừ hết"', () => {
    const debts = [debt('m', 'Minh', 'lent')];
    const paid = [tx({ kind: 'lend', amount: 40_000, date: '2026-12-01', debtId: 'm' }), tx({ kind: 'collect', amount: 40_000, date: '2026-12-02', debtId: 'm' })];
    expect(splitRowText(true, splitNets(debts, paid))).toBe('Đã xong');
    const even = splitNets(
      [debt('a', 'Minh', 'lent'), debt('b', 'Minh', 'borrowed')],
      [tx({ kind: 'lend', amount: 30_000, date: '2026-12-01', debtId: 'a' }), tx({ kind: 'borrow', amount: 30_000, date: '2026-12-02', debtId: 'b' })],
    );
    expect(splitRowText(true, even)).toBe('1 người · bù trừ hết');
  });
});

describe('Chữ "với" trong câu chia tiền (bản soát v0.14)', () => {
  it('"chia 3 với Minh", "chia đều với Minh", "chia đôi với Lan" đọc như trước v0.14', () => {
    expect(extractSplits('lẩu 600 chia 3 với Minh')).toEqual({ rest: '', clauses: [{ text: 'lẩu 600 chia 3 với Minh', dayOffset: 0 }], skipped: [] });
    expect(parseSplitSentence('lẩu 600 chia 3 với Minh')).toMatchObject({ total: 600_000, count: 3, people: ['Minh'] });
    expect(extractSplits('grab 90 chia đều với Minh').clauses).toEqual([{ text: 'grab 90 chia đều với Minh', dayOffset: 0 }]);
    expect(parseSplitSentence('grab 90 chia đều với Minh')).toMatchObject({ total: 90_000, count: 2, people: ['Minh'] });
    expect(extractSplits('lẩu 600 chia đôi với Lan').clauses).toEqual([{ text: 'lẩu 600 chia đôi với Lan', dayOffset: 0 }]);
    expect(parseSplitSentence('lẩu 600 chia đôi với Lan')).toMatchObject({ count: 2, people: ['Lan'] });
  });
  it('câu nhiều khoản: tên sau "với … và …" vẫn thuộc câu chia tiền', () => {
    const r = extractSplits('phở 45, lẩu 600 chia 3 với Minh và Lan');
    expect(r).toEqual({ rest: 'phở 45', clauses: [{ text: 'lẩu 600 chia 3 với Minh, Lan', dayOffset: 0 }], skipped: [] });
    expect(parseSplitSentence(r.clauses[0]!.text)).toMatchObject({ count: 3, people: ['Minh', 'Lan'] });
  });
  it('extractSplits không tách ở "với", "còn": phần còn lại giữ nguyên để bộ tách câu đọc', () => {
    expect(extractSplits('cơm 35 với canh 10, lẩu 600 chia 3')).toEqual({ rest: 'cơm 35 với canh 10', clauses: [{ text: 'lẩu 600 chia 3', dayOffset: 0 }], skipped: [] });
    expect(extractSplits('cơm 35 còn nước 8, grab 90 chia đôi')).toMatchObject({ rest: 'cơm 35 còn nước 8' });
  });
  it('"lẩu 1.200 chia 4": tổng là 1.200 ₫ như bộ tách câu, kèm cờ chưa chắc (M-23)', () => {
    expect(parseSplitSentence('lẩu 1.200 chia 4')).toMatchObject({ total: 1_200, count: 4, unsure: true });
    expect(parseSplitSentence('lẩu 600 chia 4')).not.toHaveProperty('unsure');
  });
});
