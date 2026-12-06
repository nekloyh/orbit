/**
 * G-10 Chia tiền: ghi một lần chia, hoàn tác, tất toán từng người, nhóm.
 * Tách khỏi repo.ts để gói chính không mang phần này (chỉ màn Chia tiền và bảng Chia dùng, đều tải sau).
 */
import { type SettleKind, type SplitInput, personKey, splitDebts, splitProblem, splitShares } from '../domain/split';
import { newId } from '../domain/text';
import type { Debt, Split, SplitGroup, SplitMode, Transaction } from '../domain/types';
import { addTransaction, putTransactions, removeTransactions } from './repo';
import { db } from './schema';

export interface NewSplit {
  date: string;
  note: string;
  total: number;
  categoryId: string;
  walletId: string;
  mode: SplitMode;
  myParts: number;
  others: { name: string; parts: number }[];
  payer: string | null;
}

/**
 * Ghi một lần chia (D-44, D-45) trong một giao dịch Dexie:
 * - khoản chi phần mình (số duy nhất tính vào chi tiêu, ngân sách, thống kê);
 * - mình trả: mỗi người một khoản cho vay đúng phần của họ; người khác trả: một khoản đi vay phần mình với người đó.
 * Khoản vay đi vào sổ Chia tiền của người đó (mỗi người mỗi chiều một khoản, cộng dồn qua các lần chia).
 */
export async function createSplit(input: NewSplit, now = Date.now()): Promise<{ split: Split; txs: Transaction[] }> {
  const others = input.others.map((o) => ({ name: o.name.trim().replace(/\s+/g, ' '), parts: input.mode === 'equal' ? 1 : Math.max(1, Math.round(o.parts)) }));
  // Tổng làm tròn về đồng trước khi kiểm: tổng 0,4 đồng là chưa nhập tổng, không phải lần chia 0 đồng.
  const total = Number.isFinite(input.total) ? Math.round(input.total) : 0;
  const shape: SplitInput = { total, mode: input.mode, myParts: input.mode === 'equal' ? 1 : Math.max(1, Math.round(input.myParts)), others, payer: input.payer?.trim() || null };
  const problem = splitProblem(shape);
  if (problem) throw new Error(problem);
  const plan = splitShares(shape);
  const split: Split = {
    id: newId(),
    date: input.date,
    note: input.note.trim(),
    total,
    categoryId: input.categoryId,
    mode: input.mode,
    payer: shape.payer,
    myParts: shape.myParts,
    myShare: plan.myShare,
    members: others.map((o, i) => ({ ...o, amount: plan.shares[i]! })),
    createdAt: now,
  };
  const txs = await db.transaction('rw', [db.splits, db.debts, db.transactions, db.dayMarks, db.settings], async () => {
    await db.splits.add(split);
    const out: Transaction[] = [];
    const base = { date: split.date, note: split.note, walletId: input.walletId, splitId: split.id };
    out.push(await addTransaction({ ...base, kind: 'expense', amount: plan.myShare, categoryId: split.categoryId }, now));
    const debts = await db.debts.toArray();
    for (const [i, d] of splitDebts(shape, plan).entries()) {
      let debt = debts
        .filter((x) => x.split && x.direction === d.direction && personKey(x.person) === personKey(d.person))
        .sort((a, b) => b.createdAt - a.createdAt)[0];
      if (!debt) {
        debt = { id: newId(), person: d.person, direction: d.direction, note: 'Chia tiền', createdAt: now, split: true } satisfies Debt;
        await db.debts.add(debt);
        debts.push(debt);
      }
      const kind = d.direction === 'lent' ? 'lend' : 'borrow';
      out.push(await addTransaction({ ...base, kind, amount: d.amount, categoryId: null, debtId: debt.id }, now + 1 + i));
    }
    return out;
  });
  return { split, txs };
}

/**
 * Hoàn tác một lần chia: xóa mọi giao dịch của lần chia, bản ghi lần chia, và khoản vay chia tiền không còn giao dịch nào.
 * Trả lại những gì đã xóa để khôi phục (Xóa cả lần chia ở Sửa giao dịch có Hoàn tác).
 */
export async function deleteSplit(splitId: string): Promise<{ split?: Split; txs: Transaction[]; debts: Debt[] }> {
  return db.transaction('rw', [db.splits, db.debts, db.transactions, db.dayMarks], async () => {
    const txs = await db.transactions.where('splitId').equals(splitId).toArray();
    const split = await db.splits.get(splitId);
    await removeTransactions(txs);
    await db.splits.delete(splitId);
    const debts: Debt[] = [];
    for (const debtId of new Set(txs.flatMap((t) => (t.debtId ? [t.debtId] : [])))) {
      const debt = await db.debts.get(debtId);
      if (debt?.split && (await db.transactions.where('debtId').equals(debtId).count()) === 0) {
        await db.debts.delete(debtId);
        debts.push(debt);
      }
    }
    return { split, txs, debts };
  });
}

/**
 * Hoàn tác deleteSplit, trong một giao dịch Dexie. D-45: mỗi người mỗi chiều một khoản chia tiền. Trong lúc thông báo
 * Hoàn tác còn hiện mà đã chia lần mới với cùng người, cùng chiều, lần chia mới đã tạo khoản chia tiền mới (khoản cũ đã bị
 * xóa vì hết giao dịch): khi đó các khoản của lần chia được khôi phục gắn vào khoản đang có, không dựng lại khoản cũ.
 */
export async function restoreSplit(removed: { split?: Split; txs: Transaction[]; debts: Debt[] }): Promise<void> {
  await db.transaction('rw', [db.splits, db.debts, db.transactions, db.dayMarks], async () => {
    const current = (await db.debts.toArray()).filter((d) => d.split);
    const moved = new Map<string, string>();
    for (const d of removed.debts) {
      const same = current
        .filter((x) => x.id !== d.id && x.direction === d.direction && personKey(x.person) === personKey(d.person))
        .sort((a, b) => b.createdAt - a.createdAt)[0];
      if (same) moved.set(d.id, same.id);
      else await db.debts.put(d);
    }
    if (removed.split) await db.splits.put(removed.split);
    await putTransactions(removed.txs.map((t) => (t.debtId && moved.has(t.debtId) ? { ...t, debtId: moved.get(t.debtId)! } : t)));
  });
}

/**
 * "Đã nhận đủ" / "Trả hết" (D-46): thu đủ phần người đó nợ, trả đủ phần mình nợ, cùng ví và ngày.
 * Tiền đi qua ví đúng bằng số ròng. Trả về các khoản đã ghi để hoàn tác một lần.
 */
export async function settleSplitPerson(
  lines: { debtId: string; kind: SettleKind; amount: number }[],
  date: string,
  walletId: string,
  now = Date.now(),
): Promise<Transaction[]> {
  return db.transaction('rw', [db.debts, db.transactions, db.dayMarks, db.settings], async () => {
    const out: Transaction[] = [];
    for (const [i, l] of lines.entries()) {
      if (l.amount <= 0) continue;
      const debt = await db.debts.get(l.debtId);
      if (!debt) continue;
      const note = {
        collect: `${debt.person} trả tiền chia`,
        repay: `Trả ${debt.person} tiền chia`,
        lend: `Trả lại ${debt.person} tiền dư`,
        borrow: `${debt.person} trả lại tiền dư`,
      }[l.kind];
      out.push(await addTransaction({ kind: l.kind, amount: l.amount, categoryId: null, date, debtId: l.debtId, note, walletId }, now + i));
    }
    return out;
  });
}

export async function saveSplitGroup(input: { id?: string; name: string; members: string[] }, now = Date.now()): Promise<SplitGroup> {
  const byKey = new Map<string, string>();
  for (const raw of input.members) {
    const m = raw.trim().replace(/\s+/g, ' ');
    if (m && !byKey.has(personKey(m))) byKey.set(personKey(m), m); // giữ cách viết lần đầu
  }
  const members = [...byKey.values()];
  const old = input.id ? await db.splitGroups.get(input.id) : undefined;
  const group: SplitGroup = { id: old?.id ?? newId(), name: input.name.trim() || members.join(', '), members, createdAt: old?.createdAt ?? now };
  await db.splitGroups.put(group);
  return group;
}

export async function deleteSplitGroup(id: string): Promise<SplitGroup | undefined> {
  const g = await db.splitGroups.get(id);
  if (g) await db.splitGroups.delete(id);
  return g;
}

export async function restoreSplitGroup(g: SplitGroup): Promise<void> {
  await db.splitGroups.put(g);
}
