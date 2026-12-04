/**
 * Kỷ lục (D-80): đọc dữ liệu để tính, và ghi nhớ kỷ lục đã thấy để chỉ báo kỷ lục mới một lần.
 * Phần ghi nhớ nằm trong localStorage, không vào file sao lưu: mất nó chỉ có nghĩa là lần mở sau không báo gì.
 */
import { toISODate } from '../domain/dates';
import { type Records, type RecordsSeen, computeRecords, newRecordText, recordsSeen } from '../domain/records';
import { getSettings } from '../db/repo';
import { db } from '../db/schema';

const SEEN_KEY = 'orbit.records';

export async function loadRecords(today: string): Promise<Records> {
  const [txs, plans, marks, settings] = await Promise.all([db.transactions.toArray(), db.monthPlans.toArray(), db.dayMarks.toArray(), getSettings()]);
  const start = txs.reduce((min, t) => (t.date < min ? t.date : min), toISODate(new Date(settings.installedAt)));
  return computeRecords(
    txs,
    plans,
    marks.map((m) => m.date),
    today,
    start,
  );
}

function readSeen(): RecordsSeen | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null');
    return v && typeof v === 'object' && typeof (v as RecordsSeen).streak === 'number' ? (v as RecordsSeen) : null;
  } catch {
    return null;
  }
}

/** Câu "Kỷ lục mới …" nếu vừa lập kỷ lục từ lần mở trước; luôn ghi nhớ kỷ lục hiện tại. */
export async function checkNewRecord(today: string): Promise<string | null> {
  const r = await loadRecords(today);
  const text = newRecordText(r, readSeen(), today);
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(recordsSeen(r)));
  } catch {
    /* trình duyệt chặn lưu trữ: không báo kỷ lục là chấp nhận được */
  }
  return text;
}
