/**
 * Số cho vòng nhỏ của Sức khỏe ở hàng đầu (D-129): buổi đã tập trên tổng buổi của chu kỳ (như Lịch, cycleHero), và hôm nay có
 * buổi tập chưa xong hay không, theo đúng trạng thái màn Hôm nay đang hiện (HomNayScreen): Bắt đầu (thứ tập chưa tập, hoặc đang
 * tập dở) là có; Nghỉ, Đã xong là không, trừ khi đã chạm "Tập sớm" cho hôm nay. Hết chu kỳ thì không còn buổi nào.
 */
import { healthStatus, type TrackerStatus } from '../trackerStatus';
import { cycleProgress } from './engine';
import { activePlanOf, oneActive, readSession, readStoredPlan, sessionsOf } from './storeCore';
import type { HealthData, Plan, Session, StoredPlan } from './types';
import { todayState } from './view';

/**
 * `sessions`: mọi buổi của lịch đang dùng, kể cả buổi đang tập (useHealth().sessions). `early`: giá trị "Tập sớm" đã lưu trên máy
 * (`ngày|thứ tự buổi`, UI_KEYS.early), hoặc null.
 */
export function healthToday(plan: Plan, sessions: readonly Session[], today: string, early: string | null): { done: number; total: number; sessionToday: boolean } {
  const p = cycleProgress(plan, sessions);
  if (p.remaining === 0) return { done: p.done, total: p.total, sessionToday: false };
  const state = todayState(plan, sessions, today);
  // Thứ tự buổi kế tiếp, như `nextSession(...).index` mà Hôm nay ghép vào khóa "Tập sớm".
  const next = p.total - p.remaining;
  const earlyToday = early !== null && early.split('|')[0] === today;
  const start = state.kind === 'start' || (state.kind === 'rest' && earlyToday) || (state.kind === 'done' && early === `${today}|${next}`);
  return { done: p.done, total: p.total, sessionToday: start };
}

/**
 * Dòng trạng thái của Sức khỏe cho vòng nhỏ (D-129). `plan`, `sessions`: lịch đang dùng và mọi buổi của nó, như useHealth().plan,
 * .sessions. HealthShell và lượt tính lúc rảnh của vỏ app cùng gọi hàm này.
 */
export function healthLine(plan: StoredPlan | null, sessions: readonly Session[], today: string, early: string | null): TrackerStatus {
  if (!plan) return healthStatus(0, 0, false, today);
  const t = healthToday(plan.plan, sessions, today, early);
  return healthStatus(t.done, t.total, t.sessionToday, today);
}

/** Dòng thô của ba bảng Sức khỏe mà vòng nhỏ cần (healthPlans, workouts, healthCurrent). */
export interface HealthRows {
  plans: readonly unknown[];
  sessions: readonly unknown[];
  current: readonly unknown[];
}

const byStart = (a: Session, b: Session) => a.startedAt - b.startedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * Lịch đang dùng và buổi của nó từ dòng thô, cùng luật với lúc kho Sức khỏe đọc bảng (features/health/dexieStore.ts, read):
 * dòng qua bộ đọc của storeCore, dòng hỏng bỏ qua; lịch xếp theo lúc nhập, đúng một lịch đang dùng (oneActive); buổi đã xong
 * là buổi `xong`; buổi đang tập là buổi `đang tập` bắt đầu sau cùng không trùng mã buổi đã xong. Chỉ đọc, không sửa dòng nào
 * (kho tự sửa và giữ chuỗi gốc khi mở Sức khỏe).
 */
export function healthFromRows(rows: HealthRows): { plan: StoredPlan | null; sessions: Session[] } {
  const plans = rows.plans
    .map((r) => readStoredPlan(r)?.value ?? null)
    .filter((p): p is StoredPlan => p !== null)
    .sort((a, b) => a.importedAt - b.importedAt || (a.id < b.id ? -1 : 1));
  const done = rows.sessions
    .map((r) => readSession(r))
    .filter((s): s is Session => s !== null && s.status === 'xong')
    .sort(byStart);
  const finished = new Set(done.map((s) => s.id));
  const current =
    rows.current
      .map((r) => readSession(r))
      .filter((s): s is Session => s !== null && s.status === 'đang tập' && !finished.has(s.id))
      .sort(byStart)
      .at(-1) ?? null;
  const data: HealthData = { plans: oneActive(plans), sessions: done, current, metrics: [], setups: [] };
  const plan = activePlanOf(data);
  return { plan, sessions: plan ? sessionsOf(data, plan.id) : [] };
}
