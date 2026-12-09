import { describe, expect, it } from 'vitest';
import { parsePlan, parsePlanText } from './plan';
import { sanitizeSvg } from './svg';
import { buildPrompt, exportLog, fixRequest } from './texts';
import { LIMITS, REGIONS, type BodyMetric, type Issue, type MachineSetup, type Plan, type Session } from './types';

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

  it('không kể kho thì dưới 6000 ký tự', () => {
    expect(buildPrompt([]).length).toBeLessThan(6000);
    const listing = catalog.map((c) => `${c.id} · ${c.name} · ${c.equipment}`).join('\n');
    expect(prompt.length - listing.length).toBeLessThan(6100);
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
  });

  it('từng bài: số buổi, mức, hiệp tốt nhất, buổi cuối', () => {
    expect(text).toContain('- Đạp đùi máy (dap-dui-may)\n  Số buổi tập: 3');
    expect(text).toContain('Mức: nấc 6 → nấc 7');
    expect(text).toContain('Hiệp tốt nhất: 12 lần × nấc 7');
    expect(text).toContain('Buổi cuối (2026-12-18): 12, 11, 10 lần');
    expect(text).toContain('Mức: 40 kg → 42,5 kg');
    expect(text).toContain('Hiệp tốt nhất: 10 lần × 42,5 kg');
    expect(text).toContain('Buổi cuối (2026-12-18): 10, 9, 8 lần');
  });

  it('bài giữ tư thế tính giây, bài thân người ghi "thân người"', () => {
    expect(text).toContain('Mức: thân người');
    expect(text).toContain('Hiệp tốt nhất: 35 giây');
    expect(text).toContain('Buổi cuối (2026-12-16): 35, 30 giây');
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
