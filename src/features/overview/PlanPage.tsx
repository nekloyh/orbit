/** F-20 kế hoạch tháng 1 phút, F-25 sửa giữa tháng, F-62 hạn mức danh mục. */
import { useEffect, useState } from 'react';
import { useCategories, usePlan } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { fixedTotal, flexMonthOf } from '../../domain/budget';
import { addMonths, daysInMonth, formatMonthShort } from '../../domain/dates';
import { BILL_CATEGORY_ID } from '../../domain/defaults';
import { floorTo, formatCompact, formatVND } from '../../domain/money';
import { newId } from '../../domain/text';
import type { MonthPlan } from '../../domain/types';
import { draftPlan, savePlan } from '../../db/repo';
import { AmountField } from '../../ui/AmountField';
import { Button, Card, SectionTitle, SelectField } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Page } from '../../ui/Page';

const DAYS = Array.from({ length: 31 }, (_, i) => ({ value: i + 1, label: `Ngày ${i + 1}` }));

export function PlanPage({ month, onBack }: { month: string; onBack: () => void }) {
  const { showToast } = useUI();
  const existing = usePlan(month);
  const categories = useCategories();
  const [draft, setDraft] = useState<MonthPlan | null>(null);
  const [copied, setCopied] = useState(false);
  const [showLimits, setShowLimits] = useState(false);

  useEffect(() => {
    if (existing === undefined || draft) return;
    if (existing) {
      setDraft(structuredClone(existing));
      setShowLimits(Object.keys(existing.categoryLimits).length > 0);
    } else {
      void draftPlan(month).then((p) => {
        setDraft(p);
        setCopied(p.expectedIncome > 0 || p.fixedItems.length > 0);
      });
    }
  }, [existing, draft, month]);

  if (!draft) return <Page title="Kế hoạch" onBack={onBack}>{null}</Page>;

  const set = (patch: Partial<MonthPlan>) => setDraft({ ...draft, ...patch });
  const setItem = (id: string, patch: Partial<MonthPlan['fixedItems'][number]>) =>
    set({ fixedItems: draft.fixedItems.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
  const flex = flexMonthOf(draft);
  const perDay = floorTo(Math.max(0, flex) / daysInMonth(month), 10_000);
  const expenseCats = categories.filter((c) => c.type === 'expense' && (!c.archived || draft.categoryLimits[c.id]));
  const limitSum = Object.values(draft.categoryLimits).reduce((s, v) => s + v, 0);

  const save = async () => {
    const limits = Object.fromEntries(Object.entries(draft.categoryLimits).filter(([, v]) => v > 0));
    const fixedItems = draft.fixedItems.filter((f) => f.name.trim() || f.amount > 0).map((f) => ({ ...f, name: f.name.trim() || 'Khoản cố định' }));
    await savePlan({ ...draft, fixedItems, categoryLimits: limits });
    showToast({ text: `Đã lưu kế hoạch ${formatMonthShort(month)}` });
    onBack();
  };

  return (
    <Page title={`Kế hoạch ${month.slice(5)}/${month.slice(0, 4)}`} onBack={onBack}>
      {copied && (
        <p className="mb-3 rounded-xl bg-primary-soft px-3 py-2 text-[14px] text-primary">
          Đã điền sẵn từ kế hoạch {formatMonthShort(addMonths(month, -1))}. Sửa nếu có thay đổi rồi bấm Lưu.
        </p>
      )}
      <div className="space-y-4">
        <AmountField label="Thu nhập dự kiến" value={draft.expectedIncome} onChange={(v) => set({ expectedIncome: v })} testId="plan-income" />

        <Card className="!p-3">
          <SectionTitle>Khoản cố định · {formatVND(fixedTotal(draft))}</SectionTitle>
          <div className="space-y-3">
            {draft.fixedItems.map((f) => (
              <div key={f.id} className="space-y-2 rounded-xl bg-bg p-2.5">
                <div className="flex items-center gap-2">
                  <input
                    value={f.name}
                    onChange={(e) => setItem(f.id, { name: e.target.value })}
                    placeholder="Tên khoản (Tiền nhà, Điện…)"
                    aria-label="Tên khoản cố định"
                    className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 outline-none focus:border-primary"
                  />
                  <button
                    type="button"
                    aria-label={`Xóa ${f.name || 'khoản'}`}
                    onClick={() => set({ fixedItems: draft.fixedItems.filter((x) => x.id !== f.id) })}
                    className="rounded-lg p-2 text-bad"
                  >
                    <Icon name="trash" size={18} />
                  </button>
                </div>
                <div className="grid grid-cols-[1fr_auto] gap-2">
                  <AmountField label="Số tiền" value={f.amount} onChange={(v) => setItem(f.id, { amount: v })} />
                  <select
                    value={f.dueDay}
                    onChange={(e) => setItem(f.id, { dueDay: Number(e.target.value) })}
                    aria-label="Ngày đến hạn"
                    className="h-11 rounded-xl border border-line bg-surface px-2"
                  >
                    {DAYS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>
                <SelectField
                  label="Danh mục"
                  value={f.categoryId}
                  options={categories.filter((c) => c.type === 'expense' && (!c.archived || c.id === f.categoryId)).map((c) => ({ value: c.id, label: `${c.icon} ${c.name}` }))}
                  onChange={(v) => setItem(f.id, { categoryId: v })}
                />
              </div>
            ))}
            <Button
              variant="secondary"
              block
              onClick={() =>
                set({ fixedItems: [...draft.fixedItems, { id: newId(), name: '', amount: 0, dueDay: 5, categoryId: BILL_CATEGORY_ID }] })
              }
            >
              <Icon name="plus" size={18} /> Thêm khoản cố định
            </Button>
          </div>
        </Card>

        <AmountField label="Mục tiêu tiết kiệm" value={draft.savingTarget} onChange={(v) => set({ savingTarget: v })} testId="plan-saving" />
        <AmountField label="Tiền dư tháng trước" value={draft.carryOver} onChange={(v) => set({ carryOver: v })} />

        <Card className={flex > 0 ? '' : 'bg-bad-soft'}>
          <div className="flex items-baseline justify-between">
            <span className="text-[15px] font-semibold">Tiền linh hoạt</span>
            <span className={`tabular text-[22px] font-bold ${flex > 0 ? '' : 'text-bad'}`} data-testid="plan-flex">
              {formatVND(flex)}
            </span>
          </div>
          <p className="mt-1 text-[13px] text-muted">
            {flex > 0
              ? `Khoảng ${formatCompact(perDay)}/ngày. Thu nhập + tiền dư − khoản cố định − tiết kiệm.`
              : 'Khoản cố định và tiết kiệm đang vượt thu nhập dự kiến.'}
          </p>
        </Card>

        <Card className="!p-3">
          <button type="button" onClick={() => setShowLimits((v) => !v)} className="flex w-full items-center justify-between" aria-expanded={showLimits}>
            <span className="text-[15px] font-semibold">Hạn mức theo danh mục</span>
            <span className="text-[13px] text-muted">{showLimits ? 'Ẩn' : 'Không bắt buộc'}</span>
          </button>
          {showLimits && (
            <div className="mt-3 space-y-2">
              <p className={`text-[13px] ${limitSum > flex ? 'text-warn' : 'text-muted'}`}>
                Tổng hạn mức {formatVND(limitSum)} / tiền linh hoạt {formatVND(flex)}
              </p>
              {expenseCats.map((c) => (
                <AmountField
                  key={c.id}
                  label={`${c.icon} ${c.name}`}
                  value={draft.categoryLimits[c.id] ?? 0}
                  onChange={(v) => set({ categoryLimits: { ...draft.categoryLimits, [c.id]: v } })}
                />
              ))}
            </div>
          )}
        </Card>

        <Button block onClick={save} data-testid="plan-save">
          Lưu kế hoạch
        </Button>
      </div>
    </Page>
  );
}
