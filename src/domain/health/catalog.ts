/**
 * Kho hình bài tập có sẵn của app (D-120): 30 bài, mỗi bài một SVG hai tư thế (đầu trái, cuối phải).
 * Thuần: không đụng React, Dexie hay DOM. Hình được vẽ ra từ dữ liệu bằng `drawExercise`,
 * không gõ tay chuỗi SVG, để cả bộ cùng một nét và cùng một hệ màu.
 */
import type { CatalogEntry, Equipment, Muscle, Region } from './types';

type Pt = readonly [number, number];
/** Điểm toạ độ, hoặc tên khớp đã khai ở `Pose.j`. */
type Ref = Pt | string;
/** Hình chữ nhật [x, y, rộng, cao]: dùng cho quả tạ đơn. */
type Rect = readonly [number, number, number, number];

/**
 * Một tư thế, vẽ trong hệ toạ độ 0–120; tư thế thứ hai tự dịch sang phải 120.
 * `j` đặt tên các khớp để bài kiểm tra so độ dài đoạn xương giữa hai tư thế.
 */
interface Pose {
  j?: Record<string, Pt>;
  /** Tâm đầu (hình tròn r = 9). */
  head: Pt;
  /** Các đường gấp khúc của người. */
  body: Ref[][];
  /** Khung máy riêng của tư thế này (thêm vào khung chung). */
  frame?: Pt[][];
  /** Dây cáp: nét mảnh cùng màu khung. */
  thin?: Pt[][];
  /** Phần chuyển động mà tay chân tác động (xanh, nét 7). */
  move?: Pt[][];
  /** Quả tạ đơn (hình chữ nhật xanh đặc). */
  bells?: Rect[];
}

export interface DrawSpec {
  /** Khung máy hoặc ghế chung của hai tư thế. */
  frame?: Pt[][];
  /** Một tư thế: vẽ giữa hình, không mũi tên (bài giữ tư thế). */
  poses: readonly [Pose] | readonly [Pose, Pose];
  /** Tâm mũi tên giữa hai tư thế; mặc định [115, 44]. */
  arrow?: Pt;
  /** Các đoạn xương (tên hai khớp) phải giữ độ dài giữa hai tư thế. */
  limbs?: readonly (readonly [string, string])[];
}

const INK = '#17172B';
const FRAME = '#A5A7B8';
const GREEN = '#0F7553';
const FLOOR = '#DFDCD4';
const ROUND = 'stroke-linecap="round" stroke-linejoin="round"';

/** Số nguyên hoặc một chữ số thập phân, để chuỗi ổn định từng byte. */
const n = (v: number): string => String(Math.round(v * 10) / 10 + 0);

function resolve(p: Ref, j: Record<string, Pt>, dx: number): Pt {
  if (typeof p === 'string') {
    const q = j[p];
    if (!q) throw new Error(`Khớp không có: ${p}`);
    return [q[0] + dx, q[1]];
  }
  return [p[0] + dx, p[1]];
}

function path(lines: readonly Ref[][], j: Record<string, Pt>, dx: number): string {
  return lines
    .map((l) =>
      l
        .map((p, i) => {
          const [x, y] = resolve(p, j, dx);
          return `${i ? 'L' : 'M'}${n(x)} ${n(y)}`;
        })
        .join(''),
    )
    .join('');
}

/** Vẽ một bài từ dữ liệu thành chuỗi SVG (khung nhìn 240 × 140, nền trong suốt, không chữ). */
export function drawExercise(spec: DrawSpec): string {
  const single = spec.poses.length === 1;
  let frame = '';
  let thin = '';
  let body = '';
  let heads = '';
  let move = '';
  let bells = '';
  spec.poses.forEach((pose, i) => {
    const dx = single ? 60 : i * 120;
    const j = pose.j ?? {};
    const f = [...(spec.frame ?? []), ...(pose.frame ?? [])];
    frame += path(f, j, dx);
    thin += path(pose.thin ?? [], j, dx);
    body += path(pose.body, j, dx);
    const [hx, hy] = resolve(pose.head, j, dx);
    heads += `<circle cx="${n(hx)}" cy="${n(hy)}" r="9" fill="${INK}"/>`;
    move += path(pose.move ?? [], j, dx);
    for (const [x, y, w, h] of pose.bells ?? []) {
      bells += `<rect x="${n(x + dx)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="3" fill="${GREEN}"/>`;
    }
  });
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140"><path d="M4 131H236" stroke="${FLOOR}" stroke-width="3"/>`;
  if (frame || thin) {
    out += `<g fill="none" stroke="${FRAME}" stroke-width="5" ${ROUND}>`;
    if (frame) out += `<path d="${frame}"/>`;
    if (thin) out += `<path d="${thin}" stroke-width="2.5"/>`;
    out += '</g>';
  }
  out += `<g fill="none" stroke="${INK}" stroke-width="7" ${ROUND}><path d="${body}"/></g>${heads}`;
  const arrow: Pt = spec.arrow ?? [115, 44];
  const [ax, ay] = arrow;
  const arrowPath = single
    ? ''
    : `<path d="M${n(ax - 11)} ${n(ay)}H${n(ax + 11)}M${n(ax + 3)} ${n(ay - 8)}L${n(ax + 11)} ${n(ay)}L${n(ax + 3)} ${n(ay + 8)}" stroke-width="4"/>`;
  if (move || arrowPath) {
    out += `<g fill="none" stroke="${GREEN}" ${ROUND}>`;
    if (move) out += `<path d="${move}" stroke-width="7"/>`;
    out += `${arrowPath}</g>`;
  }
  return `${out}${bells}</svg>`;
}

/** Quả tạ đơn quanh tâm (cx, cy). */
const bell = (cx: number, cy: number, w = 12, h = 14): Rect => [cx - w / 2, cy - h / 2, w, h];

// ---- Mảnh dùng chung ----
// Quy ước: tâm đầu cách đầu thân 16 (hở cổ khoảng 3,5); bàn chân y = 128, sàn y = 131.

/** Người ngồi dựa lưng (như máy đẩy ngực): chân đặt sàn, lưng áp đệm. */
const SEAT: Record<string, Pt> = { toe: [74, 128], ank: [64, 128], kn: [62, 110], hip: [32, 110], sh: [32, 76] };
const SEAT_HEAD: Pt = [33, 60];
const SEAT_BODY: Ref[] = ['toe', 'ank', 'kn', 'hip', 'sh'];
/** Tựa lưng sát lưng, mặt ghế dưới mông, một chân ghế xuống sàn. */
const SEAT_FRAME: Pt[][] = [[[25, 62], [25, 114], [56, 114]], [[40, 114], [40, 128]]];
const SEAT_LIMBS = [['sh', 'hip'], ['hip', 'kn'], ['kn', 'ank']] as const;

/** Người đứng nghiêng, mặt quay phải. */
const STAND: Record<string, Pt> = { toe: [50, 128], ank: [40, 128], kn: [42, 98], hip: [40, 68], sh: [40, 36] };
const STAND_HEAD: Pt = [41, 20];
const STAND_BODY: Ref[] = ['toe', 'ank', 'kn', 'hip', 'sh'];
const STAND_LIMBS = [['sh', 'hip'], ['hip', 'kn'], ['kn', 'ank']] as const;
const ARM = [['sh', 'el'], ['el', 'wr']] as const;

/**
 * Người nhìn thẳng ngồi máy, trục giữa x = 60. Cùng tỉ lệ với người nhìn thẳng đứng:
 * vai rộng 24, thân dài 36, đầu cách vai 16.
 */
const FRONT: Record<string, Pt> = { shL: [48, 60], shR: [72, 60], hip: [60, 96] };
const FRONT_HEAD: Pt = [60, 44];
const FRONT_BODY: Ref[][] = [['shL', 'shR'], [[60, 60], 'hip'], ['hip', 'knL', 'anL'], ['hip', 'knR', 'anR']];
/** Tay buông, nắm tay cầm hai bên ghế. */
const FRONT_HANDS: Ref[][] = [['shL', [46, 90]], ['shR', [74, 90]]];
const FRONT_FRAME: Pt[][] = [[[42, 103], [78, 103]], [[60, 103], [60, 128]]];
const FRONT_ARMS: Ref[][] = [['shL', 'elL', 'wrL'], ['shR', 'elR', 'wrR']];
const FRONT_ARM_LIMBS = [['shL', 'elL'], ['elL', 'wrL'], ['shR', 'elR'], ['elR', 'wrR']] as const;

/** Người nhìn thẳng đứng, trục giữa x = 55. */
const FRONT_STAND: Record<string, Pt> = {
  shL: [43, 36], shR: [67, 36], hip: [55, 72], knL: [51, 100], anL: [48, 128], knR: [59, 100], anR: [62, 128],
};
const FRONT_STAND_HEAD: Pt = [55, 20];
const FRONT_STAND_BODY: Ref[][] = [
  ['shL', 'shR'],
  [[55, 36], 'hip'],
  ['hip', 'knL', 'anL'],
  ['hip', 'knR', 'anR'],
];

/** Người ngồi ghế không tựa, mặt quay phải, ngực áp đệm (máy chèo, máy bay vai sau). */
const CHEST: Record<string, Pt> = { toe: [76, 128], ank: [66, 128], kn: [64, 106], hip: [34, 108], sh: [38, 72] };
const CHEST_HEAD: Pt = [39.5, 56];
const CHEST_BODY: Ref[][] = [['toe', 'ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']];
const CHEST_LIMBS = [['sh', 'hip'], ['hip', 'kn'], ['kn', 'ank'], ['sh', 'el'], ['el', 'wr']] as const;
/** Mặt ghế và chân ghế; đệm ngực là khối xám dày (khung kín rộng 4) sát ngực, trụ đệm xuống mặt ghế. */
const CHEST_SEAT: Pt[][] = [
  [[14, 110], [46, 110]],
  [[30, 110], [30, 128]],
  [[43, 78], [43, 104], [47, 104], [47, 78], [43, 78]],
  [[45, 104], [45, 110]],
];

interface Def {
  id: string;
  name: string;
  equipment: Equipment;
  regions: Region[];
  /**
   * Nhóm cơ chính. Bài nhiều nhóm thì lấy nhóm làm việc nhiều nhất (Đạp đùi, các kiểu squat: đùi trước; hít đất: ngực; kéo cáp
   * ngang mặt, bay vai sau: vai; duỗi lưng: lưng). Khép hông (cơ khép đùi) không có nhóm riêng: xếp vào mông cạnh Dạng hông,
   * vì máy bận thì người ta đổi sang máy hông bên cạnh.
   */
  group: Muscle;
  cues: string[];
  spec: DrawSpec;
}

const DEFS: readonly Def[] = [
  // ---------------- Máy ----------------
  {
    id: 'dap-dui-may',
    name: 'Đạp đùi máy',
    equipment: 'máy',
    regions: ['gối', 'hông'],
    group: 'đùi trước',
    cues: ['Lưng áp đệm', 'Không khóa gối', 'Đẩy bằng gót chân'],
    spec: {
      frame: [[[12, 66], [28, 116], [56, 116]], [[56, 122], [114, 122]]],
      arrow: [115, 44],
      limbs: [['sh', 'hip'], ['hip', 'kn'], ['kn', 'ank']],
      poses: [
        {
          j: { sh: [22, 74], hip: [38, 110], kn: [62, 82], ank: [88, 100], hand: [44, 112] },
          head: [18, 60],
          body: [['sh', 'hip', 'kn', 'ank'], [[24, 78], 'hand']],
          move: [[[94, 84], [94, 116]]],
        },
        {
          j: { sh: [22, 74], hip: [38, 110], kn: [74, 102], ank: [104, 100], hand: [44, 112] },
          head: [18, 60],
          body: [['sh', 'hip', 'kn', 'ank'], [[24, 78], 'hand']],
          move: [[[110, 84], [110, 116]]],
        },
      ],
    },
  },
  {
    // Ray nghiêng 70°, xe trượt (xanh) áp lưng và móc qua vai; tay nắm tay cầm ở đệm vai.
    id: 'hack-squat-may',
    name: 'Hack squat máy',
    equipment: 'máy',
    regions: ['gối', 'hông'],
    group: 'đùi trước',
    cues: ['Lưng và vai áp đệm', 'Gối theo hướng mũi chân', 'Xuống tới khi đùi song song'],
    spec: {
      frame: [[[56.5, 128], [13, 8]]],
      limbs: [['sh', 'hip'], ['hip', 'kn'], ['kn', 'ank'], ['sh', 'el'], ['el', 'wr']],
      poses: [
        {
          j: { toe: [80, 128], ank: [70, 128], kn: [62, 99], hip: [50, 72], sh: [39, 42], el: [52, 50], wr: [44, 38] },
          head: [33.5, 26.5],
          body: [['toe', 'ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
          move: [[[43.4, 74.4], [31.1, 40.6], [43.3, 36.1]]],
        },
        {
          j: { toe: [80, 128], ank: [70, 128], kn: [86.9, 103.2], hip: [58.2, 94.6], sh: [47.3, 64.5], el: [60.3, 72.5], wr: [52.3, 60.5] },
          head: [41.7, 49],
          body: [['toe', 'ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
          move: [[[51.6, 96.9], [39.3, 63.1], [51.5, 58.7]]],
        },
      ],
    },
  },
  {
    id: 'da-dui-may',
    name: 'Đá đùi máy',
    equipment: 'máy',
    regions: ['gối'],
    group: 'đùi trước',
    cues: ['Lưng áp đệm', 'Duỗi chậm, không giật', 'Hạ xuống có kiểm soát'],
    spec: {
      frame: [[[25, 56], [25, 104], [50, 104]], [[32, 106], [32, 128]]],
      limbs: [['sh', 'hip'], ['hip', 'kn'], ['kn', 'ank']],
      poses: [
        {
          j: { sh: [32, 64], hip: [32, 98], kn: [62, 98], ank: [66, 126], el: [40, 82], wr: [46, 96] },
          head: [33, 48],
          body: [['ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
          move: [[[73, 114], [73, 126]]],
        },
        {
          j: { sh: [32, 64], hip: [32, 98], kn: [62, 98], ank: [92, 98], el: [40, 82], wr: [46, 96] },
          head: [33, 48],
          body: [['ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
          move: [[[80, 90], [92, 90]]],
        },
      ],
    },
  },
  {
    id: 'moc-dui-may',
    name: 'Móc đùi máy ngồi',
    equipment: 'máy',
    regions: ['gối', 'hông'],
    group: 'đùi sau',
    cues: ['Lưng áp đệm', 'Kéo gót về phía sau', 'Trả về chậm'],
    spec: {
      frame: [[[25, 56], [25, 104], [46, 104]], [[32, 106], [32, 128]]],
      limbs: [['sh', 'hip'], ['hip', 'kn'], ['kn', 'ank']],
      poses: [
        {
          j: { sh: [32, 64], hip: [32, 98], kn: [62, 98], ank: [92, 100], el: [40, 82], wr: [46, 96] },
          head: [33, 48],
          body: [['ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
          move: [[[80, 108], [92, 108]]],
        },
        {
          j: { sh: [32, 64], hip: [32, 98], kn: [62, 98], ank: [52, 126], el: [40, 82], wr: [46, 96] },
          head: [33, 48],
          body: [['ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
          move: [[[50, 112], [46, 123]]],
        },
      ],
    },
  },
  {
    // Ngồi, đệm (xanh) đè trên đùi sát gối; mũi bàn chân trên bục, gót buông rồi nhón lên.
    id: 'day-ngoi-bap-chan',
    name: 'Nhón bắp chân máy',
    equipment: 'máy',
    regions: ['cổ chân', 'gối'],
    group: 'bắp chân',
    cues: ['Nhấc gót hết biên độ', 'Dừng một nhịp ở đỉnh', 'Hạ gót chậm'],
    spec: {
      frame: [[[18, 95], [46, 95]], [[30, 95], [30, 128]], [[72, 118], [100, 118]], [[100, 62], [100, 128]]],
      limbs: [['sh', 'hip'], ['hip', 'kn'], ['kn', 'ank'], ['ank', 'ball'], ['sh', 'el'], ['el', 'wr']],
      poses: [
        {
          j: { ball: [78, 114], ank: [65.3, 119.9], kn: [66, 89.9], hip: [36, 89], sh: [36, 57], el: [45, 68.5], wr: [54, 80] },
          head: [37, 41],
          body: [['ball', 'ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
          frame: [[[66.2, 82.9], [100, 62]]],
          move: [[[52.2, 82.5], [66.2, 82.9]]],
        },
        {
          j: { ball: [78, 114], ank: [65.3, 108.1], kn: [64, 78.1], hip: [36, 89], sh: [36, 57], el: [47, 64.3], wr: [58, 71.5] },
          head: [37, 41],
          body: [['ball', 'ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
          frame: [[[61.4, 71.6], [100, 62]]],
          move: [[[48.4, 76.7], [61.4, 71.6]]],
        },
      ],
    },
  },
  {
    id: 'dang-hong-may',
    name: 'Dạng hông máy',
    equipment: 'máy',
    regions: ['hông'],
    group: 'mông',
    cues: ['Lưng áp đệm', 'Mở đều hai gối', 'Khép lại chậm'],
    spec: {
      frame: FRONT_FRAME,
      limbs: [['knL', 'anL'], ['knR', 'anR']],
      poses: [
        {
          j: { ...FRONT, knL: [50, 102], knR: [70, 102], anL: [49, 128], anR: [71, 128] },
          head: FRONT_HEAD,
          body: [...FRONT_BODY, ...FRONT_HANDS],
          move: [[[43, 96], [43, 108]], [[77, 96], [77, 108]]],
        },
        {
          j: { ...FRONT, knL: [36, 102], knR: [84, 102], anL: [30, 128], anR: [90, 128] },
          head: FRONT_HEAD,
          body: [...FRONT_BODY, ...FRONT_HANDS],
          move: [[[29, 96], [29, 108]], [[91, 96], [91, 108]]],
        },
      ],
    },
  },
  {
    id: 'khep-hong-may',
    name: 'Khép hông máy',
    equipment: 'máy',
    regions: ['hông'],
    group: 'mông',
    cues: ['Lưng áp đệm', 'Khép đều hai gối', 'Mở ra chậm'],
    spec: {
      frame: FRONT_FRAME,
      limbs: [['knL', 'anL'], ['knR', 'anR']],
      poses: [
        {
          j: { ...FRONT, knL: [34, 102], knR: [86, 102], anL: [28, 128], anR: [92, 128] },
          head: FRONT_HEAD,
          body: [...FRONT_BODY, ...FRONT_HANDS],
          move: [[[41, 96], [41, 108]], [[79, 96], [79, 108]]],
        },
        {
          j: { ...FRONT, knL: [50, 102], knR: [70, 102], anL: [50, 128], anR: [70, 128] },
          head: FRONT_HEAD,
          body: [...FRONT_BODY, ...FRONT_HANDS],
          move: [[[57, 96], [57, 108]], [[63, 96], [63, 108]]],
        },
      ],
    },
  },
  {
    id: 'day-nguc-may',
    name: 'Đẩy ngực máy',
    equipment: 'máy',
    regions: ['vai', 'khuỷu'],
    group: 'ngực',
    cues: ['Lưng áp đệm', 'Vai không nhún', 'Không khóa khuỷu'],
    spec: {
      frame: [[[25, 66], [25, 114], [54, 114]], [[40, 114], [40, 128]]],
      arrow: [98, 46],
      limbs: [...SEAT_LIMBS, ['as', 'el'], ['el', 'wr']],
      poses: [
        {
          j: { ...SEAT, as: [34, 80], el: [44, 94], wr: [58, 80] },
          head: SEAT_HEAD,
          body: [SEAT_BODY, ['as', 'el', 'wr']],
          frame: [[[58, 80], [50, 30]]],
          move: [[[58, 72], [58, 88]]],
        },
        {
          j: { ...SEAT, as: [34, 80], el: [52, 84], wr: [70, 80] },
          head: SEAT_HEAD,
          body: [SEAT_BODY, ['as', 'el', 'wr']],
          frame: [[[70, 80], [52, 30]]],
          move: [[[70, 72], [70, 88]]],
        },
      ],
    },
  },
  {
    // Nhìn nghiêng, lưng áp tháp máy cao (tháp là tựa lưng). Tay cầm (xanh) treo dưới càng từ xà trên đầu,
    // càng giữ nguyên độ dài; khuỷu hơi gập: đầu mở ra sau lưng, cuối ôm về trước ngực. Bay vai sau là chiều ngược lại.
    id: 'ep-nguc-may',
    name: 'Ép ngực máy',
    equipment: 'máy',
    regions: ['vai', 'khuỷu'],
    group: 'ngực',
    cues: ['Ngực mở, vai hạ', 'Khuỷu hơi gập', 'Mở tay ra chậm'],
    spec: {
      frame: [[[35, 128], [35, 14], [46, 14]], [[35, 114], [66, 114]], [[54, 114], [54, 128]]],
      limbs: [...SEAT_LIMBS, ...ARM],
      poses: [
        {
          j: { toe: [84, 128], ank: [74, 128], kn: [72, 110], hip: [42, 110], sh: [42, 76], el: [26, 78], wr: [10, 74] },
          head: [43, 60],
          body: [SEAT_BODY, ['sh', 'el', 'wr']],
          frame: [[[46, 14], [10, 66]]],
          move: [[[10, 66], [10, 82]]],
        },
        {
          j: { toe: [84, 128], ank: [74, 128], kn: [72, 110], hip: [42, 110], sh: [42, 76], el: [60, 78], wr: [78, 74] },
          head: [43, 60],
          body: [SEAT_BODY, ['sh', 'el', 'wr']],
          frame: [[[46, 14], [78, 66]]],
          move: [[[78, 66], [78, 82]]],
        },
      ],
    },
  },
  {
    id: 'day-vai-may',
    name: 'Đẩy vai máy',
    equipment: 'máy',
    regions: ['vai', 'khuỷu'],
    group: 'vai',
    cues: ['Lưng áp đệm', 'Đẩy thẳng lên', 'Không khóa khuỷu'],
    spec: {
      frame: [...SEAT_FRAME, [[72, 128], [72, 28]]],
      limbs: [...SEAT_LIMBS, ...ARM],
      poses: [
        {
          j: { ...SEAT, el: [42, 90], wr: [50, 72] },
          head: SEAT_HEAD,
          body: [SEAT_BODY, ['sh', 'el', 'wr']],
          frame: [[[72, 72], [50, 72]]],
          move: [[[50, 65], [50, 79]]],
        },
        {
          j: { ...SEAT, el: [49, 70], wr: [50, 48] },
          head: SEAT_HEAD,
          body: [SEAT_BODY, ['sh', 'el', 'wr']],
          frame: [[[72, 48], [50, 48]]],
          move: [[[50, 41], [50, 55]]],
        },
      ],
    },
  },
  {
    id: 'keo-xo-may',
    name: 'Kéo xô máy',
    equipment: 'máy',
    regions: ['lưng trên', 'vai', 'khuỷu'],
    group: 'lưng',
    cues: ['Ngực ưỡn, vai hạ', 'Kéo bằng khuỷu', 'Thả lên chậm'],
    spec: {
      frame: [[[22, 112], [56, 112]], [[38, 112], [38, 128]], [[58, 97], [91, 97]], [[91, 128], [91, 10]]],
      arrow: [112, 54],
      limbs: [['sh', 'hip'], ['hip', 'kn'], ['kn', 'ank'], ['as', 'el'], ['el', 'wr']],
      poses: [
        {
          j: { toe: [76, 128], ank: [66, 128], kn: [64, 106], hip: [36, 108], sh: [40, 76], as: [40, 78], el: [51, 55], wr: [60, 32] },
          head: [33, 61],
          body: [['toe', 'ank', 'kn', 'hip', 'sh'], ['as', 'el', 'wr']],
          frame: [[[91, 10], [60, 10]]],
          thin: [[[60, 10], [60, 32]]],
          move: [[[40, 32], [80, 32]]],
        },
        {
          j: { toe: [76, 128], ank: [66, 128], kn: [64, 106], hip: [36, 108], sh: [34, 76], as: [36, 80], el: [28, 100], wr: [48, 84] },
          head: [30, 61],
          body: [['toe', 'ank', 'kn', 'hip', 'sh'], ['as', 'el', 'wr']],
          frame: [[[91, 10], [48, 10]]],
          thin: [[[48, 10], [48, 84]]],
          move: [[[28, 84], [70, 84]]],
        },
      ],
    },
  },
  {
    // Ngồi, ngực áp đệm; tay cầm dọc (xanh) treo dưới càng con lắc, trục trên cao phía trước, càng giữ nguyên độ dài.
    // Đầu: với tay ra trước xuống thấp; cuối: khuỷu ra sau lưng, tay cầm về sát đệm.
    id: 'cheo-may-ngoi',
    name: 'Chèo máy ngồi',
    equipment: 'máy',
    regions: ['lưng trên', 'vai', 'khuỷu'],
    group: 'lưng',
    cues: ['Ngực áp đệm', 'Kéo khuỷu ra sau', 'Siết bả vai'],
    spec: {
      frame: [...CHEST_SEAT, [[96, 128], [96, 6], [74.4, 6]]],
      limbs: CHEST_LIMBS,
      poses: [
        {
          j: { ...CHEST, el: [60, 82], wr: [82, 90] },
          head: CHEST_HEAD,
          body: CHEST_BODY,
          frame: [[[74.4, 6], [84, 84]]],
          move: [[[84, 84], [84, 98]]],
        },
        {
          j: { ...CHEST, el: [21, 89], wr: [46, 87] },
          head: CHEST_HEAD,
          body: CHEST_BODY,
          frame: [[[74.4, 6], [48, 80]]],
          move: [[[48, 80], [48, 94]]],
        },
      ],
    },
  },
  {
    // Ngược với ép ngực: quay mặt vào máy, ngực áp đệm; càng treo từ trục ngay trên vai.
    // Tay thẳng ngang vai: đầu nắm tay cầm trước mặt, cuối mở ra sau.
    id: 'bay-vai-sau-may',
    name: 'Bay vai sau máy',
    equipment: 'máy',
    regions: ['vai', 'lưng trên'],
    group: 'vai',
    cues: ['Ngực áp đệm', 'Mở tay ngang vai', 'Không nhún vai'],
    spec: {
      frame: [...CHEST_SEAT, [[96, 128], [96, 20], [40, 20]]],
      limbs: CHEST_LIMBS,
      poses: [
        {
          j: { ...CHEST, el: [55, 72], wr: [71, 72] },
          head: CHEST_HEAD,
          body: CHEST_BODY,
          frame: [[[40, 20], [72, 64]]],
          move: [[[72, 64], [72, 80]]],
        },
        {
          j: { ...CHEST, el: [23, 71], wr: [8, 70] },
          head: CHEST_HEAD,
          body: CHEST_BODY,
          frame: [[[40, 20], [8, 62]]],
          move: [[[8, 62], [8, 78]]],
        },
      ],
    },
  },
  {
    // Thân chia hai đoạn để thấy lưng cuộn lại (gập bụng), không phải gập hông.
    id: 'cuon-bung-may',
    name: 'Gập bụng máy',
    equipment: 'máy',
    regions: ['lưng dưới'],
    group: 'bụng',
    cues: ['Gập từ bụng, không kéo tay', 'Thở ra khi gập', 'Về chậm'],
    spec: {
      frame: [...SEAT_FRAME, [[69, 113], [69, 123]]],
      limbs: [['hip', 'mid'], ['mid', 'sh'], ['hip', 'kn'], ['sh', 'el'], ['el', 'wr']],
      poses: [
        {
          j: { ...SEAT, mid: [32, 93], el: [48, 86], wr: [52, 70] },
          head: SEAT_HEAD,
          body: [['toe', 'ank', 'kn', 'hip', 'mid', 'sh'], ['sh', 'el', 'wr']],
          move: [[[52, 64], [52, 76]]],
        },
        {
          j: { ...SEAT, mid: [36.4, 93.6], sh: [50.3, 83.8], el: [51.3, 102.6], wr: [66.7, 96.7] },
          head: [62.9, 74],
          body: [['toe', 'ank', 'kn', 'hip', 'mid', 'sh'], ['sh', 'el', 'wr']],
          move: [[[71.6, 93.3], [61.8, 100.2]]],
        },
      ],
    },
  },
  {
    // Ghế duỗi lưng 45°, khung tam giác: dầm nghiêng dưới chân (cách chân một khoảng để không lẫn vào chân), cột, đế.
    // Đệm đùi là khối xám dày dừng ngay dưới hông, con lăn sau gót, bàn đạp dưới chân; tay xuôi sát thân.
    // Đầu: gập ở hông quanh mép đệm; cuối: cả người thẳng một đường theo chân.
    id: 'duoi-lung-may',
    name: 'Duỗi lưng máy',
    equipment: 'máy',
    regions: ['lưng dưới', 'hông'],
    group: 'lưng',
    cues: ['Gập ở hông, lưng thẳng', 'Lên tới thẳng người, không ưỡn', 'Hạ chậm'],
    spec: {
      frame: [
        [[46.3, 80.2], [61.8, 64.6], [65.4, 68.2], [49.8, 83.7], [46.3, 80.2]],
        [[16.9, 89], [10.9, 101.4], [25.1, 115.6], [57.6, 83], [57.6, 128]],
        [[12, 128], [69.6, 128]],
        [[14.4, 86.5], [19.4, 86.5], [19.4, 91.5], [14.4, 91.5], [14.4, 86.5]],
      ],
      arrow: [112, 84],
      limbs: [['ank', 'kn'], ['kn', 'hip'], ['hip', 'sh'], ['sh', 'el'], ['el', 'wr']],
      poses: [
        {
          j: { toe: [25.1, 107.1], ank: [18, 100], kn: [38.5, 79.5], hip: [59, 59], sh: [79.6, 88.5], el: [70.1, 79.3], wr: [61.5, 69.5] },
          head: [88.8, 101.6],
          body: [['toe', 'ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
        },
        {
          j: { toe: [25.1, 107.1], ank: [18, 100], kn: [38.5, 79.5], hip: [59, 59], sh: [84.5, 33.5], el: [77, 44.5], wr: [68.9, 54.8] },
          head: [95.8, 22.2],
          body: [['toe', 'ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
        },
      ],
    },
  },
  {
    // Quỳ trên đệm (xanh) của càng nâng; đầu: tay duỗi thẳng nắm xà; cuối: cằm qua xà, đệm nâng theo.
    id: 'ho-tro-xa-may',
    name: 'Kéo xà có trợ lực',
    equipment: 'máy',
    regions: ['lưng trên', 'vai', 'khuỷu'],
    group: 'lưng',
    cues: ['Kéo cằm qua xà', 'Vai hạ, ngực ưỡn', 'Hạ xuống chậm'],
    spec: {
      frame: [[[100, 128], [100, 23], [54, 23]]],
      limbs: [['sh', 'hip'], ['hip', 'kn'], ['kn', 'ank'], ['sh', 'el'], ['el', 'wr']],
      poses: [
        {
          j: { ank: [24, 118], kn: [52, 116], hip: [42, 90], sh: [44, 58], el: [52, 42], wr: [60, 26] },
          head: [35, 45],
          body: [['ank', 'kn', 'hip', 'sh', 'el', 'wr']],
          frame: [[[54, 123], [100, 112]]],
          move: [[[26, 123], [54, 123]]],
        },
        {
          j: { ank: [28, 87], kn: [56, 85], hip: [46, 59], sh: [46, 27], el: [54.2, 42.9], wr: [60, 26] },
          head: [44, 11],
          body: [['ank', 'kn', 'hip', 'sh', 'el', 'wr']],
          frame: [[[58, 92], [100, 112]]],
          move: [[[30, 92], [58, 92]]],
        },
      ],
    },
  },
  {
    // Nhìn thẳng: hai ray dẫn (xám) hai bên, thanh đòn (xanh) nằm sau gáy nối hai ray, bánh tạ ở hai đầu đòn.
    // Tay nắm đòn, khuỷu chúc xuống; xuống thì đòn trượt theo ray, gối mở theo mũi chân.
    id: 'smith-squat',
    name: 'Squat máy Smith',
    equipment: 'máy',
    regions: ['gối', 'hông', 'lưng dưới'],
    group: 'đùi trước',
    cues: ['Chân đặt hơi trước thanh đòn', 'Lưng thẳng, gót đạp sàn', 'Gối theo hướng mũi chân'],
    spec: {
      frame: [[[12, 128], [12, 6]], [[98, 128], [98, 6]]],
      arrow: [115, 96],
      limbs: [['shL', 'elL'], ['elL', 'wrL'], ['shR', 'elR'], ['elR', 'wrR'], ['knL', 'anL'], ['knR', 'anR']],
      poses: [
        {
          j: {
            shL: [43, 36], shR: [67, 36], hip: [55, 72], knL: [48, 100], knR: [62, 100], anL: [44, 128], anR: [66, 128],
            elL: [33, 50], wrL: [30, 33], elR: [77, 50], wrR: [80, 33],
          },
          head: [55, 18],
          body: [['shL', 'shR'], [[55, 36], 'hip'], ['hip', 'knL', 'anL'], ['hip', 'knR', 'anR'], ...FRONT_ARMS],
          move: [[[12, 32], [98, 32]]],
          bells: [bell(12, 32, 8, 26), bell(98, 32, 8, 26)],
        },
        {
          j: {
            shL: [43, 66], shR: [67, 66], hip: [55, 98], knL: [36, 102], knR: [74, 102], anL: [44, 128], anR: [66, 128],
            elL: [33, 80], wrL: [30, 63], elR: [77, 80], wrR: [80, 63],
          },
          head: [55, 48],
          body: [['shL', 'shR'], [[55, 66], 'hip'], ['hip', 'knL', 'anL'], ['hip', 'knR', 'anR'], ...FRONT_ARMS],
          move: [[[12, 62], [98, 62]]],
          bells: [bell(12, 62, 8, 26), bell(98, 62, 8, 26)],
        },
      ],
    },
  },
  // ---------------- Cáp ----------------
  {
    id: 'cheo-cap-ngoi',
    name: 'Chèo cáp ngồi',
    equipment: 'cáp',
    regions: ['lưng trên', 'vai', 'khuỷu'],
    group: 'lưng',
    cues: ['Lưng thẳng', 'Kéo về bụng', 'Siết bả vai'],
    spec: {
      frame: [[[12, 112], [44, 112]], [[28, 112], [28, 128]], [[93, 92], [97, 114], [97, 128]], [[108, 128], [108, 78]]],
      limbs: [['sh', 'hip'], ['hip', 'kn'], ['kn', 'ank'], ['sh', 'el'], ['el', 'wr']],
      poses: [
        {
          j: { toe: [92, 98], ank: [86, 106], kn: [58, 100], hip: [30, 106], sh: [40.9, 75.9], el: [58, 79], wr: [76, 82] },
          head: [47.7, 61.4],
          body: [['toe', 'ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
          thin: [[[80, 82], [106, 84]]],
          move: [[[78, 75], [78, 89]]],
        },
        {
          j: { toe: [92, 98], ank: [86, 106], kn: [58, 100], hip: [30, 106], sh: [27.2, 74.1], el: [16, 86], wr: [34, 88] },
          head: [26.4, 58.1],
          body: [['toe', 'ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
          thin: [[[38, 88], [106, 84]]],
          move: [[[36, 81], [36, 95]]],
        },
      ],
    },
  },
  {
    id: 'day-tay-sau-cap',
    name: 'Đẩy tay sau cáp',
    equipment: 'cáp',
    regions: ['khuỷu', 'cổ tay'],
    group: 'tay sau',
    cues: ['Khuỷu khép sát thân', 'Duỗi hết tay', 'Lên chậm'],
    spec: {
      frame: [[[98, 128], [98, 6], [56, 6]]],
      limbs: [...STAND_LIMBS, ...ARM],
      poses: [
        {
          j: { ...STAND, el: [46, 54], wr: [62, 46] },
          head: STAND_HEAD,
          body: [STAND_BODY, ['sh', 'el', 'wr']],
          thin: [[[56, 6], [64, 40]]],
          move: [[[64, 40], [64, 52]]],
        },
        {
          j: { ...STAND, el: [46, 54], wr: [50, 72] },
          head: STAND_HEAD,
          body: [STAND_BODY, ['sh', 'el', 'wr']],
          thin: [[[56, 6], [52, 66]]],
          move: [[[52, 66], [52, 78]]],
        },
      ],
    },
  },
  {
    id: 'cuon-tay-truoc-cap',
    name: 'Cuốn tay trước cáp',
    equipment: 'cáp',
    regions: ['khuỷu', 'cổ tay'],
    group: 'tay trước',
    cues: ['Khuỷu khép sát thân', 'Không đung đưa người', 'Hạ chậm'],
    spec: {
      frame: [[[98, 128], [98, 84]]],
      limbs: [...STAND_LIMBS, ...ARM],
      poses: [
        {
          j: { ...STAND, el: [46, 54], wr: [52, 72] },
          head: STAND_HEAD,
          body: [STAND_BODY, ['sh', 'el', 'wr']],
          thin: [[[56, 76], [96, 116]]],
          move: [[[54, 66], [54, 78]]],
        },
        {
          j: { ...STAND, el: [46, 54], wr: [62, 44] },
          head: STAND_HEAD,
          body: [STAND_BODY, ['sh', 'el', 'wr']],
          thin: [[[66, 50], [96, 116]]],
          move: [[[64, 38], [64, 50]]],
        },
      ],
    },
  },
  {
    id: 'keo-mat-cap',
    name: 'Kéo cáp ngang mặt',
    equipment: 'cáp',
    regions: ['vai', 'lưng trên'],
    group: 'vai',
    cues: ['Kéo về phía mặt', 'Khuỷu cao ngang vai', 'Không ngả người ra sau'],
    spec: {
      frame: [[[98, 128], [98, 24]]],
      limbs: [...STAND_LIMBS, ...ARM],
      poses: [
        {
          j: { ...STAND, el: [57, 37], wr: [74, 38] },
          head: STAND_HEAD,
          body: [STAND_BODY, ['sh', 'el', 'wr']],
          thin: [[[79, 38], [98, 30]]],
          move: [[[76, 31], [76, 45]]],
        },
        {
          j: { ...STAND, el: [57, 41], wr: [59, 25] },
          head: STAND_HEAD,
          body: [STAND_BODY, ['sh', 'el', 'wr']],
          thin: [[[64, 25], [98, 30]]],
          move: [[[61, 18], [61, 32]]],
        },
      ],
    },
  },
  {
    // Nhìn thẳng, cùng tỉ lệ với nâng tạ ngang vai: tay mở dưới ròng rọc cao, ôm vào trước bụng.
    id: 'ep-nguc-cap',
    name: 'Ép ngực cáp',
    equipment: 'cáp',
    regions: ['vai', 'khuỷu'],
    group: 'ngực',
    cues: ['Khuỷu hơi gập', 'Ôm tay vào giữa', 'Ngực mở khi về'],
    spec: {
      frame: [[[10, 128], [10, 6], [20, 6]], [[100, 128], [100, 6], [90, 6]]],
      limbs: [...FRONT_ARM_LIMBS],
      poses: [
        {
          j: { ...FRONT_STAND, elL: [28, 46], wrL: [16, 54], elR: [82, 46], wrR: [94, 54] },
          head: FRONT_STAND_HEAD,
          body: [...FRONT_STAND_BODY, ...FRONT_ARMS],
          thin: [[[20, 6], [16, 48]], [[90, 6], [94, 48]]],
          move: [[[16, 48], [16, 60]], [[94, 48], [94, 60]]],
        },
        {
          j: { ...FRONT_STAND, elL: [42, 52], wrL: [51, 62], elR: [68, 52], wrR: [59, 62] },
          head: FRONT_STAND_HEAD,
          body: [...FRONT_STAND_BODY, ...FRONT_ARMS],
          thin: [[[20, 6], [51, 56]], [[90, 6], [59, 56]]],
          move: [[[51, 56], [51, 68]], [[59, 56], [59, 68]]],
        },
      ],
    },
  },
  // ---------------- Tạ đơn ----------------
  {
    id: 'goblet-squat',
    name: 'Goblet squat',
    equipment: 'tạ đơn',
    regions: ['gối', 'hông', 'lưng dưới'],
    group: 'đùi trước',
    cues: ['Tạ sát ngực', 'Lưng thẳng', 'Gối theo hướng mũi chân'],
    spec: {
      limbs: [['sh', 'hip'], ['hip', 'kn'], ['kn', 'ank'], ['sh', 'el'], ['el', 'wr']],
      poses: [
        {
          j: { toe: [60, 126], ank: [48, 126], kn: [50, 96], hip: [48, 66], sh: [50, 34], el: [53, 52], wr: [62, 40] },
          head: [52, 18],
          body: [['toe', 'ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
          bells: [bell(65, 42, 10, 18)],
        },
        {
          j: { toe: [60, 126], ank: [48, 126], kn: [70, 106], hip: [42, 110], sh: [48, 78], el: [51, 96], wr: [60, 84] },
          head: [50, 62],
          body: [['toe', 'ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
          bells: [bell(63, 86, 10, 18)],
        },
      ],
    },
  },
  {
    id: 'day-nguc-ta-don',
    name: 'Đẩy ngực tạ đơn trên ghế',
    equipment: 'tạ đơn',
    regions: ['vai', 'khuỷu', 'cổ tay'],
    group: 'ngực',
    cues: ['Bả vai siết, ép vào ghế', 'Hạ tạ ngang ngực', 'Chân đạp sàn'],
    spec: {
      frame: [[[12, 94], [72, 94]], [[20, 94], [20, 128]], [[66, 94], [66, 128]]],
      limbs: [['sh', 'hip'], ['hip', 'kn'], ['kn', 'ank']],
      poses: [
        {
          j: { sh: [34, 88], hip: [66, 88], kn: [94, 100], ank: [96, 127], el: [29, 96], wr: [41, 80] },
          head: [19, 82],
          body: [['ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
          bells: [bell(41, 77)],
        },
        {
          j: { sh: [34, 88], hip: [66, 88], kn: [94, 100], ank: [96, 127], el: [37, 71], wr: [39, 54] },
          head: [19, 82],
          body: [['ank', 'kn', 'hip', 'sh'], ['sh', 'el', 'wr']],
          bells: [bell(39, 51)],
        },
      ],
    },
  },
  {
    // Chân trước chân sau, tay kia chống ghế, lưng gần song song sàn; khuỷu kéo lên quá lưng.
    id: 'cheo-ta-don',
    name: 'Chèo tạ đơn một tay',
    equipment: 'tạ đơn',
    regions: ['lưng trên', 'vai', 'khuỷu'],
    group: 'lưng',
    cues: ['Lưng phẳng', 'Kéo khuỷu về hông', 'Thả tạ chậm'],
    spec: {
      frame: [[[78, 104], [112, 104]], [[82, 104], [82, 128]], [[108, 104], [108, 128]]],
      limbs: [['sh', 'hip'], ['hip', 'kn'], ['kn', 'ank'], ['hip', 'kn2'], ['kn2', 'ank2'], ['sh', 'el'], ['el', 'wr']],
      poses: [
        {
          j: { toe: [54, 128], ank: [44, 128], kn: [48, 99], hip: [34, 74], kn2: [20, 99], ank2: [8, 126], sh: [66, 68], el: [65, 86], wr: [64, 104] },
          head: [82, 63],
          body: [['toe', 'ank', 'kn', 'hip', 'sh'], ['hip', 'kn2', 'ank2'], ['sh', [75, 84], [84, 100]], ['sh', 'el', 'wr']],
          bells: [bell(64, 106)],
        },
        {
          j: { toe: [54, 128], ank: [44, 128], kn: [48, 99], hip: [34, 74], kn2: [20, 99], ank2: [8, 126], sh: [66, 68], el: [50, 60], wr: [51, 78] },
          head: [82, 63],
          body: [['toe', 'ank', 'kn', 'hip', 'sh'], ['hip', 'kn2', 'ank2'], ['sh', [75, 84], [84, 100]], ['sh', 'el', 'wr']],
          bells: [bell(51, 81)],
        },
      ],
    },
  },
  {
    id: 'day-vai-ta-don',
    name: 'Đẩy vai tạ đơn ngồi',
    equipment: 'tạ đơn',
    regions: ['vai', 'khuỷu', 'cổ tay'],
    group: 'vai',
    cues: ['Lưng áp ghế', 'Đẩy thẳng lên', 'Không ưỡn lưng'],
    spec: {
      frame: SEAT_FRAME,
      limbs: [...SEAT_LIMBS, ...ARM],
      poses: [
        {
          j: { ...SEAT, el: [42, 90], wr: [50, 72] },
          head: SEAT_HEAD,
          body: [SEAT_BODY, ['sh', 'el', 'wr']],
          bells: [bell(50, 69)],
        },
        {
          j: { ...SEAT, el: [49, 70], wr: [50, 48] },
          head: SEAT_HEAD,
          body: [SEAT_BODY, ['sh', 'el', 'wr']],
          bells: [bell(50, 45)],
        },
      ],
    },
  },
  {
    id: 'nang-ta-ngang-vai',
    name: 'Nâng tạ ngang vai',
    equipment: 'tạ đơn',
    regions: ['vai'],
    group: 'vai',
    cues: ['Khuỷu hơi gập', 'Nâng tới ngang vai', 'Hạ chậm'],
    spec: {
      arrow: [115, 100],
      limbs: [...FRONT_ARM_LIMBS],
      poses: [
        {
          j: { ...FRONT_STAND, elL: [40, 52], wrL: [39, 68], elR: [70, 52], wrR: [71, 68] },
          head: FRONT_STAND_HEAD,
          body: [...FRONT_STAND_BODY, ...FRONT_ARMS],
          bells: [bell(39, 70, 10, 14), bell(71, 70, 10, 14)],
        },
        {
          j: { ...FRONT_STAND, elL: [27, 38], wrL: [12, 40], elR: [83, 38], wrR: [98, 40] },
          head: FRONT_STAND_HEAD,
          body: [...FRONT_STAND_BODY, ...FRONT_ARMS],
          bells: [bell(11, 40, 10, 14), bell(99, 40, 10, 14)],
        },
      ],
    },
  },
  {
    id: 'cuon-tay-ta-don',
    name: 'Cuốn tay tạ đơn',
    equipment: 'tạ đơn',
    regions: ['khuỷu', 'cổ tay'],
    group: 'tay trước',
    cues: ['Khuỷu khép sát thân', 'Không đung đưa người', 'Hạ chậm'],
    spec: {
      limbs: [...STAND_LIMBS, ...ARM],
      poses: [
        {
          j: { ...STAND, el: [46, 54], wr: [52, 72] },
          head: STAND_HEAD,
          body: [STAND_BODY, ['sh', 'el', 'wr']],
          bells: [bell(52, 74)],
        },
        {
          j: { ...STAND, el: [46, 54], wr: [62, 44] },
          head: STAND_HEAD,
          body: [STAND_BODY, ['sh', 'el', 'wr']],
          bells: [bell(64, 42)],
        },
      ],
    },
  },
  // ---------------- Thân người ----------------
  {
    id: 'plank',
    name: 'Plank',
    equipment: 'thân người',
    regions: ['lưng dưới', 'vai'],
    group: 'bụng',
    cues: ['Người thẳng một đường', 'Siết bụng', 'Không võng lưng'],
    spec: {
      limbs: [['ank', 'kn'], ['kn', 'hip'], ['hip', 'sh'], ['sh', 'el'], ['el', 'wr']],
      poses: [
        {
          j: { toe: [8, 128], ank: [6, 121], kn: [34, 116], hip: [64, 111], sh: [92, 106], el: [92, 128], wr: [110, 128] },
          head: [108, 101.5],
          body: [['toe', 'ank', 'kn', 'hip', 'sh', 'el', 'wr']],
        },
      ],
    },
  },
  {
    // Bàn tay và mũi chân cố định; xuống thì khuỷu gập ra sau và cao hơn vai.
    id: 'hit-dat',
    name: 'Hít đất',
    equipment: 'thân người',
    regions: ['vai', 'khuỷu', 'cổ tay'],
    group: 'ngực',
    cues: ['Người thẳng một đường', 'Khuỷu chếch khỏi thân', 'Ngực gần sát sàn'],
    spec: {
      limbs: [['ank', 'kn'], ['kn', 'hip'], ['hip', 'sh'], ['sh', 'el'], ['el', 'wr']],
      poses: [
        {
          j: { toe: [8, 128], ank: [6, 122], kn: [30.5, 112], hip: [55.1, 102], sh: [84.7, 90], el: [84.7, 108], wr: [84.7, 126] },
          head: [100, 83.8],
          body: [['toe', 'ank', 'kn', 'hip', 'sh', 'el', 'wr']],
        },
        {
          j: { toe: [8, 128], ank: [6, 122], kn: [32.4, 120.1], hip: [58.9, 118.3], sh: [90.8, 116], el: [73.2, 112.1], wr: [84.7, 126] },
          head: [107.3, 114.8],
          body: [['toe', 'ank', 'kn', 'hip', 'sh', 'el', 'wr']],
        },
      ],
    },
  },
];

/** Dữ liệu vẽ của từng bài, theo id (cho bài kiểm tra độ dài đoạn xương). */
export const CATALOG_SPECS: ReadonlyMap<string, DrawSpec> = new Map(DEFS.map((d) => [d.id, d.spec]));

export const CATALOG: readonly CatalogEntry[] = DEFS.map((d) => ({
  id: d.id,
  name: d.name,
  equipment: d.equipment,
  regions: d.regions,
  group: d.group,
  cues: d.cues,
  svg: drawExercise(d.spec),
}));

export const CATALOG_IDS: ReadonlySet<string> = new Set(CATALOG.map((e) => e.id));

const BY_ID = new Map(CATALOG.map((e) => [e.id, e]));

export function catalogEntry(id: string): CatalogEntry | undefined {
  return BY_ID.get(id);
}
