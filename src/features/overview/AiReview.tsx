/**
 * Nhận xét tổng kết. G1 (v0.16): luôn có nhận xét trên máy theo giọng đã chọn, không cần key, kể cả khi công tắc AI tắt.
 * A-05: có key và công tắc bật thì thêm nút "Nhận xét bằng AI"; gọi được thì thay bằng bản AI (tiêu đề, tối đa 3 ý,
 * 1 gợi ý), "Vì sao?" hiện đúng các dòng số đã gửi, model và token; "Viết lại" gọi lại; lỗi thì giữ bản trên máy kèm
 * dòng báo lỗi. Lưu đệm theo kỳ và số liệu.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useUI } from '../../app/ui';
import { type AiResult, askAI, cachedAI } from '../../ai/client';
import { type Review, type ReviewLine, reviewRequest } from '../../ai/features';
import { FAIL_TEXT } from '../../ai/openai';
import { type LocalReview, type LocalReviewInput, localReview } from '../../domain/localReview';
import { formatNumber } from '../../domain/money';
import { db } from '../../db/schema';
import { Button, SectionTitle, TextAction } from '../../ui/controls';

type Shown = Extract<AiResult<Review>, { ok: true }> & { key: string; sent: ReviewLine[] };

export function AiReview({ kind, lines, local }: { kind: 'month' | 'week'; lines: ReviewLine[]; local: LocalReviewInput }) {
  const ui = useUI();
  const ready = useLiveQuery(async () => {
    const [key, s] = await Promise.all([db.secrets.get('openai'), db.settings.get('app')]);
    return { key: !!key, on: !!s?.ai?.features.review, tone: s?.ai?.tone };
  }, []);
  const req = reviewRequest(kind, lines, ready?.tone);
  // Kết quả gắn với khóa và đúng các dòng đã gửi: số liệu đổi (sang ngày mới, thêm giao dịch) thì không hiện kết quả cũ.
  const [saved, setSaved] = useState<Shown | null>(null);
  const result = saved && saved.key === req.cacheKey ? saved : null;
  const [fail, setFail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState(false);
  const run = useRef(0);

  // Đã nhận xét kỳ này với đúng số liệu này thì hiện lại ngay, không gọi mạng. Chạy lại khi khóa (số liệu) đổi; các dòng
  // và hàm kiểm lấy theo lần vẽ lúc đó, không làm đọc lại.
  const current = useEffectEvent(() => ({ sent: lines, accept: req.accept }));
  useEffect(() => {
    let alive = true;
    const key = req.cacheKey;
    const { sent, accept } = current();
    void cachedAI('review', key, accept).then((r) => alive && r?.ok && setSaved({ ...r, key, sent }));
    return () => {
      alive = false;
    };
  }, [req.cacheKey]);

  if (!ready) return null;
  const canAI = ready.key && ready.on;
  const shown = canAI && result ? result : null;
  const own = localReview(local, ready.tone ?? 'diu');

  const ask = async (refresh: boolean) => {
    const id = ++run.current;
    const key = req.cacheKey;
    const sent = lines;
    setBusy(true);
    setFail(null);
    const r = await askAI({ feature: 'review', ...req, refresh });
    if (id !== run.current) return;
    setBusy(false);
    if (r.ok) setSaved({ ...r, key, sent });
    else setFail(FAIL_TEXT[r.reason].replace(', đã dùng cách trên máy', ''));
  };

  return (
    // D-133: tên phần đứng trên thẻ, nhận xét trong một thẻ trắng bo 20; "Vì sao?", "Cài đặt → AI" là nút chữ không gạch chân.
    <section className="mt-2 flex flex-col" data-testid="ai-review">
      <div className="px-4">
        <SectionTitle
          action={
            shown && (
              <TextAction disabled={busy} onClick={() => void ask(true)}>
                {busy ? 'Đang viết…' : 'Viết lại'}
              </TextAction>
            )
          }
        >
          Nhận xét
        </SectionTitle>
      </div>
      <div className="card flex flex-col rounded-[20px] px-4 pt-1 pb-4">
        <div className={busy ? 'opacity-50' : ''}>
          {shown ? <ReviewBody review={shown.data} testId="ai-review" /> : <ReviewBody review={own} testId="local-review" />}
        </div>
        <p className="chu-thich m-0 mt-1 text-chu-phu" data-testid="review-source">
          {shown ? `Nhận xét AI · ${shown.model}` : 'Nhận xét trên máy'}
        </p>
        {fail && (
          <p className="chu-thich mt-1 mb-0 text-chu-phu" role="status" data-testid="ai-review-fail">
            {fail}
          </p>
        )}
        {canAI && !shown && (
          <Button variant="secondary" block className="mt-3" disabled={busy} onClick={() => void ask(false)}>
            {busy ? 'Đang viết nhận xét…' : 'Nhận xét bằng AI'}
          </Button>
        )}
        {!ready.key && (
          <p className="chu-thich mt-1 mb-0 text-chu-phu">
            Muốn có nhận xét bằng AI: thêm key ở{' '}
            <button type="button" className="hit font-semibold text-muc" onClick={() => ui.push({ name: 'ai' })}>
              Cài đặt → AI
            </button>
            .
          </p>
        )}
        {shown && (
          <>
            <button type="button" onClick={() => setWhy((w) => !w)} aria-expanded={why} className="press mt-1 -ml-1 h-11 self-start px-1 text-[13px] font-semibold text-muc">
              Vì sao?
            </button>
            {why && (
              <div className="pt-1" data-testid="ai-review-why">
                <p className="chu-thich m-0 text-chu-phu">
                  Dữ liệu đã gửi cho {shown.model} ({formatNumber(shown.tokens)} token{shown.cached ? ', kết quả đã lưu, không gọi lại' : ''}). Không gửi ghi chú,
                  tên người hay từng giao dịch.
                </p>
                <dl className="m-0 mt-1">
                  {shown.sent.map((l) => (
                    <div key={l.label} className="flex justify-between gap-3 py-1.5 text-[13px]">
                      <dt className="text-chu-phu">{l.label}</dt>
                      <dd className="m-0 text-right font-semibold tabular">{l.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** Tiêu đề, các ý, gợi ý: cùng một cách trình bày cho bản trên máy và bản AI (testId khác nhau để phân biệt). */
function ReviewBody({ review, testId }: { review: LocalReview; testId: 'ai-review' | 'local-review' }) {
  return (
    <>
      <p className="mt-3 mb-0 text-[15px] leading-6 font-semibold" data-testid={`${testId}-title`}>
        {review.title}
      </p>
      <ul className="m-0 mt-2 list-none p-0">
        {review.points.map((p) => (
          <li key={p} className="flex gap-2 py-1.5 text-[15px] leading-[22px]" data-testid={`${testId}-point`}>
            <span aria-hidden="true" className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-muc" />
            <span>{p}</span>
          </li>
        ))}
      </ul>
      {review.suggestion && (
        <p className="mt-2 mb-0 rounded-[14px] bg-vang px-3 py-2.5 text-[15px] leading-5 font-semibold" data-testid={`${testId}-suggestion`}>
          {review.suggestion}
        </p>
      )}
    </>
  );
}
