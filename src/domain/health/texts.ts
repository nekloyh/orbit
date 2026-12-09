/**
 * Tracker Sức khỏe: ba đoạn chữ để dán vào Claude (claude.ai).
 * 1. `buildPrompt`: lời nhờ Claude hỏi rồi viết lịch tập.
 * 2. `fixRequest`: nhờ Claude sửa file JSON mà bộ đọc từ chối.
 * 3. `exportLog`: nhật ký cả chu kỳ để Claude viết chu kỳ kế tiếp.
 * Thuần: không đồng hồ, không đụng React, Dexie hay DOM.
 */

import {
  EQUIPMENTS,
  LIMITS,
  REGIONS,
  type BodyMetric,
  type CatalogEntry,
  type Exercise,
  type Issue,
  type MachineSetup,
  type Plan,
  type PlanItem,
  type Session,
  type SetLog,
} from './types';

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

/** Kho hình theo nhóm dụng cụ, mỗi dòng `id · tên · dụng cụ`. */
function catalogListing(catalog: readonly Pick<CatalogEntry, 'id' | 'name' | 'equipment'>[]): string {
  const lines: string[] = [];
  for (const eq of EQUIPMENTS) {
    const group = catalog.filter((c) => c.equipment === eq);
    if (group.length === 0) continue;
    lines.push(`${eq}:`);
    for (const c of group) lines.push(`${c.id} · ${c.name} · ${c.equipment}`);
  }
  return lines.join('\n');
}

/** Lời nhờ đầu tiên: Claude hỏi năm nhóm câu, rồi trả đúng một đối tượng JSON. */
export function buildPrompt(catalog: readonly Pick<CatalogEntry, 'id' | 'name' | 'equipment'>[]): string {
  const listing = catalogListing(catalog);
  const catalogPart =
    listing === ''
      ? 'Kho hình của ứng dụng đang trống, nên bài nào cũng phải vẽ "image".'
      : `Kho hình của ứng dụng (id · tên · dụng cụ):\n${listing}`;
  return [
    'Bạn là huấn luyện viên thể lực. Tôi tập ở phòng gym và muốn một lịch tập chủ yếu trên máy. Hãy hỏi tôi lần lượt năm nhóm câu dưới đây. Mỗi lần chỉ hỏi MỘT nhóm, đợi tôi trả lời rồi mới hỏi nhóm kế tiếp.',
    '1. Tuổi, giới, chiều cao, cân nặng, đã tập đều bao lâu.',
    '2. Mục tiêu chính: khỏe chung, tăng cơ, giảm mỡ hay sức bền.',
    '3. Mấy buổi mỗi tuần, mỗi buổi bao nhiêu phút, rảnh những thứ nào trong tuần.',
    '4. Phòng tập có những máy nào, chồng tạ ghi kg hay chỉ đánh số nấc, mỗi nấc bao nhiêu kg nếu biết.',
    '5. Chấn thương, chỗ hay đau, bệnh nền, thuốc đang dùng. Nếu có điều gì cần bác sĩ đồng ý trước khi tập, hãy nói thẳng và khuyên tôi đi khám trước.',
    '',
    `Có đủ câu trả lời thì viết một chu kỳ 4 đến 6 tuần, ưu tiên bài trên máy. Trả lời bằng MỘT đối tượng JSON trong một khối \`\`\`json, định dạng orbit.workout, version 1. Trước khối đó bạn được viết tối đa ba câu lưu ý về sức khỏe nếu cần (ví dụ khuyên tôi hỏi bác sĩ trước); ngoài ra không thêm chữ nào. Ví dụ đúng:`,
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
    `- cues: 2 đến 3 ý ngắn, mỗi ý dưới ${LIMITS.cueChars} ký tự.`,
    `- alternatives: id các bài khác trong CÙNG file này, tối đa ${LIMITS.alternatives}. Mỗi bài máy và cáp có ít nhất một bài thay thế (dùng khi máy bận); bài tạ đơn, tạ đòn, thân người được để []. Bài thay thế cũng phải được khai đầy đủ trong exercises.`,
    `- items: sets là số nguyên từ 1 đến ${LIMITS.sets}. reps là [đáy, đỉnh], số nguyên từ 1 đến 100, đáy không lớn hơn đỉnh; hoặc sec là số giây nguyên từ 5 đến 600 với bài giữ tư thế; chỉ ghi đúng một trong hai. load là mức khởi đầu theo unit của bài (số không âm), hoặc null nếu chưa biết. restSec là số giây nghỉ nguyên từ 0 đến 600.`,
    '- weekdays: 1 là thứ Hai, 7 là Chủ nhật; số phần tử bằng daysPerWeek.',
    '- days: mỗi phần tử là một buổi tập. Ứng dụng đi lần lượt qua các buổi theo thứ tự rồi quay vòng, mỗi tuần tập daysPerWeek buổi.',
    '- notes (không bắt buộc): một đoạn ghi chú chung cho cả chu kỳ, dưới 500 ký tự. Lưu ý sức khỏe dài hơn ba câu thì viết vào đây, không viết vào title hay cues.',
    '- startDate: ngày có thật, dạng YYYY-MM-DD, nên là thứ Hai của tuần bắt đầu tập.',
    '- deloadWeeks: số thứ tự các tuần nên nhẹ hơn. Ứng dụng tự giảm số hiệp, bạn không viết bài nhẹ.',
    `- Giới hạn: tối đa ${LIMITS.exercises} bài, ${LIMITS.days} buổi, ${LIMITS.itemsPerDay} bài mỗi buổi, ${LIMITS.weeks} tuần; tên bài tối đa ${LIMITS.nameChars} ký tự.`,
    '- Ứng dụng tự lo việc tăng giảm tạ theo từng buổi, đừng ghi quy tắc tiến triển.',
    '',
    'Hình minh họa: ưu tiên bài có trong kho hình của ứng dụng và ghi "catalog": "<id>" (id của bài có thể trùng id kho). Bài đã có "catalog" thì không cần "image".',
    catalogPart,
    "Bài không có trong kho thì bỏ trường \"catalog\" và thêm trường \"image\" vào chính bài đó, giá trị là một chuỗi SVG theo đúng luật: viewBox '0 0 240 140'; MỌI thuộc tính đặt trong dấu nháy đơn để chuỗi JSON khỏi cần escape; chỉ dùng thẻ svg, g, path, circle, rect; không text, không style, không script, không id; vẽ hai tư thế nhìn nghiêng, tư thế bắt đầu ở nửa trái, tư thế kết thúc ở nửa phải; người nét #17172B rộng 7, mút nét bo tròn, đầu là hình tròn đặc r 9; khung máy nét #A5A7B8 rộng 5; bộ phận chuyển động và mũi tên giữa hai tư thế màu #0F7553; đường sàn #DFDCD4; dưới 1500 ký tự.",
    'Nếu tôi gửi nhật ký của chu kỳ trước: bài giữ lại từ đó mà không có trong kho thì ghi "image": "same".',
    '',
    'Nếu câu trả lời quá dài cho một tin nhắn: dừng ở cuối một bài hoặc một mục, đóng khối mã rồi viết "còn tiếp" trên một dòng riêng. Khi tôi nhắn "tiếp", mở một khối \`\`\`json mới và viết nối từ đúng ký tự kế tiếp của JSON: không lặp lại chữ đã gửi, không bắt đầu lại đối tượng từ đầu.',
    '',
    'Trước khi gửi, tự kiểm tra: mọi id được nhắc đến đều có trong exercises; mỗi mục có đúng một trong reps và sec; bài máy và cáp đều có bài thay thế; JSON hợp lệ, không chú thích, không dấu phẩy thừa.',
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

function trimNote(note: string): string {
  const flat = note.replace(/\s+/g, ' ').trim();
  return flat.length > 200 ? `${flat.slice(0, 199)}…` : flat;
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
  sets: SetLog[];
  load: number | null;
  effort?: 0 | 1 | 2;
}

const SKIP_ORDER = ['đau', 'máy bận', 'khác'] as const;

/** Nhật ký cả chu kỳ ở dạng chữ thường, kèm lịch hiện tại, để Claude viết chu kỳ kế tiếp. */
export function exportLog(input: {
  plan: Plan;
  sessions: Session[];
  metrics: BodyMetric[];
  setups: MachineSetup[];
}): string {
  const { plan } = input;
  const done = input.sessions.filter((s) => s.status === 'xong').sort((a, b) => a.index - b.index);
  const total = plan.weeks * plan.schedule.daysPerWeek;
  const out: string[] = [];

  out.push(
    'Hãy viết chu kỳ tập kế tiếp cho tôi, cùng định dạng orbit.workout như lịch hiện tại, dựa trên các số liệu thật dưới đây. Giữ những bài đã tiến bộ, cân nhắc lại những bài đứng yên hoặc làm tôi đau.',
    '',
    `Chu kỳ: ${plan.title}`,
  );
  if (done.length === 0) {
    out.push(`Số buổi đã tập: 0 / ${total}`, 'Chưa có buổi nào tập xong.');
  } else {
    out.push(
      `Buổi đầu: ${done[0].date}. Buổi cuối: ${done[done.length - 1].date}`,
      `Số buổi đã tập: ${done.length} / ${total}`,
    );
  }

  const metrics = [...input.metrics].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  if (metrics.length === 1) {
    out.push(`Cân nặng: ${num(metrics[0].kg)} kg (${metrics[0].date})`);
  } else if (metrics.length > 1) {
    const first = metrics[0];
    const last = metrics[metrics.length - 1];
    out.push(`Cân nặng: ${num(first.kg)} kg (${first.date}) → ${num(last.kg)} kg (${last.date})`);
  }

  if (done.length > 0) {
    out.push('', 'Từng bài đã tập:');
    const byId = new Map(plan.exercises.map((e) => [e.id, e]));
    const holds = new Set<string>();
    for (const d of plan.days) for (const it of d.items) if (it.sec !== undefined) holds.add(it.exercise);

    const perfs = new Map<string, Perf[]>();
    const skips = new Map<string, Record<string, number>>();
    const order: string[] = [];
    for (const s of done) {
      for (const log of s.exercises) {
        if (!perfs.has(log.exercise)) {
          perfs.set(log.exercise, []);
          order.push(log.exercise);
        }
        if (log.skipped) {
          const m = skips.get(log.exercise) ?? {};
          m[log.skipped] = (m[log.skipped] ?? 0) + 1;
          skips.set(log.exercise, m);
          continue;
        }
        const sets = log.sets.filter((x) => x.done);
        if (sets.length === 0) continue;
        const loads = sets.map((x) => x.load).filter((l): l is number => l !== null);
        perfs.get(log.exercise)!.push({
          session: s,
          sets,
          load: loads.length > 0 ? Math.max(...loads) : null,
          effort: log.effort,
        });
      }
    }

    for (const id of order) {
      const ex = byId.get(id);
      const unit = ex?.unit ?? 'kg';
      const hold = holds.has(id);
      const list = perfs.get(id) ?? [];
      const word = hold ? 'giây' : 'lần';
      out.push(`- ${ex?.name ?? id} (${id})`, `  Số buổi tập: ${list.length}`);

      if (list.length > 0) {
        if (unit === 'thân') {
          out.push('  Mức: thân người');
        } else {
          const loaded = list.filter((p) => p.load !== null);
          if (loaded.length === 0) {
            out.push('  Mức: chưa ghi');
          } else {
            const a = loadText(unit, loaded[0].load as number);
            const b = loadText(unit, loaded[loaded.length - 1].load as number);
            out.push(`  Mức: ${a === b ? `${a} (không đổi)` : `${a} → ${b}`}`);
          }
        }

        // Hiệp tốt nhất: mức cao nhất, cùng mức thì nhiều lần nhất.
        let best: SetLog | null = null;
        for (const p of list) {
          for (const x of p.sets) {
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

        const lastPerf = list[list.length - 1];
        out.push(`  Buổi cuối (${lastPerf.session.date}): ${lastPerf.sets.map((x) => num(x.reps)).join(', ')} ${word}`);

        const all = list.filter((p) => p.effort !== undefined);
        if (all.length > 0) {
          out.push(`  Hiệp cuối hết sức: ${all.filter((p) => p.effort === 0).length} / ${list.length} buổi`);
        }
      }

      const sk = skips.get(id);
      if (sk) {
        const n = Object.values(sk).reduce((a, b) => a + b, 0);
        const why = SKIP_ORDER.filter((r) => sk[r]).map((r) => `${r} ${sk[r]}`);
        out.push(`  Bỏ bài: ${n} lần (${why.join(', ')})`);
      }

      const setup = input.setups.find((x) => x.exercise === id);
      const vals = setup ? Object.entries(setup.values).filter(([, v]) => v !== '') : [];
      if (vals.length > 0) out.push(`  Chỉnh máy: ${vals.map(([k, v]) => `${k} ${v}`).join(', ')}`);
    }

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
  }

  out.push('', 'Lịch hiện tại (hình đã thay bằng "catalog" hoặc "same", giữ nguyên khi dùng lại bài):', '```json');
  out.push(JSON.stringify(planForExport(plan)), '```');
  return out.join('\n');
}
