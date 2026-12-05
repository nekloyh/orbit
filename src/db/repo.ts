/** Mọi thao tác đọc/ghi dữ liệu. Giao diện chỉ gọi qua đây. */
import { leftoverOf, monthTotals, planFromPrevious } from '../domain/budget';
import { addMonths, monthEnd, monthStart, toISODate, todayISO } from '../domain/dates';
import { DEFAULT_CATEGORIES, SALARY_CATEGORY_ID } from '../domain/defaults';
import type { Insight, InsightContext } from '../domain/insights/types';
import { insightWindowStart } from '../domain/insights/window';
import { advanceRecurring } from '../domain/recurring';
import { newId } from '../domain/text';
import type { LinkedSums } from '../domain/ledgers';
import { DEFAULT_WALLET_ID, MAX_WALLETS, type Wallet, usableWallet, walletListOf, walletNameProblem } from '../domain/wallets';
import type {
  Category,
  CategoryType,
  Debt,
  DebtDirection,
  Goal,
  GoalTemplate,
  Habit,
  MonthPlan,
  QuickAdd,
  Recurring,
  Settings,
  TrackerId,
  Transaction,
  TxKind,
} from '../domain/types';
import {
  COUNT_ID,
  DEBT_PAID_PREFIX,
  DEBT_PRINCIPAL_PREFIX,
  GOAL_PREFIX,
  LEDGER_SUMS,
  type LedgerSum,
  REV_ID,
  SUM_PREFIXES,
  WALLET_LOWER,
  WALLET_PREFIX,
  WALLET_UPPER,
  linkedSumsFromRows,
  netsFromRows,
  prefixBounds,
  sumRowsOf,
} from './ledgerSums';
import { SCHEMA_VERSION, db } from './schema';

export { WALLETS, walletName } from '../domain/wallets';
export const WALLET_ID = DEFAULT_WALLET_ID;

/** Bỏ các khóa có giá trị undefined để dữ liệu lưu và dữ liệu khôi phục từ JSON giống hệt nhau. */
function clean<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

// ---------- Cài đặt, khởi tạo ----------

export function defaultSettings(now: number): Settings {
  return {
    id: 'app',
    installedAt: now,
    mutedRules: [],
    onboardingDone: false,
    lastKind: 'expense',
    schemaVersion: SCHEMA_VERSION,
  };
}

/** Lần đầu mở app: tạo danh mục mặc định và cài đặt. Gọi lại nhiều lần vẫn an toàn. */
export async function ensureSeed(now = Date.now()): Promise<void> {
  await db.transaction('rw', db.categories, db.settings, async () => {
    if ((await db.categories.count()) === 0) await db.categories.bulkAdd(DEFAULT_CATEGORIES.map((c) => ({ ...c })));
    if (!(await db.settings.get('app'))) await db.settings.put(defaultSettings(now));
  });
}

export async function getSettings(): Promise<Settings> {
  return (await db.settings.get('app')) ?? defaultSettings(Date.now());
}

export async function updateSettings(patch: Partial<Omit<Settings, 'id'>>): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const current = (await db.settings.get('app')) ?? defaultSettings(Date.now());
    await db.settings.put(clean({ ...current, ...patch }));
  });
}

export async function toggleMutedRule(ruleId: string, muted: boolean): Promise<void> {
  const s = await getSettings();
  const set = new Set(s.mutedRules);
  if (muted) set.add(ruleId);
  else set.delete(ruleId);
  await updateSettings({ mutedRules: [...set] });
}

// ---------- Giao dịch ----------

export interface NewTx {
  kind: TxKind;
  amount: number;
  categoryId: string | null;
  date: string;
  note?: string;
  fixedItemId?: string;
  goalId?: string;
  debtId?: string;
  recurringId?: string;
  incomeMonth?: string;
  walletId?: string;
  toWalletId?: string;
}

/**
 * Ghi một giao dịch. Không chỉ định ví thì dùng ví dùng lần trước (như màn Thêm), không có thì Tiền mặt (D-17).
 * Gọi bên trong một giao dịch Dexie khác thì giao dịch đó phải gồm transactions, dayMarks, settings.
 */
export async function addTransaction(input: NewTx, now = Date.now()): Promise<Transaction> {
  return db.transaction('rw', db.transactions, db.dayMarks, db.settings, async () => {
    // Ví lần trước đã bị ẩn thì về Tiền mặt, như màn Thêm (D-60).
    const s = input.walletId ? undefined : await db.settings.get('app');
    const walletId = input.walletId ?? usableWallet(s?.lastWalletId, walletListOf(s?.wallets));
    const t: Transaction = clean({
      ...input,
      id: newId(),
      walletId,
      note: input.note?.trim() ?? '',
      createdAt: now,
      updatedAt: now,
    });
    await db.transactions.add(t);
    // Đã có khoản chi thì ngày đó không còn là "không tiêu gì" (N-08).
    if (t.kind === 'expense') await db.dayMarks.delete(t.date);
    return t;
  });
}

/** A-03: lưu nhiều khoản trong một giao dịch Dexie (lỗi thì không lưu khoản nào). */
export async function addTransactions(inputs: NewTx[], now = Date.now()): Promise<Transaction[]> {
  return db.transaction('rw', db.transactions, db.dayMarks, db.settings, async () => {
    const out: Transaction[] = [];
    // createdAt tăng dần để danh sách giữ đúng thứ tự trong câu.
    for (const [i, input] of inputs.entries()) out.push(await addTransaction(input, now + i));
    return out;
  });
}

/** Hoàn tác "Lưu N khoản". */
export async function deleteTransactions(ids: string[]): Promise<void> {
  await db.transactions.bulkDelete(ids);
}

/** Sửa mọi trường (F-11). Truyền undefined để bỏ một trường tùy chọn. */
export async function updateTransaction(id: string, patch: Partial<Omit<Transaction, 'id' | 'createdAt'>>, now = Date.now()) {
  await db.transaction('rw', db.transactions, async () => {
    const current = await db.transactions.get(id);
    if (!current) return;
    await db.transactions.put(clean({ ...current, ...patch, id, updatedAt: now }));
  });
}

/** Xóa và trả lại bản ghi để hoàn tác. */
export async function deleteTransaction(id: string): Promise<Transaction | undefined> {
  return db.transaction('rw', db.transactions, async () => {
    const t = await db.transactions.get(id);
    if (t) await db.transactions.delete(id);
    return t;
  });
}

export async function restoreTransaction(t: Transaction): Promise<void> {
  await db.transactions.put(t);
}

/** F-42: bản sao với ngày hôm nay; không gắn khoản cố định/định kỳ để không trả trùng. */
export async function duplicateTransaction(id: string, date: string, now = Date.now()): Promise<Transaction | undefined> {
  const t = await db.transactions.get(id);
  if (!t) return undefined;
  // Bản sao là khoản mới: ví đã ẩn đổi thành Tiền mặt (D-60); chuyển ví mà hai đầu thành một ví thì giữ nguyên.
  const list = walletListOf((await db.settings.get('app'))?.wallets);
  const from = t.walletId ? usableWallet(t.walletId, list) : undefined;
  const to = t.toWalletId ? usableWallet(t.toWalletId, list) : undefined;
  const same = t.kind === 'transfer' && from === to;
  return addTransaction(
    {
      kind: t.kind,
      amount: t.amount,
      categoryId: t.categoryId,
      note: t.note,
      date,
      goalId: t.goalId,
      debtId: t.debtId,
      walletId: same ? t.walletId : from,
      toWalletId: same ? t.toWalletId : to,
    },
    now,
  );
}

export function transactionsInMonth(month: string): Promise<Transaction[]> {
  return db.transactions.where('date').between(monthStart(month), monthEnd(month), true, true).toArray();
}

// ---------- Kế hoạch tháng ----------

/** Bản nháp kế hoạch cho tháng mới: copy kế hoạch gần nhất trước đó, nhận tiền dư của tháng liền trước (S-09). */
export async function draftPlan(month: string): Promise<MonthPlan> {
  const prev = await db.monthPlans.where('month').below(month).last();
  let carry = 0;
  if (prev && prev.month === addMonths(month, -1)) carry = leftoverOf(prev, await transactionsInMonth(prev.month));
  return planFromPrevious(prev, month, carry);
}

export async function savePlan(plan: MonthPlan): Promise<void> {
  await db.monthPlans.put(plan);
}

/** N-12: chuyển hạn mức giữa hai danh mục, tổng kế hoạch không đổi. */
export async function moveLimit(month: string, from: string, to: string, amount: number): Promise<void> {
  await db.transaction('rw', db.monthPlans, async () => {
    const p = await db.monthPlans.get(month);
    if (!p) return;
    const moved = Math.min(amount, p.categoryLimits[from] ?? 0);
    const limits = { ...p.categoryLimits, [from]: (p.categoryLimits[from] ?? 0) - moved, [to]: (p.categoryLimits[to] ?? 0) + moved };
    await db.monthPlans.put({ ...p, categoryLimits: limits });
  });
}

/** F-50: "Đã trả" tạo khoản chi gắn fixedItemId với số tiền thực trả. */
export async function payBill(
  month: string,
  fixedItemId: string,
  amount: number,
  date: string,
  now = Date.now(),
  opts: { walletId?: string; note?: string; categoryId?: string } = {},
) {
  const p = await db.monthPlans.get(month);
  const item = p?.fixedItems.find((f) => f.id === fixedItemId);
  if (!item) throw new Error('Không tìm thấy khoản cố định');
  return addTransaction(
    { kind: 'expense', amount, categoryId: opts.categoryId ?? item.categoryId, note: opts.note || item.name, date, fixedItemId, walletId: opts.walletId },
    now,
  );
}

/**
 * "Đã nhận" thu nhập dự kiến: ghi một khoản thu vào ví nhận của kế hoạch, danh mục Lương (đã ẩn thì danh mục thu
 * đầu tiên đang dùng), gắn incomeMonth để biết tháng đó đã nhận. Không tự cộng khi tới ngày (D-40).
 */
export async function receiveIncome(
  month: string,
  amount: number,
  date: string,
  walletId: string,
  now = Date.now(),
  opts: { categoryId?: string | null; note?: string } = {},
) {
  const cats = await db.categories.toArray();
  const usable = cats.filter((c) => c.type === 'income' && !c.archived).sort((a, b) => a.order - b.order);
  const categoryId = opts.categoryId ?? usable.find((c) => c.id === SALARY_CATEGORY_ID)?.id ?? usable[0]?.id ?? null;
  const note = opts.note || `Thu nhập tháng ${Number(month.slice(5, 7))}`;
  return addTransaction({ kind: 'income', amount, categoryId, note, date, walletId, incomeMonth: month }, now);
}

// ---------- Ngày không tiêu (N-08) ----------

export async function markNoSpend(date: string): Promise<void> {
  await db.dayMarks.put({ date, noSpend: true });
}

export async function unmarkNoSpend(date: string): Promise<void> {
  await db.dayMarks.delete(date);
}

// ---------- Ghi nhanh (F-41) ----------

export async function addQuickAdd(q: Omit<QuickAdd, 'id' | 'order'>): Promise<QuickAdd> {
  const all = await db.quickAdds.toArray();
  const created: QuickAdd = { ...q, id: newId(), order: all.reduce((m, x) => Math.max(m, x.order + 1), 0) };
  await db.quickAdds.add(created);
  return created;
}

export async function updateQuickAdd(id: string, patch: Partial<Omit<QuickAdd, 'id'>>): Promise<void> {
  await db.quickAdds.update(id, patch);
}

export async function deleteQuickAdd(id: string): Promise<void> {
  await db.quickAdds.delete(id);
}

export async function reorder(table: 'quickAdds' | 'categories', ids: string[]): Promise<void> {
  await db.transaction('rw', db[table], async () => {
    await Promise.all(ids.map((id, order) => db[table].update(id, { order })));
  });
}

// ---------- Danh mục (N-02) ----------

export async function addCategory(input: { name: string; icon: string; type: CategoryType }): Promise<Category> {
  const same = await db.categories.where('type').equals(input.type).toArray();
  const c: Category = { ...input, id: newId(), order: same.reduce((m, x) => Math.max(m, x.order + 1), 0), archived: false };
  await db.categories.add(c);
  return c;
}

export async function updateCategory(id: string, patch: Partial<Omit<Category, 'id'>>): Promise<void> {
  await db.categories.update(id, patch);
}

// ---------- Định kỳ (F-60) ----------

export async function addRecurring(r: Omit<Recurring, 'id'>): Promise<Recurring> {
  const created = clean({ ...r, id: newId() });
  await db.recurrings.add(created);
  return created;
}

export async function updateRecurring(id: string, patch: Partial<Omit<Recurring, 'id'>>): Promise<void> {
  await db.transaction('rw', db.recurrings, async () => {
    const r = await db.recurrings.get(id);
    if (r) await db.recurrings.put(clean({ ...r, ...patch }));
  });
}

export async function deleteRecurring(id: string): Promise<void> {
  await db.recurrings.delete(id);
}

/**
 * Trả lời một lần đến hạn: ghi hoặc bỏ qua, rồi dời nextDate. Chỉ nhận đúng lần đến hạn hiện tại,
 * nên bấm hai lần hay mở lại app cũng không tạo trùng.
 */
export async function answerRecurring(id: string, date: string, record: boolean, now = Date.now()): Promise<boolean> {
  return db.transaction('rw', db.recurrings, db.transactions, db.dayMarks, db.settings, async () => {
    const r = await db.recurrings.get(id);
    if (!r || !r.active || r.nextDate !== date) return false;
    if (record) await addTransaction({ ...r.template, date, recurringId: r.id }, now);
    await db.recurrings.put(advanceRecurring(r, date));
    return true;
  });
}

// ---------- Vay nợ (F-64) ----------

export async function createDebt(
  input: { person: string; direction: DebtDirection; dueDate?: string; note?: string },
  amount: number,
  date: string,
  now = Date.now(),
  walletId?: string,
): Promise<{ debt: Debt; tx: Transaction }> {
  const debt: Debt = clean({
    id: newId(),
    person: input.person.trim(),
    direction: input.direction,
    dueDate: input.dueDate || undefined,
    note: input.note?.trim() ?? '',
    createdAt: now,
  });
  const tx = await db.transaction('rw', db.debts, db.transactions, db.dayMarks, db.settings, async () => {
    await db.debts.add(debt);
    return addTransaction(
      { kind: input.direction === 'lent' ? 'lend' : 'borrow', amount, categoryId: null, date, debtId: debt.id, note: debt.person, walletId },
      now,
    );
  });
  return { debt, tx };
}

/** Xóa khoản vay cùng mọi giao dịch gắn với nó (dùng cho hoàn tác ngay sau khi tạo). */
export async function deleteDebt(id: string): Promise<void> {
  await db.transaction('rw', db.debts, db.transactions, async () => {
    await db.transactions.where('debtId').equals(id).delete();
    await db.debts.delete(id);
  });
}

export async function updateDebt(id: string, patch: Partial<Omit<Debt, 'id'>>): Promise<void> {
  await db.transaction('rw', db.debts, async () => {
    const d = await db.debts.get(id);
    if (d) await db.debts.put(clean({ ...d, ...patch }));
  });
}

/** Trả từng phần: cho vay → Thu nợ; đi vay → Trả nợ. */
export async function recordDebtPayment(debtId: string, amount: number, date: string, now = Date.now(), walletId?: string, note?: string) {
  const debt = await db.debts.get(debtId);
  if (!debt) throw new Error('Không tìm thấy khoản vay');
  return addTransaction(
    { kind: debt.direction === 'lent' ? 'collect' : 'repay', amount, categoryId: null, date, debtId, note: note || debt.person, walletId },
    now,
  );
}

// ---------- Quỹ (F-65) ----------

export async function createGoal(
  input: { name: string; target: number; deadline?: string; template?: GoalTemplate },
  now = Date.now(),
): Promise<Goal> {
  const goal: Goal = clean({ ...input, id: newId(), name: input.name.trim(), archived: false, createdAt: now });
  await db.goals.add(goal);
  return goal;
}

/** Hoàn tác "Quỹ mới" vừa tạo ở màn Thêm (D-55): xóa quỹ và các khoản của quỹ đó. */
export async function deleteGoal(id: string): Promise<void> {
  await db.transaction('rw', db.goals, db.transactions, async () => {
    await db.transactions.where('goalId').equals(id).delete();
    await db.goals.delete(id);
  });
}

export async function updateGoal(id: string, patch: Partial<Omit<Goal, 'id'>>): Promise<void> {
  await db.transaction('rw', db.goals, async () => {
    const g = await db.goals.get(id);
    if (g) await db.goals.put(clean({ ...g, ...patch }));
  });
}

export async function saveToGoal(goalId: string, amount: number, date: string, now = Date.now(), walletId?: string, note?: string) {
  const goal = await db.goals.get(goalId);
  return addTransaction({ kind: 'save', amount, categoryId: null, goalId, date, note: note || (goal?.name ?? ''), walletId }, now);
}

// ---------- Ví (B-02, B-03) ----------

/** Chuyển tiền giữa hai ví: một giao dịch, không tính vào thu chi. */
export async function addTransfer(from: string, to: string, amount: number, date: string, note = '', now = Date.now()) {
  if (from === to) throw new Error('Ví đi và ví đến phải khác nhau');
  return addTransaction({ kind: 'transfer', amount, categoryId: null, date, note, walletId: from, toWalletId: to }, now);
}

/**
 * Đặt số dư hiện tại của ví bằng số thực có: lưu lại số dư đầu tương ứng (số thực − tổng thay đổi của ví, lấy từ
 * ledgerSums). Kiểm tổng trước (một lần đọc cả bảng, việc hiếm): tổng đang lệch mà dùng thì lệch bị "nướng" vào số dư đầu.
 */
export async function setWalletActual(walletId: string, actual: number): Promise<void> {
  await verifyLedgerSums();
  await db.transaction('rw', db.settings, db.ledgerSums, async () => {
    const net = (await db.ledgerSums.get(WALLET_PREFIX + walletId))?.value ?? 0;
    const current = (await db.settings.get('app')) ?? defaultSettings(Date.now());
    const walletOpening = { ...current.walletOpening, [walletId]: actual - net };
    await db.settings.put(clean({ ...current, walletOpening }));
  });
}

/** Tổng thay đổi của từng ví đang lưu trong ledgerSums. */
export async function readWalletNets(): Promise<Record<string, number>> {
  return netsFromRows(await db.ledgerSums.where('id').between(WALLET_LOWER, WALLET_UPPER, true, true).toArray());
}

/**
 * Số dư từng quỹ, gốc và phần đã trả của từng khoản vay, cộng sẵn trong ledgerSums (dòng `g:`, `dp:`, `dd:`). Đọc theo
 * khoảng khóa, không đọc transactions; trong liveQuery, dòng `rev` hay `w:` đổi không làm chạy lại.
 */
export async function readLinkedSums(): Promise<LinkedSums> {
  const ranges = [GOAL_PREFIX, DEBT_PRINCIPAL_PREFIX, DEBT_PAID_PREFIX].map((p) => {
    const [lower, upper] = prefixBounds(p);
    return db.ledgerSums.where('id').between(lower, upper, true, true).toArray();
  });
  return linkedSumsFromRows((await Promise.all(ranges)).flat());
}

/** Mọi dòng tổng (`w:`, `g:`, `dp:`, `dd:`) đang lưu, theo khóa đầy đủ. */
async function readSumRows(): Promise<Record<string, number>> {
  const out: Record<string, number> = Object.create(null);
  for (const r of await db.ledgerSums.toArray()) if (SUM_PREFIXES.some((p) => r.id.startsWith(p))) out[r.id] = r.value;
  return out;
}

/** Bộ đếm sửa đổi của transactions, dayMarks, monthPlans (ledgerSums.ts). */
export async function readLedgerRev(): Promise<number> {
  return (await db.ledgerSums.get(REV_ID))?.value ?? 0;
}

/** Cả bảng giao dịch, tổng từng ví và `rev` đọc trong CÙNG một giao dịch, nên khớp nhau đúng một thời điểm. */
export interface LedgerSnapshot {
  txs: Transaction[];
  nets: Record<string, number>;
  rev: number;
}

/** Chụp cả bảng giao dịch cùng tổng và `rev` (gọi được bên trong một giao dịch đọc có transactions và ledgerSums). */
export async function readLedgerSnapshot(): Promise<LedgerSnapshot> {
  return db.transaction('r', db.transactions, db.ledgerSums, () =>
    Promise.all([db.transactions.toArray(), readWalletNets(), readLedgerRev()]).then(([txs, nets, rev]) => ({ txs, nets, rev })),
  );
}

/**
 * Lệch số dòng: dòng `n` khác `count()` của transactions (đếm của IndexedDB, không đọc dòng nào), hoặc chưa có `n`.
 * Dấu hiệu một kết nối không qua middleware (bản v0.14) đã ghi vào bảng; khi đó nên chạy verifyLedgerSums ngay.
 */
export async function ledgerCountDrift(): Promise<boolean> {
  const [n, count] = await db.transaction('r', db.transactions, db.ledgerSums, () => Promise.all([db.ledgerSums.get(COUNT_ID), db.transactions.count()]));
  return n?.value !== count;
}

/**
 * Tính lại mọi dòng tổng (ví, quỹ, khoản vay) và số dòng `n` từ ảnh chụp, so với ledgerSums; lệch thì ghi GIÁ TRỊ TUYỆT
 * ĐỐI và trả khóa các dòng lệch (như `w:bank`, `g:<quỹ>`; để ghi console.warn). Chỉ ghi khi dữ liệu chưa đổi từ lúc chụp (cùng `rev`, cùng số dòng): chạy hai lần từ cùng
 * ảnh chụp (hai thẻ) không sửa hai lần; có ghi, khôi phục sao lưu hay xóa toàn bộ xen vào thì bỏ qua (`skipped`) để lần
 * sau làm lại. Ghi tuyệt đối cũng sửa được giá trị không hữu hạn.
 */
export async function verifyLedgerSums(snapshot?: LedgerSnapshot): Promise<{ fixed: string[]; skipped: boolean }> {
  const snap = snapshot ?? (await readLedgerSnapshot());
  const want = sumRowsOf(snap.txs);
  return db.transaction('rw', db.transactions, db.ledgerSums, async () => {
    const [rev, count, n, have] = await Promise.all([readLedgerRev(), db.transactions.count(), db.ledgerSums.get(COUNT_ID), readSumRows()]);
    if (rev !== snap.rev || count !== snap.txs.length) return { fixed: [], skipped: true };
    const fixed = [...new Set([...Object.keys(want), ...Object.keys(have)])].filter((k) => (have[k] ?? 0) !== (want[k] ?? 0));
    const rows: LedgerSum[] = fixed.map((k) => ({ id: k, value: want[k] ?? 0 }));
    if (n?.value !== count) rows.push({ id: COUNT_ID, value: count });
    if (rows.length > 0) await db.ledgerSums.bulkPut(rows);
    return { fixed, skipped: false };
  });
}

// ---------- Insight ----------

export async function logInsight(insight: Insight, now = Date.now()): Promise<string> {
  const id = newId();
  await db.insightLogs.add(
    clean({ id, ruleId: insight.ruleId, subject: insight.subject, txId: insight.txId, shownAt: now, dismissed: false }),
  );
  return id;
}

export async function dismissInsight(logId: string): Promise<void> {
  await db.insightLogs.update(logId, { dismissed: true });
}

/** Bỏ nhật ký cũ hơn 120 ngày (không quy tắc nào còn nhìn tới). */
export async function pruneInsightLogs(now = Date.now()): Promise<void> {
  await db.insightLogs.where('shownAt').below(now - 120 * 86_400_000).delete();
}

/**
 * Ngữ cảnh cho quy tắc nhận xét (v0.15): không đọc cả bảng giao dịch. Chỉ nạp giao dịch từ đầu khoảng ngày
 * (insightWindowStart của hôm nay, lùi thêm theo `aroundDate` khi quy tắc sau giao dịch chạy cho một khoản ghi ngày cũ;
 * đúng tập của sliceForInsights), tổng cộng sẵn của quỹ và khoản vay (ledgerSums) và ngày của giao dịch sớm nhất.
 */
export async function loadInsightContext(now = Date.now(), aroundDate?: string): Promise<InsightContext> {
  const today = todayISO(new Date(now));
  let from = insightWindowStart(today);
  if (aroundDate) {
    const around = insightWindowStart(aroundDate);
    if (around < from) from = around;
  }
  const tables = [db.transactions, db.ledgerSums, db.monthPlans, db.categories, db.goals, db.debts, db.quickAdds, db.recurrings, db.dayMarks, db.settings, db.insightLogs];
  const [txs, linked, first, plans, categories, goals, debts, quickAdds, recurrings, dayMarks, settings, logs] =
    await db.transaction('r', tables, () =>
      Promise.all([
        // Thứ tự khóa chính như toArray() (S-02 dùng find, S-01 sắp xếp ổn định): đọc theo chỉ mục ngày rồi sắp lại.
        db.transactions
          .where('date')
          .aboveOrEqual(from)
          .toArray()
          .then((ts) => ts.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))),
        readLinkedSums(),
        db.transactions.orderBy('date').first(),
        db.monthPlans.toArray(),
        db.categories.toArray(),
        db.goals.toArray(),
        db.debts.toArray(),
        db.quickAdds.toArray(),
        db.recurrings.toArray(),
        db.dayMarks.toArray(),
        db.settings.get('app'),
        db.insightLogs.toArray(),
      ]),
    );
  return {
    now,
    today,
    txs,
    linked,
    firstDate: first?.date ?? null,
    plans,
    categories,
    goals,
    debts,
    quickAdds,
    recurrings,
    dayMarks,
    settings: settings ?? defaultSettings(now),
    logs,
  };
}

// ---------- Tiện ích ----------

// ---------- Thói quen (v0.3, H-01–H-03) ----------

export async function setActiveTracker(tracker: TrackerId): Promise<void> {
  await updateSettings({ activeTracker: tracker });
}

function habitPerWeek(n: number, fallback = 7): number {
  return Number.isFinite(n) ? Math.min(7, Math.max(1, Math.round(n))) : fallback;
}

/** Tạo thói quen; tính từ hôm nay, đứng cuối danh sách. */
export async function createHabit(input: { name: string; perWeek: number }, today: string, now = Date.now()): Promise<Habit> {
  return db.transaction('rw', db.habits, async () => {
    const last = await db.habits.orderBy('order').last();
    const habit: Habit = {
      id: newId(),
      name: input.name.trim(),
      perWeek: habitPerWeek(input.perWeek),
      startDate: today,
      archived: false,
      order: (last?.order ?? -1) + 1,
      createdAt: now,
    };
    await db.habits.add(habit);
    return habit;
  });
}

/** Sửa thói quen. Ẩn thì ghi ngày ẩn (hôm nay) để lịch và thống kê các ngày trước không đổi; hiện lại thì xóa ngày ẩn. */
export async function updateHabit(
  id: string,
  patch: Partial<Pick<Habit, 'name' | 'perWeek' | 'archived'>>,
  today = todayISO(),
): Promise<void> {
  await db.transaction('rw', db.habits, async () => {
    const h = await db.habits.get(id);
    if (!h) return;
    const next: Habit = {
      ...h,
      name: (patch.name ?? h.name).trim() || h.name,
      perWeek: habitPerWeek(patch.perWeek ?? h.perWeek, h.perWeek),
    };
    if (patch.archived === true && !h.archived) Object.assign(next, { archived: true, archivedAt: today });
    if (patch.archived === false) {
      next.archived = false;
      delete next.archivedAt;
    }
    await db.habits.put(next);
  });
}

/**
 * Đánh dấu hoặc bỏ đánh dấu một ngày (D-29). Check-in bù cho ngày trước ngày bắt đầu thì lùi ngày bắt đầu về ngày đó
 * (đã làm từ hôm ấy). Bỏ đúng check-in bù đó thì ngày bắt đầu tiến lại: tới check-in bù sớm nhất còn lại, không muộn
 * hơn ngày tạo. Trả về ngày bắt đầu cũ nếu có đổi.
 */
export async function setHabitDone(habitId: string, date: string, done: boolean, now = Date.now()): Promise<string | null> {
  return db.transaction('rw', db.habits, db.habitLogs, async () => {
    const id = `${habitId}:${date}`;
    const h = await db.habits.get(habitId);
    if (!done) {
      await db.habitLogs.delete(id);
      if (!h || date !== h.startDate) return null;
      const created = toISODate(new Date(h.createdAt));
      if (date >= created) return null;
      const first = (await db.habitLogs.where('habitId').equals(habitId).sortBy('date'))[0]?.date;
      const start = first && first < created ? first : created;
      await db.habits.put({ ...h, startDate: start });
      return h.startDate;
    }
    if (!h) return null;
    let previousStart: string | null = null;
    if (date < h.startDate) {
      previousStart = h.startDate;
      await db.habits.put({ ...h, startDate: date });
    }
    if (!(await db.habitLogs.get(id))) await db.habitLogs.add({ id, habitId, date, createdAt: now });
    return previousStart;
  });
}

export async function wipeAllData(): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    // ledgerSums tự về 0 khi xóa transactions; không xóa bảng đó để `rev` chỉ tăng, không trùng với đệm Kỷ lục cũ.
    for (const table of db.tables) if (table.name !== LEDGER_SUMS) await table.clear();
  });
}

export async function monthIncomeExpense(month: string) {
  return monthTotals(await transactionsInMonth(month), month);
}


// ---------- Danh sách ví (D-59) ----------

async function saveWallets(change: (list: Wallet[]) => Wallet[]): Promise<void> {
  await db.transaction('rw', db.settings, async () => {
    const current = (await db.settings.get('app')) ?? defaultSettings(Date.now());
    await db.settings.put(clean({ ...current, wallets: change(walletListOf(current.wallets)) }));
  });
}

/** Thêm ví; trả id. Tên trùng, rỗng hay quá số ví thì ném lỗi có lý do. */
export async function addWallet(name: string): Promise<string> {
  const id = `w-${newId()}`;
  await saveWallets((list) => {
    const problem = walletNameProblem(name, list);
    if (problem) throw new Error(problem);
    if (list.filter((w) => !w.archived).length >= MAX_WALLETS) throw new Error(`Tối đa ${MAX_WALLETS} ví`);
    return [...list, { id, name: name.trim() }];
  });
  return id;
}

export async function renameWallet(id: string, name: string): Promise<void> {
  await saveWallets((list) => {
    const problem = walletNameProblem(name, list, id);
    if (problem) throw new Error(problem);
    return list.map((w) => (w.id === id ? { ...w, name: name.trim() } : w));
  });
}

/** Ẩn hoặc hiện lại ví. Giao dịch cũ vẫn giữ ví; Tiền mặt luôn còn để có ví mặc định. */
export async function setWalletArchived(id: string, archived: boolean): Promise<void> {
  if (id === 'cash' && archived) throw new Error('Không ẩn được Tiền mặt');
  await saveWallets((list) => {
    if (!archived) {
      const w = list.find((x) => x.id === id);
      const problem = w ? walletNameProblem(w.name, list, id) : null;
      if (problem) throw new Error(problem);
      if (w?.archived && list.filter((x) => !x.archived).length >= MAX_WALLETS) throw new Error(`Tối đa ${MAX_WALLETS} ví`);
    }
    return list.map((w) => (w.id === id ? { ...w, archived: archived || undefined } : w));
  });
}
