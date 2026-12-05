/**
 * Kỷ lục (D-80): đọc dữ liệu để tính, và ghi nhớ kỷ lục đã thấy để chỉ báo kỷ lục mới một lần.
 * Phần ghi nhớ nằm trong localStorage, không vào file sao lưu: mất nó chỉ có nghĩa là lần mở sau không báo gì.
 *
 * v0.15: tính kỷ lục cần đọc cả lịch sử, nên kết quả được đệm trong localStorage (`orbit.records.cache`) và chỉ tính
 * lại một lần mỗi ngày khi mở app (lúc máy rảnh, ngoài đường khởi động) hoặc khi tab Thống kê đang xem mà dữ liệu đã đổi.
 * Lần đọc cả bảng lúc mở app dùng luôn để kiểm tổng từng ví trong ledgerSums.
 */
import { toISODate } from '../domain/dates';
import {
  type Records,
  type RecordsCache,
  type RecordsSeen,
  computeRecords,
  needsDailyCheck,
  newRecordText,
  parseRecordsCache,
  recordsSeen,
  refreshedCache,
} from '../domain/records';
import { type LedgerSnapshot, ledgerCountDrift, readWalletNets, verifyLedgerSums } from '../db/repo';
import { EPOCH_ID, REV_ID } from '../db/ledgerSums';
import { db } from '../db/schema';

const SEEN_KEY = 'orbit.records';
const CACHE_KEY = 'orbit.records.cache';

interface History {
  records: Records;
  rev: number;
  epoch: number;
  snapshot: LedgerSnapshot;
}

/** Đọc cả lịch sử trong một giao dịch (khớp với `rev` và tổng từng ví cùng thời điểm) rồi tính kỷ lục. */
async function loadHistory(today: string): Promise<History> {
  const [txs, plans, marks, settings, nets, rev, epoch] = await db.transaction('r', [db.transactions, db.monthPlans, db.dayMarks, db.settings, db.ledgerSums], () =>
    Promise.all([
      db.transactions.toArray(),
      db.monthPlans.toArray(),
      db.dayMarks.toArray(),
      db.settings.get('app'),
      readWalletNets(),
      db.ledgerSums.get(REV_ID).then((r) => r?.value ?? 0),
      readEpoch(),
    ]),
  );
  const installed = toISODate(new Date(settings?.installedAt ?? Date.now()));
  const start = txs.reduce((min, t) => (t.date < min ? t.date : min), installed);
  const records = computeRecords(
    txs,
    plans,
    marks.map((m) => m.date),
    today,
    start,
  );
  return { records, rev, epoch, snapshot: { txs, nets, rev } };
}

function readEpoch(): Promise<number> {
  return db.ledgerSums.get(EPOCH_ID).then((r) => r?.value ?? 0);
}

function readJSON(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function writeJSON(key: string, v: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* trình duyệt chặn lưu trữ: không báo kỷ lục, không có đệm là chấp nhận được */
  }
}

function readSeen(): RecordsSeen | null {
  const v = readJSON(SEEN_KEY);
  return v && typeof v === 'object' && typeof (v as RecordsSeen).streak === 'number' ? (v as RecordsSeen) : null;
}

export function readRecordsCache(): RecordsCache | null {
  return parseRecordsCache(readJSON(CACHE_KEY));
}

/** Tab Thống kê: tính lại và ghi đệm (không đụng phần "kỷ lục đã báo"). */
export async function refreshRecordsCache(today: string): Promise<RecordsCache> {
  const { records, rev, epoch } = await loadHistory(today);
  const next = refreshedCache(readRecordsCache(), today, rev, epoch, records);
  writeJSON(CACHE_KEY, next);
  return next;
}

/**
 * Việc lúc máy rảnh khi mở app, sang ngày, quay lại app:
 * - Chưa xong onboarding: không đọc gì.
 * - Mở app hoặc sang ngày mà đệm chưa kiểm cho hôm nay (hoặc dữ liệu vừa bị thay cả): đọc cả lịch sử MỘT lần, tính kỷ
 *   lục và kiểm tổng từng ví, dù có được báo hay không.
 * - Còn lại: chỉ đếm dòng (ledgerCountDrift); lệch thì kiểm tổng ngay, không đợi hôm sau.
 * - Đệm hôm nay chưa xét báo và `canAnnounce` đúng (không Hết vòng đang chờ, không ở Thói quen): trả câu "Kỷ lục mới …"
 *   tính từ đệm (không đọc lại) và ghi nhớ kỷ lục; chưa được báo thì không ghi nhớ, để lần sau báo.
 */
export async function dailyRecordCheck(
  today: string,
  opts: { onboarded: boolean; resume: boolean; canAnnounce: () => Promise<boolean> },
): Promise<string | null> {
  if (!opts.onboarded) return null;
  let cache = readRecordsCache();
  const epoch = await readEpoch();
  if (!opts.resume && needsDailyCheck(cache, today, epoch)) {
    const h = await loadHistory(today);
    await verifyAndWarn(h.snapshot);
    cache = { today, rev: h.rev, epoch: h.epoch, records: h.records, checked: true, announced: false };
    writeJSON(CACHE_KEY, cache);
  } else if (await ledgerCountDrift()) {
    await verifyAndWarn();
  }
  if (!cache || needsDailyCheck(cache, today, epoch) || cache.announced || !(await opts.canAnnounce())) return null;
  const text = newRecordText(cache.records, readSeen(), today);
  writeJSON(SEEN_KEY, recordsSeen(cache.records));
  writeJSON(CACHE_KEY, { ...cache, announced: true } satisfies RecordsCache);
  return text;
}

async function verifyAndWarn(snapshot?: LedgerSnapshot): Promise<void> {
  const { fixed } = await verifyLedgerSums(snapshot);
  if (fixed.length > 0) console.warn('ledgerSums lệch, đã sửa các dòng:', fixed);
}
