/**
 * % hồi phục của từng nhóm cơ (D-130), cho tượng cơ thể ở Tiến bộ và một dòng ở Hôm nay. Thuần: không đụng React, Dexie hay DOM;
 * giờ hiện tại do màn truyền vào (`now`, ms). Chỉ để xem: không luật nào của engine.ts đọc các số này, mức tạ và lịch không đổi.
 * Không cần trường dữ liệu mới: tính lại từ nhật ký mỗi lần mở màn.
 *
 * Công thức (trang phác vòng 2, đã duyệt 16/12/2026):
 * - Mỗi hiệp đã tích, không phải hiệp khởi động (kể cả hiệp thêm), trừ 20% của nhóm chính của bài đã tập thật và 10% của mỗi nhóm
 *   phụ (bảng ở muscleSecondary.ts); thấp nhất 10%.
 * - Sau buổi, nhóm hồi tuyến tính về 100% trong 48 giờ kể từ lúc xong buổi; 72 giờ khi một bài chạm nhóm đó được trả lời "hết sức"
 *   (câu "Còn sức mấy lần?", effort 0), hoặc nhóm có từ 6 hiệp chính trong buổi đó.
 * - Nhiều buổi: buổi sau trừ tiếp vào giá trị đã hồi tới lúc tập; mốc và 48/72 giờ tính từ buổi gần nhất chạm nhóm đó.
 * - Bài ngoài kho hình (Claude tự vẽ) không biết nhóm nào nên không tính; số hiệp đó trong 72 giờ qua được nêu ở bảng "cách tính".
 * Ngưỡng của màn tính trên số đã làm tròn tới 5 (số người dùng thấy): dòng Hôm nay khi một nhóm chính của buổi sắp tập dưới 60%,
 * nhóm "cần nghỉ" khi dưới 90%.
 */
import { WEEKDAYS_VI } from '../dates';
import { catalogEntry } from './catalog';
import { catalogIdOf, muscleOf, muscleTitle } from './library';
import { secondaryOf } from './muscleSecondary';
import type { MuscleWeek } from './muscles';
import { latestCopies } from './records';
import { planDayAt } from './view';
import { MUSCLES, type Exercise, type Muscle, type Plan, type Session } from './types';

export const RECOVERY = {
  /** Thấp nhất. */
  floor: 0.1,
  /** Mỗi hiệp, nhóm chính. */
  mainCost: 0.2,
  /** Mỗi hiệp, mỗi nhóm phụ (một nửa). */
  secondaryCost: 0.1,
  /** Giờ hồi về 100%. */
  hours: 48,
  /** Giờ hồi khi "hết sức" hay nhiều hiệp. */
  hardHours: 72,
  /** Số hiệp chính trong một buổi từ đó hồi chậm. */
  hardSets: 6,
  /** Dòng Hôm nay: % đã làm tròn dưới mức này. */
  todayLine: 60,
  /** Nhóm còn cần nghỉ: % đã làm tròn dưới mức này. */
  rested: 90,
} as const;

const HOUR = 3_600_000;

export interface RecoveryExercise {
  name: string;
  /** Hiệp đã tích, không kể khởi động. */
  sets: number;
  /** Nhóm này là nhóm phụ của bài: tính nửa. */
  half: boolean;
}

export interface RecoverySession {
  sessionId: string;
  /** Tên buổi trong lịch ("Buổi A"). */
  day: string;
  /** Lúc xong buổi (ms). */
  at: number;
  /** Bài chính trước, bài tính nửa sau. */
  exercises: RecoveryExercise[];
}

export interface GroupRecovery {
  muscle: Muscle;
  /** 0,1 – 1. */
  r: number;
  /** Giờ còn lại tới khi về 100% (số thực, 0 khi đã đủ). */
  hoursLeft: number;
  /** Lúc xong buổi gần nhất chạm nhóm này (ms); null khi chưa tập bao giờ. */
  lastAt: number | null;
  /** Lúc về 100% (ms); null khi đã đủ. */
  readyAt: number | null;
  /** 48 hoặc 72: giờ hồi tính từ buổi gần nhất. */
  window: number;
  /** Các buổi tính vào giá trị này, từ lần nhóm hồi đủ gần nhất trước đó; mới nhất trước. */
  sessions: RecoverySession[];
}

export interface Recovery {
  /** Theo thứ tự MUSCLES. */
  groups: GroupRecovery[];
  /** Số buổi đã xong (mọi lịch) được xét. 0: chưa tập buổi nào. */
  sessions: number;
  /** Hiệp đã tích của bài ngoài kho hình trong 72 giờ qua: không vào hình. */
  uncounted: number;
}

const round9 = (x: number): number => Math.round(x * 1e9) / 1e9;

/** Giá trị sau `t` giờ của nhóm đang ở `r0` ngay sau buổi, hồi đều trong `T` giờ. */
export function recoverAt(r0: number, t: number, T: number): number {
  if (t >= T) return 1;
  return Math.min(1, round9(r0 + ((1 - r0) * Math.max(0, t)) / T));
}

/** Lúc xong buổi: `finishedAt`, dữ liệu cũ không có thì lúc bắt đầu. */
function timeOf(s: Session): number | null {
  if (Number.isFinite(s.finishedAt)) return s.finishedAt as number;
  return Number.isFinite(s.startedAt) ? s.startedAt : null;
}

interface Hit {
  main: number;
  half: number;
  hard: boolean;
  exercises: RecoveryExercise[];
}

/** Phần của từng nhóm trong một buổi, và số hiệp của bài ngoài kho. */
function hitsOf(s: Session, plan: Plan | undefined): { hits: Map<Muscle, Hit>; unknown: number } {
  const hits = new Map<Muscle, Hit>();
  let unknown = 0;
  const add = (m: Muscle, name: string, n: number, half: boolean, hard: boolean) => {
    const h = hits.get(m) ?? { main: 0, half: 0, hard: false, exercises: [] };
    if (half) h.half += n;
    else h.main += n;
    h.hard ||= hard;
    const same = h.exercises.find((e) => e.name === name && e.half === half);
    if (same) same.sets += n;
    else h.exercises.push({ name, sets: n, half });
    hits.set(m, h);
  };
  for (const log of s.exercises) {
    const n = log.sets.filter((x) => x.done && x.kind !== 'khởi động').length;
    if (n === 0) continue;
    const ex: Pick<Exercise, 'id' | 'image'> & { name?: string } = plan?.exercises.find((e) => e.id === log.exercise) ?? { id: log.exercise };
    const cid = catalogIdOf(ex);
    const entry = cid ? catalogEntry(cid) : undefined;
    if (!cid || !entry) {
      unknown += n;
      continue;
    }
    const name = ex.name ?? entry.name;
    const hard = log.effort === 0;
    add(entry.group, name, n, false, hard);
    for (const m of secondaryOf(cid)) if (m !== entry.group) add(m, name, n, true, hard);
  }
  for (const h of hits.values()) h.exercises.sort((a, b) => Number(a.half) - Number(b.half));
  return { hits, unknown };
}

/**
 * % hồi phục của mười nhóm lúc `now`. `history`: buổi đã xong của mọi lịch (`useHealth().history`); `plans`: mọi lịch, bản kèm bài
 * kho (`liveScope.plans`), để biết bài của từng buổi trỏ tới bài kho nào và tên buổi. Bản sửa của một buổi thay bản cũ (`latestCopies`).
 */
export function recoveryOf(history: readonly Session[], plans: readonly { id: string; plan: Plan }[], now: number): Recovery {
  const byId = new Map(plans.map((p) => [p.id, p.plan]));
  const list = latestCopies(history)
    .map((s) => ({ s, at: timeOf(s) }))
    .filter((x): x is { s: Session; at: number } => x.at !== null)
    .sort((a, b) => a.at - b.at || a.s.startedAt - b.s.startedAt || (a.s.id < b.s.id ? -1 : a.s.id > b.s.id ? 1 : 0));

  const state = new Map<Muscle, { r: number; last: number | null; T: number; chain: RecoverySession[] }>();
  for (const m of MUSCLES) state.set(m, { r: 1, last: null, T: RECOVERY.hours, chain: [] });
  let uncounted = 0;
  for (const { s, at } of list) {
    const plan = byId.get(s.planId);
    const { hits, unknown } = hitsOf(s, plan);
    if (now - at < RECOVERY.hardHours * HOUR) uncounted += unknown;
    const day = (plan && planDayAt(plan, s.index)?.name) || 'Buổi tập';
    for (const [m, h] of hits) {
      const g = state.get(m)!;
      const before = g.last === null ? 1 : recoverAt(g.r, (at - g.last) / HOUR, g.T);
      if (before >= 1) g.chain = [];
      g.r = Math.max(RECOVERY.floor, round9(before - h.main * RECOVERY.mainCost - h.half * RECOVERY.secondaryCost));
      g.last = at;
      g.T = h.hard || h.main >= RECOVERY.hardSets ? RECOVERY.hardHours : RECOVERY.hours;
      g.chain.push({ sessionId: s.id, day, at, exercises: h.exercises });
    }
  }

  const groups = MUSCLES.map((muscle): GroupRecovery => {
    const g = state.get(muscle)!;
    if (g.last === null) return { muscle, r: 1, hoursLeft: 0, lastAt: null, readyAt: null, window: RECOVERY.hours, sessions: [] };
    const r = recoverAt(g.r, (now - g.last) / HOUR, g.T);
    const ready = g.last + g.T * HOUR;
    const left = r >= 1 ? 0 : Math.min(g.T, (ready - now) / HOUR);
    return { muscle, r, hoursLeft: left, lastAt: g.last, readyAt: r >= 1 ? null : ready, window: g.T, sessions: [...g.chain].reverse() };
  });
  return { groups, sessions: list.length, uncounted };
}

// ───────────────────────── Màu ─────────────────────────

/** Ba điểm của dải màu "mệt thì đậm" (một dải Cực quang, không đỏ, không vàng): sứ, giữa (ngưỡng 60%), đậm nhất (10%). */
export const RAMP = { porcelain: '#f6f4ee', mid: '#3c9a78', deep: '#0b5a40' } as const;

const rgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const mixRgb = (a: number[], b: number[], t: number): number[] => a.map((x, i) => x + (b[i] - x) * t);

/** Màu của giá trị `r` (0–1 mỗi kênh): 1–0,9 sứ; 0,9 → 0,6 sứ → giữa; 0,6 → 0,1 giữa → đậm. Dùng chung cho tượng và chấm. */
export function rampRgb(r: number): number[] {
  const v = !Number.isFinite(r) ? 1 : Math.min(1, Math.max(RECOVERY.floor, r));
  const su = rgb(RAMP.porcelain);
  const mid = rgb(RAMP.mid);
  if (v >= 0.9) return su;
  if (v >= 0.6) return mixRgb(mid, su, (v - 0.6) / 0.3);
  return mixRgb(rgb(RAMP.deep), mid, (v - 0.1) / 0.5);
}

/** `rampRgb` dạng `#rrggbb`. */
export function recoveryColor(r: number): string {
  return `#${rampRgb(r)
    .map((x) => Math.round(x * 255).toString(16).padStart(2, '0'))
    .join('')}`;
}

// ───────────────────────── Chữ ─────────────────────────

/** Số hiện trên màn: làm tròn tới 5 (ước tính, không giả vờ chính xác), từ 10 tới 100. */
export function recoveryPercent(r: number): number {
  if (!Number.isFinite(r)) return 100;
  return Math.min(100, Math.max(10, Math.round(r * 20 + 1e-9) * 5));
}

/** Nhóm còn cần nghỉ: số hiện dưới 90%. */
export const isTired = (g: Pick<GroupRecovery, 'r'>): boolean => recoveryPercent(g.r) < RECOVERY.rested;

/** "38 giờ trước" dưới 48 giờ, "2 ngày trước" từ 48 giờ; dưới 1 giờ là "vừa xong". */
export function agoText(hours: number): string {
  if (hours < 1) return 'vừa xong';
  if (hours < 48) return `${Math.round(hours)} giờ trước`;
  return `${Math.floor(hours / 24)} ngày trước`;
}

/**
 * Dòng dưới con số: "Đủ sức lại sau 38 giờ"; từ 48 giờ nói theo ngày, làm tròn lên ("sau 3 ngày"). Số đã là 100: "Tập lần cuối
 * 2 ngày trước"; chưa tập nhóm này bao giờ: "Chưa tập nhóm này".
 */
export function recoveryLine(g: GroupRecovery, now: number): string {
  if (g.lastAt === null) return 'Chưa tập nhóm này';
  if (recoveryPercent(g.r) >= 100) return `Tập lần cuối ${agoText((now - g.lastAt) / HOUR)}`;
  const h = Math.max(1, Math.round(g.hoursLeft));
  return h >= 48 ? `Đủ sức lại sau ${Math.ceil(h / 24)} ngày` : `Đủ sức lại sau ${h} giờ`;
}

/** "khoảng 19:00 thứ Sáu" (làm tròn tới giờ, giờ máy); cùng ngày với `now` thì "hôm nay". Đã đủ sức hay đã hiện 100: null. */
export function readyAtText(g: GroupRecovery, now: number): string | null {
  if (g.readyAt === null || recoveryPercent(g.r) >= 100) return null;
  const d = new Date(g.readyAt);
  d.setMinutes(d.getMinutes() + 30, 0, 0);
  d.setMinutes(0);
  const n = new Date(now);
  const same = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  const wd = WEEKDAYS_VI[d.getDay()];
  const day = same ? 'hôm nay' : wd.startsWith('Thứ') ? `thứ ${wd.slice(4)}` : wd;
  return `khoảng ${d.getHours()}:00 ${day}`;
}

/** Thấp trước; bằng nhau thì theo thứ tự MUSCLES. */
function byNeed(a: GroupRecovery, b: GroupRecovery): number {
  return a.r - b.r || MUSCLES.indexOf(a.muscle) - MUSCLES.indexOf(b.muscle);
}

/**
 * Nhóm chọn sẵn khi mở Tiến bộ: nhóm chính có số thấp nhất của buổi sắp tập (`mains`) nếu còn cần nghỉ; buổi đó đủ sức cả thì
 * nhóm thấp nhất của cả người; mọi nhóm từ 90% thì null (trạng thái "Đủ sức").
 */
export function preselect(groups: readonly GroupRecovery[], mains: readonly Muscle[]): Muscle | null {
  const pick = (list: GroupRecovery[]) => (list.length ? [...list].sort(byNeed)[0].muscle : null);
  return pick(groups.filter((g) => mains.includes(g.muscle) && isTired(g))) ?? pick(groups.filter(isTired));
}

/** Thứ tự của nút ‹ ›: từ mệt nhất tới khỏe nhất. */
export function needOrder(groups: readonly GroupRecovery[]): Muscle[] {
  return [...groups].sort(byNeed).map((g) => g.muscle);
}

export interface TodayRecovery {
  /** "Vai và 2 nhóm nữa mới hồi 45%". */
  text: string;
  /** Nhãn đọc: "Vai và 2 nhóm nữa mới hồi 45 phần trăm. Xem trên tượng cơ thể." */
  label: string;
  /** Nhóm thấp nhất: mở Tiến bộ ở nhóm này. */
  muscle: Muscle;
  r: number;
}

/**
 * Dòng ở Hôm nay: chỉ khi một nhóm chính của buổi sắp tập (`mains`) hiện dưới 60%. Số là của nhóm thấp nhất; tối đa hai tên,
 * hơn thì "Vai và 2 nhóm nữa".
 */
export function todayRecovery(groups: readonly GroupRecovery[], mains: readonly Muscle[]): TodayRecovery | null {
  const low = groups.filter((g) => mains.includes(g.muscle) && recoveryPercent(g.r) < RECOVERY.todayLine).sort(byNeed);
  if (low.length === 0) return null;
  const first = muscleTitle(low[0].muscle);
  const who = low.length === 1 ? first : low.length === 2 ? `${first}, ${low[1].muscle}` : `${first} và ${low.length - 1} nhóm nữa`;
  const p = recoveryPercent(low[0].r);
  return { text: `${who} mới hồi ${p}%`, label: `${who} mới hồi ${p} phần trăm. Xem trên tượng cơ thể.`, muscle: low[0].muscle, r: low[0].r };
}

/** Nhãn đọc của tượng, sinh từ số: nhóm dưới 60% kèm số, rồi một câu cho các nhóm còn lại. */
export function figureLabel(rec: Recovery): string {
  if (rec.sessions === 0) return 'Tượng cơ thể. Chưa tập buổi nào.';
  const tired = rec.groups.filter(isTired);
  if (tired.length === 0) return 'Tượng cơ thể. Cả 10 nhóm đã hồi.';
  const low = tired.filter((g) => recoveryPercent(g.r) < RECOVERY.todayLine).sort(byNeed);
  if (low.length === 0) {
    const g = [...tired].sort(byNeed)[0];
    return `Tượng cơ thể. Các nhóm đều từ 60% trở lên, thấp nhất ${g.muscle} ${recoveryPercent(g.r)}%.`;
  }
  const list = low.map((g) => `${g.muscle} ${recoveryPercent(g.r)}%`).join(', ');
  return `Tượng cơ thể. Còn mệt: ${list}. ${tired.length > low.length ? 'Các nhóm khác từ 60% trở lên.' : 'Các nhóm khác đã hồi.'}`;
}

/** Trạng thái của sân tượng: chưa tập buổi nào, mọi nhóm đã hồi, hay có nhóm còn cần nghỉ. */
export type FigureState = 'chưa tập' | 'đủ sức' | 'thường';

export function figureState(rec: Recovery): FigureState {
  if (rec.sessions === 0) return 'chưa tập';
  return rec.groups.some(isTired) ? 'thường' : 'đủ sức';
}

/** Cuối bảng "cách tính". */
export const RECOVERY_FORMULA =
  'Mỗi hiệp trừ 20%, nhóm phụ trừ nửa, thấp nhất 10%. Hồi đều về 100% trong 48 giờ; 72 giờ nếu bạn trả lời "hết sức" hoặc nhóm này có từ 6 hiệp trong buổi. Ước tính, chỉ để xem, không đổi mức tạ.';

/** "3 hiệp của bài ngoài kho không tính vào hình", hay null. */
export function uncountedLine(rec: Recovery): string | null {
  return rec.uncounted > 0 ? `${rec.uncounted} hiệp của bài ngoài kho không tính vào hình` : null;
}

/** Dòng 13 Bụi sao của trạng thái "Đủ sức": "Hôm nay: Buổi B · đùi, vai" (tối đa hai tên ngắn: chữ đầu của tên nhóm, không lặp). */
export function restedLine(prefix: string, dayName: string, mains: readonly Muscle[]): string {
  const short: string[] = [];
  for (const m of mains) {
    const w = m.split(' ')[0];
    if (!short.includes(w)) short.push(w);
  }
  return short.length ? `${prefix}: ${dayName} · ${short.slice(0, 2).join(', ')}` : `${prefix}: ${dayName}`;
}

export interface WeekDots {
  /** Lịch có bài chính cho nhóm (hay không biết chắc vì có bài ngoài kho). false: "Lịch không có bài cho nhóm này". */
  inPlan: boolean;
  /** Hiệp đã tích trong tuần (chấm đặc). */
  done: number;
  /** Hiệp theo lịch của cả tuần; phần chưa tập là vòng rỗng. */
  planned: number;
}

/** Chấm tuần của một nhóm, từ `muscleWeek` (muscles.ts) của tuần đó. */
export function weekDots(week: MuscleWeek | null, plan: Plan, m: Muscle): WeekDots {
  const row = week?.rows.find((r) => r.muscle === m);
  return { inPlan: planHasMuscle(plan, m) !== false, done: row?.done ?? 0, planned: row?.planned ?? 0 };
}

/** Nhóm chính của các bài trong một buổi, theo thứ tự bài, không lặp; bài ngoài kho bỏ qua. */
export function mainsOf(plan: Plan, exerciseIds: readonly string[]): Muscle[] {
  const out: Muscle[] = [];
  for (const id of exerciseIds) {
    const m = muscleOf(plan.exercises.find((e) => e.id === id) ?? { id });
    if (m && !out.includes(m)) out.push(m);
  }
  return out;
}

/** Lịch có bài chính cho nhóm `m` không; null khi lịch có bài ngoài kho (không dám nói "không có"). */
export function planHasMuscle(plan: Plan, m: Muscle): boolean | null {
  const groups = plan.days.flatMap((d) => d.items.map((i) => muscleOf(plan.exercises.find((e) => e.id === i.exercise) ?? { id: i.exercise })));
  if (groups.includes(m)) return true;
  return groups.includes(null) ? null : false;
}
