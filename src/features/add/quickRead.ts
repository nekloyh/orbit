/**
 * Nhập nhanh trên màn Ghi (D-81), phần đọc: câu gõ, giọng nói, ảnh. Tải khi cần, không nằm trong gói chính (B-05).
 * AI luôn tách câu khi dùng được; bộ tách trên máy cho bản nháp hiện mờ lúc chờ và kết quả khi không dùng được AI.
 * Câu có chia tiền, vay nợ hoặc tên người trong sổ chỉ tách trên máy (D-23, D-48). Ảnh, ghi âm không lưu (D-77).
 */
import type { Clip } from '../../app/media';
import { askAI, transcribe } from '../../ai/client';
import { acceptParse, acceptPhoto, mentionsDebt, mentionsSplit, parseRequest, photoRequest } from '../../ai/features';
import { type AiFailReason, FAIL_TEXT } from '../../ai/openai';
import { addDays } from '../../domain/dates';
import { formatNumber } from '../../domain/money';
import { otherCategoryId, parseSentence } from '../../domain/parseSentence';
import { markUnsure, type QuickItem } from '../../domain/quick';
import { type SplitDraft, draftFromSentence } from '../../domain/splitDraft';
import { extractSplits } from '../../domain/splitSentence';
import { normalizeSpokenAmounts } from '../../domain/spokenAmount';
import type { History } from '../../domain/parseLine';
import type { Category } from '../../domain/types';

export interface QuickBill {
  id: string;
  name: string;
  amount: number;
  categoryId: string;
}

export interface QuickCtx {
  categories: Category[];
  history: History;
  /** Tên người trong sổ (vay nợ, chia tiền, nhóm): câu có tên này không gửi lên AI. */
  people: string[];
  /** Tên người của khoản vay thường: khoản nhắc tên này không lưu thành khoản chi (D-27). */
  loanPeople: string[];
  today: string;
  walletId: string;
  /** Khoản cố định chưa trả của tháng: khoản đọc từ ảnh trùng số tiền thì gắn sẵn (D-77). */
  bills: QuickBill[];
}

export type QuickSource =
  | { by: 'device' }
  | { by: 'ai'; model: string; tokens: number; cached: boolean }
  | { by: 'photo'; model: string; tokens: number; count: number };

export interface SplitLine {
  text: string;
  draft: SplitDraft;
  splitId?: string;
}

export interface QuickOutcome {
  /** Câu đã tách (câu gõ hoặc câu nghe được); null với ảnh. */
  text: string | null;
  items: QuickItem[];
  splits: SplitLine[];
  /** Phần không đọc được số tiền. */
  skipped: string[];
  /** Vì sao chỉ tách trên máy, hoặc AI lỗi gì. */
  note: string | null;
  source: QuickSource;
}

export function sourceText(s: QuickSource): string {
  if (s.by === 'photo') return `Đọc ${s.count > 1 ? `${s.count} ảnh` : 'ảnh'} bằng AI · ${formatNumber(s.tokens)} token · ảnh không được lưu`;
  if (s.by === 'ai') return `Tách bằng AI · ${s.model} · ${formatNumber(s.tokens)} token${s.cached ? ' (đã lưu)' : ''}`;
  return 'Tách trên máy';
}

const withOther = <T extends { categoryId: string | null; kind: 'expense' | 'income' }>(items: T[], categories: Category[]): T[] =>
  items.map((i) => ({ ...i, categoryId: i.categoryId ?? otherCategoryId(categories, i.kind) }));

/** Bản nháp trên máy, có ngay (hiện mờ trong lúc chờ AI). */
export function localDraft(text: string, ctx: QuickCtx): QuickItem[] {
  const { rest } = extractSplits(text, { known: ctx.people });
  const local = parseSentence(rest, ctx.categories, ctx.history, ctx.today);
  return markUnsure(withOther(local.items, ctx.categories), null, ctx.categories);
}

/** Tách một câu: trên máy trước, rồi AI quyết định kết quả nếu dùng được. */
export async function readText(text: string, ctx: QuickCtx): Promise<QuickOutcome> {
  const { categories, today, people, loanPeople } = ctx;
  const { rest, clauses, skipped: notSplit } = extractSplits(text, { known: people });
  const splits = clauses.flatMap((c) => {
    const draft = draftFromSentence(c.text, { today, walletId: ctx.walletId, categories, history: ctx.history, known: people });
    if (!draft) return [];
    const date = addDays(today, c.dayOffset);
    return [{ text: c.text, draft: { ...draft, date: date > today ? today : date } }];
  });
  const local = parseSentence(rest, categories, ctx.history, today);
  const localItems = withOther(local.items, categories);
  const onDevice = (note: string | null, items = localItems): QuickOutcome => ({
    text,
    items: markUnsure(items, null, categories),
    splits,
    skipped: [...local.skipped, ...notSplit],
    note,
    source: { by: 'device' },
  });

  const hasSplit = clauses.length > 0 || mentionsSplit(text);
  if (hasSplit || mentionsDebt(text, people)) {
    // Khoản vay thường không lưu thành khoản chi: vay nợ đổi số dư ví theo chiều khác (SPEC §4, D-27).
    const debt = localItems.filter((i) => mentionsDebt(i.note, loanPeople));
    const kept = localItems.filter((i) => !mentionsDebt(i.note, loanPeople));
    const loanText = debt.length ? ` Chưa lưu ở đây: ${debt.map((d) => d.note).join('; ')}. Ghi ở loại Vay nợ.` : '';
    return onDevice(
      hasSplit
        ? `Câu có chia tiền nên chỉ tách trên máy (không gửi tên người lên AI).${loanText}`
        : mentionsDebt(text, loanPeople)
          ? `Câu có vay nợ nên chỉ tách trên máy (không gửi tên người lên AI).${loanText || ' Khoản vay nợ ghi ở loại Vay nợ.'}`
          : 'Câu có tên người trong sổ nên chỉ tách trên máy (không gửi lên AI).',
      kept,
    );
  }
  const r = await askAI({ feature: 'parse', ...parseRequest(text, categories, today), accept: (d) => acceptParse(d, categories, today) });
  if (!r.ok) return onDevice(r.reason === 'no-key' || r.reason === 'off' ? null : `${FAIL_TEXT[r.reason]} Kiểm lại từng khoản.`);
  return { text, items: markUnsure(r.data, local.items, categories), splits, skipped: [], note: null, source: { by: 'ai', model: r.model, tokens: r.tokens, cached: r.cached } };
}

const FAIL_WHAT: Partial<Record<AiFailReason, string>> = {
  offline: 'Cần mạng để đọc',
  limit: 'Đã hết hạn mức token hôm nay, chưa đọc được',
  timeout: 'AI trả lời quá 20 giây, chưa đọc được',
  auth: 'Key AI không hợp lệ, chưa đọc được',
  rate: 'OpenAI đang giới hạn lượt gọi, chưa đọc được',
  quota: 'Tài khoản OpenAI hết tiền hoặc đã chạm hạn mức chi tiêu, chưa đọc được',
  model: 'Model đang chọn không dùng được với key này, chưa đọc được',
};
const failText = (what: 'ảnh' | 'giọng nói', reason: AiFailReason) => `${FAIL_WHAT[reason] ?? 'Chưa đọc được'} ${what}. Gõ câu ở đây cũng được.`;

/** Ghi âm → chữ (số nói bằng chữ đổi thành số viết). */
export async function hear(clip: Clip): Promise<{ ok: true; text: string } | { ok: false; note: string }> {
  const r = await transcribe(clip.blob, clip.filename);
  // 'invalid': OpenAI trả về chữ rỗng (im lặng, ồn quá).
  if (!r.ok) return { ok: false, note: r.reason === 'invalid' ? 'Chưa nghe rõ. Nói lại, hoặc gõ câu ở đây.' : failText('giọng nói', r.reason) };
  const text = normalizeSpokenAmounts(r.text).trim();
  return text ? { ok: true, text } : { ok: false, note: 'Chưa nghe rõ. Nói lại, hoặc gõ câu ở đây.' };
}

/** Cạnh dài tối đa của ảnh gửi đi: đo 04/12/2026, ảnh 1.024 điểm đọc đúng tổng tiền với 1.100–1.300 token. */
export const IMAGE_EDGE = 1_024;

/** Ảnh người dùng chọn → data URL JPEG, cạnh dài tối đa IMAGE_EDGE. Trình duyệt tự xoay theo EXIF khi vẽ. */
export async function shrinkImage(file: Blob, edge = IMAGE_EDGE): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    const scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = '#fff'; // ảnh PNG trong suốt: nền trắng thay vì đen khi đổi sang JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Nhiều nhất 5 ảnh một lượt: mỗi ảnh khoảng 1.400 token. */
export const MAX_PHOTOS = 5;

/** Đọc 1–5 ảnh, mỗi ảnh một khoản. Gọi song song từng cặp để không chạm giới hạn lượt gọi. */
export async function readPhotos(files: File[], ctx: QuickCtx): Promise<QuickOutcome | { fail: string }> {
  const { categories, today } = ctx;
  const list = files.slice(0, MAX_PHOTOS);
  const reads: ({ item: QuickItem; model: string; tokens: number } | { reason: AiFailReason | 'image' | 'unreadable' })[] = new Array(list.length);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      const file = list[i]!;
      let image: string;
      let thumb: string | undefined;
      try {
        [image, thumb] = await Promise.all([shrinkImage(file), shrinkImage(file, 96).catch(() => undefined)]);
      } catch {
        reads[i] = { reason: 'image' };
        continue;
      }
      const r = await askAI({ feature: 'photo', ...photoRequest(categories, today), image, accept: (d) => acceptPhoto(d, categories, today) });
      if (!r.ok) reads[i] = { reason: r.reason };
      else if (r.data.kind === 'unreadable') reads[i] = { reason: 'unreadable' };
      else reads[i] = { item: { ...markUnsure([r.data.item], null, categories)[0]!, thumb }, model: r.model, tokens: r.tokens };
    }
  };
  await Promise.all([worker(), worker()]);
  const ok = reads.flatMap((x) => ('item' in x ? [x] : []));
  const bad = reads.flatMap((x) => ('reason' in x ? [x.reason] : []));
  const note = files.length > MAX_PHOTOS ? `Chỉ đọc ${MAX_PHOTOS} ảnh đầu.` : null;
  if (ok.length === 0) {
    const first = bad[0];
    return {
      fail:
        first === 'image'
          ? 'Không mở được ảnh này. Thử ảnh khác, hoặc gõ câu ở đây.'
          : first === 'unreadable' || first === undefined
            ? 'Không thấy số tiền trong ảnh. Thử ảnh rõ hơn, hoặc gõ câu ở đây.'
            : failText('ảnh', first),
    };
  }
  // Khoản cố định chưa trả cùng số tiền: gắn sẵn, mỗi khoản cố định một lần.
  const used = new Set<string>();
  const items = ok.map(({ item }) => {
    const bill = item.kind === 'expense' ? ctx.bills.find((b) => b.amount === item.amount && !used.has(b.id)) : undefined;
    if (!bill) return item;
    used.add(bill.id);
    return { ...item, fixedItemId: bill.id, categoryId: bill.categoryId, note: item.note || bill.name, unsure: false };
  });
  const missed = bad.length ? `Chưa đọc được ${bad.length} ảnh.` : null;
  return {
    text: null,
    items,
    splits: [],
    skipped: [],
    note: [note, missed].filter(Boolean).join(' ') || null,
    source: { by: 'photo', model: ok[0]!.model, tokens: ok.reduce((s, x) => s + x.tokens, 0), count: ok.length },
  };
}
