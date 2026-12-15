/**
 * Tracker Sức khỏe, chặng 1 mục 6: đổi sang bất kỳ bài nào trong kho hình của app, kể cả bài lịch không có.
 * Thuần: không đụng React, Dexie hay DOM.
 *
 * Bài kho mà lịch không có thì không có chỗ nào lưu riêng: nhật ký ghi `exercise` là id của kho (`planned`, `row` vẫn là dòng
 * lịch), đơn vị và bước tăng nằm ở số chỉnh máy của bài (trường dành sẵn `unit`, `step` của exercisePrefs). Lúc đọc,
 * `planWithLibrary` dựng lại bài đó từ kho và thêm vào một bản lịch chỉ ở bộ nhớ, để luật và màn hình tìm thấy bài như bài của
 * lịch. Lịch đã lưu không bao giờ đổi (D-120); xuất file, nhập file và so lịch dùng lịch gốc.
 */
import { CATALOG, catalogEntry } from './catalog';
import { MUSCLES, type Equipment, type Exercise, type LoadUnit, type MachineSetup, type Muscle, type Plan, type Session } from './types';

/** Đơn vị mặc định theo dụng cụ, khi người tập chưa chọn (bảng hỏi mức hiệp 1 có kg | nấc). */
const DEFAULT_UNIT: Record<Equipment, LoadUnit> = { máy: 'kg', cáp: 'kg', 'tạ đơn': 'kg', 'tạ đòn': 'kg', 'thân người': 'thân' };
/** Bước tăng mặc định khi tính bằng kg, theo dụng cụ (như ví dụ của lời nhờ viết lịch: máy 5, tạ đơn 2; cáp 2,5 như trang phác). */
const KG_STEP: Record<Equipment, number> = { máy: 5, cáp: 2.5, 'tạ đơn': 2, 'tạ đòn': 2.5, 'thân người': 2.5 };
/** Máy đánh số nấc: mỗi lần chạm một nấc. */
const NOTCH_STEP = 1;

/** Tên nhóm cơ để làm tiêu đề ("Ngực", "Tay trước"); trong câu thì dùng chữ thường ("Cùng nhóm: vai"). */
export function muscleTitle(m: Muscle): string {
  return m.charAt(0).toLocaleUpperCase('vi') + m.slice(1);
}

/** Bước tăng mặc định của một bài kho theo đơn vị đã chọn. */
export function libraryStep(equipment: Equipment, unit: LoadUnit): number {
  if (unit === 'thân') return 0;
  return unit === 'nấc' ? NOTCH_STEP : KG_STEP[equipment];
}

/**
 * Bài kho `id` thành một bài dùng được như bài của lịch: tên, dụng cụ, vùng, ý hướng dẫn của kho; hình `{ kind: 'catalog', id }`;
 * không có chỗ chỉnh máy, không có bài thay thế. Đơn vị và bước theo lựa chọn của người tập (`pref.unit`, `pref.step`), chưa
 * chọn thì theo dụng cụ (thân người: `thân`, bước 0). Id không có trong kho thì null.
 */
export function libraryExercise(id: string, pref?: Pick<MachineSetup, 'unit' | 'step'>): Exercise | null {
  const c = catalogEntry(id);
  if (!c) return null;
  const unit = pref?.unit ?? DEFAULT_UNIT[c.equipment];
  const own = pref?.step;
  const step = unit === 'thân' ? 0 : own !== undefined && Number.isFinite(own) && own > 0 ? own : libraryStep(c.equipment, unit);
  return {
    id: c.id,
    name: c.name,
    equipment: c.equipment,
    unit,
    step,
    setup: [],
    regions: [...c.regions],
    cues: [...c.cues],
    alternatives: [],
    image: { kind: 'catalog', id: c.id },
  };
}

/**
 * Bảng mức của hiệp đầu có hỏi kg hay nấc không (bài kho chưa tập bao giờ): bài không có trong lịch đã lưu (`stored`), có mức
 * (không phải thân người), chưa chọn đơn vị (`pref.unit`), và chưa có hiệp đã tích nào của bài này, ở các buổi trước (`history`,
 * mọi lịch) lẫn ở buổi đang tập (`session`). Đã có hiệp đã tích thì các số đó đã mang đơn vị mặc định: hỏi lại mà chọn khác là đổi
 * nhãn cả lịch sử (20 kg thành nấc 20).
 */
export function asksUnit(stored: Plan, exercise: Pick<Exercise, 'id' | 'unit'>, pref: Pick<MachineSetup, 'unit'> | undefined, history: readonly Session[], session: Session): boolean {
  if (exercise.unit === 'thân' || pref?.unit !== undefined || stored.exercises.some((e) => e.id === exercise.id)) return false;
  const ticked = (s: Session) => s.exercises.some((l) => l.exercise === exercise.id && l.sets.some((x) => x.done));
  return !history.some((s) => s.id !== session.id && ticked(s)) && !ticked(session);
}

/** Thêm bài `ex` vào một bản lịch ở bộ nhớ; lịch đã có bài cùng id thì trả lại đúng lịch đó. Không sửa `plan`. */
export function withExercise(plan: Plan, ex: Exercise): Plan {
  return plan.exercises.some((e) => e.id === ex.id) ? plan : { ...plan, exercises: [...plan.exercises, ex] };
}

/**
 * Bản lịch ở bộ nhớ có thêm các bài kho mà nhật ký `sessions` (buổi của chính lịch này, kể cả buổi đang tập) đã dùng mà lịch
 * không có, theo thứ tự gặp; `also`: thêm cả các bài kho này (bài vừa chọn ở bảng Đổi bài, chưa vào nhật ký). Đơn vị, bước lấy
 * từ số chỉnh máy `setups`. Id không thuộc lịch cũng không thuộc kho thì bỏ qua (luật coi là bài lạ). Không có gì để thêm thì
 * trả lại đúng `plan` (giữ nguyên đối tượng cho useMemo). Không bao giờ sửa `plan`.
 */
export function planWithLibrary(plan: Plan, sessions: readonly Session[], setups: readonly MachineSetup[], also: readonly string[] = []): Plan {
  const have = new Set(plan.exercises.map((e) => e.id));
  const added: Exercise[] = [];
  const consider = (id: string) => {
    if (have.has(id)) return;
    have.add(id);
    const ex = libraryExercise(id, setups.find((s) => s.exercise === id));
    if (ex) added.push(ex);
  };
  for (const s of sessions) for (const l of s.exercises) consider(l.exercise);
  for (const id of also) consider(id);
  return added.length > 0 ? { ...plan, exercises: [...plan.exercises, ...added] } : plan;
}

/**
 * Mọi lịch đã lưu, mỗi lịch là bản `planWithLibrary` với các buổi của chính nó trong `sessions` (buổi của mọi lịch, kể cả buổi
 * đang tập). Lịch không có bài kho nào giữ nguyên đối tượng. Dùng cho `useHealth().liveScope`.
 */
export function livePlans<T extends { id: string; plan: Plan }>(plans: readonly T[], sessions: readonly Session[], setups: readonly MachineSetup[]): T[] {
  return plans.map((p) => {
    const live = planWithLibrary(p.plan, sessions.filter((s) => s.planId === p.id), setups);
    return live === p.plan ? p : { ...p, plan: live };
  });
}

/** Id bài kho mà một bài trỏ tới: hình kho, hay (bài không có hình) chính id của bài nếu kho có. Không có thì null. */
export function catalogIdOf(ex: Pick<Exercise, 'id' | 'image'>): string | null {
  if (ex.image?.kind === 'catalog') return catalogEntry(ex.image.id) ? ex.image.id : null;
  if (!ex.image) return catalogEntry(ex.id) ? ex.id : null;
  return null;
}

/** Nhóm cơ chính của một bài, theo bài kho nó trỏ tới; bài Claude tự vẽ (không có trong kho) thì null. */
export function muscleOf(ex: Pick<Exercise, 'id' | 'image'>): Muscle | null {
  const id = catalogIdOf(ex);
  return id ? (catalogEntry(id)?.group ?? null) : null;
}

/** `đã có trong buổi`: bài đang có ở một dòng của buổi (kể cả dòng đang xem): thẻ mờ, chạm không đổi. */
export type SwapState = 'ok' | 'đã có trong buổi';

export interface SwapChoice {
  /** Bài của lịch (sống) nếu lịch có, không thì bài kho dựng bằng `libraryExercise`. Đưa cho `withExercise` rồi `swapTarget`. */
  exercise: Exercise;
  state: SwapState;
  /** Đã có ít nhất một hiệp xong ở một buổi trong `history` ("Máy · đã dùng"). Chỉ có nghĩa khi đưa `history`. */
  used: boolean;
}

export interface SwapSection {
  /** `lịch`: bài thay thế của lịch (cùng bài theo lịch khi dòng này đang tập bài khác); `cùng nhóm`, `nhóm`: bài kho. */
  kind: 'lịch' | 'cùng nhóm' | 'nhóm';
  /** Nhóm cơ của mục `cùng nhóm` và `nhóm`. */
  muscle?: Muscle;
  /** "Trong lịch", "Cùng nhóm: vai", "Ngực". */
  title: string;
  choices: SwapChoice[];
}

/**
 * Bảng Đổi bài của dòng `li` (trang phác mục 6): một lần cuộn, ba phần.
 * 1. "Trong lịch": bài theo lịch của dòng (khi dòng đang tập bài khác) rồi các bài thay thế lịch ghi cho bài theo lịch và cho
 *    bài đang tập. Lịch không ghi bài thay thế nào thì không có phần này.
 * 2. "Cùng nhóm: vai": bài kho cùng nhóm cơ với bài theo lịch (bài theo lịch không có trong kho thì theo bài đang tập).
 * 3. Các nhóm khác theo thứ tự `MUSCLES`, tiêu đề là tên nhóm.
 * Bài kho mà lịch có (cùng id, hay bài lịch dùng hình kho đó) hiện bằng bài của lịch, để đơn vị và bước là của lịch. Mỗi bài
 * hiện một lần: bài đã ở phần 1 không lặp ở phần 2, 3. Trong mỗi phần, bài đổi được đứng trước, bài đã có trong buổi xếp cuối
 * (thẻ mờ); còn lại theo thứ tự của kho. Bài lịch tự vẽ không có trong kho chỉ hiện ở phần 1. Dòng lạ thì không có phần nào.
 */
export function swapChoices(
  livePlan: Plan,
  session: Session,
  li: number,
  opts: { setups?: readonly MachineSetup[]; history?: readonly Session[] } = {},
): SwapSection[] {
  const log = session.exercises[li];
  if (!log) return [];
  const byId = new Map<string, Exercise>();
  for (const e of livePlan.exercises) if (!byId.has(e.id)) byId.set(e.id, e);
  const taken = new Set(session.exercises.map((l) => l.exercise));
  const used = new Set<string>();
  for (const s of opts.history ?? []) {
    if (s.status !== 'xong') continue;
    for (const l of s.exercises) if (l.sets.some((x) => x.done)) used.add(l.exercise);
  }
  const choice = (exercise: Exercise): SwapChoice => ({ exercise, state: taken.has(exercise.id) ? 'đã có trong buổi' : 'ok', used: used.has(exercise.id) });
  // Bài đổi được trước, bài đã có trong buổi sau; sort của JS giữ thứ tự các phần tử bằng nhau.
  const ordered = (list: SwapChoice[]) => list.sort((a, b) => Number(a.state !== 'ok') - Number(b.state !== 'ok'));

  const planned = byId.get(log.planned);
  const current = byId.get(log.exercise);
  const inPlan: Exercise[] = [];
  const shown = new Set<string>();
  const add = (e: Exercise | undefined) => {
    if (!e || shown.has(e.id)) return;
    shown.add(e.id);
    inPlan.push(e);
  };
  if (log.exercise !== log.planned) add(planned);
  for (const id of [...(planned?.alternatives ?? []), ...(current?.alternatives ?? [])]) if (id !== log.exercise) add(byId.get(id));

  const sections: SwapSection[] = [];
  if (inPlan.length > 0) sections.push({ kind: 'lịch', title: 'Trong lịch', choices: ordered(inPlan.map(choice)) });

  // Bài của lịch theo bài kho: cùng id trước (luật tìm bài theo id, nên bài kho cùng id phải là bài của lịch, kể cả khi lịch tự
  // vẽ hình), rồi bài lịch dùng hình kho đó.
  const planByCatalog = new Map<string, Exercise>();
  for (const e of livePlan.exercises) {
    const pointsElsewhere = e.image?.kind === 'catalog' && e.image.id !== e.id;
    if (catalogEntry(e.id) && !pointsElsewhere && !planByCatalog.has(e.id)) planByCatalog.set(e.id, e);
  }
  for (const e of livePlan.exercises) {
    const c = catalogIdOf(e);
    if (c && !planByCatalog.has(c)) planByCatalog.set(c, e);
  }
  const groups = new Map<Muscle, SwapChoice[]>();
  for (const c of CATALOG) {
    const ex = planByCatalog.get(c.id) ?? libraryExercise(c.id, opts.setups?.find((s) => s.exercise === c.id));
    if (!ex || shown.has(ex.id)) continue;
    shown.add(ex.id);
    const list = groups.get(c.group) ?? [];
    list.push(choice(ex));
    groups.set(c.group, list);
  }
  const own = (planned && muscleOf(planned)) ?? (current && muscleOf(current)) ?? null;
  const same = own ? groups.get(own) : undefined;
  if (own && same) sections.push({ kind: 'cùng nhóm', muscle: own, title: `Cùng nhóm: ${own}`, choices: ordered(same) });
  for (const m of MUSCLES) {
    const list = groups.get(m);
    if (m !== own && list) sections.push({ kind: 'nhóm', muscle: m, title: muscleTitle(m), choices: ordered(list) });
  }
  return sections;
}
