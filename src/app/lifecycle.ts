/**
 * Tác vụ "khi mở app" chạy ở 3 thời điểm (PLAN §4): khởi động, quay lại tiền cảnh, sang ngày mới khi app đang mở.
 * iOS không cho chạy nền nên mọi việc định kỳ (định kỳ đến hạn, thẻ nhắc, kiểm tra bản mới) đều nằm ở đây.
 */
import { useEffect, useRef } from 'react';
import { addMonths, monthOf, todayISO } from '../domain/dates';
import { roundDue } from '../domain/round';
import { db } from '../db/schema';
import { dueOccurrences } from '../domain/recurring';
import { getSettings, loadInsightContext, logInsight, pruneInsightLogs, updateSettings } from '../db/repo';
import type { TrackerId } from '../domain/types';
import { usePwa } from './pwa';
import { type Card, useUI } from './ui';

type Reason = 'start' | 'resume' | 'day';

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
  // Thẻ Tài chính chỉ hiện ở tracker Tài chính: đang ở Thói quen thì không chọn, không ghi nhật ký
  // (không tiêu mất lượt của các quy tắc chỉ hiện một lần). Chuyển về Tài chính thì chọn lại.
  if (ctx.settings.activeTracker === 'habits') return null;
  if (ctx.recurrings.some((r) => dueOccurrences(r, ctx.today, 1).length > 0)) return { type: 'recurring' };
  if (current?.type === 'insight') return current;
  // D-63: bộ máy insight là gói riêng (tải sau gói chính), lần mở đầu tải nó ở đây.
  const { openInsight } = await import('../domain/insights/engine');
  const insight = openInsight(ctx);
  if (!insight) return null;
  return { type: 'insight', insight, logId: await logInsight(insight, now) };
}

/** Hết vòng (D-67): lần mở đầu tiên của tháng mới, nếu tháng trước có kế hoạch và chưa xem. Chỉ ở tracker Tài chính. */
async function checkRound(today: string, setRound: (f: (r: string | null) => string | null) => void): Promise<boolean> {
  const settings = await getSettings();
  if (!settings.onboardingDone || settings.activeTracker === 'habits') return false;
  const prev = addMonths(monthOf(today), -1);
  const due = roundDue(today, settings.roundSeen, await db.monthPlans.get(prev));
  if (due) setRound((r) => r ?? due);
  return due !== null;
}

/**
 * Kỷ lục mới (D-80): báo bằng thông báo một lần, khi khởi động hoặc sang ngày mới. Không báo khi Hết vòng đang chờ hiện
 * (lần mở sau sẽ báo) hay đang ở Thói quen. Mã tính kỷ lục là gói riêng, tải sau.
 */
async function checkRecord(today: string, showToast: (t: { text: string }) => void): Promise<void> {
  const settings = await getSettings();
  if (!settings.onboardingDone || settings.activeTracker === 'habits') return;
  const { checkNewRecord } = await import('./records');
  const text = await checkNewRecord(today);
  if (text) showToast({ text });
}

export function useAppLifecycle(tracker: TrackerId): void {
  const ui = useUI();
  const pwa = usePwa();
  const latest = useRef({ ui, pwa });
  latest.current = { ui, pwa };
  const runRef = useRef<((reason: Reason) => Promise<void>) | null>(null);
  const lastTracker = useRef(tracker);

  // Từ Thói quen chuyển về Tài chính: chọn thẻ "Lưu ý" ngay, không đợi lần mở app sau.
  useEffect(() => {
    if (tracker === 'finance' && lastTracker.current === 'habits') void runRef.current?.('resume');
    lastTracker.current = tracker;
  }, [tracker]);

  useEffect(() => {
    let day = todayISO();

    const run = async (reason: Reason) => {
      if (running) return;
      running = true;
      try {
        const now = Date.now();
        const today = todayISO(new Date(now));
        const { ui: u, pwa: p } = latest.current;
        u.setToday(today);
        // Sang ngày mới (hoặc tháng mới) thì các màn nhảy về tháng hiện tại.
        if (reason === 'day') {
          u.setMonth(today.slice(0, 7));
          u.setHabitMonth(today.slice(0, 7));
        }
        if (reason === 'start') {
          await pruneInsightLogs(now);
          await import('../ai/client').then((m) => Promise.all([m.pruneAi(now), m.enableNewAiFeatures()])).catch(() => undefined);
          void ensurePersisted();
        }
        p.checkForUpdate();
        const card = await nextCard(now, reason === 'resume' ? latest.current.ui.card : null);
        latest.current.ui.setCard(card);
        const roundDueNow = await checkRound(today, latest.current.ui.setRound);
        if (reason !== 'resume' && !roundDueNow && latest.current.ui.round === null) await checkRecord(today, latest.current.ui.showToast);
      } catch (e) {
        console.error('Lỗi tác vụ khi mở app', e);
      } finally {
        running = false;
      }
    };

    runRef.current = run;
    void run('start');
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') return;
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
