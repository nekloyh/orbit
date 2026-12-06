/** N-02 danh mục, F-41 nút ghi nhanh, E-01 bật/tắt cảnh báo, F-60 giao dịch định kỳ. */
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useCategories, useCategoryMap, useQuickAdds, useRecurrings, useSettings } from '../../app/hooks';
import { useOnce } from '../../app/once';
import { useUI } from '../../app/ui';
import { formatDM } from '../../domain/dates';
import { KIND_LABELS } from '../../domain/exportFormats';
import { RULES } from '../../domain/insights/rules';
import type { RuleId } from '../../domain/insights/types';
import { formatCompact } from '../../domain/money';
import { RULE_LABELS, anchorFor } from '../../domain/recurring';
import { capitalize } from '../../domain/text';
import type { Category, CategoryType, RecurringRule } from '../../domain/types';
import {
  addCategory,
  addQuickAdd,
  addRecurring,
  deleteQuickAdd,
  deleteRecurring,
  reorder,
  restoreQuickAdd,
  restoreRecurring,
  toggleMutedRule,
  updateCategory,
  updateQuickAdd,
  updateRecurring,
} from '../../db/repo';
import { db } from '../../db/schema';
import { AmountField } from '../../ui/AmountField';
import { Button, Card, Empty, Row, Segmented, SectionTitle, SelectField, TextAction, TextField, Toggle } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Page } from '../../ui/Page';
import { Sheet } from '../../ui/Sheet';

/** Bản nháp đã khác bản lúc mở (v0.16.3): đóng mà không lưu thì hỏi. */
const edited = (draft: unknown, init: unknown) => draft !== null && JSON.stringify(draft) !== JSON.stringify(init);

function MoveButtons({ ids, index, table }: { ids: string[]; index: number; table: 'categories' | 'quickAdds' }) {
  const move = (delta: number) => {
    const next = [...ids];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item!);
    void reorder(table, next);
  };
  return (
    <span className="flex shrink-0">
      <button type="button" aria-label="Lên" disabled={index === 0} onClick={(e) => (e.stopPropagation(), move(-1))} className="p-1.5 text-muted disabled:opacity-20">
        <Icon name="up" size={18} />
      </button>
      <button type="button" aria-label="Xuống" disabled={index === ids.length - 1} onClick={(e) => (e.stopPropagation(), move(1))} className="p-1.5 text-muted disabled:opacity-20">
        <Icon name="down" size={18} />
      </button>
    </span>
  );
}

// ---------- Danh mục (N-02) ----------

export function CategoriesPage({ onBack }: { onBack: () => void }) {
  const ui = useUI();
  const categories = useCategories();
  const section = (type: CategoryType, title: string) => {
    const list = categories.filter((c) => c.type === type);
    const ids = list.map((c) => c.id);
    return (
      <div>
        <SectionTitle
          action={
            <TextAction onClick={() => ui.openSheet({ name: 'category-edit', type })}>+ Thêm</TextAction>
          }
        >
          {title}
        </SectionTitle>
        <Card className="!py-1">
          {list.map((c, i) => (
            <Row key={c.id} onClick={() => ui.openSheet({ name: 'category-edit', id: c.id, type })} className={c.archived ? 'opacity-50' : ''}>
              <span className="flex-1 text-[15px]">
                {c.name}
                {c.archived && <span className="ml-1 text-[13px] text-muted">(đã ẩn)</span>}
              </span>
              <MoveButtons ids={ids} index={i} table="categories" />
            </Row>
          ))}
        </Card>
      </div>
    );
  };
  return (
    <Page title="Danh mục" onBack={onBack}>
      <div className="space-y-4">
        <p className="text-[13px] text-muted">Màn Thêm giao dịch tự xếp danh mục theo số lần dùng 30 ngày gần nhất; thứ tự ở đây dùng khi bằng nhau. Danh mục chỉ ẩn, không xóa, để giao dịch cũ giữ nguyên.</p>
        {section('expense', 'Chi tiêu')}
        {section('income', 'Thu nhập')}
      </div>
    </Page>
  );
}

export function CategoryEditSheet({ id, type, onClose, onAdded }: { id?: string; type: CategoryType; onClose: () => void; onAdded?: (c: Category) => void }) {
  const { showToast } = useUI();
  const existing = useLiveQuery(() => (id ? db.categories.get(id) : undefined), [id]);
  const [name, setName] = useState<string | null>(null);
  // Chạm hai lần không thêm hai danh mục (v0.16.3).
  const saving = useOnce();
  if (id && !existing) return null;
  const currentName = name ?? existing?.name ?? '';
  const currentIcon = existing?.icon ?? '📦';

  const save = () =>
    saving.run(async () => {
      if (existing) await updateCategory(existing.id, { name: currentName.trim(), icon: currentIcon });
      else onAdded?.(await addCategory({ name: currentName.trim(), icon: currentIcon, type }));
      showToast({ text: existing ? 'Đã lưu danh mục' : 'Đã thêm danh mục' });
      onClose();
    });
  const toggleArchive = () =>
    saving.run(async () => {
      if (!existing) return;
      await updateCategory(existing.id, { archived: !existing.archived });
      showToast({ text: existing.archived ? 'Đã hiện lại danh mục' : 'Đã ẩn danh mục; giao dịch cũ vẫn giữ nguyên' });
      onClose();
    });

  return (
    <Sheet
      title={existing ? 'Sửa danh mục' : `Thêm danh mục ${type === 'income' ? 'thu' : 'chi'}`}
      onClose={onClose}
      dirty={edited(name, existing?.name ?? '')}
      footer={
        <div className="flex gap-2">
          {existing && (
            <Button variant={existing.archived ? 'secondary' : 'danger'} disabled={saving.busy} onClick={() => void toggleArchive()}>
              {existing.archived ? 'Hiện lại' : 'Ẩn'}
            </Button>
          )}
          <Button className="flex-1" disabled={!currentName.trim() || saving.busy} onClick={() => void save()}>
            Lưu
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <TextField label="Tên" value={currentName} onChange={setName} placeholder="Ví dụ: Thú cưng" />
      </div>
    </Sheet>
  );
}

// ---------- Nút ghi nhanh (F-41) ----------

export function QuickAddsPage({ onBack }: { onBack: () => void }) {
  const ui = useUI();
  const items = useQuickAdds();
  const cats = useCategoryMap();
  const ids = items.map((q) => q.id);
  return (
    <Page
      title="Nút ghi nhanh"
      onBack={onBack}
      right={
        <button type="button" className="press -mr-1 h-11 px-1 text-[15px] font-semibold text-muc" onClick={() => ui.openSheet({ name: 'quickadd-edit' })}>
          Thêm
        </button>
      }
    >
      <p className="mb-3 text-[13px] text-muted">Nút hiện ở đầu màn Thêm giao dịch (Chi tiêu). Chạm 1 lần là lưu khoản đó với ngày và ví đang chọn.</p>
      {items.length === 0 ? (
        <Empty>Chưa có nút. Ví dụ: "Cà phê 30k", "Gửi xe 5k".</Empty>
      ) : (
        <Card className="!py-1">
          {items.map((q, i) => (
            <Row key={q.id} onClick={() => ui.openSheet({ name: 'quickadd-edit', id: q.id })}>
              <span className="flex-1">
                <span className="block text-[15px]">{q.label}</span>
                <span className="block text-[13px] text-muted">
                  {cats.get(q.categoryId)?.name} · {formatCompact(q.amount)}
                </span>
              </span>
              <MoveButtons ids={ids} index={i} table="quickAdds" />
            </Row>
          ))}
        </Card>
      )}
    </Page>
  );
}

export function QuickAddEditSheet({ id, onClose }: { id?: string; onClose: () => void }) {
  const { showToast } = useUI();
  const categories = useCategories().filter((c) => c.type === 'expense' && !c.archived);
  const existing = useLiveQuery(() => (id ? db.quickAdds.get(id) : undefined), [id]);
  const [draft, setDraft] = useState<{ label: string; amount: number; categoryId: string; note: string } | null>(null);
  // Chạm hai lần không thêm hai nút (v0.16.3).
  const saving = useOnce();
  if (id && !existing) return null;
  const init = existing ? { ...existing } : { label: '', amount: 0, categoryId: categories[0]?.id ?? '', note: '' };
  const d = draft ?? init;
  const set = (patch: Partial<typeof d>) => setDraft({ ...d, ...patch });
  const autoLabel = d.note.trim() && d.amount ? `${capitalize(d.note)} ${formatCompact(d.amount)}` : '';

  const save = () =>
    saving.run(async () => {
      const value = { ...d, label: d.label.trim() || autoLabel || formatCompact(d.amount), note: d.note.trim() };
      if (existing) await updateQuickAdd(existing.id, value);
      else await addQuickAdd(value);
      showToast({ text: 'Đã lưu nút ghi nhanh' });
      onClose();
    });
  const remove = () =>
    saving.run(async () => {
      if (!existing) return;
      const removed = await deleteQuickAdd(existing.id);
      onClose();
      if (removed) showToast({ text: `Đã xóa nút "${removed.label}"`, undo: () => restoreQuickAdd(removed) });
    });

  return (
    <Sheet
      title={existing ? 'Sửa nút ghi nhanh' : 'Thêm nút ghi nhanh'}
      onClose={onClose}
      dirty={edited(draft, init)}
      footer={
        <div className="flex gap-2">
          {existing && (
            <Button variant="danger" disabled={saving.busy} onClick={() => void remove()}>
              Xóa
            </Button>
          )}
          <Button className="flex-1" disabled={d.amount <= 0 || !d.categoryId || saving.busy} onClick={() => void save()}>
            Lưu
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <TextField label="Ghi chú" value={d.note} onChange={(note) => set({ note })} placeholder="Cà phê" />
        <AmountField label="Số tiền" value={d.amount} onChange={(amount) => set({ amount })} allowZero={false} />
        <SelectField label="Danh mục" value={d.categoryId} options={categories.map((c) => ({ value: c.id, label: c.name }))} onChange={(categoryId) => set({ categoryId })} />
        <TextField label="Chữ trên nút" value={d.label} onChange={(label) => set({ label })} placeholder={autoLabel || 'Cà phê 30k'} />
      </div>
    </Sheet>
  );
}

// ---------- Cảnh báo và gợi ý (E-01) ----------

export function RulesPage({ onBack }: { onBack: () => void }) {
  const settings = useSettings();
  const muted = new Set(settings?.mutedRules ?? []);
  const group = (when: 'after-tx' | 'open', title: string) => (
    <div>
      <SectionTitle>{title}</SectionTitle>
      <Card className="!py-1">
        {(Object.entries(RULES) as [RuleId, (typeof RULES)[RuleId]][])
          .filter(([, r]) => r.when === when)
          .sort((a, b) => a[1].priority - b[1].priority)
          .map(([id, r]) => (
            <Row key={id}>
              <span className="flex-1">
                <span className="block text-[15px]">{r.name}</span>
                <span className="block text-[13px] text-muted">{id}</span>
              </span>
              <Toggle label={r.name} checked={!muted.has(id)} onChange={(on) => void toggleMutedRule(id, !on)} />
            </Row>
          ))}
      </Card>
    </div>
  );
  return (
    <Page title="Cảnh báo và gợi ý" onBack={onBack}>
      <div className="space-y-4">
        <p className="text-[13px] text-muted">Tối đa 1 thông điệp sau mỗi giao dịch và 1 thẻ mỗi lần mở app; cùng một thông điệp không lặp lại trong 24 giờ.</p>
        {group('after-tx', 'Sau mỗi giao dịch')}
        {group('open', 'Khi mở app')}
      </div>
    </Page>
  );
}

// ---------- Giao dịch định kỳ (F-60) ----------

export function RecurringsPage({ onBack }: { onBack: () => void }) {
  const ui = useUI();
  const items = useRecurrings();
  const cats = useCategoryMap();
  return (
    <Page
      title="Khoản định kỳ"
      onBack={onBack}
      right={
        <button type="button" className="press -mr-1 h-11 px-1 text-[15px] font-semibold text-muc" onClick={() => ui.openSheet({ name: 'recurring-edit' })}>
          Thêm
        </button>
      }
    >
      <p className="mb-3 text-[13px] text-muted">Khi đến hạn, mục Lưu ý ở Ngân sách hỏi "Ghi" hoặc "Bỏ qua" từng lần, kể cả khi nhiều ngày không mở app; mỗi lần chỉ hỏi một lần.</p>
      {items.length === 0 ? (
        <Empty>Chưa có khoản định kỳ. Ví dụ: Netflix hằng tháng, lương hằng tháng.</Empty>
      ) : (
        <Card className="!py-1">
          {items.map((r) => (
            <Row key={r.id} onClick={() => ui.openSheet({ name: 'recurring-edit', id: r.id })} className={r.active ? '' : 'opacity-50'}>
              <span className="flex-1">
                <span className="block text-[15px]">{r.template.note || cats.get(r.template.categoryId ?? '')?.name || KIND_LABELS[r.template.kind]}</span>
                <span className="block text-[13px] text-muted">
                  {KIND_LABELS[r.template.kind]} {formatCompact(r.template.amount)} · {RULE_LABELS[r.rule]} · lần tới {formatDM(r.nextDate)}
                </span>
              </span>
              <span onClick={(e) => e.stopPropagation()}>
                <Toggle label="Đang chạy" checked={r.active} onChange={(active) => void updateRecurring(r.id, { active })} />
              </span>
            </Row>
          ))}
        </Card>
      )}
    </Page>
  );
}

export function RecurringEditSheet({ id, onClose }: { id?: string; onClose: () => void }) {
  const { today, showToast } = useUI();
  const categories = useCategories();
  const existing = useLiveQuery(() => (id ? db.recurrings.get(id) : undefined), [id]);
  // Chạm hai lần không thêm hai khoản định kỳ (v0.16.3).
  const saving = useOnce();
  const [draft, setDraft] = useState<{
    kind: 'expense' | 'income';
    amount: number;
    categoryId: string;
    note: string;
    rule: RecurringRule;
    nextDate: string;
    active: boolean;
  } | null>(null);
  if (id && !existing) return null;
  const firstOf = (type: 'expense' | 'income') => categories.find((c) => c.type === type && !c.archived)?.id ?? '';
  const init = existing
    ? {
        kind: existing.template.kind === 'income' ? ('income' as const) : ('expense' as const),
        amount: existing.template.amount,
        categoryId: existing.template.categoryId ?? '',
        note: existing.template.note,
        rule: existing.rule,
        nextDate: existing.nextDate,
        active: existing.active,
      }
    : { kind: 'expense' as const, amount: 0, categoryId: firstOf('expense'), note: '', rule: 'monthly' as RecurringRule, nextDate: today, active: true };
  const d = draft ?? init;
  const set = (patch: Partial<typeof d>) => setDraft({ ...d, ...patch });
  const options = categories.filter((c) => c.type === d.kind && (!c.archived || c.id === d.categoryId));

  const save = () =>
    saving.run(async () => {
      const value = {
        template: { kind: d.kind, amount: d.amount, categoryId: d.categoryId, note: d.note.trim() },
        rule: d.rule,
        dayOfMonth: anchorFor(d.rule, d.nextDate),
        nextDate: d.nextDate,
        active: d.active,
      };
      if (existing) await updateRecurring(existing.id, value);
      else await addRecurring(value);
      showToast({ text: 'Đã lưu khoản định kỳ' });
      onClose();
    });
  const remove = () =>
    saving.run(async () => {
      if (!existing) return;
      const removed = await deleteRecurring(existing.id);
      onClose();
      if (removed) showToast({ text: 'Đã xóa khoản định kỳ', undo: () => restoreRecurring(removed) });
    });

  return (
    <Sheet
      title={existing ? 'Sửa khoản định kỳ' : 'Thêm khoản định kỳ'}
      onClose={onClose}
      dirty={edited(draft, init)}
      footer={
        <div className="flex gap-2">
          {existing && (
            <Button variant="danger" disabled={saving.busy} onClick={() => void remove()}>
              Xóa
            </Button>
          )}
          <Button className="flex-1" disabled={d.amount <= 0 || !d.categoryId || !d.nextDate || saving.busy} onClick={() => void save()}>
            Lưu
          </Button>
        </div>
      }
    >
      <div className="space-y-3">
        <Segmented
          label="Loại"
          value={d.kind}
          options={[
            { value: 'expense', label: 'Chi' },
            { value: 'income', label: 'Thu' },
          ]}
          onChange={(kind) => set({ kind, categoryId: firstOf(kind) })}
        />
        <TextField label="Ghi chú" value={d.note} onChange={(note) => set({ note })} placeholder="Netflix" />
        <AmountField label="Số tiền" value={d.amount} onChange={(amount) => set({ amount })} allowZero={false} />
        <SelectField label="Danh mục" value={d.categoryId} options={options.map((c) => ({ value: c.id, label: c.name }))} onChange={(categoryId) => set({ categoryId })} />
        <SelectField
          label="Lặp lại"
          value={d.rule}
          options={(Object.keys(RULE_LABELS) as RecurringRule[]).map((r) => ({ value: r, label: RULE_LABELS[r] }))}
          onChange={(rule) => set({ rule })}
        />
        <TextField label="Lần đến hạn tới" type="date" value={d.nextDate} onChange={(nextDate) => nextDate && set({ nextDate })} />
        <div className="flex items-center justify-between">
          <span className="text-[15px]">Đang chạy</span>
          <Toggle label="Đang chạy" checked={d.active} onChange={(active) => set({ active })} />
        </div>
      </div>
    </Sheet>
  );
}
