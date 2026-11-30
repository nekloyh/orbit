/** CSV giao dịch (F-31) và file nhắc ghi hằng ngày .ics (N-10). */
import type { Category, Debt, Goal, Transaction, TxKind } from './types';
import { walletName } from './wallets';

export const KIND_LABELS: Record<TxKind, string> = {
  expense: 'Chi',
  income: 'Thu',
  refund: 'Hoàn tiền',
  save: 'Góp quỹ',
  lend: 'Cho vay',
  borrow: 'Đi vay',
  repay: 'Trả nợ',
  collect: 'Thu nợ',
  transfer: 'Chuyển ví',
};

function csvCell(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV UTF-8 có BOM để Excel/Numbers đọc đúng tiếng Việt. Sắp theo ngày tăng dần. */
export function transactionsToCSV(txs: Transaction[], categories: Category[], goals: Goal[], debts: Debt[]): string {
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const goal = new Map(goals.map((g) => [g.id, g.name]));
  const debt = new Map(debts.map((d) => [d.id, d.person]));
  const header = ['Ngày', 'Loại', 'Số tiền (đ)', 'Danh mục', 'Ghi chú', 'Quỹ', 'Người', 'Ví', 'Mã'];
  const rows = [...txs]
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    .map((t) => [
      t.date,
      KIND_LABELS[t.kind],
      t.amount,
      t.categoryId ? (cat.get(t.categoryId) ?? '') : '',
      t.note,
      t.goalId ? (goal.get(t.goalId) ?? '') : '',
      t.debtId ? (debt.get(t.debtId) ?? '') : '',
      t.kind === 'transfer' ? `${walletName(t.walletId)} → ${walletName(t.toWalletId)}` : walletName(t.walletId),
      t.id,
    ]);
  return `﻿${[header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}

function icsDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/** Sự kiện lặp hằng ngày lúc 21:00 giờ máy (giờ "floating"), có nhắc đúng giờ. */
export function dailyReminderICS(opts: { startDate: string; time?: string; url: string; now: Date }): string {
  const [hh = '21', mm = '00'] = (opts.time ?? '21:00').split(':');
  const start = `${opts.startDate.replace(/-/g, '')}T${hh}${mm}00`;
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Orbit//Nhac ghi chi tieu//VI',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    'UID:orbit-daily-reminder@orbit.app',
    `DTSTAMP:${icsDate(opts.now)}`,
    `DTSTART:${start}`,
    'DURATION:PT5M',
    'RRULE:FREQ=DAILY',
    'SUMMARY:Ghi chi tiêu hôm nay (Orbit)',
    'DESCRIPTION:Mở Orbit\\, ghi nốt các khoản hôm nay.',
    `URL:${opts.url}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Ghi chi tiêu hôm nay',
    'TRIGGER:PT0M',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}
