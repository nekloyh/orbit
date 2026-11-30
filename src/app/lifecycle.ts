/**
 * Tác vụ "khi mở app" chạy ở 3 thời điểm (PLAN §4): khởi động, quay lại tiền cảnh, sang ngày mới khi app đang mở.
 * iOS không cho chạy nền nên mọi việc định kỳ (định kỳ đến hạn, thẻ nhắc, kiểm tra bản mới) đều nằm ở đây.
 */
import { useEffect, useRef } from 'react';
import { todayISO } from '../domain/dates';
import { openInsight } from '../domain/insights/engine';
import { dueOccurrences } from '../domain/recurring';
import { getSettings, loadInsightContext, logInsight, pruneInsightLogs, updateSettings } from '../db/repo';
import { usePwa } from './pwa';
import { type Card, useUI } from './ui';

type Reason = 'start' | 'resume' | 'day';

const RESET_ENTRY_DATE_AFTER_MS = 5 * 60_000;
let running = false;

async function ensurePersisted(): Promise<void> {
  try {
    const storage = navigator.storage;
    if (!storage?.persist) return;
    const persisted = (await storage.persisted?.()) || (await storage.persist());
    if ((await getSettings()).persisted !== persisted) await updateSettings({ persisted });
  } catch (e) {
    console.warn('persist() lỗi', e);
  }
}

/** Định kỳ đến hạn được ưu tiên; nếu không, giữ thẻ đang hiện (khi quay lại app) hoặc chọn 1 thẻ mới. */
async function nextCard(now: number, current: Card | null): Promise<Card | null> {
  const ctx = await loadInsightContext(now);
  if (ctx.recurrings.some((r) => dueOccurrences(r, ctx.today, 1).length > 0)) return { type: 'recurring' };
  if (current?.type === 'insight') return current;
  const insight = openInsight(ctx);
  if (!insight) return null;
  return { type: 'insight', insight, logId: await logInsight(insight, now) };
}

export function useAppLifecycle(): void {
  const ui = useUI();
  const pwa = usePwa();
  const latest = useRef({ ui, pwa });
  latest.current = { ui, pwa };

  useEffect(() => {
    let hiddenAt = Date.now();
    let day = todayISO();

    const run = async (reason: Reason) => {
      if (running) return;
      running = true;
      try {
        const now = Date.now();
        const today = todayISO(new Date(now));
        const { ui: u, pwa: p } = latest.current;
        u.setToday(today);
        // N-09: ngày ghi bù được giữ trong phiên; mở lại sau một lúc hoặc sang ngày mới thì về hôm nay.
        if (reason !== 'resume' || now - hiddenAt > RESET_ENTRY_DATE_AFTER_MS) u.setEntryDate(today);
        if (reason === 'start') {
          await pruneInsightLogs(now);
          void ensurePersisted();
        }
        p.checkForUpdate();
        const card = await nextCard(now, reason === 'resume' ? latest.current.ui.card : null);
        latest.current.ui.setCard(card);
      } catch (e) {
        console.error('Lỗi tác vụ khi mở app', e);
      } finally {
        running = false;
      }
    };

    void run('start');
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      const d = todayISO();
      const reason: Reason = d !== day ? 'day' : 'resume';
      day = d;
      void run(reason);
    };
    const timer = window.setInterval(() => {
      const d = todayISO();
      if (d !== day) {
        day = d;
        void run('day');
      }
    }, 30_000);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.clearInterval(timer);
    };
  }, []);
}
