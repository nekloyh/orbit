/**
 * Tracker Sức khỏe, chặng 1 mục 5: kỷ lục cá nhân. Thuần, không React, Dexie hay DOM; không cần trường dữ liệu mới (tính lại từ
 * lịch sử mỗi lần).
 *
 * Kỷ lục của một hiệp là một trong hai:
 * - `mức`: mức nặng hơn mọi hiệp trước đó đã đủ đáy khoảng lần của chính nó, và hiệp này cũng đủ đáy khoảng lần của nó;
 * - `lần`: nhiều lần (hay nhiều giây) hơn mọi hiệp trước đó ở đúng mức này (phải có hiệp đó) và hơn cả số lần ở các mức nặng hơn;
 *   số cũ hiện kèm ("trước 12 lần") là số ở đúng mức này, nên không bao giờ nói 12 lần ở 50 kg như thể ở 30 kg.
 * So trên mọi chu kỳ, chỉ cùng đơn vị (kg không bao giờ so với nấc) và cùng kiểu (lần không so với giây). Chưa có hiệp nào trước
 * đó thì không có gì để phá: hiệp đầu tiên của một bài không phải kỷ lục. Hiệp khởi động và giảm tạ không tính; hiệp thêm loại
 * thường thì tính. Không dùng 1RM ước tính: với máy đánh số nấc, con số đó vô nghĩa.
 */
import { formatLoad, logGoal, type Goal } from './engine';
import { libraryExercise } from './library';
import { matchExercise } from './plan';
import { historyBefore, isEngineDropped } from './sessionView';
import type { ExerciseLog, LoadUnit, MachineSetup, Plan, Session, SetLog } from './types';

const EPS = 1e-9;
const round2 = (n: number): number => Math.round(n * 100) / 100;
const num = (n: number): string => String(round2(n)).replace('.', ',');
const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const isTimed = (g: Pick<Goal, 'reps' | 'sec'>): boolean => !g.reps && g.sec !== undefined;
const bottomOf = (g: Pick<Goal, 'reps' | 'sec'>): number | undefined => (g.reps ? g.reps[0] : g.sec);
const validIndex = (s: Session): boolean => Number.isInteger(s.index) && s.index >= 0;

/** Hiệp được tính kỷ lục: đã tích, không phải khởi động hay giảm tạ. */
const counts = (s: SetLog | undefined): boolean => s?.done === true && s.kind !== 'khởi động' && s.kind !== 'drop';

/** Các hiệp của một bài được tính kỷ lục: đã tích, không phải hiệp khởi động hay giảm tạ; hiệp thêm loại thường thì tính. */
export function recordSets(log: Pick<ExerciseLog, 'sets'>): SetLog[] {
  return Array.isArray(log?.sets) ? log.sets.filter(counts) : [];
}

/** Các hiệp đã ghi trước đó của một bài, đã lọc cùng đơn vị và cùng kiểu, để so từng hiệp hôm nay (`recordIndex`). */
export interface RecordBase {
  unit: LoadUnit;
  /** Bài tính bằng giây (giữ tư thế): số "lần" của hiệp là số giây. */
  timed: boolean;
  /** Mỗi hiệp một mục. `load` null khi bài tập bằng thân người (chỉ so số lần); `reached`: đủ đáy khoảng lần của dòng lịch hôm đó. */
  sets: { load: number | null; reps: number; reached: boolean }[];
}

/**
 * Đơn vị của bài `exId` trong một lịch: theo bài của lịch; lịch không có bài đó (bài lấy từ kho) thì theo lựa chọn đã nhớ của
 * người tập hoặc mặc định theo dụng cụ (library.ts `libraryExercise`). Không biết thì null.
 */
function unitIn(plan: Plan, exId: string, setups: readonly MachineSetup[]): LoadUnit | null {
  const own = plan.exercises.find((e) => e.id === exId);
  if (own) return own.unit;
  return libraryExercise(exId, setups.find((s) => s.exercise === exId))?.unit ?? null;
}

function nameIn(plan: Plan, exId: string): string {
  return plan.exercises.find((e) => e.id === exId)?.name ?? libraryExercise(exId)?.name ?? exId;
}

/** Buổi đã xong, mỗi (lịch, thứ tự) một bản: trùng thì bản bắt đầu sau thắng, rồi id lớn hơn (như engine.ts). Thứ tự hỏng bị bỏ. */
export function latestCopies(sessions: readonly Session[]): Session[] {
  const byKey = new Map<string, Session>();
  const start = (s: Session): number => (Number.isFinite(s.startedAt) ? s.startedAt : -Infinity);
  for (const s of sessions) {
    if (s?.status !== 'xong' || !validIndex(s) || !Array.isArray(s.exercises)) continue;
    const key = `${s.planId}|${s.index}`;
    const cur = byKey.get(key);
    if (!cur || start(s) > start(cur) || (start(s) === start(cur) && s.id > cur.id)) byKey.set(key, s);
  }
  return [...byKey.values()];
}

/**
 * Các hiệp trước đó của bài `exId` (mọi chu kỳ): hiệp được tính (`recordSets`) của các buổi đã xong trong `before` mà đơn vị của
 * bài trong lịch của buổi đó đúng là `unit`, và dòng lịch hôm đó cùng kiểu `timed`. Lịch của buổi tra trong `plans` (lịch đã lưu);
 * không có lịch, không tìm được dòng lịch, hay hiệp không ghi mức (bài có tạ) thì bỏ qua. `before`: lịch sử trước buổi đang xét,
 * thường là `historyBefore(history, session)` của sessionView.ts. `setups`: số chỉnh máy, để biết đơn vị của bài lấy từ kho.
 * `own`: lịch của buổi đang xét; có thì ở lịch khác bài được nhận theo `matchExercise` (Claude đổi mã mà giữ tên vẫn là một bài,
 * như mức mang sang của engine.ts), không thì theo đúng mã.
 */
export function recordBase(
  exId: string,
  unit: LoadUnit,
  timed: boolean,
  before: readonly Session[],
  plans: readonly { id: string; plan: Plan }[],
  setups: readonly MachineSetup[],
  own?: Plan,
): RecordBase {
  return baseFrom(exId, unit, timed, latestCopies(before), plansById(plans), setups, own);
}

function plansById(plans: readonly { id: string; plan: Plan }[]): Map<string, Plan> {
  const byId = new Map<string, Plan>();
  for (const p of plans) if (!byId.has(p.id)) byId.set(p.id, p.plan);
  return byId;
}

/** Như `recordBase`, với các buổi đã lọc sẵn (`latestCopies`) và lịch đã tra sẵn theo id: `sessionRecords` dựng một lần cho cả buổi. */
function baseFrom(exId: string, unit: LoadUnit, timed: boolean, copies: readonly Session[], byId: ReadonlyMap<string, Plan>, setups: readonly MachineSetup[], own?: Plan): RecordBase {
  const out: RecordBase = { unit, timed, sets: [] };
  const ex = own?.exercises.find((e) => e.id === exId);
  const idIn = new Map<string, string>();
  for (const s of copies) {
    const plan = byId.get(s.planId);
    if (!plan) continue;
    let id = idIn.get(s.planId);
    if (id === undefined) idIn.set(s.planId, (id = (own && ex && matchExercise(ex, own, plan)?.id) ?? exId));
    let u: LoadUnit | null | undefined;
    s.exercises.forEach((log, i) => {
      if (log?.exercise !== id) return;
      const sets = recordSets(log);
      if (sets.length === 0) return;
      if (u === undefined) u = unitIn(plan, log.exercise, setups);
      if (u !== unit) return;
      const g = logGoal(plan, s, i);
      if (!g || isTimed(g) !== timed) return;
      const bottom = bottomOf(g);
      for (const x of sets) {
        if (!isNum(x.reps)) continue;
        if (unit !== 'thân' && !isNum(x.load)) continue;
        out.sets.push({ load: unit === 'thân' ? null : x.load, reps: x.reps, reached: isNum(bottom) && x.reps >= bottom });
      }
    });
  }
  return out;
}

/** Hiệp kỷ lục của một bài trong buổi: chỉ số hiệp, loại, và số cũ bị phá (mức, hay số lần/giây). */
export interface RecordHit {
  j: number;
  kind: 'mức' | 'lần';
  /** `mức`: mức nặng nhất trước đó đã đủ đáy. `lần`: số lần (giây) nhiều nhất trước đó ở đúng mức này (bài thân người: mọi hiệp). */
  prev: number;
}

/**
 * Hiệp kỷ lục của bài trong nhật ký `log`, so với `base`; không có thì null. Mỗi bài một hiệp: nhiều hiệp cùng phá kỷ lục thì
 * lấy hiệp hơn nhất (nặng hơn, cùng mức thì nhiều lần hơn; bằng nhau thì hiệp trước), nên hiệp sau hơn hiệp trước thì nhãn dời
 * xuống hiệp sau. Bỏ tích hay sửa số thì gọi lại là ra kết quả mới. `goal`: mục tiêu của dòng (đáy khoảng lần, kiểu lần hay
 * giây); không có thì không xét `mức` (không biết đáy), khác kiểu với `base` thì null.
 */
export function recordIndex(log: Pick<ExerciseLog, 'sets'>, goal: Pick<Goal, 'reps' | 'sec'> | null | undefined, base: RecordBase): RecordHit | null {
  if (base.sets.length === 0 || !Array.isArray(log?.sets)) return null;
  if (goal && isTimed(goal) !== base.timed) return null;
  const bottom = goal ? bottomOf(goal) : undefined;
  const noLoad = base.unit === 'thân';
  let topReached: number | null = null;
  let topReps = -Infinity;
  for (const b of base.sets) {
    if (b.reached && b.load !== null && (topReached === null || b.load > topReached)) topReached = b.load;
    if (b.reps > topReps) topReps = b.reps;
  }
  let best: { hit: RecordHit; load: number; reps: number } | null = null;
  for (let j = 0; j < log.sets.length; j++) {
    const s = log.sets[j];
    if (!counts(s) || !isNum(s.reps)) continue;
    let hit: RecordHit | null = null;
    let load = 0;
    if (noLoad) {
      if (s.reps > topReps + EPS) hit = { j, kind: 'lần', prev: topReps };
    } else {
      if (!isNum(s.load)) continue;
      load = s.load;
      if (topReached !== null && isNum(bottom) && s.reps >= bottom && load > topReached + EPS) hit = { j, kind: 'mức', prev: topReached };
      else {
        // `lần`: chỉ so với hiệp trước ở đúng mức này (có hiệp đó mới có kỷ lục), để "trước 12 lần" luôn là 12 lần ở chính mức này.
        // Nhiều hơn mà vẫn chưa hơn số lần ở một mức nặng hơn thì không phải kỷ lục (đã làm được bằng ấy ở mức nặng hơn). Hiệp nhẹ
        // (hiệp thêm 30 kg sau ba hiệp 50 kg) chưa từng tập ở mức đó thì không có kỷ lục số lần.
        let same = -Infinity;
        let heavier = -Infinity;
        for (const b of base.sets) {
          if (b.load === null) continue;
          if (Math.abs(b.load - load) <= EPS) same = Math.max(same, b.reps);
          else if (b.load > load) heavier = Math.max(heavier, b.reps);
        }
        if (same > -Infinity && s.reps > same + EPS && s.reps > heavier + EPS) hit = { j, kind: 'lần', prev: same };
      }
    }
    if (!hit) continue;
    const beats = !best || load > best.load + EPS || (Math.abs(load - best.load) <= EPS && s.reps > best.reps + EPS);
    if (beats) best = { hit, load, reps: s.reps };
  }
  return best?.hit ?? null;
}

/** Một kỷ lục của buổi, để hiện ở bảng Xong buổi, nhãn "Kỷ lục" của bảng hiệp và Hôm nay. */
export interface SessionRecord extends RecordHit {
  /** Chỉ số dòng trong `session.exercises`. */
  li: number;
  exercise: string;
  name: string;
  unit: LoadUnit;
  timed: boolean;
  /** "22,5 kg × 12", "nấc 7 × 13", "15 lần", "45 giây". */
  text: string;
  /** "trước 20 kg", "trước nấc 6", "trước 12 lần", "trước 40 giây". */
  before: string;
}

function setText(unit: LoadUnit, timed: boolean, s: SetLog): string {
  const reps = timed ? `${num(s.reps)} giây` : num(s.reps);
  if (unit === 'thân' || !isNum(s.load)) return timed ? reps : `${reps} lần`;
  return `${formatLoad(s.load, unit)} × ${reps}`;
}

function beforeText(hit: RecordHit, unit: LoadUnit, timed: boolean): string {
  return hit.kind === 'mức' ? `trước ${formatLoad(hit.prev, unit)}` : `trước ${num(hit.prev)} ${timed ? 'giây' : 'lần'}`;
}

/**
 * Kỷ lục của một buổi (đang tập hay đã xong), theo thứ tự trong buổi, mỗi bài nhiều nhất một (hai dòng của cùng một bài thì lấy
 * hiệp nặng hơn). Bài bỏ, bài bị bỏ lúc bắt đầu không tính. So với các buổi trước buổi này (`historyBefore`) trên mọi lịch.
 * `plan`: lịch của buổi (bản có bài kho, `planWithLibrary`, hay lịch đã lưu đều được); `history`: các buổi đã xong của mọi lịch
 * (có chính buổi này cũng được); `plans`: các lịch đã lưu, để đọc buổi của chu kỳ khác; `setups`: số chỉnh máy (đơn vị bài kho).
 * Bảng Xong buổi hiện tối đa 3 dòng; Hôm nay ghi "2 kỷ lục" (`length`) và "· Kỷ lục" ở dòng bài có `li` tương ứng.
 * `only`: chỉ xét các dòng của bài này (kết quả đúng bằng phần của bài đó trong kết quả đầy đủ): màn Đang tập báo kỷ lục sau cú
 * tích chỉ cần bài vừa tích, không tính lại cả buổi lần thứ hai (bản đầy đủ đã tính một lần khi màn vẽ lại).
 */
export function sessionRecords(
  plan: Plan,
  history: readonly Session[],
  session: Session,
  plans: readonly { id: string; plan: Plan }[],
  setups: readonly MachineSetup[],
  only?: string,
): SessionRecord[] {
  if (!validIndex(session) || !Array.isArray(session.exercises)) return [];
  // Lịch sử trước buổi, lọc bản mới nhất mỗi buổi và tra lịch theo id: một lần cho cả buổi, không phải một lần mỗi bài.
  let copies: Session[] | null = null;
  let byId: Map<string, Plan> | null = null;
  const bases = new Map<string, RecordBase>();
  const byExercise = new Map<string, SessionRecord & { load: number; reps: number }>();
  session.exercises.forEach((log, li) => {
    if (!log || log.skipped || !Array.isArray(log.sets) || isEngineDropped(log)) return;
    if (only !== undefined && log.exercise !== only) return;
    const unit = unitIn(plan, log.exercise, setups);
    const goal = logGoal(plan, session, li);
    if (!unit || !goal) return;
    const timed = isTimed(goal);
    const key = `${log.exercise}|${unit}|${timed}`;
    let base = bases.get(key);
    if (!base) {
      copies ??= latestCopies(historyBefore(history, session));
      byId ??= plansById(plans);
      base = baseFrom(log.exercise, unit, timed, copies, byId, setups, plan);
      bases.set(key, base);
    }
    const hit = recordIndex(log, goal, base);
    if (!hit) return;
    const s = log.sets[hit.j];
    const load = unit !== 'thân' && isNum(s.load) ? s.load : 0;
    const rec = { ...hit, li, exercise: log.exercise, name: nameIn(plan, log.exercise), unit, timed, text: setText(unit, timed, s), before: beforeText(hit, unit, timed), load, reps: s.reps };
    const cur = byExercise.get(log.exercise);
    if (!cur || load > cur.load + EPS || (Math.abs(load - cur.load) <= EPS && s.reps > cur.reps + EPS)) byExercise.set(log.exercise, rec);
  });
  return [...byExercise.values()].sort((a, b) => a.li - b.li).map(({ load: _l, reps: _r, ...r }) => r);
}
