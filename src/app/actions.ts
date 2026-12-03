import { useCallback } from 'react';
import { todayISO } from '../domain/dates';
import { outranks } from '../domain/insights/rules';
import type { InsightAction } from '../domain/insights/types';
import { formatCompact, formatVND } from '../domain/money';
import type { Transaction } from '../domain/types';
import {
  addQuickAdd,
  addRecurring,
  deleteTransaction,
  loadInsightContext,
  logInsight,
  moveLimit,
  saveToGoal,
  updateTransaction,
} from '../db/repo';
import { type InsightCard, useUI } from './ui';

/**
 * Ghi một giao dịch rồi chạy quy tắc sau giao dịch. Thanh thông báo hiện "Đã lưu · Hoàn tác" (F-06).
 * Tối đa 1 thông điệp (E-01 quy tắc 1). D-63: thông báo chỉ một dòng, nên thông điệp nằm ở mục "Lưu ý" của Ngân sách
 * và dòng lưu ý trên dải Trăng của Tổng quan, kèm chấm đỏ trên tab; VoiceOver đọc "Có lưu ý mới" cùng thông báo.
 * Thông điệp đã ghi là đã hiện, nên thông điệp mới không thay thông điệp đang chờ quan trọng hơn (số ưu tiên nhỏ hơn).
 */
export function useRecorder() {
  const { showToast, setCard } = useUI();
  return useCallback(
    async (create: () => Promise<Transaction>, label: string, undo?: (t: Transaction) => Promise<void>, text?: string, keep?: boolean) => {
      const now = Date.now();
      const t = await create();
      let card: InsightCard | undefined;
      try {
        const ctx = await loadInsightContext(now);
        const { afterTxInsight } = await import('../domain/insights/engine');
        const insight = afterTxInsight(ctx, t);
        if (insight) card = { type: 'insight', insight, logId: await logInsight(insight, now) };
      } catch (e) {
        console.error('Lỗi khi chạy quy tắc sau giao dịch', e);
      }
      if (card) {
        const next = card;
        setCard((c) => (c?.type === 'insight' && outranks(c.insight.ruleId, next.insight.ruleId) ? c : next));
      }
      showToast({
        text: text ?? `Đã lưu ${formatVND(t.amount)} · ${label}`,
        notice: card !== undefined,
        keep,
        undo: async () => {
          if (undo) await undo(t);
          else await deleteTransaction(t.id);
          setCard((c) => (c?.type === 'insight' && c.insight.txId === t.id ? null : c));
        },
      });
      return t;
    },
    [showToast, setCard],
  );
}

/** Thực thi hành động gắn với thông điệp insight. */
export function useInsightActions() {
  const ui = useUI();
  return useCallback(
    async (a: InsightAction): Promise<void> => {
      switch (a.type) {
        case 'edit-tx':
          ui.closeSheet(); // màn Thêm nằm dưới bảng trượt
          ui.openAdd({ edit: a.txId });
          return;
        case 'create-quickadd':
          await addQuickAdd(a.quickAdd);
          ui.showToast({ text: `Đã thêm nút ghi nhanh "${a.quickAdd.label}"` });
          return;
        case 'move-limit':
          await moveLimit(a.month, a.from, a.to, a.amount);
          ui.showToast({ text: `Đã chuyển ${formatCompact(a.amount)} hạn mức` });
          return;
        case 'create-recurring': {
          const r = await addRecurring({ ...a.recurring, active: true });
          for (const id of a.txIds) await updateTransaction(id, { recurringId: r.id });
          ui.showToast({ text: 'Đã tạo khoản định kỳ hằng tháng' });
          return;
        }
        case 'save-to-goal': {
          const t = await saveToGoal(a.goalId, a.amount, todayISO());
          ui.showToast({ text: `Đã góp ${formatVND(a.amount)} vào quỹ`, undo: () => deleteTransaction(t.id) });
          return;
        }
        case 'create-goal':
          ui.openSheet({ name: 'new-goal', template: a.template, target: a.target, initialSave: a.initialSave });
          return;
        case 'pay-bill':
          ui.closeSheet(); // màn Thêm nằm dưới bảng trượt
          ui.openAdd({ bill: { month: a.month, fixedItemId: a.fixedItemId } });
          return;
        case 'receive-income':
          ui.closeSheet(); // màn Thêm nằm dưới bảng trượt
          ui.openAdd({ income: a.month });
          return;
        case 'backfill':
          ui.closeSheet(); // màn Thêm nằm dưới bảng trượt
          ui.openAdd({ date: a.date });
          return;
        case 'backup':
          ui.push({ name: 'backup' });
          return;
        case 'open-review':
          ui.push({ name: 'review', weekStart: a.weekStart });
          return;
        case 'open-summary':
          ui.push({ name: 'summary', month: a.month });
          return;
        case 'open-plan':
          ui.push({ name: 'plan', month: a.month });
          return;
        case 'open-debt':
          ui.push({ name: 'debt', debtId: a.debtId });
          return;
        case 'open-goal':
          ui.push({ name: 'goal', goalId: a.goalId });
          return;
      }
    },
    [ui],
  );
}
