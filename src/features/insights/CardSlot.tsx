import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { useInsightActions } from '../../app/actions';
import { useCategoryMap } from '../../app/hooks';
import { type Card, useUI } from '../../app/ui';
import { formatDM } from '../../domain/dates';
import { RULES } from '../../domain/insights/engine';
import { formatCompact } from '../../domain/money';
import { dueOccurrences } from '../../domain/recurring';
import { answerRecurring, dismissInsight, toggleMutedRule } from '../../db/repo';
import { db } from '../../db/schema';
import { Button } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Sheet } from '../../ui/Sheet';

/** Khe thẻ duy nhất trên màn Nhập (E-01 quy tắc 1, 2). */
export function CardSlot() {
  const { card } = useUI();
  if (!card) return null;
  return card.type === 'recurring' ? <RecurringDueCard /> : <InsightCard card={card} />;
}

function InsightCard({ card }: { card: Extract<Card, { type: 'insight' }> }) {
  const { setCard, showToast } = useUI();
  const run = useInsightActions();
  const [why, setWhy] = useState(false);
  const { insight } = card;
  const warning = insight.ruleId.startsWith('W');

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
    <div
      role="status"
      data-testid="insight-card"
      data-rule={insight.ruleId}
      className={`anim-fade-in rounded-2xl border-l-4 bg-surface px-3 py-2 ${warning ? 'border-warn' : 'border-primary'}`}
    >
      <div className="flex items-start gap-2">
        <p className="flex-1 text-[14px] leading-snug">{insight.text}</p>
        <button type="button" onClick={close} aria-label="Đóng thông điệp" className="-mt-0.5 -mr-1 rounded-full p-1 text-muted">
          <Icon name="close" size={16} />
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
          <p className="text-[15px] leading-snug font-medium">{insight.text}</p>
          <p className="mt-2 text-[15px] leading-relaxed text-muted">{insight.why}</p>
          <p className="mt-3 text-[13px] text-muted">
            Loại: {RULES[insight.ruleId].name}. Có thể bật lại trong Cài đặt → Cảnh báo và gợi ý.
          </p>
        </Sheet>
      )}
      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
        {insight.actions.map((a) => (
          <button
            key={a.type + a.label}
            type="button"
            className="text-[14px] font-semibold text-primary"
            onClick={async () => {
              close();
              await run(a);
            }}
          >
            {a.label}
          </button>
        ))}
        <button type="button" onClick={() => setWhy(true)} className="text-[14px] text-muted" aria-haspopup="dialog">
          Vì sao?
        </button>
      </div>
    </div>
  );
}

/** F-60: hỏi xác nhận từng khoản định kỳ đến hạn; mỗi lần đến hạn chỉ hỏi một lần. */
function RecurringDueCard() {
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

  const answer = async (id: string, date: string, record: boolean) => {
    await answerRecurring(id, date, record);
    if (record) showToast({ text: 'Đã ghi khoản định kỳ' });
  };
  const recordAll = async () => {
    for (const i of items) for (const d of i.all) await answerRecurring(i.r.id, d, true);
    showToast({ text: `Đã ghi ${total} khoản định kỳ` });
  };

  return (
    <div className="anim-fade-in rounded-2xl bg-surface px-3 py-2.5" data-testid="recurring-card">
      <div className="text-[13px] font-semibold text-muted">Khoản định kỳ đến hạn</div>
      {items.map(({ r, date, more }) => (
        <div key={r.id} className="flex items-center gap-2 py-1.5">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[14px] font-medium">
              {r.template.note || (r.template.categoryId ? cats.get(r.template.categoryId)?.name : '') || 'Khoản định kỳ'}
            </div>
            <div className="tabular text-[12px] text-muted">
              {formatCompact(r.template.amount)} · {formatDM(date)}
              {more > 0 ? ` · còn ${more} lần nữa` : ''}
            </div>
          </div>
          <button type="button" onClick={() => answer(r.id, date, false)} className="rounded-lg px-2.5 py-1.5 text-[14px] text-muted">
            Bỏ qua
          </button>
          <button
            type="button"
            onClick={() => answer(r.id, date, true)}
            className="rounded-lg bg-primary px-3 py-1.5 text-[14px] font-semibold text-on-primary"
          >
            Ghi
          </button>
        </div>
      ))}
      {total > 1 && (
        <button type="button" onClick={recordAll} className="mt-0.5 text-[14px] font-semibold text-primary">
          Ghi tất cả ({total})
        </button>
      )}
    </div>
  );
}
