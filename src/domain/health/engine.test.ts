import { describe, expect, it } from 'vitest';
import { addDays, diffDays } from '../dates';
import { cycleProgress, dropUntouchedExtras, firstOfRegion, formatLoad, formatTarget, isBigStep, logGoal, nextSession, painAlertOf, painStreak, ruleSets, swapTarget, warmupHint, warmupHints, workLoad } from './engine';
import { fullPlan, minimalPlan, pretty } from './fixtures/plans';
import { parsePlan } from './plan';
import { alternativesOf, moveToEnd, swapLog, targetsForLogs } from './sessionView';
import { prefillLog } from './storeCore';
import {
  REGIONS,
  RULES,
  WORKOUT_FORMAT,
  WORKOUT_VERSION,
  type Effort,
  type Exercise,
  type ExerciseLog,
  type LoadUnit,
  type NextSession,
  type Plan,
  type PlanDay,
  type PlanItem,
  type ReasonKind,
  type Readiness,
  type Region,
  type Session,
  type SetLog,
  type Target,
} from './types';

// ——— Dựng dữ liệu mẫu ———

const BASE = '2026-12-01';

const ex = (id: string, name: string, p: Partial<Exercise> = {}): Exercise => ({
  id,
  name,
  equipment: 'máy',
  unit: 'kg',
  step: 5,
  setup: [],
  regions: [],
  cues: [],
  alternatives: [],
  ...p,
});

const EXERCISES: Exercise[] = [
  ex('dap-dui', 'Đạp đùi máy', { regions: ['hông', 'gối'], alternatives: ['cuon-dui', 'bung-may'] }),
  ex('cuon-dui', 'Cuốn đùi sau máy', { regions: ['gối'] }),
  ex('bung-may', 'Gập bụng máy'),
  ex('ep-nguc', 'Ép ngực máy', { regions: ['vai', 'khuỷu'] }),
  ex('keo-xo', 'Kéo xô máy', { unit: 'nấc', step: 1, regions: ['vai', 'lưng trên'] }),
  ex('hit-dat', 'Hít đất', { equipment: 'thân người', unit: 'thân', step: 0, regions: ['vai', 'cổ tay'], next: 'hit-dat-chan-cao' }),
  ex('hit-dat-chan-cao', 'Hít đất chân cao', { equipment: 'thân người', unit: 'thân', step: 0, regions: ['vai', 'cổ tay'] }),
  ex('plank', 'Plank', { equipment: 'thân người', unit: 'thân', step: 0, regions: ['lưng dưới'] }),
  ex('xach-ta', 'Xách tạ đi bộ', { equipment: 'tạ đơn', step: 2.5, regions: ['cổ tay'] }),
  ex('can-tay', 'Cân tay nhẹ', { equipment: 'tạ đơn', step: 0.1 }),
];

const item = (exercise: string, p: Partial<PlanItem> = {}): PlanItem => ({ exercise, sets: 3, reps: [10, 12], load: 60, restSec: 90, ...p });
const day = (id: string, items: PlanItem[]): PlanDay => ({ id, name: `Buổi ${id}`, items });

function plan(days: PlanDay[] = [day('A', [item('dap-dui')])], p: Partial<Plan> = {}): Plan {
  return {
    format: WORKOUT_FORMAT,
    version: WORKOUT_VERSION,
    title: 'Lịch thử',
    weeks: 4,
    startDate: BASE,
    schedule: { daysPerWeek: 3, weekdays: [1, 3, 5] },
    exercises: EXERCISES,
    days,
    deloadWeeks: [],
    ...p,
  };
}

/** n hiệp xong, mỗi hiệp `reps` lần ở mức `load`. */
const rep = (n: number, reps: number, load: number | null): Array<[number, number | null]> => Array.from({ length: n }, () => [reps, load]);

function log(exercise: string, sets: Array<[number, number | null]>, p: Partial<ExerciseLog> = {}): ExerciseLog {
  return { exercise, planned: exercise, sets: sets.map(([reps, load]) => ({ reps, load, done: true })), effort: 1, ...p };
}

/** Đủ 3 × 12 ở mức `load`, còn sức. */
const hit = (exercise: string, load: number | null, p: Partial<ExerciseLog> = {}) => log(exercise, rep(3, 12, load), p);

function session(index: number, exercises: ExerciseLog[], p: Partial<Session> = {}): Session {
  return {
    id: `s${index}`,
    planId: 'p1',
    index,
    date: addDays(BASE, index * 2),
    readiness: { kind: 'khỏe' },
    exercises,
    status: 'xong',
    startedAt: index * 1000,
    ...p,
  };
}

const KHOE: Readiness = { kind: 'khỏe' };
const MET: Readiness = { kind: 'mệt' };
const dau = (...regions: Region[]): Readiness => ({ kind: 'đau', regions });

// ——— Bảng tình huống ———

interface ExpectTarget {
  exercise: string;
  planned?: string;
  sets: number;
  load: number | null;
  kinds: ReasonKind[];
  texts?: string[];
  previous?: number;
}

interface Scenario {
  name: string;
  plan?: Plan;
  history?: Session[];
  readiness?: Readiness;
  today?: string;
  expect: {
    finished?: boolean;
    index?: number;
    total?: number;
    week?: number;
    deload?: boolean;
    dayId?: string;
    targets: ExpectTarget[];
    dropped?: Array<{ planned: string; text: string }>;
  };
}

const AB = plan([day('A', [item('dap-dui')]), day('B', [item('ep-nguc', { load: 30 })])]);
const PAIN_DAY = plan([day('A', [item('dap-dui'), item('ep-nguc', { load: 30 })])]);
/** Tuần 2 là tuần nhẹ; ba buổi tuần 1 đã xong nên buổi sắp tới (k = 3) thuộc tuần nhẹ. */
const DELOAD = (items: PlanItem[] = [item('dap-dui')]) => plan([day('A', items)], { deloadWeeks: [2] });
const WEEK1 = (last: ExerciseLog[] = [], p: Partial<Session> = {}) => [session(0, []), session(1, []), session(2, last, p)];
const miss = (load: number, p: Partial<ExerciseLog> = {}) => log('dap-dui', [[11, load], [9, load], [8, load]], p);

const DELOAD_SETS: Scenario[] = [1, 2, 3, 4, 5].map((n, i) => {
  const sets = [1, 1, 2, 2, 3][i];
  return {
    name: `tuần nhẹ: ${n} hiệp → ${sets}`,
    plan: DELOAD([item('dap-dui', { sets: n })]),
    history: WEEK1(),
    expect: {
      week: 2,
      deload: true,
      targets: [
        {
          exercise: 'dap-dui',
          sets,
          load: 60,
          kinds: ['tuần nhẹ'],
          texts: [sets < n ? `Bớt ${n - sets} hiệp: tuần nhẹ` : `Giữ ${n} hiệp: tuần nhẹ`],
        },
      ],
    },
  };
});

const SCENARIOS: Scenario[] = [
  {
    name: 'buổi đầu: lấy đúng mức của lịch',
    expect: { index: 0, total: 12, week: 1, deload: false, dayId: 'A', targets: [{ exercise: 'dap-dui', sets: 3, load: 60, kinds: [], previous: 0 }] },
  },
  {
    name: 'đủ 3 × 12 → tăng 5 kg',
    history: [session(0, [hit('dap-dui', 60)])],
    expect: { index: 1, targets: [{ exercise: 'dap-dui', sets: 3, load: 65, kinds: ['tăng'], texts: ['Tăng 5 kg: buổi trước đủ 3 × 12'], previous: 3 }] },
  },
  {
    name: 'tiến dần qua ba buổi',
    history: [session(0, [hit('dap-dui', 60)]), session(1, [hit('dap-dui', 65)]), session(2, [hit('dap-dui', 70)])],
    expect: { index: 3, week: 2, targets: [{ exercise: 'dap-dui', sets: 3, load: 75, kinds: ['tăng'] }] },
  },
  {
    name: 'chưa chạm đỉnh ở mọi hiệp → giữ',
    history: [session(0, [log('dap-dui', [[12, 60], [12, 60], [10, 60]])])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 60, kinds: [] }] },
  },
  {
    name: 'chạm đỉnh nhưng hết sức (effort 0) → không tăng',
    history: [session(0, [hit('dap-dui', 60, { effort: 0 })])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 60, kinds: [] }] },
  },
  {
    name: 'không trả lời còn sức (effort trống) vẫn được tăng',
    history: [session(0, [hit('dap-dui', 60, { effort: undefined })])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 65, kinds: ['tăng'] }] },
  },
  {
    name: 'chạm đỉnh nhưng thiếu hiệp → không tăng',
    history: [session(0, [log('dap-dui', rep(2, 12, 60))])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 60, kinds: [] }] },
  },
  {
    name: 'hiệp chưa xong không tính',
    history: [session(0, [{ ...hit('dap-dui', 60), sets: [...hit('dap-dui', 60).sets, { reps: 4, load: 60, done: false }] }])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 65, kinds: ['tăng'], previous: 3 }] },
  },
  {
    name: 'mệt chặn tăng, bớt một hiệp',
    history: [session(0, [hit('dap-dui', 60)])],
    readiness: MET,
    expect: { targets: [{ exercise: 'dap-dui', sets: 2, load: 60, kinds: ['mệt'], texts: ['Bớt 1 hiệp: hôm nay hơi mệt'] }] },
  },
  {
    name: 'buổi sau ngày mệt: lần trước là buổi mệt nên chưa tăng',
    history: [session(0, [hit('dap-dui', 60)]), session(1, [log('dap-dui', rep(2, 12, 60))], { readiness: MET })],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 60, kinds: [] }] },
  },
  {
    name: 'buổi thường đủ đỉnh sau ngày mệt → tăng',
    history: [
      session(0, [hit('dap-dui', 60)]),
      session(1, [log('dap-dui', rep(2, 12, 60))], { readiness: MET }),
      session(2, [hit('dap-dui', 60)]),
    ],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 65, kinds: ['tăng'] }] },
  },
  {
    name: 'lần trước là ngày đau (dù vùng khác) → không tăng',
    history: [session(0, [hit('dap-dui', 60)], { readiness: dau('cổ') })],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 60, kinds: [] }] },
  },
  {
    name: 'lần trước ở tuần nhẹ → không tăng',
    plan: plan([day('A', [item('dap-dui')])], { deloadWeeks: [1] }),
    history: WEEK1([hit('dap-dui', 60)]),
    expect: { week: 2, deload: false, targets: [{ exercise: 'dap-dui', sets: 3, load: 60, kinds: [] }] },
  },
  {
    name: 'hai buổi liền hụt đáy cùng mức → giảm',
    history: [session(0, [miss(60)]), session(1, [miss(60)])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 55, kinds: ['giảm'], texts: ['Giảm 5 kg: hai buổi liền chưa đủ 10 lần'] }] },
  },
  {
    name: 'một buổi hụt → giữ',
    history: [session(0, [hit('dap-dui', 60)]), session(1, [miss(60)])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 60, kinds: [] }] },
  },
  {
    name: 'hụt ở hai mức khác nhau → giữ',
    history: [session(0, [miss(65)]), session(1, [miss(60)])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 60, kinds: [] }] },
  },
  {
    name: 'giảm không xuống dưới một bước (10 → 5)',
    history: [session(0, [miss(10)]), session(1, [miss(10)])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 5, kinds: ['giảm'] }] },
  },
  {
    name: 'giảm khi mức đã bằng một bước → giữ, không lý do',
    history: [session(0, [miss(5)]), session(1, [miss(5)])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 5, kinds: [] }] },
  },
  {
    name: 'giảm từ mức lẻ dừng ở một bước, lý do nói đúng số giảm',
    history: [session(0, [miss(7.5)]), session(1, [miss(7.5)])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 5, kinds: ['giảm'], texts: ['Giảm 2,5 kg: hai buổi liền chưa đủ 10 lần'] }] },
  },
  {
    name: 'giảm vẫn áp dụng khi mệt',
    history: [session(0, [miss(60)]), session(1, [miss(60)])],
    readiness: MET,
    expect: { targets: [{ exercise: 'dap-dui', sets: 2, load: 55, kinds: ['giảm', 'mệt'] }] },
  },
  {
    name: 'giảm vẫn áp dụng ở tuần nhẹ',
    plan: DELOAD(),
    history: [session(0, []), session(1, [miss(60)]), session(2, [miss(60)])],
    expect: { deload: true, targets: [{ exercise: 'dap-dui', sets: 2, load: 55, kinds: ['giảm', 'tuần nhẹ'] }] },
  },
  {
    name: 'sửa tay được mang sang (62,5 thay vì 60)',
    history: [session(0, [log('dap-dui', [[12, 62.5], [11, 62.5], [10, 62.5]])])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 62.5, kinds: [] }] },
  },
  {
    name: 'sửa tay rồi đủ đỉnh: tăng từ số đã tập thật',
    history: [session(0, [hit('dap-dui', 62.5)])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 67.5, kinds: ['tăng'] }] },
  },
  {
    name: 'hiệp cuối hạ tạ: đi tiếp từ mức làm việc (60), không từ hiệp cuối',
    history: [session(0, [log('dap-dui', [[12, 60], [12, 60], [10, 55]])])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 60, kinds: [] }] },
  },
  {
    name: 'mức khởi đầu trống: để người dùng điền',
    plan: plan([day('A', [item('dap-dui', { load: null })])]),
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: null, kinds: [] }] },
  },
  {
    name: 'mức trống, ghi không có tạ mà đủ đỉnh → vẫn trống, không tăng',
    plan: plan([day('A', [item('dap-dui', { load: null })])]),
    history: [session(0, [hit('dap-dui', null)])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: null, kinds: [] }] },
  },
  {
    // v0.17.2: 5 kg trên 40 kg là bước lớn (D-122), nên ca này dùng 50 kg để vẫn tăng sau một buổi.
    name: 'mức trống, người dùng điền 50 và đủ đỉnh → 55',
    plan: plan([day('A', [item('dap-dui', { load: null })])]),
    history: [session(0, [hit('dap-dui', 50)])],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 55, kinds: ['tăng'] }] },
  },
  {
    name: 'máy theo nấc: tăng 1 nấc (nấc 9, bước 11%)',
    plan: plan([day('A', [item('keo-xo', { load: 9 })])]),
    history: [session(0, [hit('keo-xo', 9)])],
    expect: { targets: [{ exercise: 'keo-xo', sets: 3, load: 10, kinds: ['tăng'], texts: ['Tăng 1 nấc: buổi trước đủ 3 × 12'] }] },
  },
  {
    name: 'bước lớn (nấc 7, bước 14%): một buổi đủ đỉnh → giữ, nói vì sao',
    plan: plan([day('A', [item('keo-xo', { load: 7 })])]),
    history: [session(0, [hit('keo-xo', 7)])],
    expect: { targets: [{ exercise: 'keo-xo', sets: 3, load: 7, kinds: ['bước lớn'], texts: ['Giữ nấc 7: bước 1 nấc là bước lớn, cần đủ đỉnh hai buổi liền'] }] },
  },
  {
    name: 'bước lớn: hai buổi liền đủ đỉnh → tăng 1 nấc',
    plan: plan([day('A', [item('keo-xo', { load: 7 })])]),
    history: [session(0, [hit('keo-xo', 7)]), session(1, [hit('keo-xo', 7)])],
    expect: { targets: [{ exercise: 'keo-xo', sets: 3, load: 8, kinds: ['tăng'], texts: ['Tăng 1 nấc: hai buổi liền đủ 3 × 12 (bước lớn)'] }] },
  },
  {
    name: 'bước lớn: buổi trước đủ đỉnh ở mức thấp hơn không tính cho mức này',
    plan: plan([day('A', [item('keo-xo', { load: 6 })])]),
    history: [session(0, [hit('keo-xo', 6)]), session(1, [hit('keo-xo', 7)])],
    expect: { targets: [{ exercise: 'keo-xo', sets: 3, load: 7, kinds: ['bước lớn'] }] },
  },
  {
    name: 'bước lớn: đủ đỉnh một buổi nhưng hôm nay mệt → không nói chuyện bước lớn',
    plan: plan([day('A', [item('keo-xo', { load: 7 })])]),
    history: [session(0, [hit('keo-xo', 7)])],
    readiness: MET,
    expect: { targets: [{ exercise: 'keo-xo', sets: 2, load: 7, kinds: ['mệt'] }] },
  },
  {
    name: 'thân người đủ đỉnh: gợi ý biến thể, không tự đổi',
    plan: plan([day('A', [item('hit-dat', { reps: [8, 12], load: null })])]),
    history: [session(0, [hit('hit-dat', null)])],
    expect: { targets: [{ exercise: 'hit-dat', sets: 3, load: null, kinds: ['biến thể'], texts: ['Thử "Hít đất chân cao": buổi trước đủ 3 × 12'] }] },
  },
  {
    name: 'thân người đủ đỉnh nhưng mệt: không gợi ý biến thể',
    plan: plan([day('A', [item('hit-dat', { reps: [8, 12], load: null })])]),
    history: [session(0, [hit('hit-dat', null)])],
    readiness: MET,
    expect: { targets: [{ exercise: 'hit-dat', sets: 2, load: null, kinds: ['mệt'] }] },
  },
  {
    name: 'thân người không có biến thể: không đổi gì',
    plan: plan([day('A', [item('hit-dat-chan-cao', { reps: [8, 12], load: null })])]),
    history: [session(0, [hit('hit-dat-chan-cao', null)])],
    expect: { targets: [{ exercise: 'hit-dat-chan-cao', sets: 3, load: null, kinds: [] }] },
  },
  {
    name: 'bài giữ thân người (plank) đủ giây: không đổi gì',
    plan: plan([day('A', [item('plank', { reps: undefined, sec: 40, load: null })])]),
    history: [session(0, [log('plank', rep(3, 40, null))])],
    expect: { targets: [{ exercise: 'plank', sets: 3, load: null, kinds: [] }] },
  },
  {
    name: 'bài giữ có tạ đủ giây → tăng 2,5 kg',
    plan: plan([day('A', [item('xach-ta', { reps: undefined, sec: 30, load: 25 })])]),
    history: [session(0, [log('xach-ta', rep(3, 30, 25))])],
    expect: { targets: [{ exercise: 'xach-ta', sets: 3, load: 27.5, kinds: ['tăng'], texts: ['Tăng 2,5 kg: buổi trước đủ 3 × 30 giây'] }] },
  },
  {
    name: 'bài giữ có tạ hai buổi chưa đủ giây → giảm',
    plan: plan([day('A', [item('xach-ta', { reps: undefined, sec: 30, load: 10 })])]),
    history: [session(0, [log('xach-ta', [[30, 12.5], [25, 12.5]])]), session(1, [log('xach-ta', [[28, 12.5]])])],
    expect: { targets: [{ exercise: 'xach-ta', sets: 3, load: 10, kinds: ['giảm'], texts: ['Giảm 2,5 kg: hai buổi liền chưa đủ 30 giây'] }] },
  },
  {
    // 0,1 trên 0,2 là bước lớn: hai buổi đủ đỉnh mới tăng.
    name: 'số lẻ không lệch dấu phẩy động (0,2 + 0,1)',
    plan: plan([day('A', [item('can-tay', { load: 0.2 })])]),
    history: [session(0, [hit('can-tay', 0.2)]), session(1, [hit('can-tay', 0.2)])],
    expect: { targets: [{ exercise: 'can-tay', sets: 3, load: 0.3, kinds: ['tăng'], texts: ['Tăng 0,1 kg: hai buổi liền đủ 3 × 12 (bước lớn)'] }] },
  },
  {
    name: 'mệt: mỗi bài bớt một hiệp, bài một hiệp giữ nguyên',
    plan: plan([day('A', [item('dap-dui'), item('ep-nguc', { sets: 1, load: 30 })])]),
    readiness: MET,
    expect: {
      targets: [
        { exercise: 'dap-dui', sets: 2, load: 60, kinds: ['mệt'] },
        { exercise: 'ep-nguc', sets: 1, load: 30, kinds: ['mệt'], texts: ['Giữ 1 hiệp: hôm nay hơi mệt'] },
      ],
    },
  },
  {
    name: 'đau hông: đổi sang bài thay thế đầu tiên hợp',
    plan: PAIN_DAY,
    history: [session(0, [hit('dap-dui', 60)])],
    readiness: dau('hông'),
    expect: {
      targets: [
        { exercise: 'cuon-dui', planned: 'dap-dui', sets: 3, load: null, kinds: ['đau'], texts: ['Đổi từ "Đạp đùi máy": đang đau hông'], previous: 0 },
        { exercise: 'ep-nguc', sets: 3, load: 30, kinds: [] },
      ],
    },
  },
  {
    name: 'đau gối: bài thay thế đầu cũng đau → lấy bài sau',
    plan: PAIN_DAY,
    readiness: dau('gối', 'hông'),
    expect: {
      targets: [
        { exercise: 'bung-may', planned: 'dap-dui', sets: 3, load: null, kinds: ['đau'], texts: ['Đổi từ "Đạp đùi máy": đang đau hông, gối'] },
        { exercise: 'ep-nguc', sets: 3, load: 30, kinds: [] },
      ],
    },
  },
  {
    name: 'đau vai: bài không có thay thế bị bỏ; bài khác vẫn tăng, không bớt hiệp',
    plan: PAIN_DAY,
    history: [session(0, [hit('dap-dui', 60), hit('ep-nguc', 30)])],
    readiness: dau('vai'),
    expect: {
      targets: [{ exercise: 'dap-dui', sets: 3, load: 65, kinds: ['tăng'] }],
      dropped: [{ planned: 'ep-nguc', text: 'Bỏ "Ép ngực máy": đang đau vai, không có bài thay thế hợp' }],
    },
  },
  {
    name: 'đau: tránh trùng bài đã có trong buổi',
    plan: plan([day('A', [item('dap-dui'), item('bung-may', { load: 20 })])], {
      exercises: EXERCISES.map((e) => (e.id === 'dap-dui' ? { ...e, alternatives: ['bung-may', 'cuon-dui'] } : e)),
    }),
    readiness: dau('hông'),
    expect: {
      targets: [
        { exercise: 'cuon-dui', planned: 'dap-dui', sets: 3, load: null, kinds: ['đau'] },
        { exercise: 'bung-may', sets: 3, load: 20, kinds: [] },
      ],
    },
  },
  {
    name: 'đau: hai bài cùng cần thay, không lấy trùng một bài thay thế',
    plan: plan([day('A', [item('dap-dui'), item('dap-dui', { load: 50 })])]),
    readiness: dau('hông'),
    expect: {
      targets: [
        { exercise: 'cuon-dui', planned: 'dap-dui', sets: 3, load: null, kinds: ['đau'] },
        { exercise: 'bung-may', planned: 'dap-dui', sets: 3, load: null, kinds: ['đau'] },
      ],
    },
  },
  {
    name: 'đau: bài thay thế dùng lịch sử của chính nó, không tăng hôm đau',
    plan: plan([day('B', [item('cuon-dui', { load: 25 })]), day('A', [item('dap-dui')])]),
    history: [session(0, [hit('cuon-dui', 30)])],
    readiness: dau('hông'),
    expect: { dayId: 'A', targets: [{ exercise: 'cuon-dui', planned: 'dap-dui', sets: 3, load: 30, kinds: ['đau'], previous: 3 }] },
  },
  {
    name: 'bài từng tập làm bài thay thế ở buổi khác: tính là lịch sử của nó',
    plan: plan([day('A', [item('dap-dui')]), day('B', [item('cuon-dui', { load: 40 })])]),
    history: [session(0, [log('cuon-dui', [[11, 30], [10, 30], [10, 30]], { planned: 'dap-dui' })], { readiness: dau('hông') })],
    expect: { dayId: 'B', targets: [{ exercise: 'cuon-dui', sets: 3, load: 30, kinds: [], previous: 3 }] },
  },
  {
    name: 'đau với danh sách vùng rỗng: như khỏe',
    history: [session(0, [hit('dap-dui', 60)])],
    readiness: dau(),
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 65, kinds: ['tăng'] }] },
  },
  ...DELOAD_SETS,
  {
    name: 'tuần nhẹ chặn tăng',
    plan: DELOAD(),
    history: WEEK1([hit('dap-dui', 60)]),
    expect: { deload: true, targets: [{ exercise: 'dap-dui', sets: 2, load: 60, kinds: ['tuần nhẹ'], texts: ['Bớt 1 hiệp: tuần nhẹ'] }] },
  },
  {
    name: 'tuần nhẹ + mệt: chỉ bớt theo tuần nhẹ',
    plan: DELOAD(),
    history: WEEK1(),
    readiness: MET,
    expect: { deload: true, targets: [{ exercise: 'dap-dui', sets: 2, load: 60, kinds: ['tuần nhẹ'] }] },
  },
  {
    name: 'nghỉ đúng 14 ngày: chưa giảm',
    history: [session(0, [log('dap-dui', [[12, 60], [11, 60], [10, 60]])])],
    today: addDays(BASE, 14),
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 60, kinds: [] }] },
  },
  {
    name: 'nghỉ 15 ngày: giảm tạ, 90% làm tròn tới bước 5 kg gần nhất',
    history: [session(0, [log('dap-dui', [[12, 60], [11, 60], [10, 60]])])],
    today: addDays(BASE, 15),
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 55, kinds: ['nghỉ dài'], texts: ['Giảm còn 55 kg: nghỉ 15 ngày'] }] },
  },
  {
    name: 'nghỉ dài chặn tăng',
    history: [session(0, [hit('dap-dui', 62.5)])],
    today: addDays(BASE, 16),
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 55, kinds: ['nghỉ dài'], texts: ['Giảm còn 55 kg: nghỉ 16 ngày'] }] },
  },
  {
    name: 'nghỉ dài, máy theo nấc: làm tròn tới nấc gần nhất',
    plan: plan([day('A', [item('keo-xo', { load: 7 })])]),
    history: [session(0, [log('keo-xo', [[12, 7], [10, 7]])])],
    today: addDays(BASE, 20),
    expect: { targets: [{ exercise: 'keo-xo', sets: 3, load: 6, kinds: ['nghỉ dài'], texts: ['Giảm còn nấc 6: nghỉ 20 ngày'] }] },
  },
  {
    name: 'nghỉ dài, mức bằng một bước: giữ nguyên',
    plan: plan([day('A', [item('dap-dui', { load: 5 })])]),
    history: [session(0, [])],
    today: addDays(BASE, 15),
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 5, kinds: ['nghỉ dài'], texts: ['Giữ 5 kg, tập nhẹ tay: nghỉ 15 ngày'] }] },
  },
  {
    name: 'nghỉ dài áp cả cho mức của lịch khi bài chưa tập',
    plan: plan([day('A', [item('ep-nguc', { load: 40 })])]),
    history: [session(0, [])],
    today: addDays(BASE, 30),
    expect: { targets: [{ exercise: 'ep-nguc', sets: 3, load: 35, kinds: ['nghỉ dài'] }] },
  },
  {
    name: 'nghỉ dài, một bước giảm quá 15% (30 → 25 kg): giữ mức, tập nhẹ tay',
    plan: plan([day('A', [item('ep-nguc', { load: 30 })])]),
    history: [session(0, [])],
    today: addDays(BASE, 30),
    expect: { targets: [{ exercise: 'ep-nguc', sets: 3, load: 30, kinds: ['nghỉ dài'], texts: ['Giữ 30 kg, tập nhẹ tay: nghỉ 30 ngày'] }] },
  },
  {
    name: 'nghỉ dài + tuần nhẹ: giảm tạ và bớt hiệp',
    plan: DELOAD(),
    history: WEEK1([hit('dap-dui', 60)]),
    today: addDays(BASE, 4 + 20),
    expect: { deload: true, targets: [{ exercise: 'dap-dui', sets: 2, load: 55, kinds: ['nghỉ dài', 'tuần nhẹ'] }] },
  },
  {
    name: 'nghỉ dài + hai buổi hụt: giảm một bước rồi cắt tiếp',
    history: [session(0, [miss(60)]), session(1, [miss(60)])],
    today: addDays(BASE, 2 + 20),
    expect: {
      targets: [
        { exercise: 'dap-dui', sets: 3, load: 50, kinds: ['giảm', 'nghỉ dài'], texts: ['Giảm 5 kg: hai buổi liền chưa đủ 10 lần', 'Giảm còn 50 kg: nghỉ 20 ngày'] },
      ],
    },
  },
  {
    name: 'buổi đang tập bị bỏ qua',
    history: [session(0, [hit('dap-dui', 60)]), session(1, [log('dap-dui', rep(3, 5, 65))], { status: 'đang tập' })],
    expect: { index: 1, targets: [{ exercise: 'dap-dui', sets: 3, load: 65, kinds: ['tăng'] }] },
  },
  {
    name: 'lịch sử đưa vào lộn xộn thứ tự',
    history: [session(2, [hit('dap-dui', 70)]), session(0, [hit('dap-dui', 60)]), session(1, [log('dap-dui', rep(3, 12, 65))])],
    expect: { index: 3, targets: [{ exercise: 'dap-dui', sets: 3, load: 75, kinds: ['tăng'] }] },
  },
  {
    name: 'bài bỏ qua hoặc không hiệp nào xong không tính là lần trước',
    history: [
      session(0, [hit('dap-dui', 60)]),
      session(1, [log('dap-dui', [], { skipped: 'máy bận' })]),
      session(2, [{ exercise: 'dap-dui', planned: 'dap-dui', sets: [{ reps: 3, load: 65, done: false }] }]),
    ],
    expect: { targets: [{ exercise: 'dap-dui', sets: 3, load: 65, kinds: ['tăng'], previous: 3 }] },
  },
  {
    name: 'A/B, 3 buổi/tuần: buổi thứ 5 (k = 4) là A, tuần 2',
    plan: AB,
    history: [0, 1, 2, 3].map((i) => session(i, [])),
    expect: { index: 4, week: 2, dayId: 'A', targets: [{ exercise: 'dap-dui', sets: 3, load: 60, kinds: [] }] },
  },
  {
    name: 'A/B, 3 buổi/tuần: k = 5 là B, tuần 2',
    plan: AB,
    history: [0, 1, 2, 3, 4].map((i) => session(i, [])),
    expect: { index: 5, week: 2, dayId: 'B', targets: [{ exercise: 'ep-nguc', sets: 3, load: 30, kinds: [] }] },
  },
  {
    name: 'A/B, 3 buổi/tuần: k = 6 là A, tuần 3',
    plan: AB,
    history: [0, 1, 2, 3, 4, 5].map((i) => session(i, [])),
    expect: { index: 6, week: 3, dayId: 'A', targets: [{ exercise: 'dap-dui', sets: 3, load: 60, kinds: [] }] },
  },
  {
    name: 'đủ buổi của chu kỳ → xong',
    plan: plan([day('A', [item('dap-dui')]), day('B', [item('ep-nguc')])], { weeks: 1 }),
    history: [0, 1, 2].map((i) => session(i, [])),
    expect: { finished: true, index: 3, total: 3, dayId: 'A', targets: [] },
  },
];

function run(sc: Scenario): NextSession {
  const history = sc.history ?? [];
  const maxIndex = Math.max(-1, ...history.map((s) => s.index));
  return nextSession(sc.plan ?? plan(), history, sc.readiness ?? KHOE, sc.today ?? addDays(BASE, 2 * (maxIndex + 1)));
}

describe('nextSession: bảng tình huống', () => {
  it('đủ 40 tình huống', () => expect(SCENARIOS.length).toBeGreaterThanOrEqual(40));

  it.each(SCENARIOS)('$name', (sc) => {
    const r = run(sc);
    const e = sc.expect;
    expect(r.finished).toBe(e.finished ?? false);
    if (e.index !== undefined) expect(r.index).toBe(e.index);
    if (e.total !== undefined) expect(r.total).toBe(e.total);
    if (e.week !== undefined) expect(r.week).toBe(e.week);
    if (e.deload !== undefined) expect(r.deload).toBe(e.deload);
    if (e.dayId !== undefined) expect(r.day.id).toBe(e.dayId);
    expect(
      r.targets.map((t) => ({ exercise: t.exercise, planned: t.planned, sets: t.sets, load: t.load, kinds: t.reasons.map((x) => x.kind) })),
    ).toEqual(e.targets.map((t) => ({ exercise: t.exercise, planned: t.planned ?? t.exercise, sets: t.sets, load: t.load, kinds: t.kinds })));
    e.targets.forEach((t, i) => {
      for (const text of t.texts ?? []) expect(r.targets[i].reasons.map((x) => x.text)).toContain(text);
      if (t.previous !== undefined) expect(r.targets[i].previous).toHaveLength(t.previous);
    });
    expect(r.dropped.map((d) => ({ planned: d.planned, text: d.reason.text }))).toEqual(e.dropped ?? []);
    for (const d of r.dropped) expect(d.reason.kind).toBe('đau');
  });

  it('lần trước giữ nguyên số từng hiệp và là bản sao', () => {
    const s = session(0, [log('dap-dui', [[12, 60], [11, 60], [9, 62.5]])]);
    const r = nextSession(plan(), [s], KHOE, addDays(BASE, 2));
    expect(r.targets[0].previous).toEqual([
      { reps: 12, load: 60, done: true },
      { reps: 11, load: 60, done: true },
      { reps: 9, load: 62.5, done: true },
    ]);
    expect(r.targets[0].previous[0]).not.toBe(s.exercises[0].sets[0]);
    expect(r.targets[0].reps).toEqual([10, 12]);
    expect(r.targets[0].restSec).toBe(90);
  });
});

// ——— Rà soát: tăng sai, lịch sử sai ———

describe('nextSession: không tăng sai, không lấy nhầm lịch sử', () => {
  const at = (p: Plan, history: Session[], readiness: Readiness = KHOE, today?: string) =>
    nextSession(p, history, readiness, today ?? addDays(BASE, 2 * (Math.max(-1, ...history.map((s) => s.index)) + 1))).targets[0];

  it('hiệp cuối nâng tạ tay rồi đủ đỉnh: mức làm việc là 60 nên tăng một bước lên 65, không nhảy hai bước', () => {
    const t = at(plan(), [session(0, [log('dap-dui', [[12, 60], [12, 60], [12, 65]])])]);
    expect(t.load).toBe(65);
    expect(t.reasons).toEqual([{ kind: 'tăng', text: 'Tăng 5 kg: buổi trước đủ 3 × 12' }]);
  });

  it('hiệp đầu nặng hơn, hiệp cuối về mức gốc: mọi hiệp từ mức gốc trở lên nên vẫn tăng', () => {
    expect(at(plan(), [session(0, [log('dap-dui', [[12, 65], [12, 65], [12, 60]])])]).load).toBe(65);
  });

  it('đủ đỉnh nhưng không ghi mức tạ: không tăng từ mức của lịch', () => {
    const t = at(plan(), [session(0, [hit('dap-dui', null)])]);
    expect(t.load).toBe(60);
    expect(t.reasons).toEqual([]);
  });

  it('một bài ở hai buổi khác khoảng lần: buổi nhẹ không lấy mức của buổi nặng', () => {
    const p = plan([day('A', [item('dap-dui', { reps: [6, 8], load: 80 })]), day('B', [item('dap-dui', { reps: [12, 15], load: 50 })])]);
    const h = [session(0, [log('dap-dui', rep(3, 8, 80))])];
    const t = at(p, h);
    expect(t).toMatchObject({ load: 50, previous: [], reasons: [] });
    // Buổi nặng kế tiếp vẫn đi từ lần nặng trước: đủ 3 × 8 → 85.
    const t2 = at(p, [...h, session(1, [log('dap-dui', rep(3, 15, 50))])]);
    expect(t2).toMatchObject({ load: 85, reasons: [{ kind: 'tăng', text: 'Tăng 5 kg: buổi trước đủ 3 × 8' }] });
  });

  it('buổi nhẹ đủ 15 lần không làm tăng buổi nặng (6–8)', () => {
    const p = plan([day('A', [item('dap-dui', { reps: [12, 15], load: 50 })]), day('B', [item('dap-dui', { reps: [6, 8], load: 80 })])]);
    expect(at(p, [session(0, [log('dap-dui', rep(3, 15, 50))])])).toMatchObject({ load: 80, reasons: [] });
  });

  it('cùng khoảng lần ở hai buổi thì chung lịch sử (A/B toàn thân)', () => {
    const p = plan([day('A', [item('dap-dui')]), day('B', [item('ep-nguc', { load: 30 }), item('dap-dui', { load: 50 })])]);
    expect(at(p, [session(0, [hit('dap-dui', 60)])]).load).toBe(30);
    expect(nextSession(p, [session(0, [hit('dap-dui', 60)])], KHOE, addDays(BASE, 2)).targets[1].load).toBe(65);
  });

  it('buổi trước lịch ghi 4 hiệp, chỉ làm 3: buổi 3 hiệp hôm nay không tăng', () => {
    const p = plan([day('A', [item('dap-dui', { sets: 4 })]), day('B', [item('dap-dui', { sets: 3 })])]);
    expect(at(p, [session(0, [hit('dap-dui', 60)])])).toMatchObject({ load: 60, reasons: [] });
    const t = at(p, [session(0, [log('dap-dui', rep(4, 12, 60))])]);
    expect(t).toMatchObject({ load: 65, reasons: [{ kind: 'tăng', text: 'Tăng 5 kg: buổi trước đủ 4 × 12' }] });
  });

  it('bài làm thay vì máy bận: tính cho bài đã tập với khoảng lần của dòng lịch hôm đó', () => {
    const p = plan([day('A', [item('dap-dui')]), day('B', [item('bung-may', { reps: [15, 20], load: 20 })]), day('C', [item('bung-may', { load: 20 })])]);
    const h = [session(0, [hit('bung-may', 50, { planned: 'dap-dui' })])];
    // Buổi B (15–20) không lấy lần làm thay ở khoảng 10–12.
    expect(at(p, h)).toMatchObject({ exercise: 'bung-may', load: 20, previous: [] });
    // Buổi C cùng khoảng 10–12: lấy và tăng; bài theo lịch (đạp đùi) không nhận lịch sử này.
    const h2 = [...h, session(1, [log('bung-may', rep(3, 20, 20))])];
    expect(at(p, h2)).toMatchObject({ exercise: 'bung-may', load: 55 });
    expect(at(p, [...h2, session(2, [hit('bung-may', 55)])])).toMatchObject({ exercise: 'dap-dui', load: 60, previous: [] });
  });

  it('buổi mệt làm đủ cả 3 hiệp chạm đỉnh vẫn không tính để tăng', () => {
    expect(at(plan(), [session(0, [hit('dap-dui', 60)], { readiness: MET })])).toMatchObject({ load: 60, reasons: [] });
  });

  it('hai buổi trùng thứ tự: buổi bắt đầu sau thắng, buổi kia không tính thêm một lần hụt', () => {
    const h = [
      session(0, [hit('dap-dui', 55)]),
      session(1, [miss(60)], { id: 'b', startedAt: 2000 }),
      session(1, [miss(60)], { id: 'a', startedAt: 1500 }),
    ];
    const r = nextSession(plan(), h, KHOE, addDays(BASE, 4));
    expect(r.index).toBe(2);
    expect(r.targets[0]).toMatchObject({ load: 60, reasons: [] });
    // Bản trùng đến sau đủ đỉnh: lấy bản đó.
    const h2 = [session(0, [hit('dap-dui', 55)]), session(1, [hit('dap-dui', 60)], { id: 's1b', startedAt: 2000 }), session(1, [miss(60)], { startedAt: 1000 })];
    expect(nextSession(plan(), h2, KHOE, addDays(BASE, 4)).targets[0].load).toBe(65);
    expect(nextSession(plan(), [h2[0], { ...h2[1], startedAt: 900 }, h2[2]], KHOE, addDays(BASE, 4)).targets[0].load).toBe(60);
  });

  it('thứ tự buổi hỏng (NaN, âm, lẻ) bị bỏ qua, không làm hỏng thứ tự buổi sau', () => {
    const h = [session(0, [hit('dap-dui', 60)]), session(Number.NaN, [hit('dap-dui', 90)]), session(-1, []), session(1.5, [])];
    const r = nextSession(plan(), h, KHOE, addDays(BASE, 2));
    expect(r.index).toBe(1);
    expect(r.targets[0].load).toBe(65);
  });

  it('ngày hôm nay sớm hơn buổi cuối, hoặc buổi ghi ngày tương lai: không coi là nghỉ dài', () => {
    expect(at(plan(), [session(0, [hit('dap-dui', 60)], { date: '2027-03-01' })], KHOE, BASE)).toMatchObject({ load: 65 });
  });

  it('bước 0 kg: không tăng giảm; nghỉ dài làm tròn tới số nguyên gần nhất', () => {
    const p = plan([day('A', [item('dap-dui', { load: 61.7 })])], { exercises: EXERCISES.map((e) => (e.id === 'dap-dui' ? { ...e, step: 0 } : e)) });
    expect(at(p, [session(0, [hit('dap-dui', 61.7)])])).toMatchObject({ load: 61.7, reasons: [] });
    expect(at(p, [session(0, [])], KHOE, addDays(BASE, 20))).toMatchObject({ load: 56, reasons: [{ kind: 'nghỉ dài', text: 'Giảm còn 56 kg: nghỉ 20 ngày' }] });
  });

  it('bài thân người có mức tạ trong lịch và nhật ký: vẫn không có mức', () => {
    const p = plan([day('A', [item('hit-dat', { load: 20 })])]);
    expect(at(p, [session(0, [hit('hit-dat', 20)])]).load).toBeNull();
  });

  it('lịch không có buổi nào, hoặc bài không có trong danh sách: không lỗi', () => {
    expect(nextSession(plan([]), [], KHOE, BASE)).toMatchObject({ finished: false, targets: [], dropped: [] });
    const t = at(plan([day('A', [item('khong-co', { load: 40 })])]), [session(0, [hit('khong-co', 40)])]);
    expect(t).toMatchObject({ exercise: 'khong-co', load: 40, reasons: [] });
  });

  it('50 buổi liền tăng 2,5 kg không lệch dấu phẩy động', () => {
    const p = plan([day('A', [item('xach-ta', { load: 10 })])], { weeks: 20 });
    const h: Session[] = [];
    let load: number | null = 10;
    for (let i = 0; i < 50; i++) {
      load = nextSession(p, h, KHOE, addDays(BASE, 2 * i)).targets[0].load;
      h.push(session(i, [hit('xach-ta', load)]));
    }
    // Bước 2,5 kg là bước lớn tới 20 kg (D-122): 10 → 22,5 kg mất 10 buổi (mỗi mức hai buổi), sau đó mỗi buổi một bước.
    expect(load).toBe(120);
  });
});

// ——— Đổi bài giữa buổi ———

describe('swapTarget: đổi bài giữa buổi', () => {
  const P = plan([day('A', [item('dap-dui', { restSec: 120 })]), day('B', [item('bung-may', { load: 35 })])]);
  const hist = [session(0, [hit('dap-dui', 60)]), session(1, [hit('bung-may', 40)])];
  const today = addDays(BASE, 4);
  const BAN = { readiness: KHOE, today, why: 'máy bận' } as const;
  const BUSY = { kind: 'máy bận', text: 'Đổi từ "Đạp đùi máy": máy bận' };

  it('giữ hiệp, lần, nghỉ; mức và lần trước theo bài mới; không tăng dù bài mới đủ đỉnh', () => {
    const t = nextSession(P, hist, KHOE, today).targets[0];
    expect(t.load).toBe(65);
    const s = swapTarget(P, hist, t, 'bung-may', BAN);
    expect(s).toMatchObject({ exercise: 'bung-may', planned: 'dap-dui', sets: 3, reps: [10, 12], restSec: 120, load: 40, unit: 'kg', reasons: [BUSY] });
    expect(s.previous).toHaveLength(3);
  });

  it('bài mới chưa tập: mức trống, lần trước rỗng', () => {
    const t = nextSession(P, hist, KHOE, today).targets[0];
    expect(swapTarget(P, hist, t, 'cuon-dui', BAN)).toMatchObject({ exercise: 'cuon-dui', load: null, previous: [], reasons: [{ ...BUSY }] });
  });

  it('đang mệt: bớt hiệp như nextSession, lý do mệt sau lý do đổi', () => {
    const t = nextSession(P, hist, MET, today).targets[0];
    const s = swapTarget(P, hist, t, 'bung-may', { ...BAN, readiness: MET });
    expect(s.sets).toBe(2);
    expect(s.reasons).toEqual([BUSY, { kind: 'mệt', text: 'Bớt 1 hiệp: hôm nay hơi mệt' }]);
  });

  it('tuần nhẹ: bớt hiệp theo tuần nhẹ', () => {
    const p = plan([day('A', [item('dap-dui')])], { deloadWeeks: [2] });
    const h = WEEK1([hit('bung-may', 40, { planned: 'dap-dui' })]);
    const t = nextSession(p, h, KHOE, addDays(BASE, 6)).targets[0];
    const s = swapTarget(p, h, t, 'bung-may', { ...BAN, today: addDays(BASE, 6) });
    expect(s).toMatchObject({ sets: 2, load: 40, reasons: [BUSY, { kind: 'tuần nhẹ', text: 'Bớt 1 hiệp: tuần nhẹ' }] });
  });

  it('bài mới hai lần hụt đáy → giảm', () => {
    const h = [...hist, session(2, [log('bung-may', [[8, 40]], { planned: 'dap-dui' })]), session(3, [log('bung-may', [[9, 40]])])];
    const t = nextSession(P, h, KHOE, addDays(BASE, 8)).targets[0];
    const s = swapTarget(P, h, t, 'bung-may', { ...BAN, today: addDays(BASE, 8) });
    expect(s.load).toBe(35);
    expect(s.reasons).toEqual([BUSY, { kind: 'giảm', text: 'Giảm 5 kg: hai buổi liền chưa đủ 10 lần' }]);
  });

  it('nghỉ dài: số ngày tính từ dữ liệu, không từ chữ của đề bài cũ', () => {
    const t = nextSession(P, hist, KHOE, addDays(BASE, 22)).targets[0];
    expect(t.reasons).toEqual([{ kind: 'nghỉ dài', text: 'Giảm còn 55 kg: nghỉ 20 ngày' }]);
    const s = swapTarget(P, hist, { ...t, reasons: [] }, 'bung-may', { ...BAN, today: addDays(BASE, 22) });
    expect(s).toMatchObject({ load: 35, reasons: [BUSY, { kind: 'nghỉ dài', text: 'Giảm còn 35 kg: nghỉ 20 ngày' }] });
  });

  it('bài lạ, hoặc đổi sang chính bài đang tập: trả bản sao của đề bài cũ', () => {
    const t = nextSession(P, hist, KHOE, today).targets[0];
    for (const to of ['khong-co', 'dap-dui']) {
      const s = swapTarget(P, hist, t, to, BAN);
      expect(s).toEqual(t);
      expect(s).not.toBe(t);
    }
  });

  it('đổi sang bài thân người: không có mức tạ', () => {
    const t = nextSession(P, hist, KHOE, today).targets[0];
    expect(swapTarget(P, hist, t, 'hit-dat', BAN)).toMatchObject({ exercise: 'hit-dat', unit: 'thân', load: null });
  });

  it('đổi đi rồi đổi về bài của lịch: ra đúng đề bài của nextSession, kể cả lý do tăng', () => {
    const t = nextSession(P, hist, KHOE, today).targets[0];
    const away = swapTarget(P, hist, t, 'bung-may', BAN);
    expect(swapTarget(P, hist, away, 'dap-dui', BAN)).toEqual(t);
  });

  it('đau phát ra giữa buổi (sẵn sàng là khỏe): lý do đau không có vùng, không tăng', () => {
    const t = nextSession(P, hist, KHOE, today).targets[0];
    const s = swapTarget(P, hist, t, 'bung-may', { ...BAN, why: 'đau' });
    expect(s).toMatchObject({ load: 40, reasons: [{ kind: 'đau', text: 'Đổi từ "Đạp đùi máy": đang đau' }] });
  });

  it('đang đau, bài thay thế lại bận: lý do vẫn là đau ở bài gốc; đổi về bài gốc thì không tăng', () => {
    const P2 = plan([day('A', [item('dap-dui')])]);
    const h = [session(0, [hit('dap-dui', 60)], { readiness: KHOE })];
    const ctx = { readiness: dau('hông'), today: addDays(BASE, 2), why: 'máy bận' } as const;
    const t = nextSession(P2, h, ctx.readiness, ctx.today).targets[0];
    expect(t.exercise).toBe('cuon-dui');
    expect(swapTarget(P2, h, t, 'bung-may', ctx).reasons).toEqual([{ kind: 'đau', text: 'Đổi từ "Đạp đùi máy": đang đau hông' }]);
    expect(swapTarget(P2, h, t, 'dap-dui', ctx)).toMatchObject({ exercise: 'dap-dui', load: 60, reasons: [] });
  });

  it('một bài có hai dòng trong ngày: lấy đúng dòng theo khoảng lần và giờ nghỉ', () => {
    const p = plan([day('A', [item('dap-dui', { reps: [6, 8], load: 80, sets: 4 }), item('dap-dui', { reps: [15, 20], load: 40, restSec: 60 })])]);
    const t = nextSession(p, [], KHOE, BASE).targets[1];
    expect(swapTarget(p, [], t, 'bung-may', { ...BAN, today: BASE })).toMatchObject({ sets: 3, reps: [15, 20], restSec: 60 });
  });
});

// ——— Tiến độ chu kỳ ———

describe('cycleProgress', () => {
  const P = plan([day('A', [item('dap-dui')]), day('B', [item('ep-nguc')])], { weeks: 2 });

  it.each<[string, Session[], ReturnType<typeof cycleProgress>]>([
    ['chưa tập', [], { done: 0, total: 6, week: 1, weeks: 2, remaining: 6 }],
    ['xong 3 buổi: buổi sau thuộc tuần 2', [0, 1, 2].map((i) => session(i, [])), { done: 3, total: 6, week: 2, weeks: 2, remaining: 3 }],
    ['buổi đang tập và buổi trùng thứ tự không tính thêm', [session(0, []), session(0, [], { id: 'x', startedAt: 5 }), session(1, [], { status: 'đang tập' })], { done: 1, total: 6, week: 1, weeks: 2, remaining: 5 }],
    ['hở thứ tự: còn lại tính theo buổi sau', [session(0, []), session(3, [])], { done: 2, total: 6, week: 2, weeks: 2, remaining: 2 }],
    ['đủ chu kỳ: tuần không quá số tuần', [0, 1, 2, 3, 4, 5].map((i) => session(i, [])), { done: 6, total: 6, week: 2, weeks: 2, remaining: 0 }],
  ])('%s', (_, history, out) => expect(cycleProgress(P, history)).toEqual(out));

  it('khớp nextSession', () => {
    const h = [0, 1, 2, 3].map((i) => session(i, []));
    const r = nextSession(P, h, KHOE, addDays(BASE, 8));
    const c = cycleProgress(P, h);
    expect([c.week, c.total, c.total - c.remaining]).toEqual([r.week, r.total, r.index]);
  });
});

// ——— Định dạng ———

describe('formatLoad, formatTarget', () => {
  it.each<[number | null, LoadUnit, string]>([
    [65, 'kg', '65 kg'],
    [2.5, 'kg', '2,5 kg'],
    [0.1 + 0.2, 'kg', '0,3 kg'],
    [7, 'nấc', 'nấc 7'],
    [null, 'thân', 'thân người'],
    [40, 'thân', 'thân người'],
    [null, 'kg', 'chưa có mức'],
    [Number.NaN, 'kg', 'chưa có mức'],
  ])('formatLoad(%s, %s) = %s', (load, unit, out) => expect(formatLoad(load, unit)).toBe(out));

  const t = (p: Partial<Target>): Target => ({ exercise: 'x', planned: 'x', sets: 3, load: 65, unit: 'kg', restSec: 90, previous: [], reasons: [], ...p });
  it('formatTarget', () => {
    expect(formatTarget(t({ reps: [10, 12] }))).toBe('3 × 10–12 · 65 kg');
    expect(formatTarget(t({ reps: [12, 12], load: 7, unit: 'nấc' }))).toBe('3 × 12 · nấc 7');
    expect(formatTarget(t({ sec: 40, load: null, unit: 'thân' }))).toBe('3 × 40 giây · thân người');
  });
});

// ——— Thuộc tính, với bộ sinh số có hạt giống ———

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rng = () => number;
const int = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));
const pick = <T,>(rng: Rng, xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)];
const subset = <T,>(rng: Rng, xs: readonly T[], p: number): T[] => xs.filter(() => rng() < p);

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
}

function shuffle<T>(rng: Rng, xs: readonly T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Mức làm việc viết lại độc lập với engine.ts: mức có nhiều hiệp nhất, bằng phiếu thì mức cao hơn. */
function modeLoad(sets: readonly SetLog[]): number | null {
  const loads = sets.map((s) => s.load).filter((l): l is number => l !== null);
  const freq = (l: number) => loads.filter((x) => x === l).length;
  return loads.length ? [...loads].sort((a, b) => freq(b) - freq(a) || b - a)[0] : null;
}

function randomPlan(rng: Rng): Plan {
  const ids = Array.from({ length: int(rng, 3, 7) }, (_, i) => `bai-${i}`);
  const exercises: Exercise[] = ids.map((id) => {
    const unit = pick(rng, ['kg', 'kg', 'nấc', 'thân'] as const);
    const others = ids.filter((x) => x !== id);
    return ex(id, `Bài ${id}`, {
      unit,
      step: unit === 'kg' ? pick(rng, [1.25, 2.5, 5]) : unit === 'nấc' ? 1 : 0,
      regions: subset(rng, REGIONS, 0.2),
      alternatives: [...shuffle(rng, others).slice(0, int(rng, 0, 3)), ...(rng() < 0.1 ? ['khong-co'] : [])],
      next: unit === 'thân' && rng() < 0.5 ? pick(rng, [...others, 'khong-co']) : undefined,
    });
  });
  const days = Array.from({ length: int(rng, 1, 3) }, (_, d) =>
    day(
      String.fromCharCode(65 + d),
      Array.from({ length: int(rng, 1, 4) }, () => {
        const e = pick(rng, exercises);
        const timed = rng() < 0.25;
        const lo = int(rng, 5, 12);
        const load = e.unit === 'thân' || rng() < 0.1 ? null : e.unit === 'nấc' ? int(rng, 1, 12) : e.step * int(rng, 1, 20);
        return item(e.id, { sets: int(rng, 1, 5), reps: timed ? undefined : [lo, lo + int(rng, 0, 4)], sec: timed ? int(rng, 20, 60) : undefined, load });
      }),
    ),
  );
  const weeks = int(rng, 1, 6);
  return plan(days, {
    weeks,
    exercises,
    schedule: { daysPerWeek: int(rng, 1, 5), weekdays: [] },
    deloadWeeks: subset(rng, Array.from({ length: weeks }, (_, i) => i + 1), 0.25),
  });
}

function randomReadiness(rng: Rng): Readiness {
  const x = rng();
  if (x < 0.5) return KHOE;
  if (x < 0.75) return MET;
  return dau(...shuffle(rng, REGIONS).slice(0, int(rng, 1, 2)));
}

/** Người dùng giả: tập theo đề bài, đôi khi hụt, vượt, sửa tạ tay, bỏ bài, hoặc bỏ dở buổi. */
function perform(rng: Rng, p: Plan, t: Target): ExerciseLog {
  if (rng() < 0.08) return { exercise: t.exercise, planned: t.planned, sets: [], skipped: pick(rng, ['đau', 'máy bận', 'khác'] as const) };
  const top = t.reps ? t.reps[1] : (t.sec ?? 10);
  const bottom = t.reps ? t.reps[0] : (t.sec ?? 10);
  const step = p.exercises.find((e) => e.id === t.exercise)?.step ?? 0;
  const sets: SetLog[] = Array.from({ length: int(rng, 0, t.sets + 1) }, () => {
    let load = t.load;
    if (t.unit !== 'thân' && rng() < 0.15) load = t.load === null ? step * int(rng, 1, 10) : Math.max(0, t.load + pick(rng, [-step, step, 2 * step]));
    return { reps: Math.max(0, rng() < 0.5 ? top + int(rng, 0, 1) : int(rng, bottom - 3, top)), load, done: rng() < 0.9 };
  });
  return { exercise: t.exercise, planned: t.planned, sets, effort: pick(rng, [0, 1, 2, 2, undefined] as const) as Effort | undefined };
}

describe('nextSession: thuộc tính (2 000+ ca ngẫu nhiên có hạt giống)', () => {
  it('không lỗi, số hợp lệ, không tăng quá một bước, không tăng khi mệt/tuần nhẹ/nghỉ dài, tất định, không sửa đầu vào', () => {
    const rng = mulberry32(20261209);
    let cases = 0;
    for (let n = 0; n < 400; n++) {
      const p = deepFreeze(randomPlan(rng));
      const snapshot = JSON.stringify(p);
      const history: Session[] = [];
      let date = '2026-01-05';
      for (let step = 0; step < 40; step++) {
        date = addDays(date, rng() < 0.1 ? int(rng, 15, 40) : int(rng, 1, 5));
        const readiness = randomReadiness(rng);
        const hist = deepFreeze([...history]);
        const r = nextSession(p, hist, readiness, date);
        cases++;

        expect(nextSession(p, hist, readiness, date)).toEqual(r);
        expect(nextSession(p, shuffle(rng, hist), readiness, date)).toEqual(r);

        const finished = history.filter((s) => s.status === 'xong');
        expect(r.index).toBe(r.finished ? r.total : finished.length ? Math.max(...finished.map((s) => s.index)) + 1 : 0);
        const lastDate = finished.map((s) => s.date).sort().at(-1);
        const longBreak = lastDate !== undefined && diffDays(date, lastDate) > 14;
        const noUp = readiness.kind === 'mệt' || r.deload || longBreak;

        for (const t of r.targets) {
          const e = p.exercises.find((x) => x.id === t.exercise)!;
          expect(Number.isInteger(t.sets) && t.sets >= 1).toBe(true);
          if (t.unit === 'thân') expect(t.load).toBeNull();
          if (t.load !== null) {
            expect(Number.isFinite(t.load) && t.load >= 0).toBe(true);
            expect(Math.round(t.load * 100) / 100).toBe(t.load);
          }
          const kinds = t.reasons.map((x) => x.kind);
          if (noUp) expect(kinds.filter((k) => k === 'tăng' || k === 'biến thể')).toEqual([]);
          // Mức gốc tính độc lập: mức làm việc (nhiều hiệp nhất, bằng phiếu lấy cao hơn) của lần trước; lần trước không ghi mức
          // thì mức của lịch hoặc mức làm việc của một lần tập cũ hơn của bài này.
          const prev = modeLoad(t.previous);
          const planLoads = r.day.items.filter((i) => i.exercise === t.planned && t.exercise === t.planned).map((i) => i.load);
          const older = finished.flatMap((s) => s.exercises.filter((l) => l.exercise === t.exercise && !l.skipped).map((l) => modeLoad(l.sets.filter((x) => x.done))));
          const bases = (prev !== null ? [prev] : [...planLoads, ...older]).filter((l): l is number => l !== null);
          if (t.load !== null) {
            expect(bases.length).toBeGreaterThan(0);
            expect(t.load).toBeLessThanOrEqual(Math.max(...bases) + e.step + 1e-9);
          }
          if (kinds.includes('tăng')) expect(bases.map((b) => Math.round((b + e.step) * 100) / 100)).toContain(t.load);

          // Tăng phải đúng với số "lần trước" hiện cho người dùng: đủ hiệp của dòng lịch, mọi hiệp chạm đỉnh, mọi hiệp từ mức gốc trở lên.
          const items = r.day.items.filter((i) => i.exercise === t.planned);
          if (kinds.includes('tăng') || kinds.includes('biến thể')) {
            const topReps = t.reps ? t.reps[1] : t.sec!;
            const mine = items.filter((i) => String(i.reps) === String(t.reps) && i.sec === t.sec && i.restSec === t.restSec);
            expect(t.previous.length).toBeGreaterThanOrEqual(Math.min(...mine.map((i) => i.sets)));
            for (const s of t.previous) expect(s.reps).toBeGreaterThanOrEqual(topReps);
            if (kinds.includes('tăng')) for (const s of t.previous) expect(s.load).toBeGreaterThanOrEqual(t.load! - e.step - 1e-9);
          }

          // Đổi bài giữa buổi: cùng số hiệp, bài thay thế không bao giờ tăng; đổi về bài của lịch ra lại đúng đề bài.
          if (items.length === 1) {
            const why = pick(rng, ['máy bận', 'đau'] as const);
            const to = pick(rng, p.exercises).id;
            const ctx = { readiness, today: date, why };
            const sw = swapTarget(p, hist, t, to, ctx);
            expect(sw.sets).toBe(t.sets);
            expect(sw.planned).toBe(t.planned);
            if (sw.exercise !== t.planned) {
              expect(sw.reasons.map((x) => x.kind).filter((k) => k === 'tăng' || k === 'biến thể')).toEqual([]);
              expect(['máy bận', 'đau']).toContain(sw.reasons[0]?.kind);
            }
            if (t.exercise === t.planned && to !== t.exercise) expect(swapTarget(p, hist, sw, t.planned, ctx)).toEqual(t);
          }
        }

        const c = cycleProgress(p, hist);
        expect(c.total).toBe(r.total);
        expect(c.total - c.remaining).toBe(r.index);
        if (!r.finished) expect(c.week).toBe(Math.min(r.week, p.weeks));
        if (r.finished) break;

        const status = rng() < 0.05 ? 'đang tập' : 'xong';
        history.push(
          deepFreeze(
            session(r.index, r.targets.map((t) => perform(rng, p, t)), { id: `h${n}-${step}`, date, readiness, status, startedAt: step }),
          ),
        );
      }
      expect(JSON.stringify(p)).toBe(snapshot);
    }
    expect(cases).toBeGreaterThanOrEqual(2000);
  });
});

// ——— v0.17.1: mức làm việc, dòng lịch, nghỉ dài, nhiều lịch, mang mức sang, đổi sang bài giữ ———

describe('v0.17.1: mức gốc là mức làm việc, không phải hiệp cuối', () => {
  const at = (history: Session[], p: Plan = plan()) => nextSession(p, history, KHOE, addDays(BASE, 2 * history.length)).targets[0];

  it('40, 40, 30 chưa đủ đỉnh: buổi sau 40, không lý do', () => {
    expect(at([session(0, [log('dap-dui', [[11, 40], [11, 40], [11, 30]])])])).toMatchObject({ load: 40, reasons: [] });
  });

  it('40, 40, 30 đủ đỉnh: không tăng (hiệp 30 dưới mức làm việc), giữ 40', () => {
    expect(at([session(0, [log('dap-dui', [[12, 40], [12, 40], [12, 30]])])])).toMatchObject({ load: 40, reasons: [] });
  });

  it('người dùng đổi mức làm việc (mọi hiệp 45): đi theo, đủ đỉnh thì tăng từ 45', () => {
    expect(at([session(0, [log('dap-dui', [[11, 45], [11, 45], [10, 45]])])])).toMatchObject({ load: 45, reasons: [] });
    expect(at([session(0, [hit('dap-dui', 45)])])).toMatchObject({ load: 50, reasons: [{ kind: 'tăng', text: 'Tăng 5 kg: buổi trước đủ 3 × 12' }] });
  });

  it('bằng phiếu thì lấy mức cao hơn; hiệp không ghi mức bị bỏ qua', () => {
    expect(at([session(0, [log('dap-dui', [[11, 40], [11, 45], [11, null], [11, null]])])]).load).toBe(45);
  });

  it('hai buổi hụt đáy, hiệp cuối hạ tạ: giảm một bước từ mức làm việc', () => {
    const m = (i: number) => session(i, [log('dap-dui', [[9, 60], [8, 60], [8, 55]])]);
    expect(at([m(0), m(1)])).toMatchObject({ load: 55, reasons: [{ kind: 'giảm', text: 'Giảm 5 kg: hai buổi liền chưa đủ 10 lần' }] });
  });
});

describe('v0.17.1: nhật ký ghép với dòng lịch bằng `row`', () => {
  const heavyBackoff = plan([day('A', [item('dap-dui', { reps: [6, 8], load: 80 }), item('dap-dui', { reps: [10, 12], load: 60 })])]);

  it('"làm sau" đổi thứ tự nhật ký: mỗi dòng vẫn đi theo đúng dòng của nó', () => {
    const s = session(0, [{ ...hit('dap-dui', 60), row: 1 }, { ...log('dap-dui', rep(3, 8, 80)), row: 0 }]);
    const r = nextSession(heavyBackoff, [s], KHOE, addDays(BASE, 2));
    expect(r.targets.map((t) => [t.row, t.load])).toEqual([
      [0, 85],
      [1, 65],
    ]);
  });

  it('dữ liệu cũ không có `row`: ghép theo vị trí như trước', () => {
    const s = session(0, [log('dap-dui', rep(3, 8, 80)), hit('dap-dui', 60)]);
    expect(nextSession(heavyBackoff, [s], KHOE, addDays(BASE, 2)).targets.map((t) => t.load)).toEqual([85, 65]);
  });

  it('hai dòng cùng khoảng lần (nặng, nhẹ): mỗi dòng lấy đúng nhật ký của dòng đó', () => {
    const p = plan([day('A', [item('dap-dui', { load: 80 }), item('dap-dui', { load: 60 })])]);
    const s = session(0, [{ ...hit('dap-dui', 60), row: 1 }, { ...hit('dap-dui', 80), row: 0 }]);
    expect(nextSession(p, [s], KHOE, addDays(BASE, 2)).targets.map((t) => t.load)).toEqual([85, 65]);
    const old = session(0, [hit('dap-dui', 80), hit('dap-dui', 60)]);
    expect(nextSession(p, [old], KHOE, addDays(BASE, 2)).targets.map((t) => t.load)).toEqual([85, 65]);
  });

  it('`row` hỏng (ngoài lịch, sai bài) thì bỏ qua, ghép theo vị trí', () => {
    const s = session(0, [{ ...log('dap-dui', rep(3, 8, 80)), row: 7 }, { ...hit('dap-dui', 60), row: -1 }]);
    expect(nextSession(heavyBackoff, [s], KHOE, addDays(BASE, 2)).targets.map((t) => t.load)).toEqual([85, 65]);
  });

  it('đề bài mang `row`; swapTarget giữ `row` và tìm đúng dòng theo `row`', () => {
    const r = nextSession(heavyBackoff, [], KHOE, BASE);
    expect(r.targets.map((t) => t.row)).toEqual([0, 1]);
    const sw = swapTarget(heavyBackoff, [], r.targets[1], 'bung-may', { readiness: KHOE, today: BASE, why: 'máy bận' });
    expect(sw).toMatchObject({ row: 1, reps: [10, 12] });
  });
});

describe('v0.17.1: nghỉ dài giảm nhẹ, theo bước gần nhất', () => {
  const after = (load: number, unit: LoadUnit, step: number) => {
    const p = plan([day('A', [item('x', { load })])], { exercises: [ex('x', 'X', { unit, step })] });
    return nextSession(p, [session(0, [])], KHOE, addDays(BASE, 15)).targets[0];
  };

  it.each<[number, LoadUnit, number, number, string]>([
    [15, 'kg', 5, 15, 'Giữ 15 kg, tập nhẹ tay: nghỉ 15 ngày'],
    [2, 'nấc', 1, 2, 'Giữ nấc 2, tập nhẹ tay: nghỉ 15 ngày'],
    [60, 'kg', 5, 55, 'Giảm còn 55 kg: nghỉ 15 ngày'],
    [30, 'kg', 5, 30, 'Giữ 30 kg, tập nhẹ tay: nghỉ 15 ngày'],
    [7, 'nấc', 1, 6, 'Giảm còn nấc 6: nghỉ 15 ngày'],
    [100, 'kg', 2.5, 90, 'Giảm còn 90 kg: nghỉ 15 ngày'],
    [5, 'kg', 5, 5, 'Giữ 5 kg, tập nhẹ tay: nghỉ 15 ngày'],
  ])('%s %s (bước %s) → %s', (load, unit, step, out, text) => {
    const t = after(load, unit, step);
    expect(t.load).toBe(out);
    expect(t.reasons).toEqual([{ kind: 'nghỉ dài', text }]);
  });
});

describe('v0.17.1: lịch sử có buổi của nhiều lịch', () => {
  const P1 = plan([day('A', [item('dap-dui')])]);
  const other = (index: number, date: string, exercises: ExerciseLog[] = [hit('dap-dui', 100)]) =>
    session(index, exercises, { id: `o${index}`, planId: 'p2', date, startedAt: 90_000 + index });

  it('ngày tập gần nhất tính trên mọi lịch: vừa tập lịch khác thì không phải nghỉ dài', () => {
    const mine = [session(0, [hit('dap-dui', 60)])];
    const today = addDays(BASE, 44);
    const all = [...mine, other(0, addDays(BASE, 42)), other(1, addDays(BASE, 43))];
    const r = nextSession(P1, all, KHOE, today, { planId: 'p1' });
    expect(r.index).toBe(1);
    expect(r.targets[0]).toMatchObject({ load: 65, reasons: [{ kind: 'tăng' }] });
    // Chỉ buổi của lịch này: vẫn là nghỉ dài như trước.
    expect(nextSession(P1, mine, KHOE, today, { planId: 'p1' }).targets[0].reasons.map((x) => x.kind)).toEqual(['nghỉ dài']);
  });

  it('buổi lịch khác trùng thứ tự không thay buổi của lịch này, không vào tiến độ', () => {
    const mine = [session(0, [hit('dap-dui', 60)])];
    const all = [...mine, other(0, addDays(BASE, 1), [log('dap-dui', rep(3, 5, 100))]), other(1, addDays(BASE, 1))];
    const r = nextSession(P1, all, KHOE, addDays(BASE, 2), { planId: 'p1' });
    expect(r.index).toBe(1);
    expect(r.targets[0].load).toBe(65);
    expect(cycleProgress(P1, all, { planId: 'p1' })).toEqual(cycleProgress(P1, mine));
    const t = r.targets[0];
    expect(swapTarget(P1, all, t, 'bung-may', { readiness: KHOE, today: addDays(BASE, 2), why: 'máy bận' }, { planId: 'p1' }).load).toBeNull();
  });
});

describe('v0.17.1: mang mức đã biết sang', () => {
  const P1 = plan([day('A', [item('dap-dui', { load: 60 })])]);
  const P2 = plan([day('A', [item('dap-dui', { load: null })])]);
  const old = session(5, [log('dap-dui', [[12, 70], [12, 70], [10, 65]])], { id: 'old', planId: 'p1', date: addDays(BASE, -10) });
  const plans = [
    { id: 'p1', plan: P1 },
    { id: 'p2', plan: P2 },
  ];

  it('chu kỳ mới chưa có mức: lấy mức làm việc lần gần nhất ở lịch cũ, cùng đơn vị', () => {
    const t = nextSession(P2, [old], KHOE, BASE, { planId: 'p2', plans }).targets[0];
    expect(t).toMatchObject({ load: 70, reasons: [{ kind: 'mức cũ', text: 'Mức từ chu kỳ trước' }] });
  });

  it('khác đơn vị, hoặc không biết lịch cũ: để trống', () => {
    const nac = plan([day('A', [item('dap-dui')])], { exercises: EXERCISES.map((e) => (e.id === 'dap-dui' ? { ...e, unit: 'nấc' as const, step: 1 } : e)) });
    expect(nextSession(P2, [old], KHOE, BASE, { planId: 'p2', plans: [{ id: 'p1', plan: nac }] }).targets[0].load).toBeNull();
    expect(nextSession(P2, [old], KHOE, BASE, { planId: 'p2' }).targets[0].load).toBeNull();
  });

  it('chưa từng tập: để trống', () => {
    expect(nextSession(P2, [], KHOE, BASE, { planId: 'p2', plans }).targets[0]).toMatchObject({ load: null, reasons: [] });
  });

  it('tích hiệp mà để trống mức: lấy mức lần trước có ghi, không lý do', () => {
    const h = [session(0, [hit('dap-dui', 50)]), session(1, [hit('dap-dui', null)])];
    expect(nextSession(P2, h, KHOE, addDays(BASE, 4)).targets[0]).toMatchObject({ load: 50, reasons: [] });
  });

  it('lịch có mức thì vẫn theo lịch', () => {
    expect(nextSession(P1, [{ ...old, planId: 'p0' }], KHOE, BASE, { planId: 'p1', plans }).targets[0].load).toBe(60);
  });
});

describe('v0.17.1: đổi sang bài giữ tư thế thì đề bài tính bằng giây', () => {
  const plankCat = { image: { kind: 'catalog' as const, id: 'plank' } };
  const exs = (p: Partial<Exercise> = {}) => EXERCISES.map((e) => (e.id === 'plank' ? { ...e, ...p } : e));
  const ctx = { readiness: KHOE, today: BASE, why: 'máy bận' } as const;

  it('bài thay thế có dòng giữ trong lịch: lấy số giây của dòng đó, giữ số hiệp', () => {
    const p = plan([day('A', [item('dap-dui')]), day('B', [item('plank', { reps: undefined, sec: 40, load: null })])]);
    const t = nextSession(p, [], KHOE, BASE).targets[0];
    const s = swapTarget(p, [], t, 'plank', ctx);
    expect(s).toMatchObject({ exercise: 'plank', sets: 3, sec: 40, load: null });
    expect(s.reps).toBeUndefined();
    expect(formatTarget(s)).toBe('3 × 40 giây · thân người');
  });

  it('không có dòng trong lịch, hình trong kho là bài giữ: 30 giây', () => {
    const p = plan([day('A', [item('dap-dui')])], { exercises: exs(plankCat) });
    const s = swapTarget(p, [], nextSession(p, [], KHOE, BASE).targets[0], 'plank', ctx);
    expect(s).toMatchObject({ sec: 30 });
    expect(s.reps).toBeUndefined();
  });

  it('bài giữ đổi sang bài có lần (hình trong kho hai tư thế): 8–12 lần', () => {
    const p = plan([day('A', [item('plank', { reps: undefined, sec: 40, load: null })])], {
      exercises: EXERCISES.map((e) => (e.id === 'hit-dat' ? { ...e, image: { kind: 'catalog' as const, id: 'hit-dat' } } : e)),
    });
    const s = swapTarget(p, [], nextSession(p, [], KHOE, BASE).targets[0], 'hit-dat', ctx);
    expect(s).toMatchObject({ reps: [8, 12] });
    expect(s.sec).toBeUndefined();
  });

  it('không biết bài thay thế giữ hay có lần: giữ đề bài của dòng lịch như trước', () => {
    const p = plan([day('A', [item('dap-dui')])]);
    expect(swapTarget(p, [], nextSession(p, [], KHOE, BASE).targets[0], 'plank', ctx)).toMatchObject({ reps: [10, 12] });
  });

  it('lần giữ làm thay được tính là lần trước của dòng giữ cùng số giây', () => {
    const p = plan([day('A', [item('dap-dui')]), day('B', [item('plank', { reps: undefined, sec: 40, load: null })])]);
    const h = [session(0, [log('plank', rep(3, 35, null), { planned: 'dap-dui', row: 0 })])];
    const t = nextSession(p, h, KHOE, addDays(BASE, 2)).targets[0];
    expect(t.exercise).toBe('plank');
    expect(t.previous.map((s) => s.reps)).toEqual([35, 35, 35]);
  });

  it('nhật ký v0.17.0 (không có row) làm thay bằng Plank được ghi theo số lần của dòng lịch: không đọc thành giây', () => {
    const p = plan([day('A', [item('dap-dui')]), day('B', [item('plank', { reps: undefined, sec: 40, load: null })])]);
    const h = [session(0, [log('plank', rep(3, 12, null), { planned: 'dap-dui' })])];
    expect(logGoal(p, h[0], 0)).toMatchObject({ reps: [10, 12] });
    const t = nextSession(p, h, KHOE, addDays(BASE, 2)).targets[0];
    expect(t.exercise).toBe('plank');
    expect(t.previous).toEqual([]);
  });
});

// ——— v0.17.1: mô phỏng 6 tuần trên lịch mẫu (tất định) ———

describe('v0.17.1: mô phỏng chu kỳ trên lịch mẫu', () => {
  const parsed = (raw: unknown): Plan => {
    const r = parsePlan(pretty(raw));
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    return r.plan;
  };
  const FIXTURES = [parsed(fullPlan()), parsed(minimalPlan())];

  it('mức không đổi quá một bước giữa hai lần của cùng dòng (trừ nghỉ dài, giảm tối đa 15%), không dưới một bước, không NaN, đổi mức luôn có lý do', () => {
    const t0 = Date.now();
    let checked = 0;
    let bigUps = 0;
    for (let seed = 1; seed <= 40; seed++) {
      for (const p of FIXTURES) {
        const rng = mulberry32(seed * 7919 + p.exercises.length);
        const byId = new Map(p.exercises.map((e) => [e.id, e]));
        const history: Session[] = [];
        // Mức tham chiếu của mỗi "dòng" (bài + khoảng lần hay số giây): mức làm việc đã tập lần gần nhất, chưa ghi mức thì đề bài trước.
        const ref = new Map<string, number>();
        // Mỗi dòng: các lần đã tập (mọi hiệp xong chạm đỉnh không, mức làm việc), để kiểm luật bước lớn độc lập với engine.ts.
        const runs = new Map<string, { allTop: boolean; work: number | null }[]>();
        const key = (exercise: string, g: { reps?: [number, number]; sec?: number }) => `${exercise}|${g.reps ? g.reps.join('-') : `${g.sec}s`}`;
        const breakAt = int(rng, 3, 12);
        let date = '2026-12-14';
        for (let k = 0; k < 40; k++) {
          date = addDays(date, k === breakAt ? 15 : int(rng, 1, 3));
          const x = rng();
          const readiness: Readiness = x < 0.7 ? KHOE : x < 0.85 ? MET : dau(pick(rng, REGIONS));
          const next = nextSession(p, history, readiness, date, { planId: 'p1' });
          if (next.finished) break;

          let s: Session = {
            id: `s${seed}-${k}`,
            planId: 'p1',
            index: next.index,
            date,
            readiness,
            exercises: next.targets.map((t) => ({ ...prefillLog(t), row: t.row })),
            status: 'đang tập',
            startedAt: k,
          };
          // "Làm sau" và "Máy bận" ngẫu nhiên.
          if (s.exercises.length > 1 && rng() < 0.3) s = moveToEnd(s, int(rng, 0, s.exercises.length - 2));
          if (rng() < 0.25) {
            const li = int(rng, 0, s.exercises.length - 1);
            const alts = alternativesOf(p, s, li);
            const base = targetsForLogs(p, history, s)[li];
            if (alts.length && base) s = swapLog(s, li, swapTarget(p, history, base, alts[0].id, { readiness, today: date, why: 'máy bận' }, { planId: 'p1' }));
          }
          const targets = targetsForLogs(p, history, s);

          targets.forEach((t) => {
            if (!t) return;
            const e = byId.get(t.exercise)!;
            if (e.unit === 'thân') {
              expect(t.load).toBeNull();
              return;
            }
            if (t.load === null) return;
            checked++;
            expect(Number.isFinite(t.load)).toBe(true);
            if (e.step > 0) expect(t.load).toBeGreaterThanOrEqual(e.step - 1e-9);
            const before = ref.get(key(t.exercise, t));
            if (before === undefined || Math.abs(t.load - before) < 1e-9) return;
            const kinds = t.reasons.map((r) => r.kind);
            expect(kinds.some((kk) => kk === 'tăng' || kk === 'giảm' || kk === 'nghỉ dài' || kk === 'mức cũ')).toBe(true);
            expect(kinds).not.toContain('bước lớn');
            // Bước lớn (D-122): chỉ tăng khi hai lần gần nhất của dòng đều chạm đỉnh ở mức gốc trở lên.
            if (kinds.includes('tăng') && e.step / before > RULES.bigStepRatio) {
              const last = (runs.get(key(t.exercise, t)) ?? []).slice(-RULES.bigStepConfirm);
              expect(last).toHaveLength(RULES.bigStepConfirm);
              for (const r of last) {
                expect(r.allTop).toBe(true);
                expect(r.work).toBeGreaterThanOrEqual(before - 1e-9);
              }
              bigUps++;
            }
            if (kinds.includes('nghỉ dài')) {
              expect(t.load).toBeLessThanOrEqual(before + 1e-9);
              expect(t.load).toBeGreaterThanOrEqual((before - e.step) * RULES.longBreakMinFactor - 1e-9);
            } else {
              expect(Math.abs(t.load - before)).toBeLessThanOrEqual(e.step + 1e-9);
            }
          });

          // Người tập: bỏ bài, tập dở, đôi khi chạm đỉnh, đôi khi quên ghi mức.
          s = {
            ...s,
            status: 'xong',
            exercises: s.exercises.map((l, i) => {
              const t = targets[i];
              if (!t || rng() < 0.07) return { ...l, skipped: 'khác' as const };
              const topN = t.reps ? t.reps[1] : (t.sec ?? 30);
              const lo = t.reps ? t.reps[0] : (t.sec ?? 30);
              const noLoad = rng() < 0.04;
              const sets = l.sets.map((x) => ({ reps: rng() < 0.55 ? topN : Math.max(0, int(rng, lo - 2, topN)), load: noLoad ? null : x.load, done: rng() < 0.85 }));
              return { ...l, sets, effort: pick(rng, [0, 1, 2, 2] as const) as Effort };
            }),
          };
          history.push(s);
          s.exercises.forEach((l, i) => {
            const g = logGoal(p, s, i);
            const t = targets[i];
            if (!g || !t || l.skipped) return;
            const w = workLoad(l.sets.filter((x) => x.done));
            const kk = key(l.exercise, g);
            const doneSets = l.sets.filter((x) => x.done);
            const topN = g.reps ? g.reps[1] : (g.sec ?? 0);
            if (doneSets.length) runs.set(kk, [...(runs.get(kk) ?? []), { allTop: doneSets.every((x) => x.reps >= topN), work: w }]);
            if (w !== null) ref.set(kk, w);
            else if (t.load !== null && !ref.has(kk)) ref.set(kk, t.load);
          });
        }
      }
    }
    expect(checked).toBeGreaterThan(500);
    expect(bigUps).toBeGreaterThan(0);
    expect(Date.now() - t0).toBeLessThan(2000);
  });
});

// ——— v0.17.2 (đợt 3): bước lớn, ân hạn, đau lặp lại, mang mức theo tên, khởi động ———

describe('v0.17.2: bước lớn cần đủ đỉnh hai buổi, buổi đầu sau khi tăng được hụt ít', () => {
  const P = plan([day('A', [item('dap-dui', { load: 40 })])], { weeks: 6 });
  const at = (history: Session[], p: Plan = P) => nextSession(p, history, KHOE, addDays(BASE, 2 * history.length)).targets[0];
  const reps = (load: number, ...r: number[]) => log('dap-dui', r.map((x) => [x, load] as [number, number]));

  it('isBigStep: bước chia mức lớn hơn 12%', () => {
    expect(isBigStep(5, 40)).toBe(true);
    expect(isBigStep(5, 45)).toBe(false);
    expect(isBigStep(6, 50)).toBe(false);
    expect(isBigStep(1, 7)).toBe(true);
    expect(isBigStep(0, 10)).toBe(false);
    expect(isBigStep(5, 0)).toBe(false);
    expect(isBigStep(Number.NaN, 10)).toBe(false);
  });

  it('40 kg bước 5: một buổi đủ đỉnh thì giữ, hai buổi thì tăng', () => {
    expect(at([session(0, [hit('dap-dui', 40)])])).toMatchObject({
      load: 40,
      reasons: [{ kind: 'bước lớn', text: 'Giữ 40 kg: bước 5 kg là bước lớn, cần đủ đỉnh hai buổi liền' }],
    });
    expect(at([session(0, [hit('dap-dui', 40)]), session(1, [hit('dap-dui', 40)])])).toMatchObject({
      load: 45,
      reasons: [{ kind: 'tăng', text: 'Tăng 5 kg: hai buổi liền đủ 3 × 12 (bước lớn)' }],
    });
  });

  it('chưa đủ đỉnh thì không nói chuyện bước lớn', () => {
    expect(at([session(0, [reps(40, 12, 11, 10)])])).toMatchObject({ load: 40, reasons: [] });
  });

  it('buổi đầu sau bước tăng lớn hụt 1–2 lần: chưa tính, buổi sau giữ mức và nói vì sao', () => {
    const h = [session(0, [hit('dap-dui', 40)]), session(1, [hit('dap-dui', 40)]), session(2, [reps(45, 11, 9, 8)]), session(3, [reps(45, 10, 9, 9)])];
    expect(at(h.slice(0, 2)).load).toBe(45);
    expect(at(h.slice(0, 3))).toMatchObject({ load: 45, reasons: [] });
    expect(at(h)).toMatchObject({ load: 45, reasons: [{ kind: 'bước lớn', text: 'Giữ 45 kg: buổi đầu sau khi tăng bước lớn được hụt tới 2 lần' }] });
    // Hụt thêm buổi nữa: hai buổi liền hụt mà không còn ân hạn → giảm.
    expect(at([...h, session(4, [reps(45, 10, 9, 8)])])).toMatchObject({ load: 40, reasons: [{ kind: 'giảm' }] });
    // Nghỉ dài: chỉ lý do của nghỉ dài, không kèm "Giữ 45 kg" trái nghĩa.
    const back = nextSession(P, h, KHOE, addDays(h[3].date, 20)).targets[0];
    expect(back.reasons.map((r) => r.kind)).toEqual(['nghỉ dài']);
  });

  it('buổi đầu hụt quá 2 lần, hoặc bước tăng không lớn: không có ân hạn', () => {
    const deep = [session(0, [hit('dap-dui', 40)]), session(1, [hit('dap-dui', 40)]), session(2, [reps(45, 11, 9, 7)]), session(3, [reps(45, 10, 9, 9)])];
    expect(at(deep)).toMatchObject({ load: 40, reasons: [{ kind: 'giảm' }] });
    const small = plan([day('A', [item('dap-dui', { load: 60 })])], { weeks: 6 });
    const h = [session(0, [hit('dap-dui', 60)]), session(1, [reps(65, 11, 9, 8)]), session(2, [reps(65, 10, 9, 9)])];
    expect(at(h, small)).toMatchObject({ load: 60, reasons: [{ kind: 'giảm' }] });
  });

  it('bài giữ tư thế (giây) không có ân hạn', () => {
    const p = plan([day('A', [item('xach-ta', { reps: undefined, sec: 30, load: 10 })])], { weeks: 6 });
    const x = (load: number, ...secs: number[]) => log('xach-ta', secs.map((v) => [v, load] as [number, number]));
    const h = [session(0, [x(10, 30, 30, 30)]), session(1, [x(10, 30, 30, 30)]), session(2, [x(12.5, 30, 29, 29)]), session(3, [x(12.5, 30, 29, 28)])];
    expect(at(h, p)).toMatchObject({ load: 10, reasons: [{ kind: 'giảm' }] });
  });
});

describe('v0.17.2: đau cùng một vùng nhiều buổi liền', () => {
  const P = plan([day('A', [item('dap-dui'), item('ep-nguc', { load: 30 })])]);
  const s = (i: number, readiness: Readiness, p: Partial<Session> = {}) => session(i, [], { readiness, ...p });

  it('hai buổi đã xong liền đau gối: nextSession có painAlert kèm ngày', () => {
    const h = [s(0, KHOE), s(1, dau('gối')), s(2, dau('gối', 'vai'))];
    expect(painStreak(h, 'gối')).toBe(2);
    expect(painStreak(h, 'vai')).toBe(1);
    expect(nextSession(P, h, KHOE, addDays(BASE, 6)).painAlert).toEqual({ region: 'gối', sessions: 2, dates: [addDays(BASE, 2), addDays(BASE, 4)] });
    expect(RULES.painAlertSessions).toBe(2);
  });

  it('một buổi, hay hai buổi không liền nhau: không có painAlert (không có cả trường)', () => {
    expect('painAlert' in nextSession(P, [s(0, dau('gối'))], KHOE, BASE)).toBe(false);
    expect(nextSession(P, [s(0, dau('gối')), s(1, MET), s(2, dau('gối'))], KHOE, BASE).painAlert).toBeUndefined();
  });

  it('câu trả lời hôm nay và buổi đang tập không tính', () => {
    expect(nextSession(P, [s(0, dau('gối'))], dau('gối'), BASE).painAlert).toBeUndefined();
    expect(painStreak([s(0, dau('gối')), s(1, dau('gối'), { status: 'đang tập' })], 'gối')).toBe(1);
  });

  it('chuỗi dài nhất thắng; bằng nhau thì theo thứ tự vùng cố định', () => {
    const h = [s(0, dau('gối', 'vai')), s(1, dau('gối', 'vai')), s(2, dau('vai'))];
    expect(painAlertOf(h)).toMatchObject({ region: 'vai', sessions: 3 });
    expect(painAlertOf(h.slice(0, 2))).toMatchObject({ region: 'vai', sessions: 2 });
  });

  it('đau tính trên mọi lịch, theo ngày; chu kỳ đã xong vẫn báo', () => {
    const otherPlan = s(9, dau('lưng dưới'), { id: 'o', planId: 'p0', date: addDays(BASE, -2) });
    const mine = [s(0, dau('lưng dưới'))];
    expect(painStreak([otherPlan, ...mine], 'lưng dưới', { planId: 'p1' })).toBe(2);
    expect(painStreak([otherPlan, ...mine], 'lưng dưới', { planId: 'p0' })).toBe(2);
    const short = plan([day('A', [item('dap-dui')])], { weeks: 1, schedule: { daysPerWeek: 2, weekdays: [] } });
    const r = nextSession(short, [s(0, dau('cổ')), s(1, dau('cổ'))], KHOE, addDays(BASE, 4));
    expect(r.finished).toBe(true);
    expect(r.painAlert).toMatchObject({ region: 'cổ', sessions: 2 });
  });
});

describe('v0.17.2: mang mức sang khi Claude đổi mã bài nhưng giữ tên', () => {
  const OLD_EX = [...EXERCISES.filter((e) => e.id !== 'keo-xo'), ex('keo-xo-may', 'Kéo xô máy', { unit: 'nấc', step: 1 })];
  const P_OLD = plan([day('A', [item('keo-xo-may', { load: 7 })])], { exercises: OLD_EX });
  const P_NEW = plan([day('A', [item('keo-xo', { load: null })])]);
  const old = session(3, [log('keo-xo-may', rep(3, 12, 8))], { id: 'old', planId: 'p0', date: addDays(BASE, -5) });
  const scope = (oldPlan: Plan) => ({ planId: 'p1', plans: [{ id: 'p0', plan: oldPlan }, { id: 'p1', plan: P_NEW }] });

  it('cùng tên (bỏ dấu), cùng dụng cụ và đơn vị, tên duy nhất: lấy mức của bài cũ', () => {
    expect(nextSession(P_NEW, [old], KHOE, BASE, scope(P_OLD)).targets[0]).toMatchObject({ load: 8, reasons: [{ kind: 'mức cũ' }] });
    const plain = plan([day('A', [item('keo-xo-may', { load: 7 })])], { exercises: OLD_EX.map((e) => (e.id === 'keo-xo-may' ? { ...e, name: 'keo xo  MAY' } : e)) });
    expect(nextSession(P_NEW, [old], KHOE, BASE, scope(plain)).targets[0].load).toBe(8);
  });

  it('khác đơn vị, khác dụng cụ, tên trùng hai bài, hay mã cũ đang là bài khác của lịch mới: để trống', () => {
    const variant = (patch: Partial<Exercise>, extra: Exercise[] = []) =>
      plan([day('A', [item('keo-xo-may', { load: 7 })])], { exercises: [...OLD_EX.map((e) => (e.id === 'keo-xo-may' ? { ...e, ...patch } : e)), ...extra] });
    expect(nextSession(P_NEW, [old], KHOE, BASE, scope(variant({ unit: 'kg', step: 5 }))).targets[0].load).toBeNull();
    expect(nextSession(P_NEW, [old], KHOE, BASE, scope(variant({ equipment: 'cáp' }))).targets[0].load).toBeNull();
    expect(nextSession(P_NEW, [old], KHOE, BASE, scope(variant({}, [ex('keo-xo-2', 'Kéo xô máy', { unit: 'nấc', step: 1 })]))).targets[0].load).toBeNull();
    const clash = plan([day('A', [item('keo-xo', { load: null })])], { exercises: [...EXERCISES, ex('keo-xo-may', 'Kéo xô ngồi', { unit: 'nấc', step: 1 })] });
    expect(nextSession(clash, [old], KHOE, BASE, { planId: 'p1', plans: [{ id: 'p0', plan: P_OLD }, { id: 'p1', plan: clash }] }).targets[0].load).toBeNull();
  });
});

describe('v0.17.2: gợi ý khởi động', () => {
  const t = (p: Partial<Target>): Target => ({ exercise: 'x', planned: 'x', sets: 3, reps: [10, 12], load: 60, unit: 'kg', restSec: 90, previous: [], reasons: [], ...p });

  it('một nửa mức, làm tròn tới bước của máy', () => {
    expect(warmupHint(t({}), { step: 5 }, true)).toBe('Khởi động: 1 hiệp 30 kg × 10');
    expect(warmupHint(t({ load: 65 }), { step: 5 }, true)).toBe('Khởi động: 1 hiệp 35 kg × 10');
    expect(warmupHint(t({ load: 7, unit: 'nấc' }), { step: 1 }, true)).toBe('Khởi động: 1 hiệp nấc 4 × 10');
    expect(warmupHint(t({ load: 22.5 }), { step: 2.5 }, true)).toBe('Khởi động: 1 hiệp 12,5 kg × 10');
    expect(warmupHint(t({ load: 7.5 }), { step: 5 }, true)).toBe('Khởi động: 1 hiệp 5 kg × 10');
    expect(warmupHint(t({ load: 61.7 }), { step: 0 }, true)).toBe('Khởi động: 1 hiệp 31 kg × 10');
  });

  it('không gợi ý: không phải bài đầu của vùng, thân người, chưa có mức, bài giữ, hay mức khởi động không nhẹ hơn', () => {
    expect(warmupHint(t({}), { step: 5 }, false)).toBeNull();
    expect(warmupHint(t({ unit: 'thân', load: null }), { step: 0 }, true)).toBeNull();
    expect(warmupHint(t({ load: null }), { step: 5 }, true)).toBeNull();
    expect(warmupHint(t({ load: 0 }), { step: 5 }, true)).toBeNull();
    expect(warmupHint(t({ reps: undefined, sec: 30 }), { step: 5 }, true)).toBeNull();
    expect(warmupHint(t({ load: 5 }), { step: 5 }, true)).toBeNull();
  });

  it('firstOfRegion: bài có vùng chưa ai chạm tới; bài không vùng chỉ khi đứng đầu', () => {
    expect(firstOfRegion([{ regions: ['gối', 'hông'] }, { regions: ['gối'] }, { regions: ['vai'] }, { regions: ['gối', 'vai', 'cổ tay'] }, { regions: [] }])).toEqual([true, false, true, true, false]);
    expect(firstOfRegion([{ regions: [] }, { regions: ['gối'] }])).toEqual([true, true]);
  });

  it('warmupHints theo đề bài của buổi', () => {
    const p = plan([day('A', [item('dap-dui', { load: 60 }), item('cuon-dui', { load: 30 }), item('ep-nguc', { load: 30 }), item('hit-dat', { load: null })])]);
    expect(warmupHints(p, nextSession(p, [], KHOE, BASE).targets)).toEqual(['Khởi động: 1 hiệp 30 kg × 10', null, 'Khởi động: 1 hiệp 15 kg × 10', null]);
  });
});

describe('v0.17.2 sửa sau soát chéo: mang mức theo đúng khoảng lần', () => {
  // Lịch cũ có Đạp đùi hai dòng: 12–15 (50 kg) ở buổi A và 6–8 (80 kg) ở buổi B; buổi mới nhất là buổi nặng.
  const OLD = plan([day('A', [item('dap-dui', { reps: [12, 15], load: 50 })]), day('B', [item('dap-dui', { reps: [6, 8], load: 80 })])]);
  const hist = [
    session(0, [log('dap-dui', rep(3, 13, 50))], { id: 'o0', planId: 'p0', date: addDays(BASE, -6) }),
    session(1, [log('dap-dui', rep(3, 7, 80))], { id: 'o1', planId: 'p0', date: addDays(BASE, -4) }),
  ];
  const carry = (reps: [number, number] | undefined, sec?: number, history: Session[] = hist, old: Plan = OLD) => {
    const p = plan([day('A', [item('dap-dui', { reps, sec, load: null })])]);
    return nextSession(p, history, KHOE, BASE, { planId: 'p1', plans: [{ id: 'p0', plan: old }, { id: 'p1', plan: p }] }).targets[0];
  };

  it('cùng khoảng lần thắng buổi mới hơn ở khoảng khác', () => {
    expect(carry([12, 15])).toMatchObject({ load: 50, reasons: [{ kind: 'mức cũ', text: 'Mức từ chu kỳ trước' }] });
    expect(carry([6, 8])).toMatchObject({ load: 80, reasons: [{ kind: 'mức cũ', text: 'Mức từ chu kỳ trước' }] });
  });

  it('không có khoảng trùng: lấy khoảng gần nhất nếu cách không quá 2 lần, lý do nói khoảng đó', () => {
    expect(carry([10, 12])).toMatchObject({ load: 50, reasons: [{ kind: 'mức cũ', text: 'Mức từ chu kỳ trước (khi tập 12–15 lần)' }] });
    expect(carry([8, 10])).toMatchObject({ load: 80, reasons: [{ kind: 'mức cũ', text: 'Mức từ chu kỳ trước (khi tập 6–8 lần)' }] });
    expect(RULES.carryRepsGap).toBe(2);
  });

  it('khoảng cách xa hơn, hay bài giữ (giây) khác số giây: để trống, app hỏi mức', () => {
    const heavyOnly = [hist[1]];
    expect(carry([12, 15], undefined, heavyOnly)).toMatchObject({ load: null, reasons: [] });
    expect(carry(undefined, 30)).toMatchObject({ load: null, reasons: [] });
  });
});

describe('v0.17.2 sửa sau soát chéo: đau không đếm trùng buổi của lịch cũ', () => {
  it('hai bản đã xong của cùng một buổi lịch cũ chỉ tính một buổi', () => {
    const a = session(4, [], { id: 'a', planId: 'p0', readiness: dau('gối'), date: addDays(BASE, -2), startedAt: 1 });
    const b = { ...a, id: 'b', startedAt: 2 };
    expect(painStreak([a, b], 'gối', { planId: 'p1' })).toBe(1);
    expect(painAlertOf([a, b], { planId: 'p1' })).toBeNull();
    const c = session(5, [], { id: 'c', planId: 'p0', readiness: dau('gối'), date: addDays(BASE, -1) });
    expect(painStreak([a, b, c], 'gối', { planId: 'p1' })).toBe(2);
  });
});

// ——— rt1: nghỉ dài theo từng bài (buổi B, C của tuần quay lại) ———

describe('nghỉ dài theo từng bài: bài của buổi B, C cũng giảm một lần, ở lần tập lại đầu tiên', () => {
  // Lịch A/B, 2 buổi mỗi tuần; Xách tạ bước 2,5 kg. Tập tới 15/10 rồi nghỉ 24 ngày, quay lại 08/11 bằng buổi A.
  const P = plan([day('A', [item('dap-dui')]), day('B', [item('xach-ta', { load: 40 }), item('hit-dat', { reps: [8, 12], load: null })])], {
    weeks: 8,
    schedule: { daysPerWeek: 2, weekdays: [1, 4] },
  });
  const at = (index: number, date: string, exercises: ExerciseLog[]) => session(index, exercises, { date });
  const before = [
    at(0, '2026-10-05', [hit('dap-dui', 60)]),
    at(1, '2026-10-08', [hit('xach-ta', 40), hit('hit-dat', null)]),
    at(2, '2026-10-12', [hit('dap-dui', 60)]),
    at(3, '2026-10-15', [hit('xach-ta', 40), hit('hit-dat', null)]),
  ];
  const back = at(4, '2026-11-08', [hit('dap-dui', 55)]);

  it('buổi B hai ngày sau buổi quay lại: không TĂNG theo buổi 26 ngày trước mà giảm, lý do nói đúng kỳ nghỉ', () => {
    expect(nextSession(P, before, KHOE, '2026-11-08').targets[0]).toMatchObject({ load: 55, reasons: [{ kind: 'nghỉ dài', text: 'Giảm còn 55 kg: nghỉ 24 ngày' }] });
    const [y, push] = nextSession(P, [...before, back], KHOE, '2026-11-10').targets;
    expect(y).toMatchObject({ exercise: 'xach-ta', load: 35, reasons: [{ kind: 'nghỉ dài', text: 'Giảm còn 35 kg: nghỉ 24 ngày' }] });
    // Bài thân người chưa tập lại sau kỳ nghỉ: không mời thử biến thể khó hơn.
    expect(push.reasons).toEqual([]);
  });

  it('mỗi bài giảm đúng một lần: tập rồi thì các buổi sau đi tiếp từ mức đã giảm; bài bỏ ở buổi quay lại thì giảm ở lần sau, vẫn từ mức cũ', () => {
    const h = [...before, back, at(5, '2026-11-10', [hit('xach-ta', 35), hit('hit-dat', null)])];
    expect(nextSession(P, h, KHOE, '2026-11-12').targets[0]).toMatchObject({ exercise: 'dap-dui', load: 60, reasons: [{ kind: 'tăng' }] });
    const h2 = [...h, at(6, '2026-11-12', [hit('dap-dui', 60)])];
    expect(nextSession(P, h2, KHOE, '2026-11-15').targets[0]).toMatchObject({ exercise: 'xach-ta', load: 37.5, reasons: [{ kind: 'tăng' }] });
    const skipped = [...before, at(4, '2026-11-08', [{ ...hit('dap-dui', 55), skipped: 'khác' }]), at(5, '2026-11-10', [hit('xach-ta', 35)])];
    expect(nextSession(P, skipped, KHOE, '2026-11-12').targets[0]).toMatchObject({ load: 55, reasons: [{ kind: 'nghỉ dài', text: 'Giảm còn 55 kg: nghỉ 24 ngày' }] });
  });

  it('nghỉ 10 ngày thì chưa phải nghỉ dài, dù bài của buổi B đã 17 ngày chưa tập (giữ ngưỡng 14 ngày)', () => {
    const h = [...before, at(4, '2026-10-25', [hit('dap-dui', 60)])];
    expect(nextSession(P, h, KHOE, '2026-11-01').targets[0]).toMatchObject({ exercise: 'xach-ta', load: 42.5, reasons: [{ kind: 'tăng' }] });
  });

  it('lịch xoay vòng thưa (ba buổi, mỗi tuần một buổi): bài 21 ngày mới tập lại mà người tập không nghỉ thì không giảm', () => {
    const slow = plan([day('A', [item('dap-dui')]), day('B', [item('xach-ta', { load: 40 })]), day('C', [item('ep-nguc', { load: 40 })])], {
      weeks: 12,
      schedule: { daysPerWeek: 1, weekdays: [1] },
    });
    const h = [at(0, '2026-10-05', [hit('dap-dui', 60)]), at(1, '2026-10-12', [hit('xach-ta', 40)]), at(2, '2026-10-19', [hit('ep-nguc', 40)]), at(3, '2026-10-26', [hit('dap-dui', 65)])];
    expect(nextSession(slow, h, KHOE, '2026-11-02').targets[0]).toMatchObject({ exercise: 'xach-ta', load: 42.5, reasons: [{ kind: 'tăng' }] });
  });

  it('một bài hai dòng ở hai buổi (6–8 nặng, 12–15 nhẹ): dòng nhẹ cũng giảm ở lần tập lại đầu tiên của chính nó', () => {
    const two = plan([day('A', [item('dap-dui', { reps: [6, 8], load: 80 })]), day('B', [item('dap-dui', { reps: [12, 15], load: 50 })])], {
      weeks: 8,
      schedule: { daysPerWeek: 2, weekdays: [1, 4] },
    });
    const h = [at(0, '2026-10-12', [log('dap-dui', rep(3, 8, 80))]), at(1, '2026-10-15', [log('dap-dui', rep(3, 15, 50))])];
    expect(nextSession(two, h, KHOE, '2026-11-08').targets[0]).toMatchObject({ load: 70, reasons: [{ kind: 'nghỉ dài' }] });
    const light = nextSession(two, [...h, at(2, '2026-11-08', [log('dap-dui', rep(3, 8, 70))])], KHOE, '2026-11-10').targets[0];
    expect(light).toMatchObject({ load: 45, reasons: [{ kind: 'nghỉ dài', text: 'Giảm còn 45 kg: nghỉ 24 ngày' }] });
  });

  it('tập lịch khác sau kỳ nghỉ mà không có bài này: bài này vẫn giảm khi quay về lịch cũ', () => {
    const P1 = plan([day('A', [item('dap-dui')])]);
    const mine = [session(0, [hit('dap-dui', 60)])];
    const other = (index: number, date: string) => session(index, [hit('ep-nguc', 40)], { id: `o${index}`, planId: 'p2', date, startedAt: 90_000 + index });
    const t = nextSession(P1, [...mine, other(0, addDays(BASE, 42)), other(1, addDays(BASE, 43))], KHOE, addDays(BASE, 44), { planId: 'p1' }).targets[0];
    expect(t).toMatchObject({ load: 55, reasons: [{ kind: 'nghỉ dài', text: 'Giảm còn 55 kg: nghỉ 42 ngày' }] });
  });

  it('mô phỏng tuần quay lại (lịch A/B/C, 3 buổi mỗi tuần, nghỉ 24 ngày): mỗi dòng giảm đúng một lần, không dòng nào tăng trước khi giảm', () => {
    const abc = plan(
      [
        day('A', [item('dap-dui'), item('xach-ta', { load: 20 })]),
        day('B', [item('ep-nguc', { load: 40 })]),
        day('C', [item('keo-xo', { load: 7 }), item('dap-dui', { reps: [6, 8], load: 80 })]),
      ],
      { weeks: 8 },
    );
    const h: Session[] = [];
    const cuts = new Map<string, number>();
    let date = '2026-10-05';
    for (let k = 0; k < 12; k++) {
      if (k > 0) date = addDays(date, k === 6 ? 24 : k % 3 === 0 ? 3 : 2);
      const n = nextSession(abc, h, KHOE, date);
      for (const t of n.targets) {
        const key = `${t.exercise}|${t.reps?.join('-')}`;
        const kinds = t.reasons.map((r) => r.kind);
        if (kinds.includes('nghỉ dài')) cuts.set(key, (cuts.get(key) ?? 0) + 1);
        if (k >= 6 && !cuts.has(key)) expect(kinds).not.toContain('tăng');
      }
      h.push(session(n.index, n.targets.map((t) => log(t.exercise, rep(t.sets, t.reps![1], t.load), { row: t.row })), { date }));
    }
    expect(Object.fromEntries(cuts)).toEqual({ 'dap-dui|10-12': 1, 'xach-ta|10-12': 1, 'ep-nguc|10-12': 1, 'keo-xo|10-12': 1, 'dap-dui|6-8': 1 });
  });
});

// ——— Chặng 1 (ghi buổi tập): hiệp thêm không bao giờ đổi buổi sau ———

describe('chặng 1: hiệp luật chấm (ruleSets) và hiệp thêm', () => {
  const at = (history: Session[], p: Plan = plan()) => nextSession(p, history, KHOE, addDays(BASE, 2 * history.length)).targets[0];
  const extra = (reps: number, load: number | null, done = true): SetLog => ({ reps, load, done, extra: true });
  const withSets = (l: ExerciseLog, more: SetLog[]): ExerciseLog => ({ ...l, sets: [...l.sets, ...more] });

  it('ruleSets: hiệp đã tích, không phải hiệp thêm, loại thường; dữ liệu hỏng không lỗi', () => {
    const sets: SetLog[] = [
      { reps: 12, load: 60, done: true },
      { reps: 11, load: 60, done: false },
      { reps: 8, load: 60, done: true, extra: true },
      { reps: 10, load: 30, done: true, kind: 'khởi động' },
      { reps: 10, load: 60, done: true, kind: 'thường' },
      { reps: 6, load: 40, done: true, kind: 'drop' },
      { reps: 9, load: 60, done: true, kind: 'kiệt' },
      { reps: 7, load: 60, done: true, extra: false },
    ];
    expect(ruleSets({ sets }).map((s) => s.reps)).toEqual([12, 10, 7]);
    expect(ruleSets({ sets: undefined as unknown as SetLog[] })).toEqual([]);
    expect(ruleSets(undefined as unknown as ExerciseLog)).toEqual([]);
    expect(ruleSets({ sets: [null as unknown as SetLog, { reps: 5, load: null, done: true }] })).toEqual([{ reps: 5, load: null, done: true }]);
  });

  it('dropUntouchedExtras: bỏ hiệp thêm chưa tích và chưa sửa; giữ hiệp thêm đã tích hay đã sửa và mọi hiệp đề bài', () => {
    const base = log('dap-dui', [[12, 60], [12, 60]]);
    const l = withSets(base, [{ reps: 12, load: 60, done: false }, extra(12, 60, false), extra(9, 60), { ...extra(10, 60, false), entered: true }]);
    expect(dropUntouchedExtras(l).sets).toEqual([...base.sets, { reps: 12, load: 60, done: false }, extra(9, 60), { ...extra(10, 60, false), entered: true }]);
    // Không có gì để bỏ: trả lại đúng nhật ký đưa vào.
    expect(dropUntouchedExtras(base)).toBe(base);
    expect(dropUntouchedExtras({ exercise: 'x', planned: 'x', sets: [] })).toEqual({ exercise: 'x', planned: 'x', sets: [] });
  });

  it('hiệp thêm đủ đỉnh không bù cho hiệp đề bài chưa tích: không tăng', () => {
    const l = log('dap-dui', [[12, 60], [12, 60]]);
    const s = session(0, [withSets(l, [{ reps: 12, load: 60, done: false }, extra(12, 60)])]);
    expect(at([s])).toMatchObject({ load: 60, reasons: [] });
  });

  it('hiệp thêm hụt đáy không làm GIẢM; hiệp thêm nặng hơn không đổi mức làm việc; "Lần trước" không có hiệp thêm', () => {
    // Hai buổi đủ đỉnh ở 60 kg, mỗi buổi thêm 4 hiệp 80 kg × 5: tính cả thì mức làm việc 80 và hụt đáy hai buổi liền.
    const h = [session(0, [withSets(hit('dap-dui', 60), [extra(5, 80), extra(5, 80), extra(5, 80), extra(5, 80)])]), session(1, [withSets(hit('dap-dui', 65), [extra(4, 90), extra(4, 90), extra(4, 90), extra(4, 90)])])];
    const t = at(h);
    expect(t).toMatchObject({ load: 70, reasons: [{ kind: 'tăng', text: 'Tăng 5 kg: buổi trước đủ 3 × 12' }] });
    expect(t.previous).toEqual(rep(3, 12, 65).map(([reps, load]) => ({ reps, load, done: true })));
    expect(t).toEqual(at([session(0, [hit('dap-dui', 60)]), session(1, [hit('dap-dui', 65)])]));
  });

  it('bài chỉ có hiệp thêm được tích: không phải một lần tập của bài', () => {
    const l: ExerciseLog = { exercise: 'dap-dui', planned: 'dap-dui', sets: [{ reps: 12, load: 70, done: false }, extra(12, 70)], effort: 1 };
    expect(at([session(0, [hit('dap-dui', 60)]), session(1, [l])])).toEqual(at([session(0, [hit('dap-dui', 60)]), session(1, [{ ...l, sets: [l.sets[0]] }])]));
  });

  it('mức mang từ lịch khác không lấy hiệp thêm', () => {
    const P2 = plan([day('A', [item('dap-dui', { load: null })])]);
    const plans = [
      { id: 'p1', plan: plan() },
      { id: 'p2', plan: P2 },
    ];
    const old = session(5, [withSets(log('dap-dui', rep(3, 12, 70)), [extra(8, 90), extra(8, 90), extra(8, 90), extra(8, 90)])], { id: 'old', planId: 'p1', date: addDays(BASE, -10) });
    expect(nextSession(P2, [old], KHOE, BASE, { planId: 'p2', plans }).targets[0]).toMatchObject({ load: 70, reasons: [{ kind: 'mức cũ' }] });
  });

  it('thuộc tính: thêm hiệp thêm bất kỳ vào lịch sử không đổi nextSession hay swapTarget (ngẫu nhiên có hạt giống)', () => {
    const rng = mulberry32(20261216);
    const sprinkle = (h: readonly Session[]): Session[] =>
      h.map((s) => ({
        ...s,
        exercises: s.exercises.map((l) =>
          rng() < 0.5
            ? l
            : withSets(
                l,
                Array.from({ length: int(rng, 1, 4) }, () => ({
                  reps: int(rng, 0, 30),
                  load: rng() < 0.1 ? null : int(rng, 0, 200),
                  done: rng() < 0.8,
                  extra: true,
                  ...(rng() < 0.3 ? { entered: true } : {}),
                  ...(rng() < 0.2 ? { kind: pick(rng, ['thường', 'khởi động', 'drop', 'kiệt'] as const) } : {}),
                })),
              ),
        ),
      }));
    let cases = 0;
    for (let n = 0; n < 150; n++) {
      const p = randomPlan(rng);
      const history: Session[] = [];
      let date = '2026-01-05';
      for (let step = 0; step < 25; step++) {
        date = addDays(date, rng() < 0.1 ? int(rng, 15, 40) : int(rng, 1, 5));
        const readiness = randomReadiness(rng);
        const r = nextSession(p, history, readiness, date);
        const withExtra = sprinkle(history);
        expect(nextSession(p, withExtra, readiness, date)).toEqual(r);
        const t = r.targets[0];
        if (t) {
          const ctx = { readiness, today: date, why: pick(rng, ['máy bận', 'đau'] as const) };
          const to = pick(rng, p.exercises).id;
          expect(swapTarget(p, withExtra, t, to, ctx)).toEqual(swapTarget(p, history, t, to, ctx));
        }
        cases++;
        if (r.finished) break;
        history.push(session(r.index, r.targets.map((x) => ({ ...perform(rng, p, x), row: x.row })), { id: `x${n}-${step}`, date, readiness, startedAt: step }));
      }
    }
    expect(cases).toBeGreaterThanOrEqual(1000);
  });
});

describe('chặng 1: bài lấy từ kho (không có trong lịch)', () => {
  const noPlank = EXERCISES.filter((e) => e.id !== 'plank');

  it('mục tiêu theo hình kho cùng mã: bài giữ thay dòng có lần thì tính bằng giây, bài hai tư thế thay dòng giữ thì tính bằng lần', () => {
    const p = plan([day('A', [item('dap-dui'), item('xach-ta', { reps: undefined, sec: 40, load: 20 })])], { exercises: noPlank });
    const s = session(0, [log('plank', rep(3, 35, null), { planned: 'dap-dui', row: 0 }), log('goblet-squat', rep(3, 10, 12), { planned: 'xach-ta', row: 1 })]);
    expect(logGoal(p, s, 0)).toEqual({ sets: 3, sec: 30 });
    expect(logGoal(p, s, 1)).toEqual({ sets: 3, reps: [8, 12] });
    // Mã không có trong kho: như trước, theo dòng lịch.
    expect(logGoal(p, session(0, [log('khong-co', rep(3, 10, 12), { planned: 'dap-dui', row: 0 })]), 0)).toEqual({ sets: 3, reps: [10, 12] });
  });

  it('dòng lịch đã đổi sang bài kho không tăng, và không làm tăng bài theo lịch', () => {
    const p = plan([day('A', [item('dap-dui')])]);
    const h = [session(0, [hit('dap-dui', 60)]), session(1, [hit('goblet-squat', 60, { planned: 'dap-dui', row: 0 })])];
    // Lần tập gần nhất của Đạp đùi vẫn là buổi 0: buổi 1 tập bài khác.
    expect(at2(p, h)).toMatchObject({ exercise: 'dap-dui', load: 65, previous: rep(3, 12, 60).map(([reps, load]) => ({ reps, load, done: true })) });
  });
});

const at2 = (p: Plan, history: Session[]) => nextSession(p, history, KHOE, addDays(BASE, 2 * history.length)).targets[0];
