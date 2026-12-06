/**
 * G-10 Chia tiền nhanh, phần tính thuần (không đụng IndexedDB):
 * - chia đều hoặc theo phần, làm tròn tới 1.000 ₫, phần lẻ mình chịu (D-43);
 * - số ròng theo từng người qua nhiều lần chia, cả hai chiều (họ nợ mình, mình nợ họ) (D-46);
 * - gợi ý nhóm hay đi cùng (D-47), tin nhắn nhắc khéo.
 * Tách câu "trà sữa 120 chia 3" nằm ở splitSentence.ts để gói chính không phải mang bộ tách câu.
 */
import { formatDM } from './dates';
import { personKey } from './ledgers';
import { formatCompact, formatVND } from './money';
import type { Debt, DebtDirection, Split, SplitGroup, SplitMode, Transaction } from './types';

export { personKey };

export function samePerson(a: string, b: string): boolean {
  return personKey(a) === personKey(b);
}

/** Chữ người nói dùng để chỉ chính mình: không thêm làm người cùng chia, "mình trả" là mình trả. */
const ME_WORDS = new Set(['mình', 'tôi', 'tui', 'tớ', 'tao', 'mk']);

export function isMe(name: string): boolean {
  return ME_WORDS.has(personKey(name));
}

export interface SplitInput {
  total: number;
  mode: SplitMode;
  /** Số phần của mình (chia theo phần); chia đều thì mỗi người một phần. */
  myParts: number;
  others: { name: string; parts: number }[];
  /** null: mình trả; còn lại: tên người trả (phải là một người trong `others`). */
  payer: string | null;
}

export interface SplitPlan {
  myShare: number;
  /** Phần của từng người khác, cùng thứ tự `others`. Người khác trả: người trả nhận phần còn lại của hóa đơn. */
  shares: number[];
  /** Phần lẻ mình chịu thêm so với chia chính xác (đã làm tròn tới đồng). */
  extra: number;
  /** Bước làm tròn: 1.000 ₫; mỗi phần dưới 1.000 ₫ thì chia tới đồng. */
  step: number;
}

function weightOf(mode: SplitMode, parts: number): number {
  return mode === 'equal' ? 1 : Math.max(1, Math.round(Number.isFinite(parts) ? parts : 1));
}

/**
 * Chia một hóa đơn (D-43).
 * Mình trả: phần người khác làm tròn xuống tới 1.000 ₫, mình gánh phần còn lại (phần lẻ mình chịu).
 * Người khác trả: phần mình làm tròn lên tới 1.000 ₫ (không quá tổng); người trả nhận phần còn lại.
 */
export function splitShares(input: SplitInput): SplitPlan {
  const total = Math.max(0, Math.round(input.total));
  const mine = weightOf(input.mode, input.myParts);
  const weights = input.others.map((o) => weightOf(input.mode, o.parts));
  const all = mine + weights.reduce((s, w) => s + w, 0);
  const step = total >= 1_000 * all ? 1_000 : 1;
  const down = (w: number) => Math.floor((total * w) / (all * step)) * step;
  const shares = weights.map(down);
  let myShare: number;
  if (input.payer === null) {
    myShare = total - shares.reduce((s, x) => s + x, 0);
  } else {
    myShare = Math.min(total, Math.ceil((total * mine) / (all * step)) * step);
    const payer = input.others.findIndex((o) => samePerson(o.name, input.payer!));
    if (payer >= 0) shares[payer] = total - myShare - shares.reduce((s, x, i) => (i === payer ? s : s + x), 0);
  }
  return { myShare, shares, extra: Math.round(myShare - (total * mine) / all), step };
}

/** Vì sao chưa lưu được; null là lưu được. */
export function splitProblem(input: SplitInput): string | null {
  if (!(input.total > 0)) return 'Nhập tổng số tiền.';
  if (input.others.length === 0) return 'Thêm ít nhất một người cùng chia.';
  const seen = new Set<string>();
  for (const o of input.others) {
    const name = o.name.trim();
    if (!name) continue;
    if (isMe(name)) return `"${name}" là mình, không cần thêm.`;
    if (seen.has(personKey(name))) return `Tên "${name}" bị trùng.`;
    seen.add(personKey(name));
  }
  if (input.payer === null) {
    const missing = input.others.filter((o) => !o.name.trim()).length;
    if (missing) return `Nhập tên ${missing === 1 ? 'người' : `${missing} người`} còn lại để biết ai nợ mình.`;
  } else if (!input.others.some((o) => o.name.trim() && samePerson(o.name, input.payer!))) {
    return 'Chọn người đã trả.';
  }
  return null;
}

/** Khoản nợ mà lần chia tạo ra: mình trả thì mỗi người nợ mình phần của họ; người khác trả thì mình nợ người đó phần mình. */
export function splitDebts(input: SplitInput, plan: SplitPlan): { person: string; direction: DebtDirection; amount: number }[] {
  if (input.payer !== null) return plan.myShare > 0 ? [{ person: input.payer.trim(), direction: 'borrowed', amount: plan.myShare }] : [];
  return input.others.flatMap((o, i) => (plan.shares[i]! > 0 ? [{ person: o.name.trim(), direction: 'lent' as const, amount: plan.shares[i]! }] : []));
}

// ---------- Số ròng theo người ----------

/** Một khoản lẻ còn mở của sổ Chia tiền. */
export interface SplitItem {
  txId: string;
  date: string;
  note: string;
  /** lent: người đó nợ mình; borrowed: mình nợ người đó. */
  direction: DebtDirection;
  amount: number;
  /** Phần còn lại sau khi trừ các lần trả; tiền trả trừ vào khoản cũ trước. */
  remaining: number;
  /** Tiền trả dư trên khoản chia tiền (trả nhiều hơn số nợ, hoặc lần chia đã trả bị xóa): tính sang chiều ngược lại. */
  credit?: boolean;
}

export interface PersonNet {
  person: string;
  owedToMe: number;
  iOwe: number;
  /** > 0: người đó nợ mình; < 0: mình nợ người đó. */
  net: number;
  /**
   * Khoản vay chia tiền còn mở: tất toán thì ghi thu/trả đúng phần còn lại của từng khoản.
   * credit: khoản đã được trả dư `remaining` (cần trả lại phần dư), không phải còn nợ.
   */
  open: { debtId: string; direction: DebtDirection; remaining: number; credit?: boolean }[];
  /** Khoản lẻ còn mở, cũ trước. */
  items: SplitItem[];
}

const byDate = (a: { date: string; createdAt: number }, b: { date: string; createdAt: number }) =>
  a.date.localeCompare(b.date) || a.createdAt - b.createdAt;

/** Số ròng theo từng người, gộp mọi lần chia ở cả hai chiều (D-46). Chỉ tính khoản vay của sổ Chia tiền. */
export function splitNets(debts: Debt[], txs: Transaction[]): PersonNet[] {
  const byDebt = new Map<string, Transaction[]>();
  for (const t of txs) {
    if (!t.debtId) continue;
    const list = byDebt.get(t.debtId);
    if (list) list.push(t);
    else byDebt.set(t.debtId, [t]);
  }
  const people = new Map<string, PersonNet & { at: number }>();
  const createdAt = new Map<string, number>();
  for (const d of debts) {
    if (!d.split) continue;
    const list = byDebt.get(d.id) ?? [];
    const principal = list.filter((t) => t.kind === 'lend' || t.kind === 'borrow').sort(byDate);
    let left = list.filter((t) => t.kind === 'collect' || t.kind === 'repay').reduce((s, t) => s + t.amount, 0);
    const payments = list.filter((t) => t.kind === 'collect' || t.kind === 'repay').sort(byDate);
    const items: SplitItem[] = [];
    let remaining = 0;
    for (const t of principal) {
      createdAt.set(t.id, t.createdAt);
      const used = Math.min(left, t.amount);
      left -= used;
      if (t.amount - used <= 0) continue;
      remaining += t.amount - used;
      items.push({ txId: t.id, date: t.date, note: t.note, direction: d.direction, amount: t.amount, remaining: t.amount - used });
    }
    const key = personKey(d.person);
    const p = people.get(key) ?? { person: d.person.trim(), owedToMe: 0, iOwe: 0, net: 0, open: [], items: [], at: d.createdAt };
    if (d.createdAt > p.at) Object.assign(p, { person: d.person.trim(), at: d.createdAt });
    if (remaining > 0) {
      if (d.direction === 'lent') p.owedToMe += remaining;
      else p.iOwe += remaining;
      p.open.push({ debtId: d.id, direction: d.direction, remaining });
    }
    if (left > 0) {
      // Trả dư: họ đã đưa mình nhiều hơn số nợ (khoản cho vay) thì mình nợ lại phần dư, và ngược lại.
      const last = payments[payments.length - 1]!;
      const id = `du:${d.id}`;
      createdAt.set(id, last.createdAt);
      if (d.direction === 'lent') p.iOwe += left;
      else p.owedToMe += left;
      p.open.push({ debtId: d.id, direction: d.direction, remaining: left, credit: true });
      items.push({
        txId: id,
        date: last.date,
        note: d.direction === 'lent' ? 'Tiền trả dư' : 'Mình trả dư',
        direction: d.direction === 'lent' ? 'borrowed' : 'lent',
        amount: left,
        remaining: left,
        credit: true,
      });
    }
    p.items.push(...items);
    people.set(key, p);
  }
  return [...people.values()]
    .filter((p) => p.owedToMe > 0 || p.iOwe > 0)
    .map(({ at: _at, ...p }) => ({
      ...p,
      net: p.owedToMe - p.iOwe,
      open: p.open.sort((a, b) => Number(isOut(a)) - Number(isOut(b))), // thu trước, trả sau
      items: p.items.sort(
        (a, b) =>
          a.date.localeCompare(b.date) ||
          createdAt.get(a.txId)! - createdAt.get(b.txId)! ||
          Number(a.direction === 'borrowed') - Number(b.direction === 'borrowed'),
      ),
    }))
    .sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.person.localeCompare(b.person, 'vi'));
}

/** Dòng tất toán làm tiền ra khỏi ví: trả nợ, hoặc trả lại tiền người khác đưa dư. */
const isOut = (o: { direction: DebtDirection; credit?: boolean }) => (o.direction === 'borrowed') !== !!o.credit;

export type SettleKind = 'collect' | 'repay' | 'lend' | 'borrow';

/**
 * Tất toán một người: thu đủ phần họ nợ, trả đủ phần mình nợ; tiền đi qua ví đúng bằng số ròng.
 * Phần trả dư được trả lại bằng giao dịch ngược chiều trên cùng khoản (cho vay thêm / đi vay thêm), để khoản đó về 0.
 */
export function settleLines(p: PersonNet): { debtId: string; kind: SettleKind; amount: number }[] {
  return p.open.map((o) => ({
    debtId: o.debtId,
    kind: o.credit ? (o.direction === 'lent' ? 'lend' : 'borrow') : o.direction === 'lent' ? 'collect' : 'repay',
    amount: o.remaining,
  }));
}

export function splitTotals(nets: PersonNet[]): { owedToMe: number; iOwe: number } {
  let owedToMe = 0;
  let iOwe = 0;
  for (const p of nets) {
    if (p.net > 0) owedToMe += p.net;
    else iOwe -= p.net;
  }
  return { owedToMe, iOwe };
}

/**
 * Dòng phụ của hàng "Chia tiền" ở đầu trang Vay nợ (v0.16.3). Số người là số người còn khoản chia chưa xong; hai số là
 * hai số đầu trang Chia tiền (splitTotals của splitNets), không tính lại cách khác. `everSplit`: đã có lần chia nào chưa.
 */
export function splitRowText(everSplit: boolean, nets: PersonNet[]): string {
  if (!everSplit) return 'Ghi khoản chung rồi bấm Chia ở màn Ghi';
  if (nets.length === 0) return 'Đã xong';
  const t = splitTotals(nets);
  const parts = [`${nets.length} người`];
  if (t.owedToMe > 0) parts.push(`người khác nợ mình ${formatCompact(t.owedToMe)}`);
  if (t.iOwe > 0) parts.push(`mình nợ ${formatCompact(t.iOwe)}`);
  // Còn khoản hai chiều bằng nhau: trang Chia tiền vẫn hiện người đó với nút "Ghi bù trừ".
  if (parts.length === 1) parts.push('bù trừ hết');
  return parts.join(' · ');
}

// ---------- Nhóm, người quen ----------

function uniqueNames(names: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of names) {
    const n = raw.trim().replace(/\s+/g, ' ');
    if (!n || isMe(n) || seen.has(personKey(n))) continue;
    seen.add(personKey(n));
    out.push(n);
  }
  return out;
}

export function groupKey(members: string[]): string {
  return uniqueNames(members).map(personKey).sort().join('|');
}

/**
 * Gợi ý nhóm (D-47): cùng một nhóm người (từ 2 người khác trở lên, có tên) đã chia chung từ `min` lần trở lên,
 * chưa lưu thành nhóm. Dùng nhiều trước, gần đây trước; tên viết theo lần chia gần nhất.
 */
export function suggestedGroups(splits: Split[], groups: SplitGroup[], min = 2): string[][] {
  const counts = new Map<string, { members: string[]; n: number; last: number }>();
  for (const s of splits) {
    const members = uniqueNames(s.members.map((m) => m.name));
    if (members.length < 2) continue;
    const key = groupKey(members);
    const c = counts.get(key);
    if (!c) counts.set(key, { members, n: 1, last: s.createdAt });
    else {
      c.n += 1;
      if (s.createdAt >= c.last) Object.assign(c, { members, last: s.createdAt });
    }
  }
  const saved = new Set(groups.map((g) => groupKey(g.members)));
  return [...counts.entries()]
    .filter(([key, c]) => c.n >= min && !saved.has(key))
    .sort(([, a], [, b]) => b.n - a.n || b.last - a.last)
    .map(([, c]) => c.members);
}

/** Người quen để chọn nhanh: người trong các lần chia, nhóm, sổ vay nợ; gần đây trước. */
export function knownPeople(debts: Debt[], splits: Split[], groups: SplitGroup[]): string[] {
  const dated: { name: string; at: number }[] = [
    ...splits.flatMap((s) => s.members.map((m) => ({ name: m.name, at: s.createdAt }))),
    ...groups.flatMap((g) => g.members.map((name) => ({ name, at: g.createdAt }))),
    ...debts.map((d) => ({ name: d.person, at: d.createdAt })),
  ];
  return uniqueNames(dated.sort((a, b) => b.at - a.at).map((x) => x.name));
}

/** Đặt sẵn tên nhóm: "Minh, Lan" hoặc "Minh, Lan +2". */
export function defaultGroupName(members: string[]): string {
  const names = uniqueNames(members);
  return names.length <= 3 ? names.join(', ') : `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
}

// ---------- Tin nhắn nhắc ----------

/** Tin nhắn nhắc khéo, có tổng và các khoản lẻ còn mở của người đó (chỉ khi người đó đang nợ mình). */
export function reminderText(p: PersonNet): string {
  const lines = [`${p.person} ơi, mình gửi lại mấy khoản chia tiền nhé:`];
  for (const i of p.items) {
    const what = i.note.trim() || 'Chia tiền';
    const by = i.direction === 'borrowed' && !i.credit ? ` (${p.person} trả trước)` : '';
    const amount = formatVND(i.direction === 'lent' ? i.remaining : -i.remaining);
    const part = i.remaining < i.amount ? ` (còn lại của ${formatVND(i.amount)})` : '';
    lines.push(`• ${formatDM(i.date)} ${what}${by}: ${amount}${part}`);
  }
  lines.push(`Tổng: ${formatVND(p.net)}. Khi nào tiện thì chuyển mình nha, cảm ơn nhiều!`);
  return lines.join('\n');
}
