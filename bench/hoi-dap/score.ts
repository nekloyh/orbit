/**
 * Chấm Hỏi Orbit trên máy (không AI) với bộ câu hỏi có đáp án. Mỗi bộ là một file `<tên>.json`:
 * `{ nguon, today, data: <file sao lưu version 3>, cau: [{ id, q, dap }] }`.
 *
 * Bộ chấm nạp `data` theo đúng cách trang Hỏi Orbit đọc dữ liệu (chỉ khoảng ngày câu hỏi cần, kế hoạch tháng, quỹ, vay nợ,
 * số dư ví; xem `loadContext` ở src/features/ask/AskPage.tsx), hỏi từng câu với `today` qua `askOnDevice` (cùng hàm trang
 * dùng khi không có AI), rồi xếp câu vào một trong ba loại:
 * - đúng;
 * - chưa hiểu: app nói chưa hiểu hoặc chưa hỗ trợ trong khi đáp án là số (trượt nhưng an toàn);
 * - sai chắc nịch: app đưa ra con số hay câu trả lời khác đáp án.
 */
import { checkBackup } from '../../src/db/backup';
import { type Query, type QueryContext, askOnDevice, fixedNamesOf, queryNeeds, understandQuestion } from '../../src/domain/query';
import { normalizeText } from '../../src/domain/text';
import type { BackupData, Transaction } from '../../src/domain/types';
import { balancesFromNets, setWalletRegistry, walletListOf, walletNets } from '../../src/domain/wallets';

export type Dap = { so: number[]; chu?: string[] } | { khong_thay: true } | { chua_hieu: true };
export interface Cau {
  id: number;
  q: string;
  dap: Dap;
}
export interface Bo {
  nguon: string;
  today: string;
  data: unknown;
  cau: Cau[];
}

export type Verdict = 'dung' | 'chua_hieu' | 'sai';
export interface Row {
  cau: Cau;
  verdict: Verdict;
  text: string;
  /** Câu hỏi app hiểu được (null: chưa hiểu) và số lớn của câu trả lời, để kiểm các lớp lỗi (zeroForUnnamedCategory). */
  query: Query | null;
  big: number | null;
}

/**
 * Lớp lỗi "khớp nhầm danh mục": câu trả lời là tổng của một danh mục bằng 0 mà câu hỏi không nêu rõ danh mục đó (tên đầy đủ,
 * hoặc một phần tên dài từ 4 chữ cái, so bỏ dấu). Ví dụ cũ: "hum qua tieu bn" ra "Tháng này chi cho Hiếu hỉ/Quà 0 ₫" vì "qua".
 * Trả tên danh mục bị khớp nhầm, hoặc null.
 */
export function zeroForUnnamedCategory(row: Row, categories: { id: string; name: string }[]): string | null {
  const q = row.query;
  if (!q || row.big !== 0 || (q.fn !== 'total_expense' && q.fn !== 'total_income') || !q.categoryId) return null;
  const cat = categories.find((c) => c.id === q.categoryId);
  if (!cat) return null;
  const plain = (s: string) => ` ${normalizeText(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
  const asked = plain(row.cau.q);
  const parts = [cat.name, ...cat.name.split(/\s*[/&,]\s*/)].map((p) => plain(p).trim()).filter((p) => p.length >= 4);
  return parts.some((p) => asked.includes(` ${p} `)) ? null : cat.name;
}

/**
 * Mọi số trong một câu trả lời, theo giá trị: "1.250.000 ₫" → 1250000, "1,25tr" / "1,25 triệu" → 1250000, "45k" → 45000,
 * "71%" → 71, "13/11" → 13 và 11, "5 khoản" → 5. Dấu − bỏ đi (câu nói "vượt", "ít hơn" bằng chữ).
 */
export function numbersOf(text: string): Set<number> {
  const out = new Set<number>();
  for (const m of text.matchAll(/(\d+(?:[.,]\d+)*)(?:\s*(triệu|tr|tỷ|tỉ|nghìn|ngàn|k)(?![\p{L}]))?/giu)) {
    const raw = m[1]!;
    const grouped = /^\d{1,3}(?:\.\d{3})+$/.test(raw) || /^\d{1,3}(?:,\d{3})+$/.test(raw);
    const n = grouped ? Number(raw.replace(/[.,]/g, '')) : Number(raw.replace(',', '.'));
    const unit = m[2]?.toLowerCase();
    const mult = !unit ? 1 : unit === 'tr' || unit === 'triệu' ? 1e6 : unit === 'tỷ' || unit === 'tỉ' ? 1e9 : 1e3;
    if (Number.isFinite(n)) out.add(Math.round(n * mult));
  }
  return out;
}

export function grade(dap: Dap, text: string, answered: boolean, big: number | null): Verdict {
  if (!answered) return 'chua_hieu' in dap ? 'dung' : 'chua_hieu';
  if ('chua_hieu' in dap) return 'sai';
  if ('khong_thay' in dap) return /không thấy/i.test(text) && big === null ? 'dung' : 'sai';
  const nums = numbersOf(text);
  const low = text.normalize('NFC').toLowerCase();
  const ok = dap.so.every((n) => nums.has(Math.abs(n))) && (dap.chu ?? []).every((s) => low.includes(s.normalize('NFC').toLowerCase()));
  return ok ? 'dung' : 'sai';
}

/** Dữ liệu câu hỏi cần, đọc từ file như trang đọc từ IndexedDB (queryNeeds). */
function contextFor(q: Query, today: string, d: BackupData): QueryContext {
  const need = queryNeeds(q, today);
  const settings = d.settings[0];
  const byId = new Map<string, Transaction>();
  for (const [from, to] of need.ranges) for (const t of d.transactions) if (t.date >= from && t.date <= to) byId.set(t.id, t);
  if (need.goals) for (const t of d.transactions) if (t.goalId) byId.set(t.id, t);
  if (need.debts) for (const t of d.transactions) if (t.debtId) byId.set(t.id, t);
  const list = walletListOf(settings?.wallets);
  return {
    txs: [...byId.values()],
    categories: d.categories,
    today,
    walletOpening: settings?.walletOpening,
    ...(need.wallets ? { walletBalances: balancesFromNets(walletNets(d.transactions), settings?.walletOpening, list) } : {}),
    plan: need.plan ? (d.monthPlans.find((p) => p.month === need.plan) ?? null) : null,
    goals: need.goals ? d.goals : [],
    debts: need.debts ? d.debts : [],
    ...(need.fixedMonths.length ? { fixedNames: fixedNamesOf(d.monthPlans.filter((p) => need.fixedMonths.includes(p.month))) } : {}),
  };
}

export function runBo(bo: Bo): Row[] {
  const d = checkBackup(bo.data).file.data;
  setWalletRegistry(d.settings[0]?.wallets);
  // Tên người trong sổ vay nợ, như trang Hỏi Orbit truyền vào (usePeopleNames).
  const people = [...new Set(d.debts.map((x) => x.person.trim()).filter(Boolean))];
  return bo.cau.map((cau) => {
    const understood = understandQuestion(cau.q, d.categories, bo.today, d.goals, people);
    const r = askOnDevice(understood, understood.query ? contextFor(understood.query, bo.today, d) : null);
    const big = r.answer?.big ?? null;
    return { cau, verdict: grade(cau.dap, r.text, r.answer !== null, big), text: r.text, query: r.answer?.query ?? null, big };
  });
}
