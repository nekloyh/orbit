/**
 * Màn Đang tập (D-120): các phép tính thuần của một buổi đang tập. Thuần, không React, Dexie hay DOM.
 * Buổi (`Session`) là nguồn thật duy nhất: thứ tự bài là thứ tự `exercises`, mọi số người dùng sửa nằm trong đó. Đề bài
 * (rep, nghỉ, lý do, lần trước) không lưu, nên tính lại bằng `nextSession` rồi ghép về từng dòng nhật ký (`targetsForLogs`).
 * Mọi hàm sửa trả về buổi mới, không sửa buổi cũ.
 */
import { nextSession, swapTarget, warmupHints, type HistoryScope } from './engine';
import { prefillLog } from './storeCore';
import type { Effort, Exercise, ExerciseLog, LoadUnit, MachineSetup, Plan, Session, SetLog, Target } from './types';

/** Dòng nhật ký của bài bị bỏ vì đau lúc bắt đầu (không hiệp nào): app không hiện, nhật ký vẫn giữ để chép cho Claude. */
export function isEngineDropped(log: ExerciseLog): boolean {
  return log.skipped === 'đau' && log.sets.length === 0;
}

/**
 * Đề bài của từng dòng nhật ký (cùng thứ tự `session.exercises`), null khi không có: bài bị bỏ lúc bắt đầu, hay đề bài
 * không còn tính lại được (chu kỳ đã đủ buổi, thứ tự buổi đã đổi).
 * Nhật ký có `row` thì ghép với đề bài cùng `row`. Dữ liệu cũ không có `row`: ghép theo bài theo lịch (`planned`), trong số đề
 * bài chưa ghép của cùng `planned` ưu tiên cái có cùng số hiệp với dòng nhật ký, rồi lấy cái đầu tiên.
 * Dòng đã đổi bài thay thế (`exercise` khác đề bài) thì đề bài tính lại bằng `swapTarget` cho đúng bài đang tập.
 * `history` có thể chứa buổi của mọi lịch: lịch của buổi là `session.planId` (xem `HistoryScope` ở engine.ts); `plans` để mang
 * mức từ lịch khác sang.
 */
export function targetsForLogs(plan: Plan, history: readonly Session[], session: Session, plans?: HistoryScope['plans']): (Target | null)[] {
  const finished = history.filter((s) => s.status === 'xong');
  const scope: HistoryScope = { planId: session.planId, plans };
  const next = nextSession(plan, finished, session.readiness, session.date, scope);
  const pool = next.finished || next.index !== session.index ? [] : [...next.targets];
  const used = pool.map(() => false);
  return session.exercises.map((log) => {
    if (isEngineDropped(log)) return null;
    let pick = log.row === undefined ? -1 : pool.findIndex((t, i) => !used[i] && t.planned === log.planned && t.row === log.row);
    if (pick < 0) pick = pool.findIndex((t, i) => !used[i] && t.planned === log.planned && t.sets === log.sets.length);
    if (pick < 0) pick = pool.findIndex((t, i) => !used[i] && t.planned === log.planned);
    if (pick < 0) return null;
    used[pick] = true;
    const t = pool[pick];
    if (log.exercise === t.exercise) return t;
    return swapTarget(plan, finished, t, log.exercise, { readiness: session.readiness, today: session.date, why: 'máy bận' }, scope);
  });
}

/**
 * Gợi ý khởi động của từng dòng nhật ký (cùng thứ tự `session.exercises`): "Khởi động: 1 hiệp 30 kg × 10" cho bài có tạ đầu
 * tiên của mỗi vùng theo thứ tự tập hôm nay (`warmupHints` của engine), null cho các dòng khác. Chỉ xét bài có tạ còn tập: bài
 * thân người, bài đã bỏ, dòng không có đề bài không chiếm vùng. Chỉ để hiện, không ghi vào nhật ký.
 */
export function sessionWarmups(plan: Plan, session: Session, targets: readonly (Target | null)[]): (string | null)[] {
  const out: (string | null)[] = session.exercises.map(() => null);
  const rows: number[] = [];
  const list: Target[] = [];
  session.exercises.forEach((log, i) => {
    const t = targets[i];
    if (!t || log.skipped || t.unit === 'thân') return;
    rows.push(i);
    list.push(t);
  });
  warmupHints(plan, list).forEach((hint, k) => {
    out[rows[k]] = hint;
  });
  return out;
}

/** Chỉ số (trong `session.exercises`) của các bài hiện trên màn, theo thứ tự hiện. */
export function visibleIndexes(session: Session): number[] {
  return session.exercises.flatMap((l, i) => (isEngineDropped(l) ? [] : [i]));
}

export type LogStatus = 'xong' | 'dở' | 'chưa' | 'bỏ';

/** `xong`: mọi hiệp đã tích; `dở`: có hiệp tích, có hiệp chưa; `chưa`: chưa hiệp nào; `bỏ`: đã bỏ bài. */
export function logStatus(log: ExerciseLog): LogStatus {
  if (log.skipped) return 'bỏ';
  const done = log.sets.filter((s) => s.done).length;
  if (log.sets.length > 0 && done === log.sets.length) return 'xong';
  return done > 0 ? 'dở' : 'chưa';
}

/** Vị trí (trong `visibleIndexes`) của bài đầu tiên chưa xong và chưa bỏ; tập hết rồi thì bài cuối. */
export function firstOpenPosition(session: Session): number {
  const vis = visibleIndexes(session);
  const at = vis.findIndex((i) => {
    const st = logStatus(session.exercises[i]);
    return st !== 'xong' && st !== 'bỏ';
  });
  return at >= 0 ? at : Math.max(0, vis.length - 1);
}

const withLogs = (s: Session, exercises: ExerciseLog[]): Session => ({ ...s, exercises });
const mapLog = (s: Session, li: number, fn: (l: ExerciseLog) => ExerciseLog): Session => withLogs(s, s.exercises.map((l, i) => (i === li ? fn(l) : l)));

/** Dời bài xuống cuối buổi ("Máy đang bận: làm bài này sau"). Đã ở cuối (kể cả sau các dòng ẩn) thì giữ nguyên. */
export function moveToEnd(session: Session, li: number): Session {
  const log = session.exercises[li];
  if (!log || li === session.exercises.length - 1) return session;
  return withLogs(session, [...session.exercises.slice(0, li), ...session.exercises.slice(li + 1), log]);
}

/** Bài này còn dời xuống cuối được không: phải còn bài hiện đứng sau nó. */
export function canMoveToEnd(session: Session, li: number): boolean {
  return visibleIndexes(session).some((i) => i > li);
}

/** Chỉ đổi bài thay thế được khi chưa tích hiệp nào và chưa bỏ bài. */
export function canSwap(log: ExerciseLog): boolean {
  return !log.skipped && log.sets.every((s) => !s.done);
}

/** Các bài thay thế của bài đang tập mà buổi này chưa có (không tính bài theo lịch hay bài đã đổi của dòng khác). */
export function alternativesOf(plan: Plan, session: Session, li: number): Exercise[] {
  const log = session.exercises[li];
  const cur = log && plan.exercises.find((e) => e.id === log.exercise);
  if (!cur) return [];
  const taken = new Set(session.exercises.filter((_, i) => i !== li).map((l) => l.exercise));
  return cur.alternatives.flatMap((id) => {
    const ex = plan.exercises.find((e) => e.id === id);
    return ex && id !== log.exercise && !taken.has(id) ? [ex] : [];
  });
}

/**
 * Vì sao không đổi được bài thay thế, để mục "Đổi bài thay thế" mờ đi kèm lý do; đổi được thì null. Thứ tự: đã bỏ bài, đã tích
 * hiệp, không có đề bài (`hasTarget` false: không tính lại được đề bài, hiếm), lịch không ghi bài thay thế nào, mọi bài thay
 * thế đều đã có trong buổi ("Cầu mông đã có trong buổi").
 */
export function swapBlock(plan: Plan, session: Session, li: number, hasTarget = true): string | null {
  const log = session.exercises[li];
  if (!log) return 'Không đổi được lúc này';
  if (log.skipped) return 'Đã bỏ bài này';
  const done = log.sets.filter((s) => s.done).length;
  if (done > 0) return `Đã tích ${done} hiệp`;
  if (!hasTarget) return 'Không đổi được lúc này';
  if (alternativesOf(plan, session, li).length > 0) return null;
  const cur = plan.exercises.find((e) => e.id === log.exercise);
  const known = (cur?.alternatives ?? []).flatMap((id) => {
    const ex = id === log.exercise ? undefined : plan.exercises.find((e) => e.id === id);
    return ex ? [ex] : [];
  });
  if (known.length === 0) return 'Lịch không có bài thay thế';
  return `${known.map((e) => e.name).join(', ')} đã có trong buổi`;
}

/**
 * Thay dòng nhật ký bằng bài thay thế: `exercise` mới, hiệp dựng lại từ đề bài đã đổi, bỏ effort. Giữ những gì thuộc về dòng
 * chứ không thuộc về bài: `planned`, `row` và các trường dành sẵn `extra`, `group`, `note`.
 */
export function swapLog(session: Session, li: number, target: Target): Session {
  return mapLog(session, li, (l) => {
    const next: ExerciseLog = { ...prefillLog(target), planned: l.planned };
    if (l.row !== undefined) next.row = l.row;
    else delete next.row;
    if (l.extra !== undefined) next.extra = l.extra;
    if (l.group !== undefined) next.group = l.group;
    if (l.note !== undefined) next.note = l.note;
    return next;
  });
}

/** Tích hoặc bỏ tích một hiệp. */
export function toggleSet(session: Session, li: number, j: number): Session {
  return mapLog(session, li, (l) => {
    // Bỏ tích hiệp cuối thì câu "Còn sức mấy lần?" biến mất, nên câu trả lời cũ cũng bỏ.
    const sets = l.sets.map((s, k) => (k === j ? { ...s, done: !s.done } : s));
    const next: ExerciseLog = { ...l, sets };
    if (!sets[sets.length - 1]?.done) delete next.effort;
    return next;
  });
}

/**
 * Sửa số của một hiệp. Hiệp đó thành "đã ghi" (`entered`: hết là số gợi ý). Mức tạ đổi thì các hiệp sau CHƯA tích đang cùng
 * mức cũ đổi theo (người tập hiếm khi đổi tạ giữa chừng; đỡ phải chạm lại từng hiệp), nhưng các hiệp đó vẫn là gợi ý. Số lần
 * chỉ đổi đúng hiệp đó.
 */
export function setValue(session: Session, li: number, j: number, field: 'load' | 'reps', value: number): Session {
  return mapLog(session, li, (l) => {
    const old = l.sets[j]?.[field];
    const sets = l.sets.map((s, k): SetLog => {
      if (k === j) return { ...s, [field]: value, entered: true };
      if (field === 'load' && k > j && !s.done && s.load === old) return { ...s, load: value };
      return s;
    });
    return { ...l, sets };
  });
}

/** Nút −/+ của hiệp hiện tại: cộng `delta` vào số lần (hay số giây) của hiệp j, không xuống dưới 0, và hiệp thành "đã ghi". */
export function nudgeReps(session: Session, li: number, j: number, delta: number): Session {
  const set = session.exercises[li]?.sets[j];
  return set ? setValue(session, li, j, 'reps', nudge(set.reps, delta)) : session;
}

/** Số của hiệp còn là gợi ý (điền sẵn, chưa tích, chưa sửa): màn hiện màu xám. */
export function isSuggested(set: SetLog): boolean {
  return !set.done && set.entered !== true;
}

/** Trả lời "Còn sức mấy lần?"; cùng giá trị lần nữa (hoặc undefined) thì xóa câu trả lời. */
export function setEffort(session: Session, li: number, effort: Effort | undefined): Session {
  return mapLog(session, li, (l) => {
    const next: ExerciseLog = { ...l };
    if (effort === undefined || l.effort === effort) delete next.effort;
    else next.effort = effort;
    return next;
  });
}

/** Bỏ cả bài, kèm lý do; hiệp giữ nguyên để làm lại được. */
export function skipLog(session: Session, li: number, reason: 'đau' | 'khác'): Session {
  return mapLog(session, li, (l) => ({ ...l, skipped: reason }));
}

export function unskipLog(session: Session, li: number): Session {
  return mapLog(session, li, (l) => {
    const next = { ...l };
    delete next.skipped;
    return next;
  });
}

export interface SessionStats {
  /** Số bài đã tập: không bỏ, có ít nhất một hiệp tích. Cùng cách đếm với Nhật ký buổi (progress.ts), để số lúc lưu khớp số ở tab Lịch. */
  exercises: number;
  skipped: number;
  setsDone: number;
  setsTotal: number;
  minutes: number;
}

/** Số liệu cho dòng tóm tắt lúc xong buổi. Phút tính từ lúc bắt đầu, tối thiểu 1. */
export function sessionStats(session: Session, now: number): SessionStats {
  const logs = session.exercises.filter((l) => !isEngineDropped(l));
  const kept = logs.filter((l) => !l.skipped);
  const minutes = Math.max(1, Math.round((now - session.startedAt) / 60_000));
  return {
    exercises: kept.filter((l) => l.sets.some((x) => x.done)).length,
    skipped: logs.length - kept.length,
    setsDone: kept.reduce((n, l) => n + l.sets.filter((s) => s.done).length, 0),
    setsTotal: kept.reduce((n, l) => n + l.sets.length, 0),
    minutes: Number.isFinite(minutes) ? minutes : 1,
  };
}

/** "5 bài · 14/15 hiệp · 42 phút" (thêm "· bỏ 1 bài" khi có bài bị bỏ). */
export function statsLine(st: SessionStats): string {
  const base = `${st.exercises} bài · ${st.setsDone}/${st.setsTotal} hiệp · ${st.minutes} phút`;
  return st.skipped > 0 ? `${base} · bỏ ${st.skipped} bài` : base;
}

/** Số hiệp đã tích của cả buổi. */
export function doneSetCount(session: Session): number {
  return session.exercises.reduce((n, l) => n + l.sets.filter((s) => s.done).length, 0);
}

// ───────────────────────── Số và chữ ─────────────────────────

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** "12", "37,5": dấu phẩy thập phân như cả app. */
export function formatNum(n: number): string {
  return String(round2(n)).replace('.', ',');
}

/** Số gõ tay, nhận dấu phẩy hoặc chấm thập phân, 0 đến 9999. Không phải số thì null. */
export function parseNum(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && n <= 9999 ? n : null;
}

/** Bước ± của ô: mức tạ theo `step` của máy (chưa ghi thì 1 nấc, 2,5 kg), lần ±1, giây ±5. */
export function stepOf(ex: Pick<Exercise, 'step' | 'unit'>, field: 'load' | 'reps' | 'sec'): number {
  if (field === 'sec') return 5;
  if (field === 'reps') return 1;
  if (ex.step > 0) return ex.step;
  return ex.unit === 'nấc' ? 1 : 2.5;
}

/** Cộng một bước, không xuống dưới 0 và không quá 9999. */
export function nudge(value: number, delta: number): number {
  return Math.min(9999, Math.max(0, round2(value + delta)));
}

/** Chữ trong ô Mức: "35 kg", "nấc 7"; chưa có mức thì "—". */
export function loadBox(load: number | null, unit: LoadUnit): string {
  if (load === null) return '—';
  return unit === 'nấc' ? `nấc ${formatNum(load)}` : `${formatNum(load)} kg`;
}

/**
 * Cột "Lần trước", viết gọn mức × lần: "65 × 12", "7 × 10" (nấc); "40 giây", "12" (bài thân người), "—" khi chưa có. Không ghi
 * đơn vị vì ô Mức ngay bên cạnh đã ghi; khoảng trắng hẹp không ngắt (U+202F) để "37,5 × 12" vừa cột ở màn 375 px.
 */
export function formatPrev(prev: SetLog | undefined, unit: LoadUnit, isSec: boolean): string {
  if (!prev) return '—';
  const reps = isSec ? `${formatNum(prev.reps)} giây` : formatNum(prev.reps);
  if (isSec || unit === 'thân' || prev.load === null) return reps;
  return `${formatNum(prev.load)}\u202f×\u202f${reps}`;
}

/** Đồng hồ nghỉ: 72 giây thành "1:12". */
export function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Dòng "ghế 4 · đệm đùi 3" của số chỉnh máy đã ghi, theo thứ tự chỗ chỉnh; chưa có số nào thì null. */
export function setupLine(ex: Pick<Exercise, 'id' | 'setup'>, setups: readonly MachineSetup[]): string | null {
  const values = setups.find((s) => s.exercise === ex.id)?.values;
  if (!values) return null;
  const parts = ex.setup.filter((name) => values[name]).map((name) => `${name} ${values[name]}`);
  return parts.length ? parts.join(' · ') : null;
}
