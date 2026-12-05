import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportBackup, importBackup, parseBackupText } from '../db/backup';
import fixture from '../db/fixtures/backup-v2.json';
import { REV_ID, type TxChangeBatch, onTransactionsChanged } from '../db/ledgerSums';
import * as repo from '../db/repo';
import { db } from '../db/schema';
import { DEFAULT_CATEGORIES } from '../domain/defaults';
import { NoteIndex } from '../domain/noteIndex';
import { historyCategory } from '../domain/parseLine';
import { noteSuggestions } from '../domain/suggest';
import { normalizeText } from '../domain/text';
import type { Transaction, TxKind } from '../domain/types';
import { ensureNoteIndex, readyNoteIndex } from './noteIndex';
import { reset as resetNoteIndex } from './noteIndexStore';

const NOTES = ['phở', 'Phở', 'pho bo', 'phở bò', 'trà sữa', 'tra sua', 'cà phê', 'grab', 'đi chợ', 'di cho', 'lương', ''];
const KINDS: TxKind[] = ['expense', 'expense', 'income', 'refund', 'save'];
const CATS = ['an-uong', 'ca-phe', 'di-lai', 'luong', null];
const QUERIES = ['p', 'ph', 'pho', 'phở b', 't', 'tra', 'c', 'ca p', 'g', 'di', 'đi c', 'l', 'luo', 'o', 'a'];

let seq = 0;
function rng(seed: number) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}
const r = rng(5);
const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
function randomTx(id = `t${Math.floor(r() * 1e9).toString(36)}`): Transaction {
  seq++;
  return {
    id,
    kind: pick(KINDS),
    amount: Math.round(r() * 100) * 1000,
    categoryId: pick(CATS),
    walletId: 'cash',
    ...(r() < 0.1 ? { goalId: 'g1' } : {}),
    note: pick(NOTES),
    date: pick(['2026-11-01', '2026-11-02', '2026-12-01']),
    createdAt: seq,
    updatedAt: seq,
  };
}

/** Đợi sự kiện `complete` của IndexedDB và các lệnh nối sau. */
const settle = () => new Promise((res) => setTimeout(res, 5));

/** Chỉ mục đang dùng cho đúng kết quả của hàm cũ trên cả bảng (đọc lại bảng như một bản dựng mới). */
async function expectIndexMatches(step: string): Promise<void> {
  await settle();
  const index = readyNoteIndex()!;
  const txs = await db.transactions.toArray();
  expect(index.size, `${step}: số dòng`).toBe(txs.length);
  for (const q of QUERIES) expect(index.suggest(q, DEFAULT_CATEGORIES, 1000), `${step}: "${q}"`).toEqual(noteSuggestions(q, txs, DEFAULT_CATEGORIES, 1000));
  const active = new Set(DEFAULT_CATEGORIES.map((c) => c.id));
  for (const n of NOTES) {
    const key = normalizeText(n);
    expect(index.historyCategory(key, active), `${step}: danh mục "${n}"`).toBe(historyCategory(key, txs, active));
  }
}

beforeEach(async () => {
  resetNoteIndex();
  await repo.wipeAllData();
  await db.transactions.bulkAdd(Array.from({ length: 60 }, () => randomTx()));
  await ensureNoteIndex();
});

afterEach(() => {
  resetNoteIndex();
  vi.restoreAllMocks();
});

describe('F2 luồng thay đổi của middleware', () => {
  it('chỉ phát khi giao dịch IndexedDB hoàn tất; giao dịch hủy không phát và chỉ mục không đổi', async () => {
    const got: TxChangeBatch[] = [];
    const stop = onTransactionsChanged((b) => got.push(b));
    const before = readyNoteIndex()!.suggest('p', DEFAULT_CATEGORIES, 1000);
    await db
      .transaction('rw', db.transactions, async () => {
        await db.transactions.add(randomTx('huy-1'));
        await db.transactions.put({ ...randomTx('huy-2'), note: 'phở' });
        await db.transactions.clear();
        throw new Error('hủy');
      })
      .catch(() => undefined);
    await settle();
    expect(got).toEqual([]);
    expect(readyNoteIndex()!.suggest('p', DEFAULT_CATEGORIES, 1000)).toEqual(before);
    await expectIndexMatches('sau giao dịch hủy');

    const t = randomTx('xong-1');
    await db.transactions.add(t);
    await settle();
    expect(got).toHaveLength(1);
    expect(got[0]!.changes).toEqual([{ new: t }]);
    expect(got[0]!.rev).toBe(got[0]!.from + 1);
    expect(got[0]!.rev).toBe((await db.ledgerSums.get(REV_ID))!.value);
    stop();
  });

  it('mọi đường ghi giữ chỉ mục đang nghe bằng chỉ mục dựng lại từ đầu', async () => {
    const ids = async () => (await db.transactions.toCollection().primaryKeys()) as string[];
    const some = async () => pick(await ids());
    const ops: [string, () => Promise<unknown>][] = [
      ['add', () => db.transactions.add(randomTx())],
      ['bulkAdd', () => db.transactions.bulkAdd([randomTx(), randomTx(), randomTx()])],
      ['put mới', () => db.transactions.put(randomTx())],
      ['put đè', async () => db.transactions.put(randomTx(await some()))],
      ['bulkPut', async () => db.transactions.bulkPut([randomTx(await some()), randomTx(), randomTx(await some())])],
      ['update ghi chú', async () => db.transactions.update(await some(), { note: pick(NOTES) })],
      ['update danh mục, quỹ', async () => db.transactions.update(await some(), { categoryId: pick(CATS), goalId: pick(['g1', undefined]) })],
      ['repo.updateTransaction', async () => repo.updateTransaction(await some(), { note: pick(NOTES), kind: pick(KINDS) })],
      ['delete', async () => db.transactions.delete(await some())],
      ['bulkDelete', async () => db.transactions.bulkDelete([await some(), await some(), 'khong-co'])],
      ['where().delete()', () => db.transactions.where('date').equals('2026-11-02').delete()],
      ['khoảng khóa chính .delete() (deleteRange)', () => db.transactions.where(':id').between('t4', 't8').delete()],
      ['where(note).delete()', () => db.transactions.filter((t) => t.note === 'grab').delete()],
      ['nhiều lệnh trong một giao dịch', () =>
        db.transaction('rw', db.transactions, db.dayMarks, async () => {
          const t = randomTx();
          await db.transactions.add(t);
          await db.transactions.update(t.id, { note: 'phở bò' });
          await db.dayMarks.put({ date: '2026-12-01', noSpend: true });
          await db.transactions.delete(t.id);
          await db.transactions.add(randomTx());
        })],
      ['chỉ ghi dayMarks', () => db.dayMarks.put({ date: '2026-12-02', noSpend: true })],
      ['clear() rồi thêm lại', async () => {
        await db.transactions.clear();
        await db.transactions.bulkAdd(Array.from({ length: 20 }, () => randomTx()));
      }],
      ['khôi phục file sao lưu', () => importBackup(parseBackupText(JSON.stringify(fixture)))],
      ['xóa toàn bộ dữ liệu', async () => {
        await repo.wipeAllData();
        await db.transactions.bulkAdd(Array.from({ length: 10 }, () => randomTx()));
      }],
    ];
    const first = readyNoteIndex();
    for (let step = 0; step < 80; step++) {
      const [name, op] = ops[step < ops.length ? step : Math.floor(r() * ops.length)]!;
      await op();
      await expectIndexMatches(`bước ${step}: ${name}`);
    }
    // Không lần ghi nào trên kết nối này làm chỉ mục phải dựng lại (rev luôn theo kịp).
    await ensureNoteIndex();
    expect(readyNoteIndex()).toBe(first);
    await exportBackup();
  });

  it('thẻ khác ghi (không qua kết nối này): lần chọn ô ghi chú sau dựng lại', async () => {
    const first = readyNoteIndex();
    // Giả một thẻ khác: ghi thẳng IndexedDB một giao dịch và tăng rev như middleware bên đó sẽ làm.
    const t = { ...randomTx('the-khac'), kind: 'expense' as const, categoryId: 'an-uong', note: 'bánh xèo', goalId: undefined };
    const rev = (await db.ledgerSums.get(REV_ID))!.value;
    const idb = db.backendDB();
    await new Promise<void>((res, rej) => {
      const tx = idb.transaction(['transactions', 'ledgerSums'], 'readwrite');
      tx.objectStore('transactions').put(t);
      tx.objectStore('ledgerSums').put({ id: REV_ID, value: rev + 1 });
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    expect(readyNoteIndex()!.suggest('banh xeo', DEFAULT_CATEGORIES)).toEqual([]);
    await ensureNoteIndex();
    expect(readyNoteIndex()).not.toBe(first);
    expect(readyNoteIndex()!.suggest('banh xeo', DEFAULT_CATEGORIES)[0]).toMatchObject({ note: 'bánh xèo', count: 1 });
    await expectIndexMatches('sau khi dựng lại');
  });

  it('thẻ khác ghi rồi kết nối này ghi tiếp: luồng thay đổi thấy hụt rev và tự dựng lại', async () => {
    const rev = (await db.ledgerSums.get(REV_ID))!.value;
    const idb = db.backendDB();
    await new Promise<void>((res) => {
      const tx = idb.transaction(['transactions', 'ledgerSums'], 'readwrite');
      tx.objectStore('transactions').put({ ...randomTx('the-khac-2'), note: 'bánh xèo' });
      tx.objectStore('ledgerSums').put({ id: REV_ID, value: rev + 1 });
      tx.oncomplete = () => res();
    });
    await db.transactions.add(randomTx());
    await settle();
    await ensureNoteIndex();
    await expectIndexMatches('sau khi tự dựng lại');
  });

  it('ghi xen giữa lúc đang dựng (nhiều trang): chỉ mục vẫn đúng', async () => {
    resetNoteIndex();
    await db.transactions.bulkAdd(Array.from({ length: 12_000 }, () => randomTx()));
    const building = ensureNoteIndex();
    const writes = (async () => {
      for (let i = 0; i < 30; i++) {
        const keys = (await db.transactions.limit(50).primaryKeys()) as string[];
        await db.transactions.put(randomTx(pick(keys)));
        await db.transactions.delete(pick(keys));
        await db.transactions.add(randomTx(`zz${i}`));
        await db.transactions.add(randomTx(`00${i}`));
      }
    })();
    await Promise.all([building, writes]);
    await expectIndexMatches('sau khi dựng xen ghi');
  }, 30_000);

  it('đọc rev sau khi dựng bị lỗi: bản vừa dựng thôi nghe, lần ghi sau chỉ áp một lần', async () => {
    resetNoteIndex();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const orig = db.ledgerSums.get.bind(db.ledgerSums);
    let calls = 0;
    const spy = vi
      .spyOn(db.ledgerSums, 'get')
      .mockImplementation(((k: string) => (++calls === 2 ? Promise.reject(new Error('lỗi đọc')) : orig(k))) as never);
    await ensureNoteIndex();
    expect(readyNoteIndex()).toBeNull();
    spy.mockRestore();
    await ensureNoteIndex();
    const add = vi.spyOn(NoteIndex.prototype, 'add');
    await db.transactions.add(randomTx('mot-lan'));
    await settle();
    expect(add).toHaveBeenCalledTimes(1);
  });

  it('thẻ khác ghi trong lúc đang so rev ở lần chọn ô ghi chú: vẫn dựng lại ngay, không chờ lần chọn sau', async () => {
    const first = readyNoteIndex();
    const rev = (await db.ledgerSums.get(REV_ID))!.value;
    await new Promise<void>((res) => {
      const tx = db.backendDB().transaction(['transactions', 'ledgerSums'], 'readwrite');
      tx.objectStore('transactions').put({ ...randomTx('the-khac-3'), kind: 'expense', categoryId: 'an-uong', note: 'bánh xèo', goalId: undefined });
      tx.objectStore('ledgerSums').put({ id: REV_ID, value: rev + 1 });
      tx.oncomplete = () => res();
    });
    const write = db.transactions.add(randomTx());
    const focus = ensureNoteIndex();
    await Promise.all([write, focus]);
    await settle();
    await settle();
    expect(readyNoteIndex()).not.toBe(first);
    expect(readyNoteIndex()!.suggest('banh xeo', DEFAULT_CATEGORIES)).toHaveLength(1);
  });

  it('rev không đổi nhưng số dòng lệch (kết nối không qua middleware): lần chọn ô ghi chú dựng lại và cảnh báo', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await new Promise<void>((res) => {
      const tx = db.backendDB().transaction(['transactions'], 'readwrite');
      tx.objectStore('transactions').put({ ...randomTx('v014'), kind: 'expense', categoryId: 'an-uong', note: 'bánh xèo', goalId: undefined });
      tx.oncomplete = () => res();
    });
    await ensureNoteIndex();
    expect(warn).toHaveBeenCalled();
    expect(readyNoteIndex()!.suggest('banh xeo', DEFAULT_CATEGORIES)).toHaveLength(1);
    await expectIndexMatches('sau khi tự kiểm số dòng');
  });
});
