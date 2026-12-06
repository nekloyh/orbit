/**
 * Bộ sinh dữ liệu tất định cho đo hiệu năng (e2e/perf.spec.ts và `pnpm perf`). Chỉ là đối tượng thuần, gieo thẳng vào
 * IndexedDB của trình duyệt bằng `seedInPage`.
 *
 * Gieo thẳng vào IndexedDB thì đi vòng qua middleware của Dexie (src/db/ledgerSums.ts), nên bộ sinh phải tự ghi các dòng
 * `ledgerSums` đúng như middleware sẽ ghi: mọi dòng tổng (`w:`, `g:`, `dp:`, `dd:`) = `sumRowsOf` của mọi giao dịch, `rev` > 0. Cơ sở dữ liệu phải đã được
 * app tạo ở schema version 5 (mở app một lần trước khi gieo).
 *
 * Mật độ: mỗi tháng 7 khoản cấu trúc (lương, 3 hóa đơn, góp quỹ, chuyển ví, đôi khi vay nợ), phần còn lại rải đều theo
 * ngày. Cùng tỉ lệ số khoản / số năm thì cùng mật độ (2.000 / 1 năm và 20.000 / 10 năm).
 */
import type { DayMark, Debt, Goal, MonthPlan, Transaction } from '../../src/domain/types';
import { sumRowsOf } from '../../src/db/ledgerSums';

export interface Seed {
  txs: Transaction[];
  plans: MonthPlan[];
  marks: DayMark[];
  goals: Goal[];
  debts: Debt[];
  ledgerSums: { id: string; value: number }[];
  installedAt: number;
  today: string;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}
const iso = (d: Date) => d.toISOString().slice(0, 10);
const NOTES: Record<string, string[]> = {
  'an-uong': ['phở bò', 'cơm tấm', 'bún chả', 'bánh mì', 'cơm văn phòng', 'lẩu', 'đi chợ', 'bún bò Huế', 'hủ tiếu', 'gà rán'],
  'ca-phe': ['cà phê sữa đá', 'trà sữa', 'nước mía', 'bạc xỉu', 'trà đá'],
  'di-lai': ['đổ xăng', 'grab', 'gửi xe', 'vé xe buýt', 'sửa xe'],
  'mua-sam': ['shopee', 'quần áo', 'giày', 'đồ gia dụng', 'lazada'],
  'suc-khoe': ['thuốc cảm', 'khám răng', 'vitamin'],
  'giai-tri': ['xem phim', 'karaoke', 'netflix', 'game'],
  'hoc-tap': ['sách', 'khóa học tiếng Anh'],
  'hieu-hi': ['đám cưới', 'quà sinh nhật', 'thăm ốm'],
  'khac-chi': ['linh tinh', 'cắt tóc', ''],
};
const CATS = Object.keys(NOTES);
const W = [40, 20, 12, 8, 3, 5, 2, 3, 7];

/** `total` giao dịch trong `years` năm kết thúc ở `today` (tính cả hôm nay). */
export function makeSeed(total: number, years: number, today = '2026-12-01', seed = 42): Seed {
  const r = rng(seed);
  const end = new Date(today + 'T00:00:00Z');
  const start = new Date(end);
  start.setUTCFullYear(start.getUTCFullYear() - years);
  start.setUTCDate(start.getUTCDate() + 1);
  const days = Math.round((+end - +start) / 864e5) + 1;
  const txs: Transaction[] = [];
  const plans: MonthPlan[] = [];
  const marks: DayMark[] = [];
  const goals: Goal[] = [
    { id: 'g1', name: 'Quỹ khẩn cấp', target: 50_000_000, archived: false, createdAt: +start },
    { id: 'g2', name: 'Du lịch', target: 10_000_000, archived: false, createdAt: +start },
  ];
  const debts: Debt[] = [
    { id: 'd1', person: 'Minh', direction: 'lent', note: '', createdAt: +start },
    { id: 'd2', person: 'Lan', direction: 'borrowed', note: '', createdAt: +start },
  ];
  let n = 0;
  const push = (t: Partial<Transaction> & Pick<Transaction, 'amount' | 'date' | 'kind'>) => {
    n++;
    const at = Date.parse(t.date + 'T08:00:00Z') + n;
    txs.push({ id: `tx${String(n).padStart(6, '0')}`, categoryId: null, walletId: 'cash', note: '', createdAt: at, updatedAt: at, ...t });
  };
  const months: string[] = [];
  for (let i = 0; i < days; i++) {
    const m = iso(new Date(+start + i * 864e5)).slice(0, 7);
    if (months.at(-1) !== m) months.push(m);
  }
  for (const m of months) {
    plans.push({
      month: m,
      expectedIncome: 15_000_000,
      incomeDay: 5,
      fixedItems: [
        { id: 'f-nha', name: 'Tiền nhà', amount: 3_500_000, dueDay: 5, categoryId: 'hoa-don' },
        { id: 'f-dien', name: 'Điện nước', amount: 600_000, dueDay: 10, categoryId: 'hoa-don' },
        { id: 'f-net', name: 'Internet', amount: 220_000, dueDay: 15, categoryId: 'hoa-don' },
      ],
      savingTarget: 2_000_000,
      categoryLimits: { 'an-uong': 3_000_000, 'ca-phe': 800_000, 'mua-sam': 1_500_000 },
      carryOver: 0,
    });
    const d = (day: number) => `${m}-${String(day).padStart(2, '0')}`;
    const within = (day: number) => d(day) >= iso(start) && d(day) <= today;
    if (within(5)) push({ kind: 'income', amount: 15_000_000, categoryId: 'luong', walletId: 'bank', date: d(5), note: 'lương', incomeMonth: m });
    if (within(5)) push({ kind: 'expense', amount: 3_500_000, categoryId: 'hoa-don', walletId: 'bank', date: d(5), fixedItemId: 'f-nha', note: 'tiền nhà' });
    if (within(10))
      push({ kind: 'expense', amount: 550_000 + Math.round(r() * 100) * 1000, categoryId: 'hoa-don', walletId: 'bank', date: d(10), fixedItemId: 'f-dien', note: 'điện nước' });
    if (within(15)) push({ kind: 'expense', amount: 220_000, categoryId: 'hoa-don', walletId: 'bank', date: d(15), fixedItemId: 'f-net', note: 'internet' });
    if (within(6)) push({ kind: 'save', amount: 1_000_000, walletId: 'bank', goalId: r() < 0.5 ? 'g1' : 'g2', date: d(6) });
    if (within(7)) push({ kind: 'transfer', amount: 2_000_000, walletId: 'bank', toWalletId: 'cash', date: d(7) });
    if (within(20) && r() < 0.3) {
      const lend = r() < 0.5;
      push({ kind: lend ? 'lend' : 'borrow', amount: 500_000, walletId: 'cash', debtId: lend ? 'd1' : 'd2', date: d(20) });
    }
  }
  const remaining = Math.max(0, total - txs.length);
  const perDay = remaining / days;
  const wsum = W.reduce((a, b) => a + b, 0);
  let acc = 0;
  for (let i = 0; i < days; i++) {
    const date = iso(new Date(+start + i * 864e5));
    acc += perDay;
    let k = Math.floor(acc);
    acc -= k;
    if (k === 0 && r() < 0.3) marks.push({ date, noSpend: true });
    while (k-- > 0) {
      let x = r() * wsum;
      let c = 0;
      while ((x -= W[c]!) > 0) c++;
      const cat = CATS[c]!;
      const notes = NOTES[cat]!;
      push({
        kind: r() < 0.01 ? 'refund' : 'expense',
        amount: Math.round(10 + r() * r() * 400) * 1000,
        categoryId: cat,
        walletId: r() < 0.7 ? 'cash' : r() < 0.5 ? 'bank' : 'ewallet',
        note: notes[Math.floor(r() * notes.length)]!,
        date,
      });
    }
  }
  const kept = txs.slice(0, Math.max(total, 0));
  const ledgerSums = [...Object.entries(sumRowsOf(kept)).map(([id, value]) => ({ id, value })), { id: 'rev', value: 1 }];
  return { txs: kept, plans, marks, goals, debts, ledgerSums, installedAt: +start, today };
}

/**
 * Chạy TRONG trang (page.evaluate): ghi dữ liệu thẳng vào IndexedDB `orbit` (app đã tạo ở version 5), đánh dấu đã xong
 * onboarding, đã xem Hết vòng tháng trước, và xóa đệm Kỷ lục để lần mở kế tiếp là "lần mở đầu của ngày".
 * Phải tự chứa (không dùng biến ngoài) vì Playwright tuần tự hóa hàm này.
 * `extraSums`: dòng ledgerSums ghi thêm trong CÙNG giao dịch (màn Phép thử máy ghi `n` và `rev`; e2e không dùng).
 */
export async function seedInPage(seed: Seed | null, extraSums?: { id: string; value: number }[]): Promise<void> {
  const db = await new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open('orbit');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  if (db.version < 50 || !db.objectStoreNames.contains('ledgerSums')) {
    // Dexie nhân version lên 10: schema version 5 là IndexedDB version 50.
    db.close();
    throw new Error(`Cơ sở dữ liệu chưa ở schema version 5 (IndexedDB version ${db.version})`);
  }
  const tx = db.transaction(['transactions', 'monthPlans', 'dayMarks', 'goals', 'debts', 'settings', 'ledgerSums'], 'readwrite');
  const st = (n: string) => tx.objectStore(n);
  if (seed) {
    for (const t of seed.txs) st('transactions').put(t);
    for (const p of seed.plans) st('monthPlans').put(p);
    for (const m of seed.marks) st('dayMarks').put(m);
    for (const g of seed.goals) st('goals').put(g);
    for (const d of seed.debts) st('debts').put(d);
    for (const s of seed.ledgerSums) st('ledgerSums').put(s);
  }
  for (const s of extraSums ?? []) st('ledgerSums').put(s);
  const got = st('settings').get('app');
  await new Promise((r) => (got.onsuccess = r));
  const s = got.result as Record<string, unknown>;
  const prevMonth = (() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  })();
  st('settings').put({ ...s, onboardingDone: true, roundSeen: prevMonth, activeTracker: 'finance', installedAt: seed ? seed.installedAt : s.installedAt });
  await new Promise((res, rej) => {
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
  db.close();
  localStorage.removeItem('orbit.records.cache');
}
