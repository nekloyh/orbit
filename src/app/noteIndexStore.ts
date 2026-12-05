/**
 * Phần dựng và đồng bộ của chỉ mục ghi chú (v0.16, F2), nạp lười cùng src/domain/noteIndex.ts (không vào gói chính).
 * Giao diện dùng src/app/noteIndex.ts.
 *
 * - Dựng: đọc bảng theo trang theo khóa chính, nhường luồng giữa các trang (không tạo tác vụ dài). Trong lúc dựng, thay đổi
 *   vẫn áp vào chỉ mục đang dựng: thêm/sửa thay theo id, xóa bỏ theo id, nên trang đọc trước hay sau lần ghi đều ra đúng.
 * - Đồng bộ: luồng thay đổi của middleware ledgerSums (chỉ giao dịch IndexedDB đã hoàn tất, không đọc thêm gì).
 * - `rev`: nhớ `rev` của dữ liệu mà chỉ mục phản ánh. Mỗi lần ô ghi chú được chọn thì đọc `rev` trong DB (một dòng); lệch
 *   (thẻ khác vừa ghi) thì dựng lại. Luồng thay đổi báo `from` khác `rev` đang nhớ cũng là có thẻ khác ghi xen: dựng lại.
 *   Bản cũ vẫn dùng trong lúc dựng lại.
 */
import { REV_ID, type TxChangeBatch, onTransactionsChanged } from '../db/ledgerSums';
import { db } from '../db/schema';
import { NoteIndex } from '../domain/noteIndex';
import { publishNoteIndex } from './noteIndex';

/** Số dòng mỗi trang khi dựng. */
const PAGE = 5000;
/** Số lần dựng tối đa cho một lần gọi (thẻ khác ghi liên tục): quá thì dùng bản vừa dựng, lần chọn sau sẽ thử lại. */
const MAX_BUILDS = 3;

interface Live {
  index: NoteIndex;
  /** `rev` mà chỉ mục phản ánh; -1 = chưa biết (đang dựng, chưa đọc). */
  rev: number;
  stale: boolean;
  stop: () => void;
}

let live: Live | null = null;
let running: Promise<void> | null = null;

const readRev = () => db.ledgerSums.get(REV_ID).then((r) => r?.value ?? 0);
const yieldToUI = () => new Promise<void>((r) => setTimeout(r, 0));

function apply(index: NoteIndex, b: TxChangeBatch): void {
  if (b.cleared) index.clear();
  for (const c of b.changes) {
    if (c.new) index.add(c.new);
    else if (c.old) index.remove(c.old);
  }
}

/** Gắn chỉ mục vào luồng thay đổi. */
function track(index: NoteIndex): Live {
  const l: Live = { index, rev: -1, stale: false, stop: () => undefined };
  l.stop = onTransactionsChanged((b) => {
    apply(index, b);
    if (l.rev >= 0 && b.from !== l.rev) l.stale = true;
    l.rev = b.rev;
    if (l !== live) return;
    publishNoteIndex(index);
    if (l.stale) void ensure();
  });
  return l;
}

async function build(): Promise<Live> {
  const index = new NoteIndex();
  const l = track(index);
  try {
    l.rev = Math.max(l.rev, await readRev());
    let last: string | undefined;
    for (;;) {
      const page = await (last === undefined ? db.transactions.orderBy(':id') : db.transactions.where(':id').above(last)).limit(PAGE).toArray();
      for (const t of page) index.add(t);
      if (page.length < PAGE) break;
      last = page[page.length - 1]!.id;
      await yieldToUI();
    }
  } catch (e) {
    l.stop();
    throw e;
  }
  return l;
}

/**
 * `rev` và số dòng (đếm sẵn của IndexedDB, không đọc dòng nào) đọc trong cùng một giao dịch, nên khớp nhau đúng một thời
 * điểm. Chỉ mục có `rev` bằng `rev` đọc được thì phải có đúng chừng ấy dòng.
 */
const readState = () => db.transaction('r', db.ledgerSums, db.transactions, () => Promise.all([readRev(), db.transactions.count()]));

/**
 * Tự kiểm: cùng `rev`, không báo hụt, mà số dòng lệch. Không nên xảy ra (thứ tự giữa trang đọc và sự kiện `complete` mà
 * bước dựng dựa vào là theo đặc tả IndexedDB, chưa kiểm trên WebKit; hoặc có kết nối ghi không qua middleware). Có thì
 * cảnh báo và dựng lại một lần.
 */
function countDrift(l: Live, count: number): boolean {
  if (l.index.size === count) return false;
  console.warn(`Chỉ mục ghi chú lệch số dòng (${l.index.size} so với ${count}): dựng lại.`);
  return true;
}

async function rebuild(): Promise<void> {
  let countRetry = true;
  for (let i = 1; ; i++) {
    const l = await build();
    let current: boolean;
    try {
      const [rev, count] = await readState();
      // Thẻ khác ghi trong lúc dựng: `rev` trong DB đi trước `rev` của chỉ mục, hoặc luồng thay đổi đã báo hụt (stale).
      current = rev === l.rev && !l.stale;
      if (current && countRetry && countDrift(l, count)) [current, countRetry] = [false, false];
    } catch (e) {
      l.stop();
      throw e;
    }
    if (current || i >= MAX_BUILDS) {
      live?.stop();
      live = l;
      publishNoteIndex(l.index);
      return;
    }
    l.stop();
  }
}

/** Dựng lần đầu; đã có thì so `rev` (và số dòng) với DB, lệch thì dựng lại. */
export function ensure(): Promise<void> {
  running ??= (async () => {
    if (live) {
      const l = live;
      const [rev, count] = await readState();
      // Đọc xong rồi mới xét `stale`: cờ có thể vừa bật trong lúc chờ đọc.
      if (rev === l.rev && !l.stale && !countDrift(l, count)) return;
    }
    await rebuild();
  })()
    .catch((e) => console.error(e))
    .finally(() => {
      running = null;
    });
  return running;
}

/** Bỏ chỉ mục (test). */
export function reset(): void {
  live?.stop();
  live = null;
  publishNoteIndex(null);
}
