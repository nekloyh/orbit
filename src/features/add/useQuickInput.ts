/**
 * Nhập nhanh của màn Ghi (D-81): nghe, chuyển giọng thành chữ, tách câu, đọc ảnh. Một khoản điền vào chính màn Ghi
 * (`fill`), nhiều khoản sang trang Kiểm tra (`review`), không có khoản nào thì về Gõ câu (`typing`) để sửa.
 * Phần đọc (quickRead.ts) tải khi cần, không nằm trong gói chính (B-05).
 */
import { useRef, useState } from 'react';
import { useBackClose } from '../../app/backStack';
import { RECORD_ERROR_TEXT, useVoiceClip } from '../../app/media';
import { useUI } from '../../app/ui';
import type { QuickItem } from '../../domain/quick';
import { updateSettings } from '../../db/repo';
import type { QuickCtx, QuickOutcome } from './quickRead';
import type { ReviewState } from './QuickReviewPage';

/** Nhập nhanh đang chạy. */
export type Busy = null | { step: 'listen' } | { step: 'hear' } | { step: 'split'; text: string; draft: number | null } | { step: 'photo'; urls: string[] };

export type QuickWhat = 'voice' | 'photo';

const loadQuick = () => import('./quickRead');

export function useQuickInput({
  ctx,
  fill,
  allowed,
  onStart,
}: {
  ctx: () => QuickCtx;
  /** Đúng một khoản: điền vào màn Ghi. `said`: câu nói (hiện "Nghe được"), không phải câu gõ. */
  fill: (item: QuickItem, out: QuickOutcome, said: boolean) => void;
  /** Đã bật Nói hay Ảnh trong cài đặt AI chưa (chưa thì hỏi trước khi gửi). */
  allowed: (what: QuickWhat) => boolean;
  /** Bắt đầu nghe hoặc chọn ảnh: bỏ nhãn "AI điền" của lần trước. */
  onStart: () => void;
}) {
  const ui = useUI();
  const [busy, setBusy] = useState<Busy>(null);
  const [review, setReview] = useState<ReviewState | null>(null);
  const [typing, setTyping] = useState<{ text: string; note: string | null } | null>(null);
  const [consent, setConsent] = useState<QuickWhat | null>(null);
  // Khoản của trang Kiểm tra đang sửa bằng màn Ghi; bằng số khoản là khoản mới.
  const [itemEdit, setItemEdit] = useState<number | null>(null);
  // Mỗi lần chạy một số mới; kết quả về muộn của lần đã hủy hay đã thay thì bỏ.
  const run = useRef(0);
  const spoken = useRef(false); // câu đang tách là câu nói
  const photoRef = useRef<HTMLInputElement>(null);

  /** Một khoản về màn Ghi, nhiều khoản sang trang Kiểm tra, không có khoản nào thì về Gõ câu để sửa. */
  const route = (out: QuickOutcome) => {
    if (out.items.length === 1 && out.splits.length === 0 && out.skipped.length === 0) {
      setReview(null);
      fill(out.items[0]!, out, spoken.current);
    } else if (out.items.length === 0 && out.splits.length === 0) {
      setReview(null);
      setTyping({ text: out.text ?? '', note: out.note ?? 'Chưa thấy số tiền nào trong câu. Sửa câu rồi bấm Tách.' });
    } else {
      setReview({ text: out.text, pending: false, items: out.items, splits: out.splits, skipped: out.skipped, note: out.note, source: out.source });
    }
  };
  const runText = async (text: string, said = false) => {
    const id = ++run.current;
    spoken.current = said;
    setTyping(null);
    const m = await loadQuick().catch(() => null);
    if (id !== run.current) return;
    if (!m) return setTyping({ text, note: 'Chưa tải được phần tách câu. Kiểm tra mạng rồi thử lại.' });
    const c = ctx();
    // Bản nháp trên máy hiện ngay (mờ, chưa lưu được); AI trả kết quả thì thay vào.
    const local = m.localDraft(text, c);
    if (local.length >= 2) {
      setBusy(null);
      setReview({ text, pending: true, items: local, splits: [], skipped: [], note: null, source: null });
    } else setBusy({ step: 'split', text, draft: local[0]?.amount ?? null });
    const out = await m.readText(text, c);
    if (id !== run.current) return;
    setBusy(null);
    route(out);
  };
  const voice = useVoiceClip(
    async (clip) => {
      const id = ++run.current;
      setBusy({ step: 'hear' });
      const m = await loadQuick().catch(() => null);
      const r = m ? await m.hear(clip) : ({ ok: false, note: 'Chưa tải được phần đọc giọng nói. Kiểm tra mạng rồi thử lại.' } as const);
      if (id !== run.current) return;
      if (!r.ok) {
        setBusy(null);
        return setTyping({ text: '', note: r.note });
      }
      void runText(r.text, true);
    },
    (e) => {
      setBusy(null);
      if (e === 'unsupported') setTyping({ text: '', note: RECORD_ERROR_TEXT.unsupported });
      else ui.showToast({ text: RECORD_ERROR_TEXT[e] });
    },
  );
  const readFiles = async (files: File[]) => {
    const id = ++run.current;
    const urls = files.slice(0, 5).map((f) => URL.createObjectURL(f));
    setBusy({ step: 'photo', urls });
    const m = await loadQuick().catch(() => null);
    const out = m ? await m.readPhotos(files, ctx()) : { fail: 'Chưa tải được phần đọc ảnh. Kiểm tra mạng rồi thử lại.' };
    urls.forEach((u) => URL.revokeObjectURL(u));
    if (id !== run.current) return;
    setBusy(null);
    if ('fail' in out) return setTyping({ text: '', note: out.fail });
    route(out);
  };
  const cancel = () => {
    run.current++;
    voice.cancel();
    if (busy?.step === 'photo') busy.urls.forEach((u) => URL.revokeObjectURL(u));
    setBusy(null);
  };
  useBackClose(cancel, busy !== null);
  // Ô chọn ảnh và micro phải mở ngay trong lần chạm (iOS), nên lưu công tắc chạy song song, không chờ.
  const go = (what: QuickWhat) => {
    onStart();
    if (what === 'photo') return photoRef.current?.click();
    setBusy({ step: 'listen' });
    void voice.start();
  };
  const want = (what: QuickWhat) => {
    if (!allowed(what)) setConsent(what);
    else go(what);
  };
  const allow = () => {
    if (!consent) return;
    const f = consent;
    void import('../../ai/client').then(async ({ getAiSettings }) => {
      const s = await getAiSettings();
      await updateSettings({ ai: { ...s, features: { ...s.features, [f]: true } } });
    });
    setConsent(null);
    go(f);
  };
  /** Rời trang Kiểm tra (Quay lại, hay Gõ lại câu): kết quả còn đang chờ của lần tách đó thì bỏ. */
  const leaveReview = (retype?: string) => {
    run.current++;
    setReview(null);
    if (retype !== undefined) setTyping({ text: retype, note: null });
  };

  return {
    busy,
    review,
    setReview,
    typing,
    setTyping,
    consent,
    setConsent,
    itemEdit,
    setItemEdit,
    photoRef,
    runText,
    readFiles,
    cancel,
    stop: voice.stop,
    want,
    allow,
    leaveReview,
  };
}
