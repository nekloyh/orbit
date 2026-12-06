/**
 * Đếm nội dung cơ sở dữ liệu để màn Phép thử máy biết máy đang có dữ liệu thật hay dữ liệu thử (bộ thử v0.17, C7a).
 * Không dựa vào nhãn đã lưu: dữ liệu thử nhận bằng id của bộ gieo và số khoản (classifyData ở src/domain/lab.ts).
 * Chỉ dùng `count()` và khóa (không đọc dòng nào), nên chạy được ngay sau khi đo khởi động.
 */
import { type DataKind, type DataStats, classifyData, datasetLabel } from '../domain/lab';
import { db } from '../db/schema';

const SEEDED_GOALS = ['g1', 'g2'];
const SEEDED_DEBTS = ['d1', 'd2'];

export async function readDataStats(): Promise<DataStats> {
  const [tx, seededTx, first, plans, goalKeys, debtKeys, habits, splits, key] = await Promise.all([
    db.transactions.count(),
    db.transactions.where(':id').between('tx000000', 'tx999999', true, true).count(),
    db.transactions.get('tx000001'),
    db.monthPlans.count(),
    db.goals.toCollection().primaryKeys(),
    db.debts.toCollection().primaryKeys(),
    db.habits.count(),
    db.splits.count(),
    db.secrets.get('openai'),
  ]);
  return {
    tx,
    seededTx,
    hasFirstSeed: first !== undefined,
    plans,
    goals: goalKeys.length,
    debts: debtKeys.length,
    extraGoals: goalKeys.filter((k) => !SEEDED_GOALS.includes(String(k))).length,
    extraDebts: debtKeys.filter((k) => !SEEDED_DEBTS.includes(String(k))).length,
    habits,
    splits,
    hasKey: !!key?.value,
  };
}

export interface DataInfo {
  stats: DataStats;
  kind: DataKind;
  label: string;
}

export async function readDataInfo(): Promise<DataInfo> {
  const stats = await readDataStats();
  const kind = classifyData(stats);
  return { stats, kind, label: datasetLabel(stats, kind) };
}
