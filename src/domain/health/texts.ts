/**
 * Tracker Sức khỏe: các đoạn chữ để dán vào Claude (claude.ai).
 * 1. `buildPrompt`: lời nhờ Claude hỏi rồi viết lịch tập (kèm hôm nay và mức đã biết nếu có).
 * 2. `fixRequest`: nhờ Claude sửa file JSON mà bộ đọc từ chối.
 * 3. `exportLog`: nhật ký cả chu kỳ để Claude viết chu kỳ kế tiếp; `logIssues` cho màn xem trước.
 * 4. `reviseRequest`, `injuryRequest`: nhờ Claude sửa lịch giữa chu kỳ, giữ mã bài để lịch sử nối tiếp.
 * Bốn lời nhờ viết lịch (1, 3, 4) dùng chung luật viết lịch (`PLAN_RULES`), luật lời trước khối json (`LEAD_RULE`), phần hình
 * minh họa (`imageGuide`) và dòng ngày bắt đầu (`startLine`), để không lệch nhau (v0.17.4).
 * Thuần: không đồng hồ, không đụng React, Dexie hay DOM.
 */

import { WEEKDAYS_VI, formatDM, isISODate, weekday } from '../dates';
import { CATALOG } from './catalog';
import { logGoal, workLoad } from './engine';
import { planWithLibrary } from './library';
import { comingMonday, nameKey } from './plan';
import { sessionStats } from './progress';
import {
  EQUIPMENTS,
  LIMITS,
  REGIONS,
  type BodyMetric,
  type CatalogEntry,
  type Exercise,
  type Issue,
  type LoadUnit,
  type MachineSetup,
  type PainAlert,
  type Plan,
  type PlanItem,
  type Session,
  type SetLog,
} from './types';
import { BIG_DAY_NAME_CHARS, estimateMinutes } from './view';

/** Ví dụ đúng định dạng, đưa nguyên văn vào lời nhờ: cách chặn lỗi định dạng tốt nhất. */
export const EXAMPLE_JSON = `{
  "format": "orbit.workout", "version": 1,
  "title": "Toàn thân 3 buổi trên máy", "weeks": 6, "startDate": "2026-12-14",
  "schedule": { "daysPerWeek": 3, "weekdays": [1, 3, 5] },
  "deloadWeeks": [5],
  "exercises": [
    { "id": "dap-dui-may", "name": "Đạp đùi máy", "equipment": "máy", "unit": "kg", "step": 5,
      "setup": ["ghế"], "regions": ["gối", "hông"], "cues": ["Lưng áp đệm", "Không khóa gối"],
      "alternatives": ["goblet-squat"], "catalog": "dap-dui-may" },
    { "id": "goblet-squat", "name": "Goblet squat", "equipment": "tạ đơn", "unit": "kg", "step": 2,
      "setup": [], "regions": ["gối", "hông"], "cues": ["Ngực thẳng", "Gối theo mũi chân"],
      "alternatives": ["dap-dui-may"], "catalog": "goblet-squat" }
  ],
  "days": [
    { "id": "A", "name": "Buổi A", "items": [
      { "exercise": "dap-dui-may", "sets": 3, "reps": [10, 12], "load": 60, "restSec": 120 }
    ] }
  ]
}`;

/** Một bài của kho hình, đủ để kê trong lời nhờ. */
type CatalogRef = Pick<CatalogEntry, 'id' | 'name' | 'equipment'>;

/**
 * Kho hình theo nhóm dụng cụ. `full`: mỗi bài một dòng `id · tên · dụng cụ` (lời nhờ đầu tiên). `ids`: mỗi nhóm một dòng chỉ có
 * id (`máy: dap-dui-may, da-dui-may`), cho lời nhờ đã kèm lịch hay nhật ký, vốn đã dài.
 */
function catalogListing(catalog: readonly CatalogRef[], form: 'full' | 'ids'): string {
  const lines: string[] = [];
  for (const eq of EQUIPMENTS) {
    const group = catalog.filter((c) => c.equipment === eq);
    if (group.length === 0) continue;
    if (form === 'ids') {
      lines.push(`${eq}: ${group.map((c) => c.id).join(', ')}`);
      continue;
    }
    lines.push(`${eq}:`);
    for (const c of group) lines.push(`${c.id} · ${c.name} · ${c.equipment}`);
  }
  return lines.join('\n');
}

/** Luật vẽ hình cho bài ngoài kho: chuỗi SVG mà bộ lọc của app nhận, cùng một kiểu nét với hình trong kho. */
const SVG_RULE =
  "Bài không có trong kho thì bỏ trường \"catalog\" và thêm trường \"image\" vào chính bài đó, giá trị là một chuỗi SVG theo đúng luật: viewBox '0 0 240 140'; MỌI thuộc tính đặt trong dấu nháy đơn để chuỗi JSON khỏi cần escape; chỉ dùng thẻ svg, g, path, circle, rect; không text, không style, không script, không id; vẽ hai tư thế nhìn nghiêng, tư thế bắt đầu ở nửa trái, tư thế kết thúc ở nửa phải; người nét #17172B rộng 7, mút nét bo tròn, đầu là hình tròn đặc r 9; khung máy nét #A5A7B8 rộng 5; bộ phận chuyển động và mũi tên giữa hai tư thế màu #0F7553; đường sàn #DFDCD4; dưới 1500 ký tự.";

/**
 * Phần hình minh họa, chung cho bốn lời nhờ viết lịch: ưu tiên kho, kê kho (`form` như `catalogListing`), chỉ dùng id có trong
 * kho, bài ngoài kho thì vẽ "image". Mẫu 4d của bench: không có danh sách thì Claude đoán id kho ("cau-mong") và mất hình.
 */
function imageGuide(catalog: readonly CatalogRef[], form: 'full' | 'ids'): string[] {
  const listing = catalogListing(catalog, form);
  const head = 'Hình minh họa: ưu tiên bài có trong kho hình của ứng dụng, ghi "catalog": "<id>" (id của bài có thể trùng id kho) và không cần "image".';
  if (listing === '') return [head, 'Kho hình của ứng dụng đang trống, nên bài nào cũng phải vẽ "image".', SVG_RULE];
  return [
    head,
    form === 'full' ? `Kho hình của ứng dụng (id · tên · dụng cụ):\n${listing}` : `Kho hình của ứng dụng (id theo dụng cụ):\n${listing}`,
    `Chỉ ghi "catalog" bằng id có trong danh sách này, không đoán id khác. ${SVG_RULE}`,
  ];
}

/** Mức đã biết của một bài (từ nhật ký của app), để chu kỳ mới bắt đầu từ số thật. */
export interface KnownLoad {
  name: string;
  load: number;
  unit: LoadUnit;
  /** Khoảng lần của dòng lịch đã tập ở mức này; bài giữ thì `sec`. Không có cả hai là không biết khoảng. */
  reps?: [number, number];
  sec?: number;
}

/** Bối cảnh của lời nhờ: hôm nay (YYYY-MM-DD) và mức đã biết. */
export interface PromptContext {
  today: string;
  knownLoads?: readonly KnownLoad[];
}

/** Trần số mức đã biết đưa vào lời nhờ: đủ cho một phòng tập, không làm lời nhờ dài quá. */
const KNOWN_CAP = 30;

/** Ý ghi vào cues của bài chưa biết mức: tuần đầu tìm mức. Bộ đọc nhận load null, app hỏi mức khi tập (D-121). */
export const FIND_LOAD_CUE = 'Tuần 1: tìm mức tạ, còn dư 1–2 lần ở hiệp cuối';

/** "thứ Ba", "Chủ nhật". */
function weekdayName(date: string): string {
  return WEEKDAYS_VI[weekday(date)].replace('Thứ', 'thứ');
}

const flat = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * Luật viết lịch dùng chung cho bốn lời nhờ viết lịch (`buildPrompt`, `exportLog`, `reviseRequest`, `injuryRequest`), mỗi luật
 * một dòng: một chỗ sửa để các lời nhờ không lệch nhau. `buildPrompt` đặt từng dòng vào chỗ của nó trong "Luật từng trường",
 * ba lời nhờ kia kê cả danh sách `PLAN_RULES`.
 */
const RULE = {
  /** Mức đã biết cùng khoảng lần thì dùng; khác khoảng thì ước thận trọng; chưa biết thì null. Kèm ý tìm mức trong cues (D-121). */
  load: `- load: mức khởi đầu theo unit của bài, số không âm. Đã có mức tôi đang tập ở cùng khoảng lần: dùng đúng mức đó. Chưa biết mức: load null và thêm vào cues ý "${FIND_LOAD_CUE}"; Orbit sẽ hỏi mức khi tập. Khác khoảng lần với mức đã biết: ước thận trọng và cũng thêm ý đó.`,
  /** Máy nào cũng có bài thay, trừ máy không có bài tương đương (gập bụng máy, cuốn tay trước cáp): khi đó [] chứ không bịa. */
  alternatives: `- alternatives: id các bài khác trong CÙNG file này, tối đa ${LIMITS.alternatives}. Mỗi bài máy và cáp có ít nhất một bài thay thế (dùng khi máy bận), trừ khi thật sự không có bài nào thay được; khi đó để []. Bài tạ đơn, tạ đòn, thân người được để []. Bài thay thế cũng phải được khai trong exercises.`,
  /** Chữ lớn của Hôm nay tối đa `BIG_DAY_NAME_CHARS` ký tự; nhóm cơ sau dấu hai chấm (`dayHero`). */
  dayName: `- name của buổi: tên ngắn tối đa ${BIG_DAY_NAME_CHARS} ký tự, vì app in tên này bằng chữ rất lớn (ví dụ "Thân trên", "Đẩy", "Buổi A"). Nhóm cơ ghi sau dấu hai chấm, không tính vào ${BIG_DAY_NAME_CHARS} ký tự: "Thân trên: ngực, lưng". Không mở đầu bằng thứ trong tuần: tiến độ đếm theo số buổi nên buổi có thể rơi vào thứ khác.`,
  /** Lịch sử và mức tạ nối theo id; hình của bài ngoài kho mang sang bằng "same". */
  keepIds: '- Bài tập tiếp từ lịch trước (nếu có) giữ nguyên id: Orbit nối lịch sử và mức tạ theo id. Bài đó không có trong kho hình thì ghi "image": "same". Bài mới đặt id mới.',
} as const;

/** Mọi luật viết lịch dùng chung, theo thứ tự kê trong lời nhờ sửa lịch và nhật ký hết chu kỳ. */
export const PLAN_RULES: readonly string[] = [RULE.load, RULE.alternatives, RULE.dayName, RULE.keepIds];

/**
 * Chữ trước khối json: chỉ lưu ý sức khỏe. Bộ đọc giữ lời đó vào ghi chú khi có từ nói về sức khỏe (`leadText`), lời kể việc thì
 * bỏ; mẫu 4c của bench viết một câu tóm tắt những gì đã đổi ở đó, nên nói rõ chỗ của nó là notes.
 */
export const LEAD_RULE = `Trước khối json chỉ viết lưu ý sức khỏe (nếu có, tối đa ba câu, ví dụ khuyên tôi hỏi bác sĩ trước); những gì đã đổi thì ghi vào notes (dưới ${LIMITS.notesChars} ký tự). Ngoài ra không thêm chữ nào.`;

/** Lời tự kiểm tra cuối các lời nhờ viết lịch: đúng những chỗ bộ đọc hay từ chối hoặc cảnh báo (mẫu 4d, 4f-loi của bench). */
const SELF_CHECK =
  'Trước khi gửi, tự kiểm tra: mọi id được nhắc đến đều có trong exercises; mọi "catalog" đều có trong kho hình; mỗi mục có đúng một trong reps và sec; bài máy và cáp có bài thay thế nếu có bài thay được; JSON hợp lệ, không chú thích, không dấu phẩy thừa.';

/** Cách gửi lịch viết lại (sửa giữa chu kỳ, chu kỳ kế tiếp): cả lịch trong một khối json, rồi luật chữ trước khối. */
const RESEND = `- Gửi TOÀN BỘ lịch mới, cùng định dạng orbit.workout version 1 như lịch hiện tại, trong MỘT khối \`\`\`json (đặt trong một artifact cũng được, tôi bấm nút sao chép). ${LEAD_RULE}`;

/**
 * Dòng startDate theo hôm nay (YYYY-MM-DD). Lịch mới (`thứ Hai`) ưu tiên thứ Hai tới; lịch sửa giữa chu kỳ (`hôm nay`) ưu tiên
 * hôm nay. Không có ngày hợp lệ thì một dòng chung không có ngày.
 */
function startLine(today: string | undefined, prefer: 'thứ Hai' | 'hôm nay'): string {
  if (!isISODate(today)) {
    return prefer === 'thứ Hai' ? '- startDate: ngày có thật, dạng YYYY-MM-DD, nên là thứ Hai của tuần bắt đầu tập.' : '- startDate: ngày tôi tập tiếp, dạng YYYY-MM-DD.';
  }
  const monday = comingMonday(today);
  if (prefer === 'hôm nay') return `- startDate: ${today} nếu tôi tập tiếp ngay (hôm nay là ${weekdayName(today)}), hoặc thứ Hai tới (${monday}); dạng YYYY-MM-DD.`;
  return `- startDate: ngày có thật, dạng YYYY-MM-DD. Hôm nay là ${weekdayName(today)} ${today}; ghi thứ Hai tới (${monday}), hoặc hôm nay nếu tôi muốn bắt đầu ngay.`;
}

/** "12–15 lần", "12 lần", "30 giây"; không biết khoảng thì "". */
function rangeLabel(k: Pick<KnownLoad, 'reps' | 'sec'>): string {
  if (k.reps) return k.reps[0] === k.reps[1] ? `${num(k.reps[1])} lần` : `${num(k.reps[0])}–${num(k.reps[1])} lần`;
  return typeof k.sec === 'number' && Number.isFinite(k.sec) ? `${num(k.sec)} giây` : '';
}

/**
 * "Đạp đùi máy 12–15 lần: 50 kg, 6–8 lần: 80 kg; Kéo xô máy nấc 7": mỗi bài một cụm, mỗi khoảng lần một mức, không gộp hai khoảng
 * thành một số. Bỏ bài thân người, mức hỏng, mục trùng (cùng tên bỏ dấu, đơn vị, khoảng); tối đa `KNOWN_CAP` mục.
 */
function knownLine(list: readonly KnownLoad[]): string {
  const seen = new Set<string>();
  const groups = new Map<string, { name: string; parts: string[] }>();
  let count = 0;
  for (const k of list) {
    const name = flat(k.name).slice(0, LIMITS.nameChars);
    const label = rangeLabel(k);
    const group = `${nameKey(name)}|${k.unit}`;
    const key = `${group}|${label}`;
    if (!name || k.unit === 'thân' || !Number.isFinite(k.load) || k.load < 0 || seen.has(key)) continue;
    seen.add(key);
    const g = groups.get(group) ?? { name, parts: [] };
    g.parts.push(label ? `${label}: ${loadText(k.unit, k.load)}` : loadText(k.unit, k.load));
    groups.set(group, g);
    if (++count >= KNOWN_CAP) break;
  }
  return [...groups.values()].map((g) => `${g.name} ${g.parts.join(', ')}`).join('; ');
}

/**
 * Mức làm việc gần nhất của từng bài có tạ, theo từng khoảng lần, từ buổi đã xong của mọi lịch (mới nhất trước), để đưa vào
 * `buildPrompt`. Tên, đơn vị và khoảng lần (dòng lịch của buổi đó, `logGoal`) lấy theo lịch của buổi; buổi của lịch không có trong
 * `plans` bị bỏ. Mỗi (bài cùng tên và đơn vị, khoảng lần) một mục: 12–15 lần 50 kg và 6–8 lần 80 kg là hai mục.
 */
export function knownLoads(plans: readonly { id: string; plan: Plan }[], sessions: readonly Session[]): KnownLoad[] {
  const byPlan = new Map(plans.map((p) => [p.id, p.plan]));
  const start = (s: Session) => (Number.isFinite(s.startedAt) ? s.startedAt : -Infinity);
  const sorted = sessions.filter((s) => s.status === 'xong').sort((a, b) => (a.date === b.date ? start(b) - start(a) : a.date < b.date ? 1 : -1));
  const seen = new Set<string>();
  const out: KnownLoad[] = [];
  for (const s of sorted) {
    const plan = byPlan.get(s.planId);
    if (!plan) continue;
    s.exercises.forEach((log, i) => {
      const ex = plan.exercises.find((e) => e.id === log.exercise);
      if (!ex || ex.unit === 'thân' || log.skipped) return;
      const g = logGoal(plan, s, i);
      const range: Pick<KnownLoad, 'reps' | 'sec'> = g?.reps ? { reps: [g.reps[0], g.reps[1]] } : g?.sec !== undefined ? { sec: g.sec } : {};
      const key = `${nameKey(ex.name)}|${ex.unit}|${rangeLabel(range)}`;
      if (seen.has(key)) return;
      const load = workLoad(log.sets.filter((x) => x.done));
      if (load === null) return;
      seen.add(key);
      out.push({ name: ex.name, load, unit: ex.unit, ...range });
    });
  }
  return out;
}

/**
 * Lời nhờ đầu tiên: Claude hỏi năm nhóm câu, rồi trả đúng một đối tượng JSON. Có `ctx` thì nói hôm nay và thứ Hai tới để Claude
 * đặt `startDate`, và kê mức đã biết (`knownLoads`) để chu kỳ mới bắt đầu từ số thật.
 */
export function buildPrompt(catalog: readonly CatalogRef[], ctx?: PromptContext): string {
  const today = isISODate(ctx?.today) ? ctx.today : null;
  const monday = today ? comingMonday(today) : null;
  const known = ctx?.knownLoads ? knownLine(ctx.knownLoads) : '';
  return [
    'Bạn là huấn luyện viên thể lực. Tôi tập ở phòng gym và muốn một lịch tập chủ yếu trên máy. Hãy hỏi tôi lần lượt năm nhóm câu dưới đây. Mỗi lần chỉ hỏi MỘT nhóm, đợi tôi trả lời rồi mới hỏi nhóm kế tiếp.',
    '1. Tuổi, giới, chiều cao, cân nặng, đã tập đều bao lâu.',
    '2. Mục tiêu chính: khỏe chung, tăng cơ, giảm mỡ hay sức bền.',
    monday
      ? `3. Mấy buổi mỗi tuần, mỗi buổi bao nhiêu phút, rảnh những thứ nào trong tuần; bắt đầu từ thứ Hai tới (${monday}) hay ngay hôm nay.`
      : '3. Mấy buổi mỗi tuần, mỗi buổi bao nhiêu phút, rảnh những thứ nào trong tuần.',
    '4. Phòng tập có những máy nào, chồng tạ ghi kg hay chỉ đánh số nấc, mỗi nấc bao nhiêu kg nếu biết; mức đang tập được ở các máy đã quen (ví dụ đạp đùi 60 kg × 12), máy chưa biết mức thì cứ nói chưa biết. Mời tôi gửi ảnh máy và ảnh nhãn chồng tạ nếu tiện, để bạn đặt đúng unit và step.',
    '5. Chấn thương, chỗ hay đau, bệnh nền, thuốc đang dùng. Nếu có điều gì cần bác sĩ đồng ý trước khi tập, hãy nói thẳng và khuyên tôi đi khám trước.',
    ...(known ? [`Mức tôi đang tập, Orbit ghi từ các buổi gần nhất (đặt load theo luật load bên dưới, khỏi hỏi lại): ${known}.`] : []),
    '',
    `Có đủ câu trả lời thì viết một chu kỳ 4 đến 6 tuần, ưu tiên bài trên máy. Trả lời bằng MỘT đối tượng JSON trong một khối \`\`\`json, định dạng orbit.workout, version 1 (đặt JSON trong một artifact cũng được: tôi bấm nút sao chép của artifact, trên iPhone cách này dễ nhất). ${LEAD_RULE} Ví dụ đúng:`,
    '```json',
    EXAMPLE_JSON,
    '```',
    '',
    'Luật từng trường:',
    `- id: chữ thường, không dấu, nối bằng gạch, không trùng nhau, tối đa ${LIMITS.nameChars} ký tự.`,
    `- equipment: một trong ${EQUIPMENTS.join(', ')}.`,
    '- unit: kg, nấc hoặc thân. Bài thân người dùng unit "thân", step 0, load null.',
    '- step: một bước tăng của máy theo unit, lớn hơn 0 (ví dụ 5 kg hoặc 1 nấc).',
    `- setup: chỉ TÊN các chỗ chỉnh của máy (ghế, tựa lưng, đệm đùi), tối đa ${LIMITS.setup}, không ghi số.`,
    `- regions: chỉ chọn trong chín vùng: ${REGIONS.join(', ')}.`,
    `- cues: 2 đến 3 ý ngắn (thêm ý tìm mức nếu cần), mỗi ý dưới ${LIMITS.cueChars} ký tự.`,
    RULE.alternatives,
    `- items: sets là số nguyên từ 1 đến ${LIMITS.sets}. reps là [đáy, đỉnh], số nguyên từ 1 đến 100, đáy không lớn hơn đỉnh; hoặc sec là số giây nguyên từ 5 đến 600 với bài giữ tư thế; chỉ ghi đúng một trong hai. load theo luật ngay dưới. restSec là số giây nghỉ nguyên từ 0 đến 600.`,
    RULE.load,
    '- weekdays: 1 là thứ Hai, 7 là Chủ nhật; số phần tử bằng daysPerWeek.',
    '- days: mỗi phần tử là một buổi tập. Ứng dụng đi lần lượt qua các buổi theo thứ tự rồi quay vòng, mỗi tuần tập daysPerWeek buổi.',
    RULE.dayName,
    `- notes (không bắt buộc): một đoạn ghi chú chung cho cả chu kỳ, dưới ${LIMITS.notesChars} ký tự. Lưu ý sức khỏe dài hơn ba câu thì viết vào đây, không viết vào title hay cues.`,
    startLine(ctx?.today, 'thứ Hai'),
    '- deloadWeeks: số thứ tự các tuần nên nhẹ hơn. Ứng dụng tự giảm số hiệp, bạn không viết bài nhẹ.',
    `- Giới hạn: tối đa ${LIMITS.exercises} bài, ${LIMITS.days} buổi, ${LIMITS.itemsPerDay} bài mỗi buổi, ${LIMITS.weeks} tuần; tên bài tối đa ${LIMITS.nameChars} ký tự.`,
    '- Ứng dụng tự lo việc tăng giảm tạ theo từng buổi, đừng ghi quy tắc tiến triển.',
    RULE.keepIds,
    '',
    ...imageGuide(catalog, 'full'),
    '',
    'Nếu câu trả lời quá dài cho một tin nhắn: dừng ở cuối một bài hoặc một mục, đóng khối mã rồi viết "còn tiếp" trên một dòng riêng. Khi tôi nhắn "tiếp", mở một khối \`\`\`json mới và viết nối từ đúng ký tự kế tiếp của JSON: không lặp lại chữ đã gửi, không bắt đầu lại đối tượng từ đầu.',
    '',
    SELF_CHECK,
  ].join('\n');
}

const FIX_CAP = 20;

/** Một danh sách đánh số, tối đa 20 dòng; thừa thì thêm một dòng nói còn bao nhiêu. */
function numbered(issues: Issue[]): string[] {
  const lines = issues.slice(0, FIX_CAP).map((it, i) => `${i + 1}. ${it.where}: ${it.message}`);
  if (issues.length > FIX_CAP) {
    lines.push(`Còn ${issues.length - FIX_CAP} chỗ nữa, tôi sẽ báo sau khi bạn sửa các chỗ trên.`);
  }
  return lines;
}

/** Lời nhờ Claude sửa file khi bộ đọc từ chối (có lỗi) hoặc chỉ có cảnh báo. */
export function fixRequest(errors: Issue[], warnings: Issue[]): string {
  const out: string[] = [];
  if (errors.length > 0) {
    out.push(
      'File lịch tập bạn gửi chưa nhập được vào Orbit. Sửa giúp tôi đúng các chỗ sau rồi gửi lại TOÀN BỘ file JSON (một khối duy nhất):',
      '',
      ...numbered(errors),
    );
    if (warnings.length > 0) {
      out.push('', 'Các chỗ sau không bắt buộc, nhưng sửa được thì tốt hơn:', ...numbered(warnings));
    }
  } else if (warnings.length > 0) {
    out.push(
      'File lịch tập bạn gửi nhập được vào Orbit, nhưng có vài chỗ nên cải thiện. Nếu muốn, sửa giúp tôi các chỗ sau rồi gửi lại TOÀN BỘ file JSON (một khối duy nhất):',
      '',
      ...numbered(warnings),
    );
  } else {
    out.push('File lịch tập bạn gửi không có chỗ nào cần sửa.');
  }
  return out.join('\n');
}

/** Số theo kiểu Việt: dấu phẩy thập phân, tối đa 2 chữ số sau dấu phẩy. */
function num(n: number): string {
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

function loadText(unit: Exercise['unit'], load: number): string {
  if (unit === 'nấc') return `nấc ${num(load)}`;
  if (unit === 'thân') return 'thân người';
  return `${num(load)} kg`;
}

function trimNote(note: string, cap = 200): string {
  const f = flat(note);
  return f.length > cap ? `${f.slice(0, cap - 1)}…` : f;
}

/** Lịch ở dạng file, không hình: SVG thành "same", hình kho thành "catalog". */
function planForExport(plan: Plan): unknown {
  return {
    format: plan.format,
    version: plan.version,
    title: plan.title,
    weeks: plan.weeks,
    startDate: plan.startDate,
    schedule: { daysPerWeek: plan.schedule.daysPerWeek, weekdays: [...plan.schedule.weekdays] },
    deloadWeeks: [...plan.deloadWeeks],
    exercises: plan.exercises.map((ex) => {
      const out: Record<string, unknown> = {
        id: ex.id,
        name: ex.name,
        equipment: ex.equipment,
        unit: ex.unit,
        step: ex.step,
        setup: [...ex.setup],
        regions: [...ex.regions],
        cues: [...ex.cues],
        alternatives: [...ex.alternatives],
      };
      if (ex.next !== undefined) out.next = ex.next;
      if (ex.image?.kind === 'catalog') out.catalog = ex.image.id;
      else if (ex.image) out.image = 'same';
      return out;
    }),
    days: plan.days.map((d) => ({
      id: d.id,
      name: d.name,
      items: d.items.map((it: PlanItem) => {
        const out: Record<string, unknown> = { exercise: it.exercise, sets: it.sets };
        if (it.reps) out.reps = [...it.reps];
        if (it.sec !== undefined) out.sec = it.sec;
        out.load = it.load;
        out.restSec = it.restSec;
        return out;
      }),
    })),
    ...(plan.notes ? { notes: plan.notes } : {}),
  };
}

interface Perf {
  session: Session;
  /** Hiệp đã tích của đề bài. */
  sets: SetLog[];
  /** Hiệp thêm đã tích (ngoài số hiệp của đề bài): chép riêng "+ thêm 35×8". */
  extra: SetLog[];
  /** Bỏ bài giữa chừng sau khi đã tích vài hiệp: lý do bỏ. */
  skipped?: 'đau' | 'máy bận' | 'khác';
  /** Mức cao nhất của các hiệp đề bài (chỉ có hiệp thêm thì của hiệp thêm). */
  load: number | null;
  effort?: 0 | 1 | 2;
  /** Bài giữ tư thế (tính bằng giây) ở lần này. */
  timed: boolean;
  /** Tên bài theo lịch khi lần này là bài làm thay. */
  replaced?: string;
}

/** Các lần tập một bài trong cùng một buổi: lịch có thể có hai dòng cùng bài (D-121), mỗi dòng một `Perf`. */
interface Visit {
  session: Session;
  rows: Perf[];
  /** Mức cao nhất của buổi trên mọi dòng; chưa dòng nào ghi mức thì null. */
  load: number | null;
}

/** Gộp các lần tập (đã theo thứ tự buổi) thành mỗi buổi một mục: đếm buổi, so mức theo buổi chứ không theo dòng. */
function visitsOf(list: readonly Perf[]): Visit[] {
  const out: Visit[] = [];
  for (const p of list) {
    const last = out.at(-1);
    if (last && last.session.id === p.session.id) {
      last.rows.push(p);
      if (p.load !== null) last.load = last.load === null ? p.load : Math.max(last.load, p.load);
    } else {
      out.push({ session: p.session, rows: [p], load: p.load });
    }
  }
  return out;
}

const SKIP_ORDER = ['đau', 'máy bận', 'khác'] as const;
/** Mỗi bài chép tối đa bấy nhiêu buổi gần nhất, để nhật ký cả chu kỳ không quá dài. */
export const LOG_SESSIONS_CAP = 12;
const ANSWER_CAP = 300;

/** Buổi đã xong, theo thứ tự buổi. */
const doneOf = (sessions: readonly Session[]): Session[] => sessions.filter((s) => s.status === 'xong').sort((a, b) => a.index - b.index);

const hasLoadValue = (l: number | null | undefined): l is number => typeof l === 'number' && Number.isFinite(l) && l >= 0;

/** Các hiệp của một lần tập, gọn: "40×12,12,11", đổi mức giữa chừng "40×12,12; 35×10", hiệp chưa ghi mức "?×12", thân người "12,11". */
function compactSets(sets: readonly SetLog[], unit: LoadUnit, timed: boolean): string {
  const tail = timed ? ' giây' : '';
  if (unit === 'thân') return `${sets.map((x) => num(x.reps)).join(',')}${tail}`;
  const runs: { load: number | null; reps: number[] }[] = [];
  for (const x of sets) {
    const load = hasLoadValue(x.load) ? x.load : null;
    const last = runs.at(-1);
    if (last && last.load === load) last.reps.push(x.reps);
    else runs.push({ load, reps: [x.reps] });
  }
  return `${runs.map((r) => `${r.load === null ? '?' : num(r.load)}×${r.reps.map(num).join(',')}`).join('; ')}${tail}`;
}

/** Lần đổi bài đã lưu là vì đau khi buổi đó báo đau ở vùng của bài theo lịch (như nextSession), còn lại là máy bận (màn Đang tập chỉ đổi vì máy bận). */
function swapWhy(session: Session, planned: Exercise | undefined): 'đau' | 'máy bận' {
  const r = session.readiness;
  return r.kind === 'đau' && !!planned && planned.regions.some((x) => r.regions.includes(x)) ? 'đau' : 'máy bận';
}

/** Mỗi bài đã tập có tạ mà chưa lần nào ghi mức. */
export interface LogIssue {
  kind: 'chưa ghi mức';
  exercise: string;
  name: string;
  /** Số buổi đã tập bài đó (đều không ghi mức). */
  sessions: number;
  /** "Kéo xô máy: 3 buổi chưa ghi mức". */
  text: string;
}

/** Chỗ thiếu của nhật ký trước khi chép cho Claude: bài có tạ đã tập mà chưa lần nào ghi mức (theo thứ tự trong lịch). */
export function logIssues(plan: Plan, sessions: readonly Session[]): LogIssue[] {
  const count = new Map<string, number>();
  const loaded = new Set<string>();
  for (const s of doneOf(sessions)) {
    const seen = new Set<string>();
    for (const log of s.exercises) {
      // Bài bỏ giữa chừng vẫn tính các hiệp đã tích trước khi bỏ.
      const sets = log.sets.filter((x) => x.done);
      if (sets.length === 0) continue;
      if (sets.some((x) => hasLoadValue(x.load))) loaded.add(log.exercise);
      if (!seen.has(log.exercise)) count.set(log.exercise, (count.get(log.exercise) ?? 0) + 1);
      seen.add(log.exercise);
    }
  }
  return plan.exercises
    .filter((e) => e.unit !== 'thân' && count.has(e.id) && !loaded.has(e.id))
    .map((e) => {
      const n = count.get(e.id) as number;
      return { kind: 'chưa ghi mức' as const, exercise: e.id, name: e.name, sessions: n, text: `${e.name}: ${n} buổi chưa ghi mức` };
    });
}

/** Phút ước của một buổi theo lịch (số hiệp và giờ nghỉ), như màn Hôm nay. */
function plannedMinutes(plan: Plan, index: number): number | null {
  if (plan.days.length === 0) return null;
  const m = estimateMinutes(plan.days[index % plan.days.length].items);
  return m > 0 ? m : null;
}

/** "Thời gian mỗi buổi: trung bình 52 phút (8 buổi có giờ); lịch ước khoảng 45 phút". Không buổi nào có giờ thì null. */
function minutesLine(plan: Plan, done: readonly Session[]): string | null {
  const real = done.map((s) => sessionStats(s).minutes).filter((m): m is number => m !== null);
  if (real.length === 0) return null;
  const avg = Math.round(real.reduce((a, b) => a + b, 0) / real.length);
  const planned = done.map((s) => plannedMinutes(plan, s.index)).filter((m): m is number => m !== null);
  const est = planned.length ? Math.round(planned.reduce((a, b) => a + b, 0) / planned.length / 5) * 5 : 0;
  return `Thời gian mỗi buổi: trung bình ${avg} phút (${real.length} buổi có giờ)${est > 0 ? `; lịch ước khoảng ${est} phút (theo số hiệp và giờ nghỉ)` : ''}`;
}

/** Lý do bỏ bài giữa chừng, chép sau các hiệp đã tích. */
const SKIP_TAIL: Record<'đau' | 'máy bận' | 'khác', string> = { đau: ' (bỏ dở vì đau)', 'máy bận': ' (bỏ dở vì máy bận)', khác: ' (bỏ dở)' };

/**
 * Phần số liệu dùng chung cho nhật ký hết chu kỳ và lời nhờ sửa lịch: từng bài (mỗi buổi một dòng, tối đa `LOG_SESSIONS_CAP`
 * buổi gần nhất), số lần bỏ bài và đổi bài, bài chưa tập lần nào, sức khỏe các buổi, ghi chú. `done` khác rỗng.
 * `setups`: số chỉnh máy và ghi chú ghim chép theo từng bài; `prefs`: lựa chọn riêng để biết đơn vị của bài kho ngoài lịch
 * (mặc định là `setups`). Bài kho ngoài lịch ghi "(id, bài ngoài lịch, mã kho)"; hiệp thêm chép sau hiệp đề bài "+ thêm 35×8";
 * bài bỏ giữa chừng vẫn chép các hiệp đã tích trước khi bỏ.
 */
function logBody(plan: Plan, done: readonly Session[], setups: readonly MachineSetup[], prefs: readonly MachineSetup[] = setups): string[] {
  const out: string[] = ['', 'Từng bài đã tập (mỗi buổi một dòng: ngày, mức×số lần từng hiệp; ? là hiệp chưa ghi mức):'];
  // Bản lịch ở bộ nhớ có thêm bài kho mà nhật ký đã dùng: tên, đơn vị, kiểu (giữ hay lần) của bài đó. Lịch chép kèm vẫn là lịch gốc.
  const live = planWithLibrary(plan, done, prefs);
  const own = new Set(plan.exercises.map((e) => e.id));
  const byId = new Map(live.exercises.map((e) => [e.id, e]));
  const holds = new Set<string>();
  for (const d of plan.days) for (const it of d.items) if (it.sec !== undefined) holds.add(it.exercise);

  const perfs = new Map<string, Perf[]>();
  const skips = new Map<string, Record<string, number>>();
  const swaps = new Map<string, Record<string, number>>();
  const order: string[] = [];
  const note = (id: string) => {
    if (perfs.has(id)) return;
    perfs.set(id, []);
    order.push(id);
  };
  for (const s of done) {
    s.exercises.forEach((log, i) => {
      if (log.planned !== log.exercise) note(log.planned);
      note(log.exercise);
      if (log.skipped) {
        const m = skips.get(log.exercise) ?? {};
        m[log.skipped] = (m[log.skipped] ?? 0) + 1;
        skips.set(log.exercise, m);
      }
      const ticked = log.sets.filter((x) => x.done);
      if (ticked.length === 0) return;
      if (log.planned !== log.exercise) {
        const why = swapWhy(s, byId.get(log.planned));
        const m = swaps.get(log.planned) ?? {};
        m[why] = (m[why] ?? 0) + 1;
        swaps.set(log.planned, m);
      }
      const goal = logGoal(live, s, i);
      const sets = ticked.filter((x) => !x.extra);
      const extra = ticked.filter((x) => x.extra);
      const loads = (sets.length > 0 ? sets : extra).map((x) => x.load).filter(hasLoadValue);
      const perf: Perf = {
        session: s,
        sets,
        extra,
        load: loads.length > 0 ? Math.max(...loads) : null,
        effort: log.effort,
        timed: goal ? goal.sec !== undefined && !goal.reps : holds.has(log.exercise),
      };
      if (log.skipped) perf.skipped = log.skipped;
      if (log.planned !== log.exercise) perf.replaced = byId.get(log.planned)?.name ?? log.planned;
      perfs.get(log.exercise)!.push(perf);
    });
  }

  for (const id of order) {
    const ex = byId.get(id);
    const unit = ex?.unit ?? 'kg';
    const hold = holds.has(id);
    const list = perfs.get(id) ?? [];
    // Hai dòng cùng bài trong một buổi là một buổi: đếm, so mức và chép theo buổi.
    const visits = visitsOf(list);
    const word = hold ? 'giây' : 'lần';
    const where = !own.has(id) && ex ? `${id}, bài ngoài lịch, mã kho` : id;
    out.push(`- ${ex?.name ?? id} (${where})`, `  Số buổi tập: ${visits.length}`);

    if (visits.length > 0) {
      if (unit === 'thân') {
        out.push('  Mức: thân người');
      } else {
        const loaded = visits.filter((v) => v.load !== null);
        if (loaded.length === 0) {
          out.push('  Mức: chưa ghi mức (hỏi tôi mức thật trước khi đặt load)');
        } else {
          const a = loadText(unit, loaded[0].load as number);
          const b = loadText(unit, loaded[loaded.length - 1].load as number);
          out.push(`  Mức: ${a === b ? `${a} (không đổi)` : `${a} → ${b}`}`);
        }
      }

      // Hiệp tốt nhất: mức cao nhất, cùng mức thì nhiều lần nhất.
      let best: SetLog | null = null;
      for (const p of list) {
        for (const x of [...p.sets, ...p.extra]) {
          if (
            best === null ||
            (x.load ?? -1) > (best.load ?? -1) ||
            ((x.load ?? -1) === (best.load ?? -1) && x.reps > best.reps)
          ) {
            best = x;
          }
        }
      }
      if (best) {
        const at = best.load !== null && unit !== 'thân' ? ` × ${loadText(unit, best.load)}` : '';
        out.push(`  Hiệp tốt nhất: ${num(best.reps)} ${word}${at}`);
      }

      if (visits.length > LOG_SESSIONS_CAP) out.push(`  (${visits.length - LOG_SESSIONS_CAP} buổi đầu không chép)`);
      // Mỗi buổi một dòng; hai dòng cùng bài của buổi đó nối bằng "; " như hai mức trong một dòng.
      for (const v of visits.slice(-LOG_SESSIONS_CAP)) {
        const replaced = v.rows.find((p) => p.replaced)?.replaced;
        const extra = `${replaced ? ` (thay ${replaced})` : ''}${v.rows.some((p) => p.effort === 0) ? ' hết sức' : ''}`;
        const row = (p: Perf) => {
          const parts = p.sets.length > 0 ? [compactSets(p.sets, unit, p.timed)] : [];
          if (p.extra.length > 0) parts.push(`+ thêm ${compactSets(p.extra, unit, p.timed)}`);
          return `${parts.join(' ')}${p.skipped ? SKIP_TAIL[p.skipped] : ''}`;
        };
        out.push(`  ${formatDM(v.session.date)} ${v.rows.map(row).join('; ')}${extra}`);
      }

      if (list.some((p) => p.effort !== undefined)) {
        out.push(`  Hiệp cuối hết sức: ${visits.filter((v) => v.rows.some((p) => p.effort === 0)).length} / ${visits.length} buổi`);
      }
    }

    const sk = skips.get(id);
    if (sk) {
      const n = Object.values(sk).reduce((a, b) => a + b, 0);
      const why = SKIP_ORDER.filter((r) => sk[r]).map((r) => `${r} ${sk[r]}`);
      out.push(`  Bỏ bài: ${n} lần (${why.join(', ')})`);
    }
    const sw = swaps.get(id);
    if (sw) {
      const n = Object.values(sw).reduce((a, b) => a + b, 0);
      const why = (['máy bận', 'đau'] as const).filter((r) => sw[r]).map((r) => `${r} ${sw[r]}`);
      out.push(`  Đổi sang bài khác: ${n} lần (${why.join(', ')})`);
    }

    const setup = setups.find((x) => x.exercise === id);
    const vals = setup ? Object.entries(setup.values).filter(([, v]) => v !== '') : [];
    if (vals.length > 0) out.push(`  Chỉnh máy: ${vals.map(([k, v]) => `${k} ${v}`).join(', ')}`);
    const pinned = setup?.note ? trimNote(setup.note) : '';
    if (pinned) out.push(`  Ghi chú bài này: ${pinned}`);
  }

  const never: string[] = [];
  for (const d of plan.days) {
    for (const it of d.items) {
      if (perfs.has(it.exercise) || never.includes(it.exercise)) continue;
      never.push(it.exercise);
    }
  }
  if (never.length > 0) out.push(`Bài trong lịch chưa tập lần nào: ${never.map((id) => byId.get(id)?.name ?? id).join(', ')}`);

  const tired = done.filter((s) => s.readiness.kind === 'mệt');
  const pain = done.filter((s) => s.readiness.kind === 'đau');
  out.push('', 'Sức khỏe các buổi:');
  out.push(`Mệt: ${tired.length} buổi${tired.length ? ` (${tired.map((s) => s.date).join(', ')})` : ''}`);
  if (pain.length === 0) {
    out.push('Đau: 0 buổi');
  } else {
    const parts = pain.map((s) => `${s.date}: ${s.readiness.kind === 'đau' ? s.readiness.regions.join(', ') : ''}`);
    out.push(`Đau: ${pain.length} buổi (${parts.join('; ')})`);
  }

  const notes = done.filter((s) => s.note && trimNote(s.note) !== '');
  if (notes.length > 0) {
    out.push('', 'Ghi chú của tôi:');
    for (const s of notes) out.push(`${s.date}: ${trimNote(s.note as string)}`);
  }
  return out;
}

/** Lịch hiện tại nhúng cuối lời nhờ, dạng file một dòng. */
function planBlock(plan: Plan): string[] {
  return ['', 'Lịch hiện tại (hình đã thay bằng "catalog" hoặc "same", giữ nguyên khi dùng lại bài):', '```json', JSON.stringify(planForExport(plan)), '```'];
}

/**
 * Bối cảnh của lời nhờ viết lại lịch (sửa giữa chu kỳ, chu kỳ kế tiếp): hôm nay (YYYY-MM-DD), kho hình (mặc định kho của app)
 * và lựa chọn riêng của từng bài (`setups`: lời nhờ sửa lịch chỉ dùng để biết đơn vị của bài kho ngoài lịch, không chép số
 * chỉnh máy).
 */
export interface RewriteContext {
  today?: string;
  catalog?: readonly CatalogRef[];
  setups?: readonly MachineSetup[];
}

/**
 * Phần luật của lời nhờ viết lại lịch, sau câu dẫn `head`: cách gửi, các dòng riêng của lời nhờ (`own`), ngày bắt đầu, luật viết
 * lịch chung (`PLAN_RULES`) và hình minh họa với kho kê gọn chỉ id. Không kèm lời tự kiểm tra của `buildPrompt`: lời nhờ đã mang
 * lịch hay nhật ký nên dài sẵn, và hai chỗ hay sai (bài thay thế chưa khai, id kho đoán) đã có trong luật.
 */
function rewriteRules(head: string, own: readonly string[], start: string, catalog: readonly CatalogRef[]): string[] {
  return ['', head, RESEND, ...own, start, ...PLAN_RULES, '', ...imageGuide(catalog, 'ids')];
}

/** Câu trả lời thêm lúc chép nhật ký hết chu kỳ. Ô để trống thì không chép. */
export interface LogAnswers {
  goalChanged?: string;
  newPain?: string;
  likes?: string;
  dislikes?: string;
}

const ANSWER_LABELS: [keyof LogAnswers, string][] = [
  ['goalChanged', 'Mục tiêu có đổi không'],
  ['newPain', 'Chỗ đau mới'],
  ['likes', 'Bài thích'],
  ['dislikes', 'Bài không thích'],
];

/** Dữ liệu vào của nhật ký chu kỳ: lịch, các buổi của lịch đó, cân nặng, lựa chọn riêng của từng bài. */
export interface LogInput {
  plan: Plan;
  sessions: Session[];
  metrics: BodyMetric[];
  setups: MachineSetup[];
}

/**
 * Riêng phần số liệu của nhật ký chu kỳ, không kèm lời nhờ, luật viết lịch hay lịch hiện tại: tên chu kỳ, số buổi, cân nặng,
 * vòng eo, từng bài, sức khỏe các buổi, ghi chú. `exportLog` dùng cho chu kỳ kế tiếp; máy chủ riêng (D-135) dùng nguyên phần
 * này để Claude đọc giữa chu kỳ, khi chưa ai nhờ viết lịch mới.
 */
export function logFacts(input: LogInput): string[] {
  const { plan } = input;
  const done = doneOf(input.sessions);
  const total = plan.weeks * plan.schedule.daysPerWeek;
  const out: string[] = [`Chu kỳ: ${plan.title}`];
  if (done.length === 0) {
    out.push(`Số buổi đã tập: 0 / ${total}`, 'Chưa có buổi nào tập xong.');
  } else {
    out.push(
      `Buổi đầu: ${done[0].date}. Buổi cuối: ${done[done.length - 1].date}`,
      `Số buổi đã tập: ${done.length} / ${total}`,
    );
    const minutes = minutesLine(plan, done);
    if (minutes) out.push(minutes);
  }

  const metrics = [...input.metrics].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  if (metrics.length === 1) {
    out.push(`Cân nặng: ${num(metrics[0].kg)} kg (${metrics[0].date})`);
  } else if (metrics.length > 1) {
    const first = metrics[0];
    const last = metrics[metrics.length - 1];
    out.push(`Cân nặng: ${num(first.kg)} kg (${first.date}) → ${num(last.kg)} kg (${last.date})`);
  }
  const waists = metrics.flatMap((m) => (m.waistCm === undefined ? [] : [`${num(m.waistCm)} cm (${m.date})`]));
  if (waists.length > 0) out.push(`Vòng eo: ${waists.length === 1 ? waists[0] : `${waists[0]} → ${waists[waists.length - 1]}`}`);

  if (done.length > 0) out.push(...logBody(plan, done, input.setups));
  return out;
}

/**
 * Nhật ký cả chu kỳ ở dạng chữ thường, kèm lịch hiện tại, để Claude viết chu kỳ kế tiếp: lời nhờ, luật viết lịch (như
 * `buildPrompt`, kho kê gọn), số liệu (`logFacts`), lịch hiện tại. `ctx.today` (YYYY-MM-DD) để Claude đặt startDate là thứ Hai tới.
 */
export function exportLog(input: LogInput & { answers?: LogAnswers }, ctx?: RewriteContext): string {
  const { plan } = input;
  const out: string[] = [];

  out.push(
    'Hãy viết chu kỳ tập kế tiếp cho tôi, cùng định dạng orbit.workout như lịch hiện tại, dựa trên các số liệu thật dưới đây. Giữ những bài đã tiến bộ, cân nhắc lại những bài đứng yên hoặc làm tôi đau.',
    ...rewriteRules('Khi viết:', ['- weeks: 4 đến 6 tuần.'], startLine(ctx?.today, 'thứ Hai'), ctx?.catalog ?? CATALOG),
    '',
    'Số liệu cả chu kỳ:',
    ...logFacts(input),
  );

  const answers = ANSWER_LABELS.map(([k, label]) => [label, trimNote(input.answers?.[k] ?? '', ANSWER_CAP)] as const).filter(([, v]) => v !== '');
  if (answers.length > 0) {
    out.push('', 'Tôi trả lời thêm:');
    for (const [label, v] of answers) out.push(`${label}: ${v}`);
  }

  out.push(...planBlock(plan));
  return out.join('\n');
}

// ───────────────────────── Sửa lịch giữa chu kỳ ─────────────────────────

export type ReviseReason = 'mục tiêu' | 'chấn thương' | 'lịch bận' | 'khác';
export const REVISE_REASONS: readonly ReviseReason[] = ['mục tiêu', 'chấn thương', 'lịch bận', 'khác'];

const REVISE_WHY: Record<ReviseReason, string> = {
  'mục tiêu': 'mục tiêu của tôi đã đổi',
  'chấn thương': 'tôi đang bị đau hoặc chấn thương',
  'lịch bận': 'lịch của tôi bận hơn, cần ít buổi hơn hoặc buổi ngắn hơn',
  khác: 'lý do tôi ghi dưới đây',
};

/**
 * Lời dặn riêng của từng lý do. `said`: đã có "Lời của tôi"; khi đó không bảo Claude hỏi lại điều có thể đã nói ở đó (mẫu 4c của
 * bench: lời ghi đã nói 2 buổi, 45 phút mà lời nhờ vẫn bảo "chưa nói thì hỏi tôi trước").
 */
function reviseExtra(reason: ReviseReason, said: boolean): string | null {
  switch (reason) {
    case 'mục tiêu':
      return said ? null : 'Tôi chưa nói mục tiêu mới: hỏi tôi trước.';
    case 'chấn thương':
      return 'Nếu đau kéo dài, sưng, tê, hay đau tăng khi tập: nói thẳng và khuyên tôi đi khám trước khi tập tiếp. Bỏ hoặc thay các bài dồn lực lên chỗ đau, chỉ giữ bài không làm đau.';
    case 'lịch bận':
      return said
        ? 'Giữ các bài chính, bớt bài phụ hoặc bớt buổi cho vừa lịch tôi nói ở trên.'
        : 'Giữ các bài chính, bớt bài phụ hoặc bớt buổi. Tôi chưa nói còn rảnh mấy buổi mỗi tuần, mỗi buổi bao nhiêu phút: hỏi tôi trước.';
    default:
      return null;
  }
}

/**
 * Lời nhờ Claude sửa lịch đang dùng giữa chu kỳ: lý do, luật viết lịch (như `buildPrompt`, kèm luật giữ mã bài và giữ mức, kho
 * kê gọn), số liệu đến nay (như nhật ký hết chu kỳ, không cân nặng) và lịch hiện tại. `ctx.today` (YYYY-MM-DD) để gợi ý ngày bắt
 * đầu của lịch đã sửa; `ctx.catalog` mặc định là kho của app.
 */
export function reviseRequest(plan: Plan, sessions: readonly Session[], reason: ReviseReason, note?: string, ctx?: RewriteContext): string {
  const done = doneOf(sessions);
  const per = Math.max(1, Math.floor(plan.schedule.daysPerWeek) || 1);
  const total = plan.weeks * per;
  const left = Math.max(0, total - done.length);
  const leftWeeks = Math.ceil(left / per);
  const why = REVISE_WHY[reason] ?? REVISE_WHY.khác;
  const said = note ? trimNote(note, ANSWER_CAP) : '';
  const out: string[] = [
    `Tôi đang tập dở chu kỳ "${plan.title}": đã tập ${done.length} / ${total} buổi${leftWeeks > 0 ? `, còn khoảng ${leftWeeks} tuần` : ''}. Hãy sửa lịch này vì ${reason === 'khác' && !said ? 'một lý do khác (hỏi tôi trước khi sửa)' : why}.`,
  ];
  if (said) out.push(`Lời của tôi: ${said}`);
  const extra = reviseExtra(reason, said !== '');
  if (extra) out.push(extra);
  const own = [
    said
      ? '- Điều "Lời của tôi" đã nói thì dùng luôn, không hỏi lại: đủ thông tin thì viết lịch ngay. Chỉ hỏi điều còn thiếu, mỗi lần một câu.'
      : '- Thiếu thông tin thì hỏi tôi trước, mỗi lần một câu, rồi mới viết lịch.',
    // Ngoại lệ có chủ ý của RULE.load: bài giữ lại cùng khoảng lần thì Orbit mang mức đã tập sang (carriedLoad), nên null là đúng.
    '- Riêng khi sửa, khác với luật load bên dưới: bài giữ lại mà khoảng lần không đổi thì để load null và không cần thêm ý tìm mức, vì Orbit tự lấy mức đã tập gần nhất. Chỉ ghi số khi muốn đổi mức.',
    `- weeks: ${leftWeeks > 0 ? `số tuần còn lại (khoảng ${leftWeeks})` : 'số tuần của đợt mới'}, hoặc 4 đến 6 tuần nếu đổi nhiều.`,
  ];
  out.push(...rewriteRules('Khi sửa:', own, startLine(ctx?.today, 'hôm nay'), ctx?.catalog ?? CATALOG));
  if (done.length > 0) {
    out.push('', 'Số liệu đến nay:');
    const minutes = minutesLine(plan, done);
    if (minutes) out.push(minutes);
    out.push(...logBody(plan, done, [], ctx?.setups ?? []));
  } else {
    out.push('', 'Chưa có buổi nào tập xong theo lịch này.');
  }
  out.push(...planBlock(plan));
  return out.join('\n');
}

/** Lời nhờ sửa lịch khi một vùng đau nhiều buổi liền (`NextSession.painAlert`): `reviseRequest` lý do chấn thương, kèm vùng và ngày. */
export function injuryRequest(plan: Plan, sessions: readonly Session[], alert: PainAlert, note?: string, ctx?: RewriteContext): string {
  const days = alert.dates.map(formatDM).join(', ');
  const head = `Tôi bị đau ${alert.region} ${alert.sessions} buổi liền${days ? ` (${days})` : ''}.`;
  return reviseRequest(plan, sessions, 'chấn thương', note ? `${head} ${note}` : head, ctx);
}
