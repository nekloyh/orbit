/** F-20 kế hoạch tháng 1 phút, F-25 sửa giữa tháng, F-62 hạn mức danh mục. */
import { useEffect, useState } from 'react';
import { useCategories, usePlan, useWallets } from '../../app/hooks';
import { useOnce } from '../../app/once';
import { useUI } from '../../app/ui';
import { fixedTotal, flexMonthOf } from '../../domain/budget';
import { addMonths, daysInMonth, formatMonthShort } from '../../domain/dates';
import { BILL_CATEGORY_ID, INCOME_WALLET_ID } from '../../domain/defaults';
import { floorTo, formatNumber } from '../../domain/money';
import { newId } from '../../domain/text';
import type { MonthPlan } from '../../domain/types';
import { draftPlan, savePlan } from '../../db/repo';
import { AmountField } from '../../ui/AmountField';
import { Button, SectionTitle, SelectField, TextAction } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Page } from '../../ui/Page';
import { useChanged } from '../../ui/useChanged';

const DAYS = Array.from({ length: 31 }, (_, i) => ({ value: i + 1, label: `Ngày ${i + 1}` }));
const INCOME_DAYS = [{ value: 0, label: 'Chưa đặt' }, ...DAYS];

export function PlanPage({ month, onBack }: { month: string; onBack: () => void }) {
  const { showToast } = useUI();
  const wallets = useWallets();
  const existing = usePlan(month);
  const categories = useCategories();
  const [draft, setDraft] = useState<MonthPlan | null>(null);
  // Ví nhận đã ẩn vẫn hiện cho đúng giá trị đang lưu, để không âm thầm đổi sang ví khác.
  const walletOptions = wallets.all.filter((w) => !w.archived || w.id === (draft?.incomeWalletId ?? INCOME_WALLET_ID)).map((w) => ({ value: w.id, label: w.name }));
  const [copied, setCopied] = useState(false);
  const [showLimits, setShowLimits] = useState(false);
  const saving = useOnce();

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

  // v0.16.3: đã sửa khác bản lúc mở thì quay lại mà chưa lưu phải hỏi.
  const dirty = useChanged(draft, !!draft);
  // "Ngân sách" chỉ là tên tab; trang này luôn là "Kế hoạch tháng N" (v0.16.3).
  const title = `Kế hoạch tháng ${Number(month.slice(5, 7))}`;
  if (!draft) return <Page title={title} onBack={onBack}>{null}</Page>;

  const set = (patch: Partial<MonthPlan>) => setDraft({ ...draft, ...patch });
  const setItem = (id: string, patch: Partial<MonthPlan['fixedItems'][number]>) =>
    set({ fixedItems: draft.fixedItems.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
  const flex = flexMonthOf(draft);
  const perDay = floorTo(Math.max(0, flex) / daysInMonth(month), 10_000);
  const expenseCats = categories.filter((c) => c.type === 'expense' && (!c.archived || draft.categoryLimits[c.id]));
  const limitSum = Object.values(draft.categoryLimits).reduce((s, v) => s + v, 0);

  // Chạm hai lần chỉ lưu và đóng trang một lần: onBack bỏ trang trên cùng, gọi hai lần là đóng luôn trang nằm dưới (v0.16.3).
  const save = () =>
    saving.run(async () => {
      const limits = Object.fromEntries(Object.entries(draft.categoryLimits).filter(([, v]) => v > 0));
      const fixedItems = draft.fixedItems.filter((f) => f.name.trim() || f.amount > 0).map((f) => ({ ...f, name: f.name.trim() || 'Khoản cố định' }));
      await savePlan({ ...draft, fixedItems, categoryLimits: limits });
      showToast({ text: `Đã lưu kế hoạch ${formatMonthShort(month)}` });
      onBack();
    });

  return (
    <Page title={title} onBack={onBack} dirty={dirty}>
      {copied && (
        <p className="m-0 mb-4 bg-vang px-3 py-2.5 text-[15px] leading-5 font-semibold">
          Đã điền sẵn từ kế hoạch {formatMonthShort(addMonths(month, -1))}. Sửa nếu có thay đổi rồi bấm Lưu.
        </p>
      )}
      <div className="flex flex-col gap-4">
        <AmountField label="Thu nhập dự kiến" value={draft.expectedIncome} onChange={(v) => set({ expectedIncome: v })} testId="plan-income" />
        {draft.expectedIncome > 0 && (
          <div className="-mt-1 flex flex-col gap-1.5">
            <div className="grid grid-cols-2 gap-3">
              <SelectField
                label="Ngày nhận"
                value={draft.incomeDay ?? 0}
                options={INCOME_DAYS}
                onChange={(v) => {
                  const { incomeDay: _drop, ...rest } = draft;
                  setDraft(v ? { ...rest, incomeDay: v } : rest);
                }}
              />
              <SelectField
                label="Vào ví"
                value={draft.incomeWalletId ?? INCOME_WALLET_ID}
                options={walletOptions}
                onChange={(v) => set({ incomeWalletId: v })}
              />
            </div>
          </div>
        )}

        <section className="mt-2 flex flex-col">
          <SectionTitle action={<span className="text-[13px] leading-9 font-semibold tabular">{formatNumber(fixedTotal(draft))} ₫</span>}>Khoản cố định</SectionTitle>
          {draft.fixedItems.map((f) => (
            <div key={f.id} className="flex flex-col gap-3 border-b border-ke-nhat py-3">
              <div className="flex items-end gap-2">
                <label className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="text-[13px] leading-[18px] font-semibold">Tên khoản</span>
                  <input
                    value={f.name}
                    onChange={(e) => setItem(f.id, { name: e.target.value })}
                    placeholder="Tiền nhà, Điện, Internet…"
                    aria-label="Tên khoản cố định"
                    className="h-11 w-full rounded-none border-0 border-b border-ke-nhat focus:border-muc bg-transparent px-0 text-[16px] outline-none placeholder:text-chu-phu focus:border-b-2"
                  />
                </label>
                <button
                  type="button"
                  aria-label={`Xóa ${f.name || 'khoản'}`}
                  onClick={() => set({ fixedItems: draft.fixedItems.filter((x) => x.id !== f.id) })}
                  className="press flex h-11 w-11 items-center justify-center text-vuot"
                >
                  <Icon name="trash" size={20} />
                </button>
              </div>
              <div className="grid grid-cols-[1fr_120px] gap-3">
                <AmountField label="Số tiền" value={f.amount} onChange={(v) => setItem(f.id, { amount: v })} />
                <SelectField label="Đến hạn" value={f.dueDay} options={DAYS} onChange={(v) => setItem(f.id, { dueDay: v })} />
              </div>
              <SelectField
                label="Danh mục"
                value={f.categoryId}
                options={categories.filter((c) => c.type === 'expense' && (!c.archived || c.id === f.categoryId)).map((c) => ({ value: c.id, label: c.name }))}
                onChange={(v) => setItem(f.id, { categoryId: v })}
              />
            </div>
          ))}
          <Button
            variant="secondary"
            size="md"
            className="mt-3 self-start"
            onClick={() => set({ fixedItems: [...draft.fixedItems, { id: newId(), name: '', amount: 0, dueDay: 5, categoryId: BILL_CATEGORY_ID }] })}
          >
            <Icon name="plus" size={18} /> Thêm khoản cố định
          </Button>
        </section>

        <AmountField label="Mục tiêu tiết kiệm" value={draft.savingTarget} onChange={(v) => set({ savingTarget: v })} testId="plan-saving" />
        <AmountField label="Tiền dư tháng trước" value={draft.carryOver} onChange={(v) => set({ carryOver: v })} />

        <section className="mt-2 border-t border-ke-nhat pt-3">
          <div className="text-[15px] leading-5">Tiền để tiêu</div>
          <div className={`flex items-baseline gap-1.5 ${flex > 0 ? '' : 'text-vuot'}`}>
            <span className="so-lon tabular" data-testid="plan-flex">
              {formatNumber(flex)}
            </span>
            <span className="don-vi">₫</span>
          </div>
          <p className="m-0 mt-1 text-[13px] leading-[18px] text-chu-phu">
            {flex > 0
              ? `Khoảng ${formatNumber(perDay)} ₫ mỗi ngày. Bằng thu nhập + tiền dư − khoản cố định − tiết kiệm.`
              : 'Khoản cố định và tiết kiệm đang vượt thu nhập dự kiến.'}
          </p>
        </section>

        <section className="mt-2 flex flex-col">
          <SectionTitle
            action={
              <TextAction onClick={() => setShowLimits((v) => !v)} aria-expanded={showLimits}>
                {showLimits ? 'Ẩn' : 'Đặt'}
              </TextAction>
            }
          >
            Hạn mức danh mục
          </SectionTitle>
          {!showLimits && <p className="m-0 py-3 text-[13px] leading-5 text-chu-phu">Không bắt buộc. Đặt để biết danh mục nào sắp hết.</p>}
          {showLimits && (
            <div className="flex flex-col gap-3 pt-3">
              <p className={`m-0 text-[13px] leading-[18px] tabular ${limitSum > flex ? 'font-semibold text-vuot' : 'text-chu-phu'}`}>
                Tổng hạn mức {formatNumber(limitSum)} trên {formatNumber(flex)} ₫ tiền để tiêu
              </p>
              {expenseCats.map((c) => (
                <AmountField
                  key={c.id}
                  label={c.name}
                  value={draft.categoryLimits[c.id] ?? 0}
                  onChange={(v) => set({ categoryLimits: { ...draft.categoryLimits, [c.id]: v } })}
                />
              ))}
            </div>
          )}
        </section>

        <Button block disabled={saving.busy} onClick={() => void save()} data-testid="plan-save" className="mt-2">
          Lưu kế hoạch
        </Button>
      </div>
    </Page>
  );
}
