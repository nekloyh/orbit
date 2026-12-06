/**
 * Mục "Lưu ý" ở Ngân sách (E-01 quy tắc 1, 2): tối đa một thông điệp, hoặc danh sách khoản định kỳ đến hạn.
 * Có nội dung thì tab Ngân sách hiện chấm báo.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useInsightActions } from '../../app/actions';
import { useCategoryMap } from '../../app/hooks';
import { type InsightCard, useUI } from '../../app/ui';
import { formatDMShort } from '../../domain/dates';
import { RULES } from '../../domain/insights/rules';
import { formatNumber } from '../../domain/money';
import { dueOccurrences } from '../../domain/recurring';
import { type RecurringAnswer, answerRecurring, dismissInsight, toggleMutedRule, undoRecurringAnswers } from '../../db/repo';
import { db } from '../../db/schema';
import { Button, SectionTitle, TextAction } from '../../ui/controls';
import { Sheet } from '../../ui/Sheet';

export function NoticeSection() {
  const { card } = useUI();
  if (!card) return null;
  return (
    <section className="mt-5 flex flex-col">
      {card.type === 'recurring' ? <RecurringDue /> : <InsightNotice card={card} />}
    </section>
  );
}

function InsightNotice({ card }: { card: InsightCard }) {
  const { setCard, showToast } = useUI();
  const run = useInsightActions();
  const [why, setWhy] = useState(false);
  const { insight } = card;

  const close = () => {
    setCard(null);
    void dismissInsight(card.logId);
  };
  const mute = async () => {
    close();
    await toggleMutedRule(insight.ruleId, true);
    showToast({ text: `Đã tắt "${RULES[insight.ruleId].name}"`, undo: () => toggleMutedRule(insight.ruleId, false) });
  };

  return (
    <div role="status" data-testid="insight-card" data-rule={insight.ruleId}>
      <SectionTitle action={<TextAction onClick={close}>Đóng</TextAction>}>Lưu ý</SectionTitle>
      <p className="m-0 pt-2.5 text-[15px] leading-[22px]">{insight.text}</p>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        {insight.actions.map((a) => (
          <Button
            key={a.type + a.label}
            variant="secondary"
            size="md"
            onClick={async () => {
              close();
              await run(a);
            }}
          >
            {a.label}
          </Button>
        ))}
        <button type="button" onClick={() => setWhy(true)} className="press h-11 text-[15px] font-semibold underline underline-offset-4" aria-haspopup="dialog">
          Vì sao?
        </button>
      </div>
      {why && (
        <Sheet
          title="Vì sao có thông báo này?"
          onClose={() => setWhy(false)}
          footer={
            <Button block variant="secondary" onClick={mute}>
              Tắt loại thông báo này
            </Button>
          }
        >
          <p className="m-0 text-[15px] leading-[22px] font-semibold">{insight.text}</p>
          <p className="m-0 mt-2 text-[15px] leading-[22px] text-chu-phu">{insight.why}</p>
          <p className="m-0 mt-3 text-[13px] leading-[18px] text-chu-phu">
            Loại: {RULES[insight.ruleId].name}. Có thể bật lại trong Cài đặt, mục Cảnh báo và gợi ý.
          </p>
        </Sheet>
      )}
    </div>
  );
}

/** F-60: hỏi xác nhận từng khoản định kỳ đến hạn; mỗi lần đến hạn chỉ hỏi một lần. */
function RecurringDue() {
  const { today, setCard, showToast } = useUI();
  const recurrings = useLiveQuery(() => db.recurrings.toArray());
  const cats = useCategoryMap();
  const items = (recurrings ?? []).flatMap((r) => {
    const occ = dueOccurrences(r, today);
    return occ.length ? [{ r, date: occ[0]!, more: occ.length - 1, all: occ }] : [];
  });
  const total = items.reduce((s, i) => s + i.all.length, 0);

  useEffect(() => {
    if (recurrings !== undefined && items.length === 0) setCard((c) => (c?.type === 'recurring' ? null : c));
  }, [recurrings, items.length, setCard]);

  if (!items.length) return null;

  // Ghi có Hoàn tác (v0.16.3): xóa khoản vừa ghi và hỏi lại đúng lần đến hạn đó.
  const answer = async (id: string, date: string, record: boolean) => {
    const done = await answerRecurring(id, date, record);
    if (record && done?.tx) showToast({ text: 'Đã ghi khoản định kỳ', undo: () => undoRecurringAnswers([done]) });
  };
  const recordAll = async () => {
    const done: RecurringAnswer[] = [];
    for (const i of items) for (const d of i.all) {
      const a = await answerRecurring(i.r.id, d, true);
      if (a) done.push(a);
    }
    if (done.length) showToast({ text: `Đã ghi ${done.length} khoản định kỳ`, undo: () => undoRecurringAnswers(done) });
  };

  return (
    <div data-testid="recurring-card">
      <SectionTitle action={total > 1 ? <TextAction onClick={recordAll}>Ghi tất cả ({total})</TextAction> : undefined}>Định kỳ đến hạn</SectionTitle>
      {items.map(({ r, date, more }) => (
        <div key={r.id} className="flex min-h-[52px] items-center gap-2 border-b border-ke-nhat py-1.5 last:border-b-0">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] leading-[22px] font-semibold">
              {r.template.note || (r.template.categoryId ? cats.get(r.template.categoryId)?.name : '') || 'Khoản định kỳ'}
            </div>
            <div className="text-[13px] leading-4 text-chu-phu tabular">
              {formatNumber(r.template.amount)} ₫, ngày {formatDMShort(date)}
              {more > 0 ? `, còn ${more} lần nữa` : ''}
            </div>
          </div>
          <button type="button" onClick={() => answer(r.id, date, false)} className="press h-11 px-2 text-[13px] font-semibold text-chu-phu">
            Bỏ qua
          </button>
          <Button size="md" onClick={() => answer(r.id, date, true)}>
            Ghi
          </Button>
        </div>
      ))}
    </div>
  );
}
