/**
 * Việc của màn Phép thử máy (bộ thử v0.17, C7): nạp / xóa dữ liệu thử, đo cuộn, thông tin máy, giọng nói, đọc chữ.
 * Nằm cùng gói riêng với LabPage; plugin native chỉ nạp bằng import() động và chỉ khi isNative().
 */
import { type Seed, makeSeed, seedInPage } from '../../../bench/hieu-nang/seed';
import { isNative } from '../../app/env';
import { labPlugin } from '../../app/labProbe';
import { datasetLabel, setDataset } from '../../app/labStore';
import { type DeviceInfo, type ScrollRun, frameStats, refreshPeriod } from '../../domain/lab';
import { todayISO } from '../../domain/dates';
import { ensureSeed, wipeAllData } from '../../db/repo';
import { db } from '../../db/schema';
import { COUNT_ID, EPOCH_ID, LEDGER_SUMS, REV_ID } from '../../db/ledgerSums';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Mốc thời gian của mọi khung trong `ms` mili giây (requestAnimationFrame), có thể kèm việc làm ở mỗi khung. */
function rafFor(ms: number, onFrame?: (t: number, dt: number) => void): Promise<number[]> {
  return new Promise((resolve) => {
    const ts: number[] = [];
    let start = -1;
    let last = 0;
    const step = (t: number) => {
      if (start < 0) {
        start = t;
        last = t;
      }
      ts.push(t);
      onFrame?.(t, t - last);
      last = t;
      if (t - start < ms) requestAnimationFrame(step);
      else resolve(ts);
    };
    requestAnimationFrame(step);
  });
}

export async function measureHz(): Promise<number> {
  return 1000 / refreshPeriod(await rafFor(1000));
}

export function txCount(): Promise<number> {
  return db.transactions.count();
}

/**
 * Thay TOÀN BỘ dữ liệu trên máy bằng `total` khoản thử (C7a). Người gọi phải đã hỏi lại người dùng. Xóa sạch trước rồi
 * mới gieo (bench/hieu-nang/seed.ts ghi thẳng vào IndexedDB, nên trộn với dữ liệu cũ sẽ làm sai số dư lưu sẵn), rồi sửa
 * hai dòng ledgerSums mà bộ gieo của e2e không ghi: `n` (để lần mở sau không phải đọc cả bảng kiểm lại) và `rev` (chỉ
 * tăng, lớn hơn `epoch` của lần xóa vừa rồi). Xong thì tải lại trang: liveQuery của Dexie không thấy lần ghi ngoài nó.
 */
export async function seedTestData(total: 2000 | 20000): Promise<void> {
  await wipeAllData();
  await ensureSeed();
  const before = await db.ledgerSums.bulkGet([REV_ID, EPOCH_ID]);
  const rev = Math.max(before[0]?.value ?? 0, before[1]?.value ?? 0) + 1;
  // 2.000 khoản / 1 năm, 20.000 khoản / 10 năm: cùng mật độ như e2e/perf.spec.ts; kết thúc ở hôm nay.
  const seed: Seed = makeSeed(total, total === 2000 ? 1 : 10, todayISO());
  await seedInPage(seed);
  await rawPut([
    { id: COUNT_ID, value: seed.txs.length },
    { id: REV_ID, value: rev },
  ]);
  setDataset(String(total));
  location.reload();
}

/** Xóa sạch mọi dữ liệu (thử hay thật) như Cài đặt → Xóa toàn bộ dữ liệu, rồi tải lại. */
export async function wipeTestData(): Promise<void> {
  await wipeAllData();
  await ensureSeed();
  setDataset('trống');
  location.reload();
}

async function rawPut(rows: { id: string; value: number }[]): Promise<void> {
  const idb = await new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open('orbit');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const tx = idb.transaction([LEDGER_SUMS], 'readwrite');
  for (const row of rows) tx.objectStore(LEDGER_SUMS).put(row);
  await new Promise((res, rej) => {
    tx.oncomplete = res;
    tx.onerror = () => rej(tx.error);
  });
  idb.close();
}

/**
 * Đo cuộn tab Giao dịch (C7d): đo chu kỳ màn hình 1 s lúc rảnh, rồi tự cuộn danh sách 5 s ở 3.000 px/s (đổi chiều khi
 * chạm đáy), ghi mốc mọi khung. Người gọi đã mở tab Giao dịch.
 */
export async function measureScroll(): Promise<ScrollRun> {
  const list = await waitFor(() => {
    const el = document.querySelector<HTMLElement>('[data-testid="ledger-list"]');
    return el && el.offsetHeight > 0 && el.querySelector('[data-testid="tx-row"]') ? el : null;
  }, 15_000);
  list.scrollTop = 0;
  await sleep(800);
  const period = refreshPeriod(await rafFor(1000));
  let dir = 1;
  const SPEED = 3; // px/ms
  const ts = await rafFor(5000, (_t, dt) => {
    const max = list.scrollHeight - list.clientHeight;
    let next = list.scrollTop + dir * SPEED * dt;
    if (next >= max || next <= 0) {
      dir = -dir;
      next = Math.min(max, Math.max(0, next));
    }
    list.scrollTop = next;
  });
  list.scrollTop = 0;
  const rows = await txCount();
  return { ...frameStats(ts, period), at: Date.now(), dataset: datasetLabel(rows), rows };
}

async function waitFor<T>(get: () => T | null, timeout: number): Promise<T> {
  const end = Date.now() + timeout;
  for (;;) {
    const v = get();
    if (v) return v;
    if (Date.now() > end) throw new Error('Không thấy danh sách Giao dịch');
    await sleep(100);
  }
}

/** Thông tin máy (C7g). Ngoài vỏ native chỉ có phần trình duyệt báo được. */
export async function deviceInfo(): Promise<DeviceInfo> {
  const est = await navigator.storage?.estimate?.().catch(() => undefined);
  const info: DeviceInfo = {
    deviceMemory: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
    storageUsed: est?.usage,
    storageQuota: est?.quota,
    measuredHz: await measureHz(),
    userAgent: navigator.userAgent,
  };
  if (isNative()) {
    try {
      const n = await (await labPlugin()).lab.info();
      Object.assign(info, n);
    } catch (e) {
      console.warn('Phép thử máy: plugin OrbitLab lỗi', e);
    }
  }
  return info;
}

// ---------- Giọng nói (C7e) ----------

export async function speechSetup(): Promise<{ available: boolean; permission: string; languages: string[] | null }> {
  const { SpeechRecognition } = await import('@capacitor-community/speech-recognition');
  const { available } = await SpeechRecognition.available();
  let permission = (await SpeechRecognition.checkPermissions()).speechRecognition as string;
  if (permission !== 'granted') permission = (await SpeechRecognition.requestPermissions()).speechRecognition;
  // Android 13 trở lên không trả danh sách ngôn ngữ (theo tài liệu của plugin).
  const languages = await SpeechRecognition.getSupportedLanguages()
    .then((r) => r.languages.map(String))
    .catch(() => null);
  return { available, permission, languages };
}

/**
 * Nghe một câu tiếng Việt, trả kết quả đầu tiên nguyên văn. Quá 15 s chưa có kết quả thì dừng (trên máy ảo không có micro,
 * bộ nhận dạng chờ mãi không trả lời).
 */
export async function listenOnce(): Promise<string> {
  const { SpeechRecognition } = await import('@capacitor-community/speech-recognition');
  let timer = 0;
  const timeout = new Promise<string>((resolve) => {
    timer = window.setTimeout(() => {
      void SpeechRecognition.stop().catch(() => undefined);
      resolve('(hết 15 giây, không có kết quả)');
    }, 15_000);
  });
  const heard = SpeechRecognition.start({ language: 'vi-VN', maxResults: 1, partialResults: false, popup: false }).then((r) => r.matches?.[0] ?? '');
  try {
    return await Promise.race([heard, timeout]);
  } finally {
    window.clearTimeout(timer);
  }
}

// ---------- Đọc chữ (C7f) ----------

/** Ghi ảnh vào cache rồi chạy ML Kit Text Recognition (bộ Latin, đóng kèm app). Trả chữ đọc được và thời gian chạy. */
export async function recognizeText(file: File): Promise<{ text: string; ms: number }> {
  const [{ writeCacheFile }, { TextRecognition, Script }] = await Promise.all([import('../../app/nativeFiles'), import('@capacitor-mlkit/text-recognition')]);
  const uri = await writeCacheFile(new File([file], `orbit-ocr-${Date.now()}.${file.type.split('/')[1] || 'jpg'}`, { type: file.type }));
  const t0 = performance.now();
  const r = await TextRecognition.processImage({ path: uri, script: Script.Latin });
  return { text: r.text, ms: performance.now() - t0 };
}
