/**
 * A-03 nhập bằng câu: gõ một câu nhiều khoản, bấm Tách, xem lại và sửa từng khoản, "Lưu N khoản" có hoàn tác.
 * Luôn tách trên máy trước để thấy kết quả ngay; có AI thì thay bằng kết quả AI (D-11). Câu có vay nợ không gửi lên AI.
 * G-10: phần "… chia 3", "… chia với Minh", "Lan trả … chia 3" tách riêng thành dòng Chia tiền (mở bảng Chia);
 * câu có phần chia tiền chỉ tách trên máy (D-48).
 * D-77 Nhập nhanh: thêm Nói (ghi âm → chữ → tách như câu gõ) và Chụp ảnh, Chọn ảnh (AI đọc một khoản từ hóa đơn hoặc ảnh
 * chuyển khoản). Hai tính năng gửi ảnh, ghi âm tắt sẵn; lần đầu bấm thì hỏi bật ngay trong bảng. Ảnh, ghi âm không lưu.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { RECORD_ERROR_TEXT, shrinkImage, useVoiceClip } from '../../app/media';
import { useUI } from '../../app/ui';
import { askAI, getAiSettings, getKey, transcribe } from '../../ai/client';
import { acceptParse, acceptPhoto, mentionsDebt, mentionsSplit, parseRequest, photoRequest } from '../../ai/features';
import { type AiFailReason, FAIL_TEXT } from '../../ai/openai';
import { addDays, formatDayShort } from '../../domain/dates';
import { formatNumber, formatVND } from '../../domain/money';
import { otherCategoryId, parseSentence, type SentenceItem } from '../../domain/parseSentence';
import { extractSplits } from '../../domain/splitSentence';
import { normalizeSpokenAmounts } from '../../domain/spokenAmount';
import type { Category, Transaction } from '../../domain/types';
import { addTransactions, deleteTransactions, updateSettings } from '../../db/repo';
import { db } from '../../db/schema';
import { AmountSheet } from '../../ui/AmountField';
import { Button } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';
import { type SplitDraft, SplitSheet, draftFromSentence } from '../split/SplitSheet';

type Source = { by: 'device' } | { by: 'ai'; model: string; tokens: number; cached: boolean } | { by: 'photo'; model: string; tokens: number };
/** Khoản đã tách; khoản đọc từ ảnh có thể gắn một khoản cố định chưa trả cùng số tiền (D-77). */
type Item = SentenceItem & { fixedItemId?: string };
type Want = 'camera' | 'pick' | 'voice';
export interface QuickBill {
  id: string;
  name: string;
  amount: number;
  categoryId: string;
}

const FAIL_WHAT: Partial<Record<AiFailReason, string>> = {
  offline: 'Cần mạng để đọc',
  limit: 'Đã hết hạn mức token hôm nay, chưa đọc được',
  timeout: 'AI trả lời quá 20 giây, chưa đọc được',
  auth: 'Key AI không hợp lệ, chưa đọc được',
  rate: 'OpenAI đang giới hạn lượt gọi, chưa đọc được',
};
const failText = (what: 'ảnh' | 'giọng nói', reason: AiFailReason) => `${FAIL_WHAT[reason] ?? 'Chưa đọc được'} ${what}. Vẫn gõ câu được.`;

export function SentenceSheet({
  categories,
  history,
  people,
  loanPeople,
  walletId,
  bills = [],
  onClose,
  onSaved,
}: {
  categories: Category[];
  history: Transaction[];
  /** Tên người trong sổ (vay nợ, chia tiền, nhóm): câu có tên này thì không gửi lên AI. */
  people: string[];
  /** Tên người của khoản vay thường (không phải chia tiền): khoản nhắc tên này không lưu thành khoản chi (D-27). */
  loanPeople: string[];
  walletId: string;
  /** Khoản cố định chưa trả của tháng: khoản đọc từ ảnh trùng số tiền thì gợi ý gắn vào (D-77). */
  bills?: QuickBill[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const ui = useUI();
  const { today } = ui;
  const [typed, setText] = useState('');
  const [items, setItems] = useState<Item[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [source, setSource] = useState<Source>({ by: 'device' });
  const [note, setNote] = useState<string | null>(null); // vì sao không dùng AI
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<number | null>(null);
  // Dòng chia tiền; splitId là lần chia đã lưu. "Đã chia" đọc từ dữ liệu nên hoàn tác thì dòng mở lại.
  const [splits, setSplits] = useState<{ text: string; draft: SplitDraft; splitId?: string }[]>([]);
  const [splitting, setSplitting] = useState<number | null>(null);
  const [savedItems, setSavedItems] = useState(false);
  const savedIds = splits.flatMap((x) => (x.splitId ? [x.splitId] : []));
  const existing = useLiveQuery(async () => new Set((await db.splits.bulkGet(savedIds)).flatMap((x) => (x ? [x.id] : []))), [savedIds.join(',')]);
  const isDone = (x: { splitId?: string }) => !!x.splitId && !!existing?.has(x.splitId);
  const run = useRef(0);
  const savingRef = useRef(false);
  // D-77: key và công tắc ảnh, giọng nói (đọc trực tiếp để bật ngay trong bảng không phải chờ trang Cài đặt).
  const ai = useLiveQuery(async () => ({ key: !!(await getKey()), s: await getAiSettings() }), []);
  const [consent, setConsent] = useState<Want | null>(null);
  const [reading, setReading] = useState<'photo' | 'voice' | null>(null);
  const [heard, setHeard] = useState<number | null>(null); // token của lần chuyển giọng nói vừa rồi
  const cameraRef = useRef<HTMLInputElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const voice = useVoiceClip(
    async (clip) => {
      const id = ++run.current;
      setReading('voice');
      setNote(null);
      const r = await transcribe(clip.blob, clip.filename);
      if (id !== run.current) return;
      setReading(null);
      if (!r.ok) return setNote(failText('giọng nói', r.reason));
      const t = normalizeSpokenAmounts(r.text);
      setText(t);
      setHeard(r.tokens);
      void split(t);
    },
    (e) => setNote(RECORD_ERROR_TEXT[e]),
  );
  const active = categories.filter((c) => !c.archived).sort((a, b) => a.order - b.order);

  const split = async (said?: string) => {
    const text = said ?? typed;
    const id = ++run.current;
    const { rest, clauses, skipped: notSplit } = extractSplits(text, { known: people });
    const found = clauses.flatMap((c) => {
      const draft = draftFromSentence(c.text, { today, walletId, categories, history, known: people });
      if (!draft) return [];
      const date = addDays(today, c.dayOffset);
      return [{ text: c.text, draft: { ...draft, date: date > today ? today : date } }];
    });
    setSplits(found);
    const local = parseSentence(rest, categories, history, today);
    const withCategory = local.items.map((i) => ({ ...i, categoryId: i.categoryId ?? otherCategoryId(categories, i.kind) }));
    setItems(withCategory);
    setSkipped([...local.skipped, ...notSplit]);
    setSource({ by: 'device' });
    setNote(null);
    const hasSplit = clauses.length > 0 || mentionsSplit(text);
    if (hasSplit || mentionsDebt(text, people)) {
      // Phần nói về khoản vay thường không lưu thành khoản chi: vay nợ làm đổi số dư ví theo chiều khác (SPEC §4, D-27).
      // Tên người chỉ có trong chia tiền, nhóm thì vẫn lưu thành khoản chi, chỉ không gửi lên AI (D-48).
      const debt = withCategory.filter((i) => mentionsDebt(i.note, loanPeople));
      setItems(withCategory.filter((i) => !mentionsDebt(i.note, loanPeople)));
      const loanText = debt.length ? ` Chưa lưu ở đây: ${debt.map((d) => d.note).join('; ')}. Ghi ở chip Cho vay, Đi vay.` : '';
      setNote(
        hasSplit
          ? `Câu có chia tiền nên chỉ tách trên máy (không gửi tên người lên AI).${loanText}`
          : mentionsDebt(text, loanPeople)
            ? `Câu có vay nợ nên chỉ tách trên máy (không gửi tên người lên AI).${loanText || ' Khoản vay nợ ghi ở chip Cho vay, Đi vay.'}`
            : 'Câu có tên người trong sổ nên chỉ tách trên máy (không gửi lên AI).',
      );
      return;
    }
    setBusy(true);
    const r = await askAI({ feature: 'parse', ...parseRequest(text, categories, today), accept: (d) => acceptParse(d, categories, today) });
    if (id !== run.current) return;
    setBusy(false);
    if (r.ok) {
      setItems(r.data);
      setSkipped([]);
      setSource({ by: 'ai', model: r.model, tokens: r.tokens, cached: r.cached });
    } else if (r.reason !== 'no-key' && r.reason !== 'off') {
      setNote(FAIL_TEXT[r.reason]);
    }
  };

  const readPhoto = async (file: File) => {
    const id = ++run.current;
    setReading('photo');
    setNote(null);
    let image: string;
    try {
      image = await shrinkImage(file);
    } catch {
      setReading(null);
      return setNote('Không mở được ảnh này. Thử ảnh khác.');
    }
    const r = await askAI({ feature: 'photo', ...photoRequest(categories, today), image, accept: (d) => acceptPhoto(d, categories, today) });
    if (id !== run.current) return;
    setReading(null);
    if (!r.ok) return setNote(failText('ảnh', r.reason));
    if (r.data.kind === 'unreadable') return setNote('Không thấy số tiền trong ảnh. Thử ảnh rõ hơn, hoặc gõ câu.');
    const item = r.data.item;
    const bill = item.kind === 'expense' ? bills.find((b) => b.amount === item.amount) : undefined;
    setItems([bill ? { ...item, fixedItemId: bill.id, categoryId: bill.categoryId, note: item.note || bill.name } : item]);
    setSplits([]);
    setSkipped([]);
    setHeard(null);
    setSource({ by: 'photo', model: r.model, tokens: r.tokens });
  };

  // Ô chọn tệp phải mở ngay trong sự kiện chạm (iOS), nên bật công tắc chạy song song, không chờ.
  const go = (what: Want) => {
    if (what === 'camera') cameraRef.current?.click();
    else if (what === 'pick') pickRef.current?.click();
    else void voice.start();
  };
  const want = (what: Want) => {
    setNote(null);
    if (!ai?.s.features[what === 'voice' ? 'voice' : 'photo']) setConsent(what);
    else go(what);
  };
  const allow = () => {
    if (!consent || !ai) return;
    const f = consent === 'voice' ? 'voice' : 'photo';
    void updateSettings({ ai: { ...ai.s, features: { ...ai.s.features, [f]: true } } });
    setConsent(null);
    go(consent);
  };
  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // chọn lại đúng ảnh đó vẫn chạy
    if (file) void readPhoto(file);
  };

  const update = (i: number, patch: Partial<Item>) => setItems((xs) => xs && xs.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const remove = (i: number) => setItems((xs) => xs && xs.filter((_, j) => j !== i));
  const valid = !!items && items.length > 0 && items.every((x) => x.amount > 0 && x.categoryId);
  const pending = splits.filter((x) => !isDone(x)).length;
  // Đã lưu một phần của câu (khoản thường hoặc một lần chia): không cho tách lại, để không lưu trùng.
  const locked = savedItems || splits.some((x) => x.splitId);

  const save = async () => {
    if (!items || !valid || savingRef.current) return;
    savingRef.current = true; // chạm hai lần liền không lưu trùng
    setSaving(true);
    let saved;
    try {
      saved = await addTransactions(
        items.map((x) => ({ kind: x.kind, amount: x.amount, categoryId: x.categoryId, note: x.note, date: x.date, walletId, fixedItemId: x.fixedItemId })),
      );
    } catch {
      savingRef.current = false;
      setSaving(false);
      ui.showToast({ text: 'Chưa lưu được, thử lại.', keep: true });
      return;
    }
    const total = saved.reduce((s, t) => s + (t.kind === 'income' ? 0 : t.amount), 0);
    if (pending > 0) {
      // Còn dòng chia tiền chưa chia: giữ bảng mở để không mất các dòng đó.
      setItems([]);
      setSavedItems(true);
      savingRef.current = false;
      setSaving(false);
    } else onSaved();
    ui.showToast({
      text: `Đã lưu ${saved.length} khoản${total ? `, chi ${formatVND(total)}` : ''}`,
      undo: () => deleteTransactions(saved.map((t) => t.id)),
      keep: pending > 0, // bảng còn mở trên màn Thêm
    });
  };

  return (
    <Sheet
      title="Nhập nhanh"
      onClose={onClose}
      footer={
        items && items.length === 0 && splits.length > 0 ? (
          <Button block disabled={pending > 0} onClick={onSaved} data-testid="sentence-save">
            {pending > 0 ? `Còn ${pending} dòng chia tiền chưa chia` : 'Xong'}
          </Button>
        ) : (
          <Button block disabled={!valid || busy || saving} onClick={() => void save()} data-testid="sentence-save">
            {items && items.length > 0 ? `Lưu ${items.length} khoản` : 'Lưu'}
          </Button>
        )
      }
    >
      <label className="flex flex-col gap-0.5">
        <span className="text-[13px] leading-[18px] font-semibold">Gõ một câu, nhiều khoản</span>
        <textarea
          value={typed}
          onChange={(e) => {
            setText(e.target.value);
            setHeard(null);
          }}
          readOnly={locked}
          rows={2}
          placeholder="sáng phở 45, grab 60, tối siêu thị 320"
          className="min-h-[68px] w-full resize-none rounded-none border-0 border-b border-ke-nhat focus:border-muc bg-transparent px-0 py-2 text-[16px] leading-6 text-muc outline-none placeholder:text-chu-phu focus:border-b-2"
        />
      </label>
      {ai?.key && (
        // Ba nút một hàng trên khổ 375 (343 pt bề ngang): mỗi nút một phần ba, đệm ngang hẹp.
        <div className="mt-3 grid grid-cols-3 gap-2" role="group" aria-label="Nhập bằng giọng nói hoặc ảnh">
          {voice.recording ? (
            <Button variant="primary" size="md" onClick={voice.stop} className="px-2 whitespace-nowrap tabular" aria-label={`Dừng ghi âm, đã nghe ${voice.elapsed} giây`} data-testid="quick-stop">
              <Icon name="stop" size={16} /> 0:{String(voice.elapsed).padStart(2, '0')}
            </Button>
          ) : (
            <Button variant="secondary" size="md" disabled={busy || locked || !!reading} onClick={() => want('voice')} className="px-2 whitespace-nowrap" data-testid="quick-voice">
              <Icon name="mic" size={18} /> Nói
            </Button>
          )}
          <Button variant="secondary" size="md" disabled={busy || locked || !!reading || voice.recording} onClick={() => want('camera')} className="px-2 whitespace-nowrap" aria-label="Chụp ảnh" data-testid="quick-camera">
            <Icon name="camera" size={18} /> Chụp
          </Button>
          <Button variant="secondary" size="md" disabled={busy || locked || !!reading || voice.recording} onClick={() => want('pick')} className="px-2 whitespace-nowrap" aria-label="Chọn ảnh" data-testid="quick-pick">
            <Icon name="image" size={18} /> Ảnh
          </Button>
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={onFile} data-testid="quick-camera-input" />
          <input ref={pickRef} type="file" accept="image/*" hidden onChange={onFile} data-testid="quick-pick-input" />
        </div>
      )}
      {consent && (
        <div className="mt-3 flex flex-col gap-2 rounded-[20px] bg-nen-phim p-4" role="group" aria-label="Bật tính năng AI" data-testid="quick-consent">
          <p className="chu m-0">
            {consent === 'voice'
              ? 'Đoạn ghi âm sẽ được gửi tới OpenAI để chuyển thành chữ. Model chuyển giọng nói tính phí theo giá thường, không nằm trong phần token miễn phí; mỗi câu rất nhỏ. Ghi âm không lưu trong Orbit.'
              : 'Ảnh sẽ được gửi tới OpenAI để đọc số tiền. Ảnh chuyển khoản có thể có tên và số tài khoản; nếu tài khoản OpenAI đang chia sẻ dữ liệu để nhận token miễn phí, OpenAI có thể dùng ảnh để huấn luyện. Ảnh không lưu trong Orbit.'}
          </p>
          <div className="flex gap-2">
            <Button size="md" onClick={allow} data-testid="quick-allow">
              {consent === 'voice' ? 'Bật và nói' : 'Bật và chọn ảnh'}
            </Button>
            <Button variant="ghost" size="md" onClick={() => setConsent(null)}>
              Để sau
            </Button>
          </div>
        </div>
      )}
      {(voice.recording || reading) && (
        <p className="chu-thich mt-2 mb-0 text-chu-phu" role="status" data-testid="quick-status">
          {voice.recording ? 'Đang nghe… nói như khi gõ: phở 45, grab 60' : reading === 'photo' ? 'AI đang đọc ảnh…' : 'Đang chuyển thành chữ…'}
        </p>
      )}
      <div className="mt-3 flex items-center gap-3">
        <Button variant="secondary" size="md" disabled={!typed.trim() || busy || locked || !!reading || voice.recording} className="shrink-0 whitespace-nowrap" onClick={() => void split()}>
          {busy ? 'AI đang tách…' : items ? 'Tách lại' : 'Tách'}
        </Button>
        {items && (
          <span className="chu-thich text-chu-phu" data-testid="sentence-source">
            {heard !== null && `Nghe bằng AI · ${formatNumber(heard)} token · `}
            {source.by === 'photo'
              ? `Đọc ảnh bằng AI · ${source.model} · ${formatNumber(source.tokens)} token · ảnh không được lưu`
              : source.by === 'ai'
                ? `Tách bằng AI · ${source.model} · ${formatNumber(source.tokens)} token${source.cached ? ' (đã lưu)' : ''}`
                : 'Tách trên máy'}
          </span>
        )}
      </div>
      {locked && (
        <p className="chu-thich mt-2 mb-0 text-chu-phu" data-testid="sentence-locked">
          Đã lưu một phần của câu nên không tách lại được. Muốn sửa câu thì đóng bảng rồi mở lại.
        </p>
      )}
      {note && (
        <p className="chu-thich mt-2 mb-0 text-chu-phu" role="status" data-testid="sentence-note">
          {note}
        </p>
      )}

      {splits.length > 0 && (
        <section className="mt-4 flex flex-col" aria-label="Chia tiền">
          <h3 className="m-0 border-b border-ke-nhat pb-1.5 text-[13px] leading-[18px] font-semibold">Chia tiền</h3>
          {splits.map((x, i) => (
            <div key={`${i}:${x.text}`} className="flex min-h-14 items-center gap-2 border-b border-ke-nhat py-1.5" data-testid="sentence-split">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold">{x.draft.note || 'Chia tiền'}</span>
                <span className="block truncate text-[13px] text-chu-phu">
                  {formatNumber(x.draft.total)} ₫ · {x.draft.count ? `${x.draft.count} người` : 'chưa rõ số người'}
                  {x.draft.payer ? ` · ${x.draft.payer} trả` : ''}
                </span>
              </span>
              {isDone(x) ? (
                <span className="shrink-0 text-[15px] font-semibold">Đã chia</span>
              ) : (
                <Button variant="secondary" size="md" onClick={() => setSplitting(i)}>
                  Chia
                </Button>
              )}
            </div>
          ))}
        </section>
      )}

      {items && (items.length > 0 || splits.length === 0) && (
        <section className={`mt-4 flex flex-col ${busy ? 'opacity-50' : ''}`} aria-label="Các khoản đã tách" aria-busy={busy}>
          <h3 className="m-0 border-b border-ke-nhat pb-1.5 text-[13px] leading-[18px] font-semibold">{items.length === 0 ? 'Chưa tách được khoản nào' : `${items.length} khoản`}</h3>
          {items.map((x, i) => (
            <div key={i} className="flex flex-col gap-1 border-b border-ke-nhat py-2" data-testid="sentence-item">
              <div className="flex items-center gap-2">
                <input
                  value={x.note}
                  onChange={(e) => update(i, { note: e.target.value })}
                  aria-label={`Ghi chú khoản ${i + 1}`}
                  placeholder="Ghi chú"
                  disabled={busy}
                  className="h-11 min-w-0 flex-1 border-0 bg-transparent p-0 text-[16px] font-semibold text-muc outline-none placeholder:text-chu-phu"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditing(i)}
                  aria-label={`Số tiền khoản ${i + 1}: ${formatNumber(x.amount)} ₫`}
                  className={`press h-11 shrink-0 text-[15px] font-semibold tabular ${x.kind === 'income' ? 'text-thu' : ''}`}
                >
                  {x.kind === 'income' ? '+' : '−'}
                  {formatNumber(x.amount)}
                </button>
                <button type="button" disabled={busy} onClick={() => remove(i)} aria-label={`Bỏ khoản ${i + 1}`} className="press -mr-2.5 flex h-11 w-11 shrink-0 items-center justify-center">
                  <Icon name="close" size={18} />
                </button>
              </div>
              <div className="flex items-center gap-3 text-[13px]">
                <label className="relative flex h-9 min-w-0 flex-1 items-center gap-1 font-semibold">
                  <span className="truncate">{(x.kind === 'income' ? 'Thu · ' : 'Chi · ') + (categories.find((c) => c.id === x.categoryId)?.name ?? 'Chọn danh mục')}</span>
                  <Icon name="down" size={14} className="shrink-0" />
                  <select
                    value={x.categoryId ?? ''}
                    disabled={busy}
                    aria-label={`Danh mục khoản ${i + 1}`}
                    onChange={(e) => {
                      const c = categories.find((y) => y.id === e.target.value);
                      if (c) update(i, { categoryId: c.id, kind: c.type });
                    }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  >
                    <optgroup label="Chi">
                      {active.filter((c) => c.type === 'expense').map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Thu">
                      {active.filter((c) => c.type === 'income').map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>
                <label className="relative flex h-9 shrink-0 items-center gap-1 text-chu-phu">
                  <Icon name="calendar" size={14} />
                  <span>{formatDayShort(x.date, today)}</span>
                  <input
                    type="date"
                    max={today}
                    value={x.date}
                    disabled={busy}
                    aria-label={`Ngày khoản ${i + 1}`}
                    onChange={(e) => e.target.value && e.target.value <= today && update(i, { date: e.target.value })}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
              </div>
              {x.fixedItemId && (
                <div className="flex items-center justify-between gap-2 text-[13px]" data-testid="sentence-bill">
                  <span className="min-w-0 truncate">Trả khoản cố định "{bills.find((b) => b.id === x.fixedItemId)?.name}"</span>
                  <button type="button" onClick={() => update(i, { fixedItemId: undefined })} className="press h-9 shrink-0 font-semibold underline underline-offset-4">
                    Bỏ liên kết
                  </button>
                </div>
              )}
            </div>
          ))}
        </section>
      )}
      {skipped.length > 0 && (
        <p className="chu-thich mt-2 mb-0 text-chu-phu" data-testid="sentence-skipped">
          Chưa đọc được số tiền: {skipped.join('; ')}
        </p>
      )}

      {splitting !== null && splits[splitting] && (
        <SplitSheet
          draft={splits[splitting].draft}
          categories={categories}
          history={history}
          people={people}
          keepToast
          onClose={() => setSplitting(null)}
          onSaved={({ splitId }) => {
            const done = splitting;
            setSplits((xs) => xs.map((x, j) => (j === done ? { ...x, splitId } : x)));
            setSplitting(null);
          }}
        />
      )}
      {editing !== null && items?.[editing] && (
        <AmountSheet
          title={`Số tiền: ${items[editing].note || `khoản ${editing + 1}`}`}
          initial={items[editing].amount}
          onClose={() => setEditing(null)}
          onDone={(v) => {
            update(editing, { amount: v });
            setEditing(null);
          }}
        />
      )}
    </Sheet>
  );
}
