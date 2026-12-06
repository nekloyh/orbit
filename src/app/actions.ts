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
  ensureSeed,
  loadInsightContext,
  logInsight,
  moveLimit,
  saveToGoal,
  updateTransaction,
  wipeAllData,
} from '../db/repo';
import { clearLabKeys, isNative } from './env';
import { type InsightCard, useUI } from './ui';

/**
 * "Xóa toàn bộ dữ liệu" (Cài đặt): xóa cơ sở dữ liệu (wipeAllData, src/db/repo.ts), mọi khóa `orbit.lab.*` của màn Phép
 * thử máy (số đo, chữ đọc từ ảnh, câu nghe được), đệm Kỷ lục (`orbit.records`, `orbit.records.cache`: số suy ra từ giao
 * dịch), và trong vỏ native cả file app đã ghi vào cache (bản sao file sao lưu, ảnh tạm). Còn lại vài lựa chọn giao diện
 * (console gỡ lỗi, mục đang gập, đã cho dùng thử trên trình duyệt), không phải dữ liệu. Phần native nối ở đây để repo.ts
 * không phụ thuộc Capacitor. Nằm ở gói khởi đầu (vài trăm byte) để Cài đặt và màn Phép thử máy dùng chung mà không thêm gói.
 */
export async function wipeEverything(): Promise<void> {
  await wipeAllData();
  await ensureSeed();
  clearLabKeys();
  try {
    localStorage.removeItem('orbit.records');
    localStorage.removeItem('orbit.records.cache');
  } catch {
    /* trình duyệt chặn lưu trữ */
  }
  if (isNative()) await import('./nativeFiles').then((m) => m.clearNativeFiles()).catch(() => undefined);
}

/**
 * Ghi một giao dịch, hiện thông báo "Đã lưu · Hoàn tác" (F-06) ngay, rồi mới chạy quy tắc sau giao dịch: việc
 * nạp ngữ cảnh và tính quy tắc không được chặn thông báo (v0.14, D-98). Từ v0.15 ngữ cảnh chỉ nạp theo khoảng ngày.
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
      let undone = false;
      showToast({
        text: text ?? `Đã lưu ${formatVND(t.amount)} · ${label}`,
        txId: t.id,
        keep,
        undo: async () => {
          undone = true;
          if (undo) await undo(t);
          else await deleteTransaction(t.id);
          setCard((c) => (c?.type === 'insight' && c.insight.txId === t.id ? null : c));
        },
      });
      void (async () => {
        try {
          // Quy tắc sau giao dịch tính quanh ngày của khoản vừa ghi, có thể là một ngày cũ.
          const ctx = await loadInsightContext(now, t.date);
          const { afterTxInsight } = await import('../domain/insights/engine');
          const insight = afterTxInsight(ctx, t);
          // Đã hoàn tác trong lúc tính thì bỏ: không ghi nhật ký, không hiện lưu ý cho khoản không còn.
          if (!insight || undone) return;
          const next: InsightCard = { type: 'insight', insight, logId: await logInsight(insight, now) };
          if (undone) return;
          setCard((c) => (c?.type === 'insight' && outranks(c.insight.ruleId, next.insight.ruleId) ? c : next));
        } catch (e) {
          console.error('Lỗi khi chạy quy tắc sau giao dịch', e);
        }
      })();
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
