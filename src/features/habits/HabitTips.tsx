/**
 * H-07 "Gợi ý tuần này": có AI thì model lớn viết tối đa 3 gợi ý từ số liệu tuần (không gửi gì của Tài chính),
 * "Vì sao?" hiện đúng dữ liệu đã gửi (lưu cùng gợi ý), "Viết lại" gọi lại; lưu đệm theo tuần và danh sách thói quen,
 * nên check-in hay sang ngày mới trong tuần không làm mất gợi ý. Không có AI: gợi ý theo quy tắc trên máy.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useUI } from '../../app/ui';
import { type AiResult, askAI, cachedAI } from '../../ai/client';
import { type ReviewLine, acceptTips, habitTipsRequest, sentLines } from '../../ai/features';
import { FAIL_TEXT } from '../../ai/openai';
import { weekStart } from '../../domain/dates';
import { type HabitWeekRow, offlineHabitTips } from '../../domain/habits';
import { formatNumber } from '../../domain/money';
import { db } from '../../db/schema';
import { Button, Empty, SectionTitle, TextAction } from '../../ui/controls';

type Shown = Extract<AiResult<string[]>, { ok: true }> & { key: string; sent: ReviewLine[] };

export function HabitTips({ rows }: { rows: HabitWeekRow[] }) {
  const ui = useUI();
  const req = habitTipsRequest(rows, weekStart(ui.today));
  const ready = useLiveQuery(async () => {
    const [key, s] = await Promise.all([db.secrets.get('openai'), db.settings.get('app')]);
    return { key: !!key, on: !!s?.ai?.features.habits, tone: s?.ai?.tone };
  }, []);
  const [saved, setSaved] = useState<Shown | null>(null);
  // Tắt công tắc hoặc xóa key thì thôi hiện gợi ý AI cũ.
  const result = ready?.key && ready.on && saved && saved.key === req.cacheKey ? saved : null;
  const [fail, setFail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState(false);
  const run = useRef(0);
  // G8: đợi cài đặt nạp xong mới vẽ mẹo, để mẹo không hiện giọng Dịu rồi mới đổi sang giọng đã chọn.
  const offline = ready ? offlineHabitTips(rows, ready.tone) : [];

  // Đọc lại gợi ý đã lưu mỗi khi khóa (số liệu tuần) đổi. Dòng gửi kèm và số dòng lấy theo lần vẽ lúc đó, không làm đọc lại.
  const current = useEffectEvent(() => ({ fallback: req.lines, any: rows.length > 0 }));
  useEffect(() => {
    let alive = true;
    const key = req.cacheKey;
    const { fallback, any } = current();
    if (any) {
      // Gợi ý đã lưu được kiểm số lúc nhận, theo số liệu tuần lúc đó; số liệu đổi trong tuần (check-in) thì vẫn giữ.
      void cachedAI('habits', key, (d) => acceptTips(d)).then((r) => alive && r?.ok && setSaved({ ...r, key, sent: r.user ? sentLines(r.user) : fallback }));
    }
    return () => {
      alive = false;
    };
  }, [req.cacheKey]);

  const ask = async (refresh: boolean) => {
    const id = ++run.current;
    const key = req.cacheKey;
    setBusy(true);
    setFail(null);
    const r = await askAI({ feature: 'habits', ...req, refresh });
    if (id !== run.current) return;
    setBusy(false);
    if (r.ok) setSaved({ ...r, key, sent: sentLines(r.user) });
    // "Viết lại" lỗi thì gợi ý AI cũ vẫn đang hiện: nói đúng như vậy.
    else setFail(FAIL_TEXT[r.reason].replace(', đã dùng cách trên máy', refresh ? ', vẫn giữ gợi ý cũ' : ', đang dùng gợi ý trên máy'));
  };

  const canAI = !!ready?.key && ready.on && rows.length > 0;
  const tips = result ? result.data : offline;
  if (!ready) return null;

  return (
    <section className="mt-6 flex flex-col" data-testid="habit-tips">
      <SectionTitle
        action={
          result && (
            <TextAction disabled={busy} onClick={() => void ask(true)}>
              {busy ? 'Đang viết…' : 'Viết lại'}
            </TextAction>
          )
        }
      >
        Gợi ý tuần này
      </SectionTitle>
      {tips.length === 0 ? (
        <Empty>Thêm thói quen để có gợi ý.</Empty>
      ) : (
        <ul className={`m-0 list-none p-0 ${busy ? 'opacity-50' : ''}`}>
          {tips.map((t) => (
            <li key={t} className="flex gap-2 border-b border-ke-nhat py-2 text-[15px] leading-[22px] last:border-b-0" data-testid="habit-tip">
              <span aria-hidden="true" className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-muc" />
              <span>{t}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="chu-thich m-0 mt-2 text-chu-phu" data-testid="habit-tips-source">
        {result
          ? `Gợi ý bằng AI · ${result.model} · ${formatNumber(result.tokens)} token${result.cached ? ' (đã lưu)' : ''}`
          : 'Gợi ý trên máy, theo số lần làm 7 ngày qua so với 7 ngày trước đó.'}
      </p>
      {fail && (
        <p className="chu-thich m-0 mt-1 text-chu-phu" role="status" data-testid="habit-tips-fail">
          {fail}
        </p>
      )}
      {canAI && !result && (
        <Button variant="secondary" block className="mt-3" disabled={busy} onClick={() => void ask(false)} data-testid="habit-tips-ai">
          {busy ? 'Đang viết gợi ý…' : 'Gợi ý bằng AI'}
        </Button>
      )}
      {ready && !(ready.key && ready.on) && rows.length > 0 && (
        <p className="chu-thich m-0 mt-1 text-chu-phu">
          {ready.key ? '"Gợi ý thói quen" bằng AI đang tắt, bật ở' : 'Muốn có gợi ý bằng AI: thêm key ở'}{' '}
          <button type="button" className="font-semibold text-muc underline underline-offset-2" onClick={() => ui.push({ name: 'ai' })}>
            Cài đặt → AI
          </button>
          .
        </p>
      )}
      {result && (
        <>
          <button type="button" onClick={() => setWhy((w) => !w)} aria-expanded={why} className="press mt-1 h-11 self-start text-[15px] font-semibold underline underline-offset-4">
            Vì sao?
          </button>
          {why && (
            <div className="border-t border-ke-nhat pt-2" data-testid="habit-tips-why">
              <p className="chu-thich m-0 text-chu-phu">
                Dữ liệu đã gửi cho {result.model}: tên thói quen, mục tiêu, số lần làm và chuỗi. Không gửi gì của Tài chính.
              </p>
              <dl className="m-0 mt-1">
                {result.sent.map((l) => (
                  <div key={l.label} className="flex flex-col border-b border-ke-nhat py-1.5 text-[13px] last:border-b-0">
                    <dt className="font-semibold">{l.label}</dt>
                    <dd className="m-0 text-chu-phu">{l.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </>
      )}
    </section>
  );
}
