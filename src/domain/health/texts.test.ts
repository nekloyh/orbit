import { describe, expect, it } from 'vitest';
import { parsePlan, parsePlanText } from './plan';
import { sanitizeSvg } from './svg';
import { CATALOG } from './catalog';
import { FIND_LOAD_CUE, LEAD_RULE, LOG_SESSIONS_CAP, PLAN_RULES, buildPrompt, exportLog, fixRequest, injuryRequest, knownLoads, logFacts, logIssues, reviseRequest } from './texts';
import { LIMITS, REGIONS, type BodyMetric, type Issue, type MachineSetup, type Plan, type Session } from './types';
import { BIG_DAY_NAME_CHARS, dayHero } from './view';

const catalog = [
  { id: 'dap-dui-may', name: 'Đạp đùi máy', equipment: 'máy' as const },
  { id: 'keo-xo-cap', name: 'Kéo xô cáp', equipment: 'cáp' as const },
  { id: 'goblet-squat', name: 'Goblet squat', equipment: 'tạ đơn' as const },
];

describe('buildPrompt', () => {
  const prompt = buildPrompt(catalog);

  it('có mọi id của kho, nhóm theo dụng cụ, dạng `id · tên · dụng cụ`', () => {
    for (const c of catalog) expect(prompt).toContain(`${c.id} · ${c.name} · ${c.equipment}`);
    expect(prompt.indexOf('máy:')).toBeLessThan(prompt.indexOf('cáp:'));
    expect(prompt.indexOf('cáp:')).toBeLessThan(prompt.indexOf('tạ đơn:'));
  });

  it('có chín vùng, các số giới hạn và hai câu then chốt', () => {
    for (const r of REGIONS) expect(prompt).toContain(r);
    expect(prompt).toContain(String(LIMITS.exercises));
    expect(prompt).toContain(String(LIMITS.itemsPerDay));
    expect(prompt).toContain('còn tiếp');
    expect(prompt).toContain('"image": "same"');
    expect(prompt).toContain('MỘT nhóm');
    expect(prompt).toContain('bác sĩ');
    expect(prompt).toContain("viewBox '0 0 240 140'");
  });

  it('ví dụ JSON dán nguyên văn và đọc được', () => {
    const m = /```json\n([\s\S]*?)\n```/.exec(prompt);
    expect(m).not.toBeNull();
    const ex = JSON.parse(m![1]);
    expect(ex.format).toBe('orbit.workout');
    expect(ex.version).toBe(1);
    expect(ex.exercises).toHaveLength(2);
    expect(ex.exercises[0].catalog).toBe('dap-dui-may');
  });

  it('xin tên buổi ngắn (tới 12 ký tự, như chữ lớn của Hôm nay), nhóm cơ sau dấu hai chấm trong chính trường name, không mở đầu bằng thứ', () => {
    const line = prompt.split('\n').find((l) => l.startsWith('- name của buổi:')) ?? '';
    expect(line).toContain(`tối đa ${BIG_DAY_NAME_CHARS} ký tự`);
    expect(line).toContain('"Thân trên", "Đẩy", "Buổi A"');
    expect(line).toContain('"Thân trên: ngực, lưng"');
    expect(line).toContain('Không mở đầu bằng thứ trong tuần');
    // Ví dụ trong lời nhắc tự theo đúng luật đó, và cách viết nhóm cơ được Hôm nay tách đúng.
    const ex = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(prompt)![1]) as { days: { name: string }[] };
    for (const d of ex.days) expect([...d.name].length).toBeLessThanOrEqual(BIG_DAY_NAME_CHARS);
    expect(dayHero('Thân trên: ngực, lưng', 0)).toEqual({ big: 'Thân trên', line: 'ngực, lưng' });
  });

  describe('khớp với bộ đọc lịch và bộ lọc SVG', () => {
    const example = /```json\n([\s\S]*?)\n```/.exec(prompt)![1];
    const opts = { catalogIds: new Set(catalog.map((c) => c.id)), sanitizeSvg };
    const read = (text: string) => parsePlanText(text, opts);

    it('ví dụ trong lời nhờ đọc được, không cảnh báo (cả với kho hình thật của app)', () => {
      const r = read(prompt);
      expect(r.ok && r.warnings).toEqual([]);
      const real = parsePlan(example);
      expect(real.ok && real.warnings).toEqual([]);
    });

    it('các khoảng số trong lời nhờ đúng là biên của bộ đọc', () => {
      expect(prompt).toContain(`sets là số nguyên từ 1 đến ${LIMITS.sets}`);
      expect(prompt).toContain('số nguyên từ 1 đến 100');
      expect(prompt).toContain('số giây nguyên từ 5 đến 600');
      expect(prompt).toContain('số giây nghỉ nguyên từ 0 đến 600');
      const withItem = (patch: Record<string, unknown>) => {
        const o = JSON.parse(example) as { days: { items: Record<string, unknown>[] }[] };
        o.days[0].items[0] = { exercise: 'dap-dui-may', sets: 3, reps: [10, 12], load: 60, restSec: 120, ...patch };
        return read(JSON.stringify(o));
      };
      for (const ok of [{ sets: 1 }, { sets: LIMITS.sets }, { reps: [1, 100] }, { reps: undefined, sec: 5 }, { reps: undefined, sec: 600 }, { restSec: 0 }, { restSec: 600 }])
        expect(withItem(ok).ok, JSON.stringify(ok)).toBe(true);
      for (const bad of [{ sets: 0 }, { sets: LIMITS.sets + 1 }, { reps: [0, 10] }, { reps: [10, 101] }, { reps: [12, 10] }, { reps: undefined, sec: 4 }, { reps: undefined, sec: 601 }, { restSec: 601 }, { load: -1 }])
        expect(withItem(bad).ok, JSON.stringify(bad)).toBe(false);
    });

    it('mọi thẻ SVG lời nhờ cho phép đều qua bộ lọc; hình viết đúng luật (nháy đơn) được nhận', () => {
      const tags = /chỉ dùng thẻ ([a-z, ]+);/.exec(prompt)![1].split(', ');
      expect(tags).toEqual(['svg', 'g', 'path', 'circle', 'rect']);
      const svg =
        "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 240 140'>" +
        "<path d='M4 131H236' stroke='#DFDCD4' stroke-width='3'/>" +
        "<rect x='20' y='60' width='30' height='60' fill='none' stroke='#A5A7B8' stroke-width='5'/>" +
        "<g fill='none' stroke='#17172B' stroke-width='7' stroke-linecap='round' stroke-linejoin='round'><path d='M40 70L60 100L80 80'/></g>" +
        "<circle cx='36' cy='56' r='9' fill='#17172B'/>" +
        "<path d='M110 70h20m-6-6l6 6-6 6' fill='none' stroke='#0F7553' stroke-width='3'/></svg>";
      expect(sanitizeSvg(svg).ok).toBe(true);
      const o = JSON.parse(example) as { exercises: Record<string, unknown>[] };
      delete o.exercises[1].catalog;
      o.exercises[1].image = svg;
      const r = read(JSON.stringify(o));
      expect(r.ok && r.warnings).toEqual([]);
    });

    it('ngày bắt đầu không phải thứ Hai vẫn nhận (lời nhờ chỉ khuyên)', () => {
      expect(read(example.replace('2026-12-14', '2026-12-16')).ok).toBe(true);
    });
  });

  // v0.17.4: trần nâng từ 6000 lên 6300 cho ba luật mới (bài máy không có bài thay, mức đã biết, chữ trước khối json).
  it('không kể kho thì dưới 6300 ký tự', () => {
    expect(buildPrompt([]).length).toBeLessThan(6300);
    const listing = catalog.map((c) => `${c.id} · ${c.name} · ${c.equipment}`).join('\n');
    expect(prompt.length - listing.length).toBeLessThan(6400);
  });

  it('kho trống vẫn dùng được, không lẫn undefined', () => {
    const empty = buildPrompt([]);
    expect(empty).toContain('trống');
    for (const p of [prompt, empty]) {
      expect(p).not.toContain('undefined');
      expect(p).not.toContain('[object');
    }
  });
});

describe('fixRequest', () => {
  const issue = (n: number): Issue => ({ code: 'x', where: `Buổi A, bài ${n}`, message: `lỗi ${n}` });

  it('đánh số từng lỗi, có câu mở đầu', () => {
    const t = fixRequest([issue(1), issue(2)], []);
    expect(t.startsWith('File lịch tập bạn gửi chưa nhập được vào Orbit.')).toBe(true);
    expect(t).toContain('TOÀN BỘ file JSON (một khối duy nhất):');
    expect(t).toContain('1. Buổi A, bài 1: lỗi 1');
    expect(t).toContain('2. Buổi A, bài 2: lỗi 2');
    expect(t).not.toContain('3. ');
  });

  it('cảnh báo đi sau, đánh số lại từ 1 và nói là không bắt buộc', () => {
    const t = fixRequest([issue(1)], [issue(7)]);
    expect(t).toContain('không bắt buộc');
    expect(t.indexOf('1. Buổi A, bài 1')).toBeLessThan(t.indexOf('không bắt buộc'));
    expect(t.slice(t.indexOf('không bắt buộc'))).toContain('1. Buổi A, bài 7: lỗi 7');
  });

  it('chỉ có cảnh báo thì nói là tùy chọn', () => {
    const t = fixRequest([], [issue(3)]);
    expect(t).toContain('nhập được vào Orbit');
    expect(t).toContain('Nếu muốn');
    expect(t).not.toContain('chưa nhập được');
    expect(t).toContain('1. Buổi A, bài 3: lỗi 3');
  });

  it('mỗi danh sách tối đa 20 dòng, nói rõ còn bao nhiêu', () => {
    const many = Array.from({ length: 25 }, (_, i) => issue(i + 1));
    const t = fixRequest(many, many);
    const numbered = t.split('\n').filter((l) => /^\d+\. /.test(l));
    expect(numbered).toHaveLength(40);
    expect(t).not.toContain('21. ');
    expect(t).toContain('Còn 5 chỗ nữa');
  });
});

const plan: Plan = {
  format: 'orbit.workout',
  version: 1,
  title: 'Toàn thân 3 buổi trên máy',
  weeks: 6,
  startDate: '2026-12-14',
  schedule: { daysPerWeek: 3, weekdays: [1, 3, 5] },
  deloadWeeks: [5],
  exercises: [
    {
      id: 'dap-dui-may', name: 'Đạp đùi máy', equipment: 'máy', unit: 'nấc', step: 1,
      setup: ['ghế', 'đệm đùi'], regions: ['gối', 'hông'], cues: ['Lưng áp đệm', 'Không khóa gối'],
      alternatives: ['goblet-squat'], image: { kind: 'catalog', id: 'dap-dui-may' },
    },
    {
      id: 'keo-xo-cap', name: 'Kéo xô cáp', equipment: 'cáp', unit: 'kg', step: 2.5,
      setup: [], regions: ['vai'], cues: ['Kéo về ngực', 'Vai thấp'],
      alternatives: ['dap-dui-may'], image: { kind: 'svg', svg: "<svg viewBox='0 0 240 140'><circle cx='1' cy='1' r='9'/></svg>" },
    },
    {
      id: 'plank', name: 'Plank', equipment: 'thân người', unit: 'thân', step: 0,
      setup: [], regions: ['lưng dưới'], cues: ['Bụng siết', 'Lưng thẳng'],
      alternatives: [], image: { kind: 'same' },
    },
  ],
  days: [
    {
      id: 'A', name: 'Buổi A',
      items: [
        { exercise: 'dap-dui-may', sets: 3, reps: [10, 12], load: 6, restSec: 120 },
        { exercise: 'keo-xo-cap', sets: 3, reps: [10, 12], load: 40, restSec: 90 },
        { exercise: 'plank', sets: 2, sec: 30, load: null, restSec: 60 },
      ],
    },
  ],
};

const sessions: Session[] = [
  {
    id: 's0', planId: 'p', index: 0, date: '2026-12-14', readiness: { kind: 'khỏe' }, status: 'xong', startedAt: 1, finishedAt: 2,
    exercises: [
      { exercise: 'dap-dui-may', planned: 'dap-dui-may', effort: 1, sets: [{ reps: 12, load: 6, done: true }, { reps: 11, load: 6, done: true }, { reps: 10, load: 6, done: true }] },
      { exercise: 'keo-xo-cap', planned: 'keo-xo-cap', effort: 0, sets: [{ reps: 10, load: 40, done: true }, { reps: 10, load: 40, done: true }, { reps: 9, load: 40, done: true }] },
      { exercise: 'plank', planned: 'plank', sets: [{ reps: 30, load: null, done: true }, { reps: 30, load: null, done: true }] },
    ],
  },
  {
    id: 's1', planId: 'p', index: 1, date: '2026-12-16', readiness: { kind: 'mệt' }, status: 'xong', startedAt: 3, finishedAt: 4,
    note: 'Hơi mệt, ngủ ít.',
    exercises: [
      { exercise: 'dap-dui-may', planned: 'dap-dui-may', effort: 0, sets: [{ reps: 10, load: 7, done: true }, { reps: 10, load: 7, done: true }, { reps: 9, load: 7, done: true }] },
      { exercise: 'keo-xo-cap', planned: 'keo-xo-cap', skipped: 'máy bận', sets: [] },
      { exercise: 'plank', planned: 'plank', sets: [{ reps: 35, load: null, done: true }, { reps: 30, load: null, done: true }] },
    ],
  },
  {
    id: 's2', planId: 'p', index: 2, date: '2026-12-18', readiness: { kind: 'đau', regions: ['lưng dưới', 'gối'] }, status: 'xong', startedAt: 5, finishedAt: 6,
    note: `${'a'.repeat(250)}`,
    exercises: [
      { exercise: 'dap-dui-may', planned: 'dap-dui-may', effort: 0, sets: [{ reps: 12, load: 7, done: true }, { reps: 11, load: 7, done: true }, { reps: 10, load: 7, done: true }] },
      { exercise: 'keo-xo-cap', planned: 'keo-xo-cap', effort: 2, sets: [{ reps: 10, load: 42.5, done: true }, { reps: 9, load: 42.5, done: true }, { reps: 8, load: 42.5, done: true }] },
      { exercise: 'plank', planned: 'plank', skipped: 'đau', sets: [] },
    ],
  },
  {
    // Buổi chưa xong không được tính.
    id: 's3', planId: 'p', index: 3, date: '2026-12-21', readiness: { kind: 'mệt' }, status: 'đang tập', startedAt: 7,
    note: 'không được hiện',
    exercises: [{ exercise: 'dap-dui-may', planned: 'dap-dui-may', sets: [{ reps: 99, load: 99, done: true }] }],
  },
];

const metrics: BodyMetric[] = [
  { id: 'm2', date: '2026-12-18', kg: 69.8 },
  { id: 'm1', date: '2026-12-14', kg: 70.5 },
];
const setups: MachineSetup[] = [{ exercise: 'dap-dui-may', values: { ghế: '4', 'đệm đùi': '3' } }];

describe('logFacts', () => {
  const facts = logFacts({ plan, sessions, metrics, setups });

  it('chỉ có số liệu: không lời nhờ, không luật viết lịch, không khối lịch', () => {
    expect(facts[0]).toBe('Chu kỳ: Toàn thân 3 buổi trên máy');
    const text = facts.join('\n');
    expect(text).toContain('Số buổi đã tập: 3 / 18');
    expect(text).toContain('Cân nặng: 70,5 kg (2026-12-14) → 69,8 kg (2026-12-18)');
    expect(text).toContain('Sức khỏe các buổi:');
    expect(text).not.toContain('Hãy viết');
    expect(text).not.toContain('orbit.workout');
    expect(text).not.toContain('```');
  });

  it('exportLog chép nguyên phần này sau dòng "Số liệu cả chu kỳ:"', () => {
    expect(exportLog({ plan, sessions, metrics, setups })).toContain(`Số liệu cả chu kỳ:\n${facts.join('\n')}\n`);
  });

  it('chưa tập buổi nào thì vẫn có tên chu kỳ và số buổi', () => {
    expect(logFacts({ plan, sessions: [], metrics: [], setups: [] })).toEqual(['Chu kỳ: Toàn thân 3 buổi trên máy', 'Số buổi đã tập: 0 / 18', 'Chưa có buổi nào tập xong.']);
  });
});

describe('exportLog', () => {
  const text = exportLog({ plan, sessions, metrics, setups });

  it('mở đầu bằng lời nhờ viết chu kỳ kế tiếp', () => {
    const first = text.split('\n')[0];
    expect(first).toContain('chu kỳ tập kế tiếp');
    expect(first).toContain('orbit.workout');
    expect(first).toContain('số liệu thật');
  });

  it('tên chu kỳ, ngày đầu cuối, số buổi trên tổng', () => {
    expect(text).toContain('Chu kỳ: Toàn thân 3 buổi trên máy');
    expect(text).toContain('Buổi đầu: 2026-12-14. Buổi cuối: 2026-12-18');
    expect(text).toContain('Số buổi đã tập: 3 / 18');
  });

  it('cân nặng đầu về cuối, dấu phẩy thập phân', () => {
    expect(text).toContain('Cân nặng: 70,5 kg (2026-12-14) → 69,8 kg (2026-12-18)');
    expect(text).not.toContain('Vòng eo');
  });

  it('vòng eo chỉ có khi đã đo: một lần một số, nhiều lần thì đầu về cuối', () => {
    const at = (date: string, waistCm: number): BodyMetric => ({ id: date, date, kg: 70, waistCm });
    expect(exportLog({ plan, sessions, metrics: [at('2026-12-14', 84)], setups: [] })).toContain('Vòng eo: 84 cm (2026-12-14)');
    expect(exportLog({ plan, sessions, metrics: [at('2026-12-18', 83.5), at('2026-12-14', 84)], setups: [] })).toContain('Vòng eo: 84 cm (2026-12-14) → 83,5 cm (2026-12-18)');
  });

  // v0.17.2: dòng "Buổi cuối" thay bằng mỗi buổi một dòng "dd/mm mức×lần" (dòng cuối là buổi cuối).
  it('từng bài: số buổi, mức, hiệp tốt nhất, mỗi buổi một dòng', () => {
    expect(text).toContain('- Đạp đùi máy (dap-dui-may)\n  Số buổi tập: 3');
    expect(text).toContain('Mức: nấc 6 → nấc 7');
    expect(text).toContain('Hiệp tốt nhất: 12 lần × nấc 7');
    expect(text).toContain('  14/12 6×12,11,10\n  16/12 7×10,10,9 hết sức\n  18/12 7×12,11,10 hết sức\n');
    expect(text).toContain('Mức: 40 kg → 42,5 kg');
    expect(text).toContain('Hiệp tốt nhất: 10 lần × 42,5 kg');
    expect(text).toContain('  14/12 40×10,10,9 hết sức\n  18/12 42,5×10,9,8\n');
    expect(text).toContain('mỗi buổi một dòng: ngày, mức×số lần từng hiệp; ? là hiệp chưa ghi mức');
  });

  it('bài giữ tư thế tính giây, bài thân người ghi "thân người"', () => {
    expect(text).toContain('Mức: thân người');
    expect(text).toContain('Hiệp tốt nhất: 35 giây');
    expect(text).toContain('  14/12 30,30 giây\n  16/12 35,30 giây\n');
  });

  it('số buổi hết sức, bỏ bài kèm lý do, chỉnh máy', () => {
    expect(text).toContain('Hiệp cuối hết sức: 2 / 3 buổi');
    expect(text).toContain('Hiệp cuối hết sức: 1 / 2 buổi');
    expect(text).toContain('Bỏ bài: 1 lần (máy bận 1)');
    expect(text).toContain('Bỏ bài: 1 lần (đau 1)');
    expect(text).toContain('Chỉnh máy: ghế 4, đệm đùi 3');
  });

  it('số buổi mệt, đau kèm vùng và ngày', () => {
    expect(text).toContain('Mệt: 1 buổi (2026-12-16)');
    expect(text).toContain('Đau: 1 buổi (2026-12-18: lưng dưới, gối)');
  });

  it('ghi chú có ngày, cắt ở 200 ký tự, buổi chưa xong không hiện', () => {
    expect(text).toContain('2026-12-16: Hơi mệt, ngủ ít.');
    const line = text.split('\n').find((l) => l.startsWith('2026-12-18: a'))!;
    expect(line.length).toBe('2026-12-18: '.length + 200);
    expect(text).not.toContain('không được hiện');
    expect(text).not.toContain('99');
  });

  it('lịch hiện tại nhúng được, đọc được, không còn <svg', () => {
    const m = /```json\n([\s\S]*?)\n```/.exec(text);
    expect(m).not.toBeNull();
    expect(text).not.toContain('<svg');
    const p = JSON.parse(m![1]);
    expect(p.format).toBe('orbit.workout');
    expect(p.exercises[0].catalog).toBe('dap-dui-may');
    expect(p.exercises[0].image).toBeUndefined();
    expect(p.exercises[1].image).toBe('same');
    expect(p.exercises[1].catalog).toBeUndefined();
    expect(p.exercises[2].image).toBe('same');
    expect(p.days[0].items[2]).toEqual({ exercise: 'plank', sets: 2, sec: 30, load: null, restSec: 60 });
  });

  it('không đổi dữ liệu vào, kết quả y hệt mỗi lần', () => {
    const input = { plan, sessions, metrics, setups };
    const before = JSON.stringify(input);
    const a = exportLog(input);
    expect(JSON.stringify(input)).toBe(before);
    expect(exportLog(input)).toBe(a);
    expect(metrics[0].id).toBe('m2');
  });

  it('chưa có buổi nào xong: nói rõ, vẫn có lịch', () => {
    const t = exportLog({ plan, sessions: [sessions[3]], metrics: [], setups: [] });
    expect(t).toContain('Chưa có buổi nào tập xong.');
    expect(t).toContain('Số buổi đã tập: 0 / 18');
    expect(t).not.toContain('Từng bài đã tập');
    expect(t).not.toContain('Cân nặng');
    expect(t).toContain('"format":"orbit.workout"');
  });

  it('không lẫn undefined hay [object', () => {
    expect(text).not.toContain('undefined');
    expect(text).not.toContain('[object');
    expect(text).not.toContain('NaN');
  });
});

// ——— v0.17.2 (đợt 3): vòng Claude tốt hơn ———

describe('v0.17.2: buildPrompt có hôm nay, mức đã biết, artifact, ảnh máy, tìm mức', () => {
  const ctx = { today: '2026-12-15', knownLoads: [{ name: 'Đạp đùi máy', load: 60, unit: 'kg' as const }, { name: ' Kéo xô\nmáy ', load: 7, unit: 'nấc' as const }] };
  const p = buildPrompt(catalog, ctx);

  it('nói hôm nay, thứ Hai tới, và cho bắt đầu hôm nay', () => {
    expect(p).toContain('Hôm nay là thứ Ba 2026-12-15; ghi thứ Hai tới (2026-12-21), hoặc hôm nay nếu tôi muốn bắt đầu ngay.');
    expect(p).toContain('bắt đầu từ thứ Hai tới (2026-12-21) hay ngay hôm nay');
    expect(buildPrompt(catalog, { today: '2026-12-20' })).toContain('Hôm nay là Chủ nhật 2026-12-20; ghi thứ Hai tới (2026-12-21)');
    expect(buildPrompt(catalog)).not.toContain('Hôm nay là');
    expect(buildPrompt(catalog, { today: 'hôm nay' })).toBe(buildPrompt(catalog));
  });

  it('kê mức đã biết gọn một dòng; không có thì không có dòng đó', () => {
    expect(p).toContain('khỏi hỏi lại): Đạp đùi máy 60 kg; Kéo xô máy nấc 7.');
    expect(buildPrompt(catalog, { today: '2026-12-15', knownLoads: [] })).not.toContain('Mức tôi đang tập');
    const junk = buildPrompt(catalog, {
      today: '2026-12-15',
      knownLoads: [
        { name: 'Plank', load: 0, unit: 'thân' },
        { name: 'Hỏng', load: Number.NaN, unit: 'kg' },
        { name: 'Đạp đùi máy', load: 60, unit: 'kg' },
        { name: 'dap dui MAY', load: 65, unit: 'kg' },
      ],
    });
    expect(junk).toContain('khỏi hỏi lại): Đạp đùi máy 60 kg.');
    const many = Array.from({ length: 50 }, (_, i) => ({ name: `Máy ${i}`, load: 10, unit: 'kg' as const }));
    expect((buildPrompt(catalog, { today: '2026-12-15', knownLoads: many }).match(/Máy \d+ 10 kg/g) ?? []).length).toBe(30);
  });

  it('hỏi mức đang tập, mời gửi ảnh máy và nhãn chồng tạ, nhận JSON từ artifact', () => {
    for (const x of [p, buildPrompt(catalog)]) {
      expect(x).toContain('mức đang tập được ở các máy đã quen');
      expect(x).toContain('ảnh máy và ảnh nhãn chồng tạ');
      expect(x).toContain('đúng unit và step');
      expect(x).toContain('artifact');
      expect(x).toContain('iPhone');
    }
  });

  it('bài chưa biết mức: load null kèm ý tìm mức trong cues, và ý đó qua được bộ đọc', () => {
    expect(p).toContain(`load null và thêm vào cues ý "${FIND_LOAD_CUE}"`);
    expect(FIND_LOAD_CUE.length).toBeLessThan(LIMITS.cueChars);
    const example = /```json\n([\s\S]*?)\n```/.exec(p)![1];
    const o = JSON.parse(example) as { exercises: { cues: string[] }[]; days: { items: { load: unknown }[] }[] };
    o.exercises[0].cues.push(FIND_LOAD_CUE);
    o.days[0].items[0].load = null;
    const r = parsePlan(JSON.stringify(o));
    expect(r.ok && r.warnings).toEqual([]);
    expect(r.ok && r.plan.exercises[0].cues).toContain(FIND_LOAD_CUE);
  });

  it('ví dụ vẫn đọc được với bối cảnh; không bối cảnh vẫn dưới 6300 ký tự, có bối cảnh dưới 6500', () => {
    const opts = { catalogIds: new Set(catalog.map((c) => c.id)), sanitizeSvg };
    expect(parsePlanText(p, opts).ok).toBe(true);
    expect(buildPrompt([]).length).toBeLessThan(6300);
    expect(buildPrompt([], { today: '2026-12-15' }).length).toBeLessThan(6500);
    expect(p).not.toContain('undefined');
  });
});

describe('v0.17.2: knownLoads từ nhật ký', () => {
  const other: Plan = { ...plan, title: 'Cũ', exercises: plan.exercises.map((e) => (e.id === 'keo-xo-cap' ? { ...e, name: 'Kéo xô cáp' } : e)) };

  it('mức làm việc gần nhất mỗi bài có tạ, mới nhất trước; bỏ thân người, buổi chưa xong, lịch không rõ', () => {
    const extra: Session = { ...sessions[0], id: 'x', planId: 'cu', date: '2026-12-01', exercises: [{ exercise: 'keo-xo-cap', planned: 'keo-xo-cap', sets: [{ reps: 10, load: 35, done: true }] }] };
    const unknown: Session = { ...sessions[0], id: 'u', planId: 'la', date: '2026-12-30' };
    const k = knownLoads([{ id: 'p', plan }, { id: 'cu', plan: other }], [...sessions, extra, unknown]);
    expect(k).toEqual([
      { name: 'Đạp đùi máy', load: 7, unit: 'nấc', reps: [10, 12] },
      { name: 'Kéo xô cáp', load: 42.5, unit: 'kg', reps: [10, 12] },
    ]);
    expect(knownLoads([], sessions)).toEqual([]);
  });
});

describe('v0.17.2: exportLog giàu hơn', () => {
  const at = (i: number, startMin: number, endMin: number): Session => ({ ...sessions[i], startedAt: startMin * 60_000, finishedAt: endMin * 60_000 });

  it('thời gian trung bình mỗi buổi so với lịch ước; không có giờ hợp lệ thì không có dòng', () => {
    const t = exportLog({ plan, sessions: [at(0, 0, 40), at(1, 100, 150), at(2, 200, 200)], metrics: [], setups: [] });
    expect(t).toContain('Thời gian mỗi buổi: trung bình 45 phút (2 buổi có giờ); lịch ước khoảng 20 phút (theo số hiệp và giờ nghỉ)');
    expect(exportLog({ plan, sessions, metrics: [], setups: [] })).not.toContain('Thời gian mỗi buổi');
  });

  it('đổi bài: đếm ở bài theo lịch kèm lý do, dòng của bài làm thay ghi "thay …"', () => {
    const s: Session = {
      ...sessions[0],
      id: 'sw',
      index: 3,
      date: '2026-12-21',
      readiness: { kind: 'khỏe' },
      exercises: [{ exercise: 'keo-xo-cap', planned: 'dap-dui-may', sets: [{ reps: 12, load: 40, done: true }] }],
    };
    const p: Session = { ...s, id: 'sp', index: 4, date: '2026-12-23', readiness: { kind: 'đau', regions: ['gối'] } };
    const t = exportLog({ plan, sessions: [...sessions, s, p], metrics: [], setups: [] });
    expect(t).toContain('  Đổi sang bài khác: 2 lần (máy bận 1, đau 1)');
    expect(t).toContain('  21/12 40×12 (thay Đạp đùi máy)');
  });

  it('bài có tạ chưa lần nào ghi mức: "chưa ghi mức"; hiệp lẻ chưa ghi mức hiện "?"', () => {
    const s: Session = { ...sessions[0], exercises: [{ exercise: 'keo-xo-cap', planned: 'keo-xo-cap', sets: [{ reps: 10, load: null, done: true }] }, { exercise: 'dap-dui-may', planned: 'dap-dui-may', sets: [{ reps: 12, load: 6, done: true }, { reps: 11, load: null, done: true }, { reps: 10, load: 6, done: true }] }] };
    const t = exportLog({ plan, sessions: [s], metrics: [], setups: [] });
    expect(t).toContain('- Kéo xô cáp (keo-xo-cap)\n  Số buổi tập: 1\n  Mức: chưa ghi mức');
    expect(t).toContain('  14/12 6×12; ?×11; 6×10');
    expect(t).toContain('Bài trong lịch chưa tập lần nào: Plank');
    expect(logIssues(plan, [s])).toEqual([{ kind: 'chưa ghi mức', exercise: 'keo-xo-cap', name: 'Kéo xô cáp', sessions: 1, text: 'Kéo xô cáp: 1 buổi chưa ghi mức' }]);
    expect(logIssues(plan, sessions)).toEqual([]);
  });

  it(`mỗi bài chép tối đa ${LOG_SESSIONS_CAP} buổi gần nhất`, () => {
    const many: Session[] = Array.from({ length: 15 }, (_, i) => ({
      ...sessions[0],
      id: `m${i}`,
      index: i,
      date: `2027-01-${String(i + 1).padStart(2, '0')}`,
      exercises: [{ exercise: 'dap-dui-may', planned: 'dap-dui-may', sets: [{ reps: 12, load: i + 1, done: true }] }],
    }));
    const t = exportLog({ plan, sessions: many, metrics: [], setups: [] });
    expect(t).toContain('  (3 buổi đầu không chép)\n  04/01 4×12');
    expect(t).toContain('  15/01 15×12');
    expect(t).not.toContain('03/01 3×12');
    expect(t).toContain('Số buổi tập: 15');
  });

  it('một bài hai dòng trong cùng buổi (D-121): đếm buổi chứ không đếm dòng, mức so theo buổi, mỗi buổi một dòng', () => {
    const twice: Plan = {
      ...plan,
      days: [{ ...plan.days[0], items: [plan.days[0].items[1], { ...plan.days[0].items[1], load: 30, reps: [12, 15] }] }],
    };
    const xo = (row: number, effort: 0 | 1 | 2, sets: [number, number][]) => ({
      exercise: 'keo-xo-cap',
      planned: 'keo-xo-cap',
      row,
      effort,
      sets: sets.map(([load, reps]) => ({ load, reps, done: true })),
    });
    const two: Session[] = [
      { ...sessions[0], id: 'd0', exercises: [xo(0, 1, [[40, 10], [40, 10]]), xo(1, 0, [[30, 12], [30, 12]])] },
      { ...sessions[0], id: 'd1', index: 1, date: '2026-12-16', exercises: [xo(0, 1, [[42.5, 10], [42.5, 9]]), xo(1, 1, [[30, 12], [30, 12]])] },
    ];
    const t = exportLog({ plan: twice, sessions: two, metrics: [], setups: [] });
    expect(t).toContain('- Kéo xô cáp (keo-xo-cap)\n  Số buổi tập: 2\n');
    // Mức cao nhất của buổi đầu và buổi cuối, không phải dòng đầu của buổi đầu với dòng cuối của buổi cuối (40 → 30).
    expect(t).toContain('  Mức: 40 kg → 42,5 kg\n');
    expect(t).toContain('  14/12 40×10,10; 30×12,12 hết sức\n  16/12 42,5×10,9; 30×12,12\n');
    expect(t).toContain('  Hiệp cuối hết sức: 1 / 2 buổi');
    expect(t).toContain('Hiệp tốt nhất: 10 lần × 42,5 kg');
    expect(t).toContain('Số buổi đã tập: 2 / 18');
  });

  it(`hai dòng cùng bài: giới hạn ${LOG_SESSIONS_CAP} buổi đếm theo buổi`, () => {
    const twice: Plan = { ...plan, days: [{ ...plan.days[0], items: [plan.days[0].items[0], plan.days[0].items[0]] }] };
    const many: Session[] = Array.from({ length: LOG_SESSIONS_CAP + 1 }, (_, i) => ({
      ...sessions[0],
      id: `t${i}`,
      index: i,
      date: `2027-01-${String(i + 1).padStart(2, '0')}`,
      exercises: [0, 1].map((row) => ({ exercise: 'dap-dui-may', planned: 'dap-dui-may', row, sets: [{ reps: 12, load: 6, done: true }] })),
    }));
    const t = exportLog({ plan: twice, sessions: many, metrics: [], setups: [] });
    expect(t).toContain(`Số buổi tập: ${LOG_SESSIONS_CAP + 1}\n`);
    expect(t).toContain('  (1 buổi đầu không chép)\n  02/01 6×12; 6×12\n');
  });

  it('câu trả lời thêm: ô trống bỏ, chữ dài cắt ở 300 ký tự, đứng trước lịch', () => {
    const t = exportLog({ plan, sessions, metrics, setups, answers: { goalChanged: '  Muốn tăng cơ\nhơn ', newPain: '', likes: 'x'.repeat(400) } });
    expect(t).toContain('Tôi trả lời thêm:\nMục tiêu có đổi không: Muốn tăng cơ hơn\nBài thích: ' + 'x'.repeat(299) + '…');
    expect(t).not.toContain('Chỗ đau mới');
    expect(t).not.toContain('Bài không thích');
    expect(t.indexOf('Tôi trả lời thêm')).toBeLessThan(t.indexOf('Lịch hiện tại'));
    expect(exportLog({ plan, sessions, metrics, setups, answers: {} })).toBe(exportLog({ plan, sessions, metrics, setups }));
  });
});

describe('v0.17.2: reviseRequest, injuryRequest', () => {
  it('nói lý do, giữ id, load null để Orbit mang mức sang, số tuần còn lại, lịch hiện tại đọc được', () => {
    const t = reviseRequest(plan, sessions, 'lịch bận', 'Chỉ còn 2 buổi', { today: '2026-12-21' });
    expect(t.split('\n')[0]).toBe('Tôi đang tập dở chu kỳ "Toàn thân 3 buổi trên máy": đã tập 3 / 18 buổi, còn khoảng 5 tuần. Hãy sửa lịch này vì lịch của tôi bận hơn, cần ít buổi hơn hoặc buổi ngắn hơn.');
    expect(t).toContain('Lời của tôi: Chỉ còn 2 buổi');
    expect(t).toContain('giữ nguyên id');
    expect(t).toContain('bài giữ lại mà khoảng lần không đổi thì để load null');
    expect(t).toContain('weeks: số tuần còn lại (khoảng 5)');
    expect(t).toContain('startDate: 2026-12-21 nếu tôi tập tiếp ngay');
    expect(t).toContain('  18/12 42,5×10,9,8');
    expect(t).not.toContain('Cân nặng');
    const m = /```json\n([\s\S]*?)\n```/.exec(t);
    expect(JSON.parse(m![1]).format).toBe('orbit.workout');
    expect(t).not.toContain('undefined');
  });

  it('mỗi lý do một lời riêng; "khác" không ghi chú thì hỏi trước; chưa tập buổi nào vẫn dùng được', () => {
    expect(reviseRequest(plan, sessions, 'mục tiêu')).toContain('mục tiêu của tôi đã đổi');
    expect(reviseRequest(plan, sessions, 'chấn thương')).toContain('khuyên tôi đi khám');
    expect(reviseRequest(plan, sessions, 'khác')).toContain('một lý do khác (hỏi tôi trước khi sửa)');
    expect(reviseRequest(plan, sessions, 'khác', 'Đổi phòng tập')).toContain('vì lý do tôi ghi dưới đây.\nLời của tôi: Đổi phòng tập');
    const none = reviseRequest(plan, [], 'mục tiêu');
    expect(none).toContain('đã tập 0 / 18 buổi, còn khoảng 6 tuần');
    expect(none).toContain('Chưa có buổi nào tập xong theo lịch này.');
    expect(none).toContain('startDate: ngày tôi tập tiếp');
  });

  it('injuryRequest: lý do chấn thương kèm vùng, số buổi và ngày', () => {
    const t = injuryRequest(plan, sessions, { region: 'gối', sessions: 2, dates: ['2026-12-16', '2026-12-18'] }, 'Đau khi gập sâu');
    expect(t).toContain('tôi đang bị đau hoặc chấn thương');
    expect(t).toContain('Lời của tôi: Tôi bị đau gối 2 buổi liền (16/12, 18/12). Đau khi gập sâu');
    expect(t).toContain('khuyên tôi đi khám');
  });

  it('không đổi dữ liệu vào', () => {
    const before = JSON.stringify({ plan, sessions });
    reviseRequest(plan, sessions, 'chấn thương', 'x');
    logIssues(plan, sessions);
    expect(JSON.stringify({ plan, sessions })).toBe(before);
  });
});

describe('v0.17.2 sửa sau soát chéo: mức đã biết theo từng khoảng lần', () => {
  const two: Plan = {
    ...plan,
    days: [
      { id: 'A', name: 'Buổi A', items: [{ exercise: 'keo-xo-cap', sets: 3, reps: [12, 15], load: 30, restSec: 90 }] },
      { id: 'B', name: 'Buổi B', items: [{ exercise: 'keo-xo-cap', sets: 3, reps: [6, 8], load: 45, restSec: 120 }] },
    ],
  };
  const mk = (index: number, date: string, load: number): Session => ({
    ...sessions[0],
    id: `k${index}`,
    index,
    date,
    exercises: [{ exercise: 'keo-xo-cap', planned: 'keo-xo-cap', sets: [{ reps: 10, load, done: true }] }],
  });

  it('knownLoads: mỗi (bài, khoảng lần) một mục, kèm khoảng lần', () => {
    expect(knownLoads([{ id: 'p', plan: two }], [mk(0, '2026-12-14', 30), mk(1, '2026-12-16', 45), mk(2, '2026-12-18', 32.5)])).toEqual([
      { name: 'Kéo xô cáp', load: 32.5, unit: 'kg', reps: [12, 15] },
      { name: 'Kéo xô cáp', load: 45, unit: 'kg', reps: [6, 8] },
    ]);
  });

  it('buildPrompt kê từng khoảng lần, không gộp; mục cũ không có khoảng vẫn như trước', () => {
    const p = buildPrompt(catalog, {
      today: '2026-12-15',
      knownLoads: [
        { name: 'Đạp đùi máy', load: 50, unit: 'kg', reps: [12, 15] },
        { name: 'Đạp đùi máy', load: 80, unit: 'kg', reps: [6, 8] },
        { name: 'Xách tạ', load: 16, unit: 'kg', sec: 30 },
        { name: 'Kéo xô máy', load: 7, unit: 'nấc' },
      ],
    });
    expect(p).toContain('Đạp đùi máy 12–15 lần: 50 kg, 6–8 lần: 80 kg; Xách tạ 30 giây: 16 kg; Kéo xô máy nấc 7.');
    expect(p).toContain('Đã có mức tôi đang tập ở cùng khoảng lần: dùng đúng mức đó.');
  });
});

// ——— v0.17.4: lời nhờ sau thử đóng vai Claude web (bench/suc-khoe/mau/4a–4f) ———

describe('v0.17.4: bốn lời nhờ viết lịch dùng chung luật, kho hình và ngày hôm nay', () => {
  const today = '2026-12-15';
  const alert = { region: 'gối' as const, sessions: 2, dates: ['2026-12-16', '2026-12-18'] };
  /** Ba lời nhờ đã kèm lịch hay nhật ký, với cùng một bối cảnh. */
  const three = (ctx?: Parameters<typeof reviseRequest>[4]) => ({
    exportLog: exportLog({ plan, sessions, metrics, setups }, ctx),
    reviseRequest: reviseRequest(plan, sessions, 'lịch bận', 'Chỉ còn 2 buổi, mỗi buổi 45 phút', ctx),
    injuryRequest: injuryRequest(plan, sessions, alert, 'Đau khi gập sâu', ctx),
  });
  const withCtx = three({ today });
  const all = { buildPrompt: buildPrompt(catalog, { today }), ...withCtx };
  /** Các dòng kê kho gọn: từ dòng tiêu đề tới dòng luật "Chỉ ghi catalog". */
  const listingOf = (t: string) => t.slice(t.indexOf('Kho hình của ứng dụng (id theo dụng cụ):'), t.indexOf('Chỉ ghi "catalog"'));

  it('ba lời nhờ kê kho hình gọn (mỗi dụng cụ một dòng id), mặc định là kho thật của app, kèm luật chỉ dùng id trong kho', () => {
    for (const [name, t] of Object.entries(withCtx)) {
      const listing = listingOf(t);
      for (const c of CATALOG) expect(listing, `${name}: ${c.id}`).toContain(c.id);
      expect(listing, name).toContain(`máy: ${CATALOG.filter((c) => c.equipment === 'máy').map((c) => c.id).join(', ')}\n`);
      // Gọn: không kê tên và dụng cụ từng bài như lời nhờ đầu.
      expect(t, name).not.toContain(' · ');
      expect(t, name).toContain('Chỉ ghi "catalog" bằng id có trong danh sách này, không đoán id khác. Bài không có trong kho thì bỏ trường "catalog" và thêm trường "image"');
      expect(t, name).toContain("viewBox '0 0 240 140'");
    }
  });

  it('kho truyền qua ctx.catalog thay kho thật; kho trống thì bảo vẽ "image"', () => {
    for (const [name, t] of Object.entries(three({ today, catalog }))) {
      expect(t, name).toContain('Kho hình của ứng dụng (id theo dụng cụ):\nmáy: dap-dui-may\ncáp: keo-xo-cap\ntạ đơn: goblet-squat\n');
      expect(t, name).not.toContain('hack-squat-may');
    }
    for (const [name, t] of Object.entries(three({ today, catalog: [] }))) {
      expect(t, name).toContain('Kho hình của ứng dụng đang trống, nên bài nào cũng phải vẽ "image".');
      expect(t, name).not.toContain('Chỉ ghi "catalog"');
    }
  });

  it('dòng hôm nay: nhật ký hết chu kỳ ưu tiên thứ Hai tới, sửa lịch ưu tiên hôm nay; không có hay hỏng ngày thì không có dòng đó', () => {
    expect(withCtx.exportLog).toContain('- startDate: ngày có thật, dạng YYYY-MM-DD. Hôm nay là thứ Ba 2026-12-15; ghi thứ Hai tới (2026-12-21), hoặc hôm nay nếu tôi muốn bắt đầu ngay.');
    for (const t of [withCtx.reviseRequest, withCtx.injuryRequest]) {
      expect(t).toContain('- startDate: 2026-12-15 nếu tôi tập tiếp ngay (hôm nay là thứ Ba), hoặc thứ Hai tới (2026-12-21); dạng YYYY-MM-DD.');
    }
    const none = three();
    for (const [name, t] of Object.entries(none)) expect(t, name).not.toMatch(/hôm nay là/i);
    expect(none.exportLog).toContain('- startDate: ngày có thật, dạng YYYY-MM-DD, nên là thứ Hai của tuần bắt đầu tập.');
    expect(none.reviseRequest).toContain('- startDate: ngày tôi tập tiếp, dạng YYYY-MM-DD.');
    expect(three({ today: 'mai' })).toEqual(none);
  });

  it('mọi luật viết lịch dùng chung và luật chữ trước khối json có nguyên văn trong cả bốn lời nhờ', () => {
    expect(PLAN_RULES).toHaveLength(4);
    for (const [name, t] of Object.entries(all)) {
      const lines = t.split('\n');
      for (const rule of PLAN_RULES) expect(lines, `${name}: ${rule.slice(0, 40)}`).toContain(rule);
      expect(t, name).toContain(LEAD_RULE);
    }
  });

  it('nội dung các luật dùng chung: tên buổi, mức đã biết, bài máy không có bài thay, giữ id; chữ trước khối json chỉ là lưu ý sức khỏe', () => {
    const text = PLAN_RULES.join('\n');
    expect(text).toContain(`- name của buổi: tên ngắn tối đa ${BIG_DAY_NAME_CHARS} ký tự`);
    expect(text).toContain('Đã có mức tôi đang tập ở cùng khoảng lần: dùng đúng mức đó.');
    expect(text).toContain(`Chưa biết mức: load null và thêm vào cues ý "${FIND_LOAD_CUE}"`);
    expect(text).toContain('Khác khoảng lần với mức đã biết: ước thận trọng và cũng thêm ý đó.');
    expect(text).toContain('Mỗi bài máy và cáp có ít nhất một bài thay thế (dùng khi máy bận), trừ khi thật sự không có bài nào thay được; khi đó để [].');
    expect(text).toContain('giữ nguyên id: Orbit nối lịch sử và mức tạ theo id');
    expect(text).toContain('"image": "same"');
    expect(LEAD_RULE).toContain('Trước khối json chỉ viết lưu ý sức khỏe (nếu có');
    expect(LEAD_RULE).toContain('những gì đã đổi thì ghi vào notes');
    // Lời nhờ đầu không còn câu "bài máy và cáp đều có bài thay thế" trái với luật trên.
    expect(all.buildPrompt).not.toContain('bài máy và cáp đều có bài thay thế');
  });

  it('nhật ký hết chu kỳ: luật đứng sau lời nhờ và trước số liệu, có số tuần 4 đến 6; lịch hiện tại vẫn là khối json đầu tiên', () => {
    const t = withCtx.exportLog;
    expect(t.indexOf('Khi viết:')).toBeGreaterThan(0);
    expect(t.indexOf('Khi viết:')).toBeLessThan(t.indexOf('Chu kỳ: Toàn thân 3 buổi trên máy'));
    expect(t).toContain('- weeks: 4 đến 6 tuần.');
    expect(t).toContain('- Gửi TOÀN BỘ lịch mới, cùng định dạng orbit.workout version 1 như lịch hiện tại, trong MỘT khối ```json');
    expect(JSON.parse(/```json\n([\s\S]*?)\n```/.exec(t)![1]).title).toBe(plan.title);
  });

  it('sửa lịch: "Lời của tôi" đã nói thì viết lịch luôn, không bảo hỏi lại; chưa có lời ghi thì mới bảo hỏi trước', () => {
    const said = withCtx.reviseRequest;
    expect(said).toContain('Lời của tôi: Chỉ còn 2 buổi, mỗi buổi 45 phút');
    expect(said).toContain('- Điều "Lời của tôi" đã nói thì dùng luôn, không hỏi lại: đủ thông tin thì viết lịch ngay. Chỉ hỏi điều còn thiếu, mỗi lần một câu.');
    expect(said).not.toContain('hỏi tôi trước');
    expect(said).toContain('bớt buổi cho vừa lịch tôi nói ở trên');
    const bare = reviseRequest(plan, sessions, 'lịch bận', undefined, { today });
    expect(bare).toContain('Tôi chưa nói còn rảnh mấy buổi mỗi tuần, mỗi buổi bao nhiêu phút: hỏi tôi trước.');
    expect(bare).toContain('- Thiếu thông tin thì hỏi tôi trước, mỗi lần một câu, rồi mới viết lịch.');
    expect(reviseRequest(plan, sessions, 'mục tiêu', 'Muốn tăng cơ tay')).not.toContain('hỏi tôi trước');
    expect(reviseRequest(plan, sessions, 'mục tiêu')).toContain('Tôi chưa nói mục tiêu mới: hỏi tôi trước.');
  });

  it('phần luật của ba lời nhờ (kể cả kho thật) dưới 3.300 ký tự, để lời nhờ đã kèm lịch không dài thêm quá', () => {
    const span = (t: string, from: string, to: string) => t.indexOf(to) - t.indexOf(from);
    expect(span(withCtx.exportLog, 'Khi viết:', 'Số liệu cả chu kỳ:')).toBeLessThan(3300);
    expect(span(withCtx.reviseRequest, 'Khi sửa:', 'Số liệu đến nay:')).toBeLessThan(3300);
    for (const [name, t] of Object.entries(all)) {
      expect(t, name).not.toContain('undefined');
      expect(t, name).not.toContain('[object');
    }
  });
});

describe('chặng 1: nhật ký chép cho Claude có bài kho ngoài lịch, hiệp thêm, ghi chú ghim, bài bỏ giữa chừng', () => {
  const s4: Session = {
    id: 's4', planId: 'p', index: 3, date: '2026-12-21', readiness: { kind: 'khỏe' }, status: 'xong', startedAt: 9, finishedAt: 10,
    exercises: [
      {
        exercise: 'dap-dui-may', planned: 'dap-dui-may', row: 0,
        sets: [{ reps: 12, load: 7, done: true }, { reps: 12, load: 7, done: true }, { reps: 12, load: 7, done: true }, { reps: 8, load: 6, done: true, extra: true }, { reps: 8, load: 6, done: false, extra: true, entered: true }],
      },
      { exercise: 'keo-mat-cap', planned: 'keo-xo-cap', row: 1, sets: [{ reps: 12, load: 10, done: true }, { reps: 12, load: 10, done: true }, { reps: 11, load: 10, done: true }] },
      { exercise: 'plank', planned: 'plank', row: 2, skipped: 'đau', sets: [{ reps: 20, load: null, done: true }, { reps: 30, load: null, done: false }] },
    ],
  };
  const prefs: MachineSetup[] = [
    { exercise: 'dap-dui-may', values: { ghế: '4' }, note: 'Hạ chậm,\n không bật gối' },
    { exercise: 'keo-mat-cap', values: {}, unit: 'nấc', step: 1 },
  ];
  const text = exportLog({ plan, sessions: [...sessions, s4], metrics: [], setups: prefs });

  it('bài kho ngoài lịch: tên của kho, "(id, bài ngoài lịch, mã kho)", đơn vị theo lựa chọn riêng; lịch chép kèm vẫn là lịch gốc', () => {
    expect(text).toContain('- Kéo cáp ngang mặt (keo-mat-cap, bài ngoài lịch, mã kho)\n  Số buổi tập: 1\n  Mức: nấc 10 (không đổi)');
    expect(text).toContain('  21/12 10×12,12,11 (thay Kéo xô cáp)');
    expect(text).toContain('Đổi sang bài khác: 1 lần (máy bận 1)');
    const m = /```json\n([\s\S]*?)\n```/.exec(text)!;
    expect(JSON.parse(m[1]).exercises.map((e: { id: string }) => e.id)).toEqual(['dap-dui-may', 'keo-xo-cap', 'plank']);
  });

  it('hiệp thêm đã tích chép sau hiệp đề bài "+ thêm"; mức của buổi theo hiệp đề bài; hiệp thêm chưa tích không chép', () => {
    expect(text).toContain('  21/12 7×12,12,12 + thêm 6×8\n');
    expect(text).toContain('Mức: nấc 6 → nấc 7');
  });

  it('ghi chú ghim của bài: một dòng riêng sau số chỉnh máy, gộp khoảng trắng', () => {
    expect(text).toContain('  Chỉnh máy: ghế 4\n  Ghi chú bài này: Hạ chậm, không bật gối\n');
    expect(exportLog({ plan, sessions, metrics: [], setups })).not.toContain('Ghi chú bài này');
  });

  it('bài bỏ giữa chừng vẫn chép các hiệp đã tích trước khi bỏ, kèm lý do; vẫn đếm vào số lần bỏ bài', () => {
    expect(text).toContain('- Plank (plank)\n  Số buổi tập: 3');
    expect(text).toContain('  21/12 20 giây (bỏ dở vì đau)');
    expect(text).toContain('Bỏ bài: 2 lần (đau 2)');
    expect(text).not.toContain('undefined');
  });

  it('lời nhờ sửa lịch: đơn vị của bài kho theo `ctx.setups`, không chép số chỉnh máy hay ghi chú ghim', () => {
    const withPrefs = reviseRequest(plan, [...sessions, s4], 'khác', undefined, { setups: prefs });
    expect(withPrefs).toContain('Mức: nấc 10 (không đổi)');
    expect(withPrefs).not.toContain('Chỉnh máy');
    expect(withPrefs).not.toContain('Ghi chú bài này');
    expect(reviseRequest(plan, [...sessions, s4], 'khác')).toContain('Mức: 10 kg (không đổi)');
  });

  it('logIssues tính cả hiệp đã tích của bài bỏ giữa chừng', () => {
    const noLoad: Session = { ...s4, id: 's5', index: 4, exercises: [{ exercise: 'keo-xo-cap', planned: 'keo-xo-cap', skipped: 'máy bận', sets: [{ reps: 10, load: null, done: true }] }] };
    expect(logIssues(plan, [noLoad]).map((x) => x.text)).toEqual(['Kéo xô cáp: 1 buổi chưa ghi mức']);
  });
});
