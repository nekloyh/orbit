import { describe, expect, it, vi } from 'vitest';
import { isISODate } from '../dates';
import { SVG_OK, fullPlan, minimalPlan, pretty } from './fixtures/plans';
import { readFileSync } from 'node:fs';
import {
  comingMonday,
  comparePlans,
  comparePlansDetail,
  isHealthSentence,
  LEAD_MIN_CHARS,
  LEAD_RAW_MAX,
  leadText,
  matchExercise,
  mergeNotes,
  nameKey,
  parsePlan,
  parsePlanText,
  resolveImages,
  staleStart,
  totalSessions,
  withLead,
  withStart,
  type ParseOptions,
} from './plan';
import { CATALOG } from './catalog';
import { buildPrompt } from './texts';
import { EQUIPMENTS, LIMITS, LOAD_UNITS, REGIONS, type Plan, type ParseResult } from './types';

const catalogIds = new Set(['dap-dui-may', 'plank', 'chong-day']);
const opts: ParseOptions = {
  catalogIds,
  sanitizeSvg: (svg) => (svg.includes('<script') ? { ok: false, reason: 'có mã chạy' } : { ok: true, svg: svg.replace(/\s+/g, ' ') }),
};

const parse = (text: string) => parsePlanText(text, opts);

function okPlan(r: ParseResult): Plan {
  if (!r.ok) throw new Error(`mong đọc được, gặp lỗi: ${JSON.stringify(r.errors)}`);
  assertPlanInvariants(r.plan);
  return r.plan;
}

function errorsOf(r: ParseResult) {
  if (r.ok) throw new Error('mong có lỗi, nhưng đọc được');
  return r.errors;
}

const ID_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const keysWithin = (o: object, allowed: string[]) => {
  for (const k of Object.keys(o)) expect(allowed, `trường lạ "${k}"`).toContain(k);
  expect(Object.getPrototypeOf(o)).toBe(Object.prototype);
};

/** Mọi bất biến mà một `Plan` đọc được phải thỏa, bất kể file vào ra sao. */
function assertPlanInvariants(p: Plan) {
  keysWithin(p, ['format', 'version', 'title', 'weeks', 'startDate', 'schedule', 'exercises', 'days', 'deloadWeeks', 'notes']);
  expect(p.format).toBe('orbit.workout');
  expect(p.version).toBe(1);
  expect(p.title.length).toBeGreaterThan(0);
  expect([...p.title].length).toBeLessThanOrEqual(LIMITS.nameChars);
  expect(Number.isInteger(p.weeks) && p.weeks >= 1 && p.weeks <= LIMITS.weeks).toBe(true);
  expect(isISODate(p.startDate)).toBe(true);
  keysWithin(p.schedule, ['daysPerWeek', 'weekdays']);
  expect(Number.isInteger(p.schedule.daysPerWeek) && p.schedule.daysPerWeek >= 1 && p.schedule.daysPerWeek <= 7).toBe(true);
  expect(new Set(p.schedule.weekdays).size).toBe(p.schedule.weekdays.length);
  for (const d of p.schedule.weekdays) expect(Number.isInteger(d) && d >= 1 && d <= 7).toBe(true);
  for (const w of p.deloadWeeks) expect(Number.isInteger(w) && w >= 1 && w <= p.weeks).toBe(true);
  if (p.notes !== undefined) expect(typeof p.notes).toBe('string');

  expect(p.exercises.length).toBeGreaterThanOrEqual(1);
  expect(p.exercises.length).toBeLessThanOrEqual(LIMITS.exercises);
  const ids = p.exercises.map((e) => e.id);
  expect(new Set(ids).size).toBe(ids.length);
  const units = new Map(p.exercises.map((e) => [e.id, e.unit]));
  for (const e of p.exercises) {
    keysWithin(e, ['id', 'name', 'equipment', 'unit', 'step', 'setup', 'regions', 'cues', 'alternatives', 'next', 'image']);
    expect(e.id).toMatch(ID_RE);
    expect(e.name.length).toBeGreaterThan(0);
    expect([...e.name].length).toBeLessThanOrEqual(LIMITS.nameChars);
    expect(EQUIPMENTS).toContain(e.equipment);
    expect(LOAD_UNITS).toContain(e.unit);
    if (e.unit === 'thân') expect(e.step).toBe(0);
    else expect(e.step > 0 && Number.isFinite(e.step)).toBe(true);
    for (const r of e.regions) expect(REGIONS).toContain(r);
    expect(e.cues.length).toBeLessThanOrEqual(LIMITS.cues);
    for (const c of e.cues) expect(typeof c === 'string' && c.length > 0 && [...c].length <= LIMITS.cueChars).toBe(true);
    expect(e.setup.length).toBeLessThanOrEqual(LIMITS.setup);
    for (const s of e.setup) expect(typeof s === 'string' && s.length > 0).toBe(true);
    expect(e.alternatives.length).toBeLessThanOrEqual(LIMITS.alternatives);
    for (const a of e.alternatives) {
      expect(ids).toContain(a);
      expect(a).not.toBe(e.id);
    }
    if (e.next !== undefined) {
      expect(ids).toContain(e.next);
      expect(e.next).not.toBe(e.id);
    }
    if (e.image) {
      if (e.image.kind === 'catalog') expect(catalogIds.has(e.image.id)).toBe(true);
      else if (e.image.kind === 'svg') expect(e.image.svg.length).toBeLessThanOrEqual(LIMITS.svgBytes);
      else expect(e.image).toEqual({ kind: 'same' });
    }
  }

  expect(p.days.length).toBeGreaterThanOrEqual(1);
  expect(p.days.length).toBeLessThanOrEqual(LIMITS.days);
  expect(new Set(p.days.map((d) => d.id)).size).toBe(p.days.length);
  for (const d of p.days) {
    keysWithin(d, ['id', 'name', 'items']);
    expect(d.items.length).toBeGreaterThanOrEqual(1);
    expect(d.items.length).toBeLessThanOrEqual(LIMITS.itemsPerDay);
    for (const it of d.items) {
      keysWithin(it, ['exercise', 'sets', 'reps', 'sec', 'load', 'restSec']);
      expect(ids).toContain(it.exercise);
      expect(Number.isInteger(it.sets) && it.sets >= 1 && it.sets <= LIMITS.sets).toBe(true);
      expect((it.reps === undefined) !== (it.sec === undefined)).toBe(true);
      if (it.reps) {
        const [lo, hi] = it.reps;
        expect(Number.isInteger(lo) && Number.isInteger(hi) && lo >= 1 && lo <= hi && hi <= 100).toBe(true);
      } else expect(Number.isInteger(it.sec) && it.sec! >= 5 && it.sec! <= 600).toBe(true);
      if (it.load !== null) expect(it.load >= 0 && Number.isFinite(it.load)).toBe(true);
      if (units.get(it.exercise) === 'thân') expect(it.load).toBeNull();
      expect(Number.isInteger(it.restSec) && it.restSec >= 0 && it.restSec <= 600).toBe(true);
    }
  }
}

/** Bộ sinh số giả ngẫu nhiên có hạt (mulberry32): test lặp lại được. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FULL = pretty(fullPlan());
const FULL_PLAN = okPlan(parse(FULL));

describe('Đọc file hợp lệ', () => {
  it('tối thiểu: chỉ trường bắt buộc, phần tùy chọn lấy mặc định', () => {
    const p = okPlan(parse(pretty(minimalPlan())));
    expect(p.schedule).toEqual({ daysPerWeek: 2, weekdays: [] });
    expect(p.deloadWeeks).toEqual([]);
    expect(p.days[0].name).toBe('Buổi A');
    expect(p.exercises[0]).toEqual({
      id: 'chong-day',
      name: 'Chống đẩy',
      equipment: 'thân người',
      unit: 'thân',
      step: 0,
      setup: [],
      regions: [],
      cues: [],
      alternatives: [],
    });
    expect(p.days[0].items[0]).toEqual({ exercise: 'chong-day', sets: 3, reps: [10, 10], load: null, restSec: 60 });
  });

  it('đủ trường: dựng đúng, không cảnh báo, hình đủ ba loại', () => {
    const r = parse(FULL);
    expect(r.ok && r.warnings).toEqual([]);
    const p = okPlan(r);
    expect(p.title).toBe('Toàn thân 3 buổi trên máy');
    expect(p.notes).toBe('Khởi động 5 phút trước mỗi buổi.');
    expect(p.deloadWeeks).toEqual([5]);
    expect(p.exercises.map((e) => e.image?.kind)).toEqual(['catalog', undefined, 'svg', undefined, 'same', undefined]);
    expect(p.exercises[4].next).toBe('plank-nang-chan');
    expect(p.days[1].items[2]).toEqual({ exercise: 'plank', sets: 3, sec: 45, load: null, restSec: 60 });
  });

  it('bọc trong lời của Claude, có ngoặc kép cong và ngoặc nhọn ngoài JSON', () => {
    const text = `Chào bạn! Đây là lịch “Toàn thân” theo mẫu {của Orbit}, có “format”: “orbit.workout”.\n\n${FULL}\n\nChúc bạn tập tốt { và đều }.`;
    expect(okPlan(parse(text))).toEqual(FULL_PLAN);
  });

  it('trong hàng rào ```json', () => {
    expect(okPlan(parse('Lịch của bạn:\n```json\n' + FULL + '\n```\nHết.'))).toEqual(FULL_PLAN);
  });

  it('format không đứng đầu khối vẫn tìm đúng khối ngoài cùng', () => {
    const { format, ...rest } = fullPlan();
    const text = JSON.stringify({ ...rest, format });
    expect(okPlan(parse(text))).toEqual(FULL_PLAN);
  });

  it('BOM, CRLF, dấu cách không ngắt', () => {
    const text = '\uFEFF```json\r\n' + FULL.replace(/\n/g, '\r\n').replace(/"title": /, '"title":\u00A0') + '\r\n```';
    expect(okPlan(parse(text))).toEqual(FULL_PLAN);
  });

  it('dấu phẩy thừa trước } và ]', () => {
    const text = FULL.replace('"Không khóa gối"', '"Không khóa gối",').replace(/"restSec": 60\n/g, '"restSec": 60,\n');
    expect(okPlan(parse(text))).toEqual(FULL_PLAN);
  });

  it('reps một số thành [n, n]; chuỗi "8-12" thành [8, 12]', () => {
    const o = fullPlan();
    (o.days[0].items[0] as Record<string, unknown>).reps = 8;
    (o.days[0].items[1] as Record<string, unknown>).reps = '8-12';
    const p = okPlan(parse(pretty(o)));
    expect(p.days[0].items[0].reps).toEqual([8, 8]);
    expect(p.days[0].items[1].reps).toEqual([8, 12]);
  });

  it('bài theo giây: có sec, không có reps; bài thân người bỏ mức tạ và bước', () => {
    const o = fullPlan();
    o.exercises[4].step = 3;
    (o.days[0].items[2] as Record<string, unknown>).load = 10;
    const p = okPlan(parse(pretty(o)));
    expect(p.days[0].items[2]).toEqual({ exercise: 'plank', sets: 3, sec: 40, load: null, restSec: 60 });
    expect(p.exercises[4].step).toBe(0);
  });

  it('giá trị liệt kê không dấu, viết hoa, tiếng Anh: chuẩn hóa, không cảnh báo', () => {
    const o = fullPlan();
    o.exercises[0].equipment = 'may';
    o.exercises[1].equipment = 'Máy';
    o.exercises[2].unit = 'nac';
    o.exercises[3].equipment = 'ta tay';
    o.exercises[0].regions = ['goi', 'HONG'];
    o.exercises[1].regions = ['Gối', 'hông', 'lung duoi'];
    o.exercises[2].regions = ['shoulder', 'khuyu'];
    o.exercises[4].equipment = 'than nguoi';
    o.exercises[5].unit = 'Than';
    const r = parse(pretty(o));
    expect(r.ok && r.warnings).toEqual([]);
    expect(okPlan(r)).toEqual(FULL_PLAN);
  });

  it('trường lạ và progression cũ: bỏ qua lặng lẽ, không lọt vào lịch', () => {
    const o = fullPlan() as Record<string, unknown>;
    o.progression = { rule: 'double', increment: 5 };
    o.author = 'Claude';
    (o.schedule as Record<string, unknown>).timezone = 'Asia/Ho_Chi_Minh';
    (o.exercises as Record<string, unknown>[])[0].tempo = '3-1-1';
    ((o.days as Record<string, unknown>[])[0].items as Record<string, unknown>[])[0].rpe = 8;
    const r = parse(pretty(o));
    expect(r.ok && r.warnings).toEqual([]);
    expect(okPlan(r)).toEqual(FULL_PLAN);
  });

  it('hình: kho trước, ngoài kho cảnh báo rồi dùng hình vẽ, "same" giữ nguyên, hình hỏng hoặc quá nặng thì bỏ', () => {
    const o = fullPlan() as ReturnType<typeof fullPlan> & { exercises: Record<string, unknown>[] };
    o.exercises[0].image = SVG_OK; // có cả kho và hình vẽ: kho thắng
    o.exercises[1].catalog = 'khong-co-trong-kho';
    o.exercises[1].image = SVG_OK;
    o.exercises[2].image = '<svg><script>alert(1)</script></svg>';
    o.exercises[3].image = `<svg>${'x'.repeat(LIMITS.svgBytes)}</svg>`;
    o.exercises[5].image = 'https://example.com/a.png';
    const r = parse(pretty(o));
    const p = okPlan(r);
    expect(p.exercises.map((e) => e.image?.kind)).toEqual(['catalog', 'svg', undefined, undefined, 'same', undefined]);
    expect(r.warnings.map((w) => [w.code, w.where])).toEqual([
      ['unknown-catalog', 'Bài "Hack squat máy"'],
      ['bad-image', 'Bài "Kéo xô máy"'],
      ['image-too-large', 'Bài "Chèo tạ đơn"'],
      ['bad-image', 'Bài "Plank nâng chân"'],
    ]);
  });

  it('bộ lọc SVG ném lỗi: chỉ bỏ hình, không ném ra ngoài', () => {
    const r = parsePlanText(FULL, { catalogIds, sanitizeSvg: () => { throw new Error('hỏng'); } });
    expect(okPlan(r).exercises[2].image).toBeUndefined();
    expect(r.warnings[0].code).toBe('bad-image');
  });
});

describe('Dán nối hai phần', () => {
  const join = (a: string, b: string) => a + '\n' + b;

  it('phần sau là phần còn lại thô, cắt giữa chữ có dấu', () => {
    const cut = FULL.indexOf('Đạp đùi') + 5;
    const first = parse('Lịch đây:\n```json\n' + FULL.slice(0, cut));
    expect(first.ok).toBe(false);
    expect(!first.ok && first.truncated).toBe(true);
    expect(okPlan(parse(join('Lịch đây:\n```json\n' + FULL.slice(0, cut), FULL.slice(cut) + '\n```')))).toEqual(FULL_PLAN);
  });

  it('mỗi phần một hàng rào riêng, có dòng "(còn tiếp)" và lời dẫn ở giữa', () => {
    const cut = FULL.indexOf('"load": 60') + 8;
    const a = 'Đây là lịch:\n```json\n' + FULL.slice(0, cut) + '\n```\n(còn tiếp)';
    const b = 'Phần tiếp theo:\n```json\n' + FULL.slice(cut) + '\n```\nChúc bạn tập tốt.';
    expect(okPlan(parse(join(a, b)))).toEqual(FULL_PLAN);
  });

  it('cắt ở mọi chỗ (mỗi 41 ký tự), có và không có hàng rào: luôn ghép lại đúng', () => {
    for (let cut = 1; cut < FULL.length; cut += 41) {
      const raw = join('```json\n' + FULL.slice(0, cut), FULL.slice(cut) + '\n```');
      const fenced = join('```json\n' + FULL.slice(0, cut) + '\n```\n*(còn tiếp)*', 'tiếp\n```json\n' + FULL.slice(cut) + '\n```');
      expect(okPlan(parse(raw)), `thô, cắt ở ${cut}`).toEqual(FULL_PLAN);
      expect(okPlan(parse(fenced)), `có hàng rào, cắt ở ${cut}`).toEqual(FULL_PLAN);
    }
  });

  it('Claude viết lại cả khối ở phần sau: lấy khối đủ', () => {
    const text = join('```json\n' + FULL.slice(0, 300), 'Xin lỗi, đây là bản đầy đủ:\n```json\n' + FULL + '\n```');
    expect(okPlan(parse(text))).toEqual(FULL_PLAN);
  });
});

describe('Dán nối: không bao giờ sửa lặng lẽ chữ của lịch', () => {
  /** Lịch có chuỗi dễ bị nhầm là dòng chen: "tiếp", "…", dấu hai chấm cuối, ngoặc nhọn, dấu nháy, số. */
  const tricky = () => {
    const o = fullPlan();
    o.title = 'Lịch {A} "mới": tiếp…';
    o.exercises[0].cues = ['Tiếp tục…', 'Còn tiếp:'];
    o.exercises[1].name = 'Hack squat: phần 2/2';
    o.exercises[1].cues = ['...', '12', 'Phần tiếp theo:'];
    o.notes = 'Đây là phần còn lại: { } [ ] , 60';
    return o;
  };
  const TRICKY = pretty(tricky());

  it('đọc nguyên văn khi không bị cắt', () => {
    const p = okPlan(parse('Lịch {của bạn}:\n```json\n' + TRICKY + '\n```'));
    expect(p.title).toBe('Lịch {A} "mới": tiếp…');
    expect(p.exercises[1].cues).toEqual(['...', '12', 'Phần tiếp theo:']);
    expect(p.notes).toBe('Đây là phần còn lại: { } [ ] , 60');
  });

  it('cắt ở mọi chỗ, phần sau mở bằng lời dẫn tự do (cả khi cắt giữa chuỗi): đọc ra đúng lịch gốc', () => {
    const want = okPlan(parse(TRICKY));
    for (let cut = 1; cut < TRICKY.length; cut += 7) {
      const text =
        '```json\n' + TRICKY.slice(0, cut) + '\n```\n(còn tiếp)\n' + 'Đây là phần còn lại của lịch tập\n```json\n' + TRICKY.slice(cut) + '\n```';
      expect(okPlan(parse(text)), `cắt ở ${cut}`).toEqual(want);
    }
  });

  it('cắt ngay sau dấu \\ của một ký tự thoát: không lệch trạng thái trong/ngoài chuỗi', () => {
    const o = fullPlan();
    o.title = 'Lịch "{mới"';
    const text = pretty(o);
    const cut = text.indexOf('\\"{') + 1;
    const p = okPlan(parse('```json\n' + text.slice(0, cut) + '\n```\n(còn tiếp)\n```json\n' + text.slice(cut) + '\n```'));
    expect(p.title).toBe('Lịch "{mới"');
  });

  it('hình SVG có dấu { trong chuỗi không làm lệch phép đếm ngoặc', () => {
    const o = fullPlan();
    (o.exercises[3] as Loose).image = "<svg viewBox='0 0 240 140'><!-- { [ --><rect x='1' y='1' width='2' height='2'/></svg>";
    const p = okPlan(parse('Đây {\n' + pretty(o)));
    expect(p.exercises[3].image?.kind).toBe('svg');
  });
});

describe('Bị cắt giữa chừng', () => {
  it('cắt mỗi 37 ký tự: trước dấu } cuối là thiếu đuôi, sau đó là đọc được; không bao giờ ném', () => {
    const text = '```json\n' + FULL + '\n```\nChúc bạn tập tốt.';
    const close = text.indexOf('\n```\nChúc');
    for (let cut = 37; cut < text.length; cut += 37) {
      const r = parse(text.slice(0, cut));
      if (cut >= close) expect(r.ok, `cắt ở ${cut}`).toBe(true);
      else {
        expect(r.ok, `cắt ở ${cut}`).toBe(false);
        if (!r.ok) {
          expect(r.truncated, `cắt ở ${cut}`).toBe(true);
          expect(r.errors.map((e) => e.code)).toEqual(['truncated']);
        }
      }
    }
  });

  it('chỉ có dấu { mở', () => {
    const r = parse('Đây:\n```json\n{');
    expect(!r.ok && r.truncated).toBe(true);
  });
});

/** Sửa một chỗ của file đủ trường, mong đúng một lỗi với mã và chỗ cho trước. */
function broken(mutate: (o: ReturnType<typeof fullPlan> & Record<string, unknown>) => void) {
  const o = fullPlan() as ReturnType<typeof fullPlan> & Record<string, unknown>;
  mutate(o);
  return errorsOf(parse(pretty(o)));
}
type Loose = Record<string, unknown>;
const item = (o: ReturnType<typeof fullPlan>, d: number, i: number) => o.days[d].items[i] as Loose;
const ex = (o: ReturnType<typeof fullPlan>, i: number) => o.exercises[i] as Loose;

describe('File hỏng đúng một chỗ', () => {
  const cases: [string, (o: ReturnType<typeof fullPlan> & Loose) => void, string, string][] = [
    ['thiếu cả reps lẫn sec', (o) => delete item(o, 1, 2).sec, 'missing-reps', 'Buổi B, bài 3 "Plank"'],
    ['có cả reps lẫn sec', (o) => (item(o, 1, 2).reps = [8, 10]), 'both-reps-and-sec', 'Buổi B, bài 3 "Plank"'],
    ['reps đáy lớn hơn đỉnh', (o) => (item(o, 0, 0).reps = [12, 10]), 'bad-reps', 'Buổi A, bài 1 "Đạp đùi máy"'],
    ['reps quá 100', (o) => (item(o, 1, 1).reps = [10, 120]), 'bad-reps', 'Buổi B, bài 2 "Chèo tạ đơn"'],
    ['sets quá trần', (o) => (item(o, 0, 1).sets = 11), 'bad-sets', 'Buổi A, bài 2 "Kéo xô máy"'],
    ['sets thiếu', (o) => delete item(o, 0, 1).sets, 'missing-sets', 'Buổi A, bài 2 "Kéo xô máy"'],
    ['sec dưới 5', (o) => (item(o, 0, 2).sec = 3), 'bad-sec', 'Buổi A, bài 3 "Plank"'],
    ['nghỉ quá 600 giây', (o) => (item(o, 1, 0).restSec = 700), 'bad-rest', 'Buổi B, bài 1 "Hack squat máy"'],
    ['mức tạ âm', (o) => (item(o, 0, 0).load = -5), 'bad-load', 'Buổi A, bài 1 "Đạp đùi máy"'],
    ['bài không có trong danh sách', (o) => (item(o, 0, 1).exercise = 'keo-cap'), 'unknown-exercise', 'Buổi A, bài 2'],
    ['bài thay thế không có', (o) => (ex(o, 2).alternatives = ['keo-cap']), 'unknown-exercise', 'Bài "Kéo xô máy"'],
    ['tự làm bài thay thế', (o) => (ex(o, 2).alternatives = ['keo-xo-may']), 'self-alternative', 'Bài "Kéo xô máy"'],
    ['next trỏ vào chính nó', (o) => (ex(o, 4).next = 'plank'), 'self-next', 'Bài "Plank"'],
    ['mã bài trùng', (o) => {
        const { next: _next, ...plank } = ex(o, 4);
        (o.exercises as Loose[]).push({ ...plank, name: 'Plank 2' });
      }, 'duplicate-id', 'Bài "Plank 2"'],
    [
      'mã bài sai dạng',
      (o) => {
        ex(o, 3).id = 'Cheo Ta Don';
        ex(o, 2).alternatives = ['Cheo Ta Don'];
        item(o, 1, 1).exercise = 'Cheo Ta Don';
      },
      'bad-id',
      'Bài "Chèo tạ đơn"',
    ],
    ['dụng cụ lạ', (o) => (ex(o, 3).equipment = 'xe đạp'), 'bad-equipment', 'Bài "Chèo tạ đơn"'],
    ['dụng cụ không dấu mơ hồ', (o) => (ex(o, 3).equipment = 'ta don'), 'bad-equipment', 'Bài "Chèo tạ đơn"'],
    ['đơn vị lạ', (o) => (ex(o, 0).unit = 'lbs'), 'bad-unit', 'Bài "Đạp đùi máy"'],
    ['bước tăng bằng 0 với kg', (o) => (ex(o, 0).step = 0), 'bad-step', 'Bài "Đạp đùi máy"'],
    ['thiếu bước tăng', (o) => delete ex(o, 1).step, 'missing-step', 'Bài "Hack squat máy"'],
    ['thiếu tên bài', (o) => delete ex(o, 1).name, 'missing-name', 'Bài "hack-squat-may"'],
    ['số tuần quá trần', (o) => (o.weeks = 13), 'bad-weeks', 'Phần chung'],
    ['ngày không có thật', (o) => (o.startDate = '2026-02-30'), 'bad-start-date', 'Phần chung'],
    ['thứ trong tuần trùng', (o) => (o.schedule.weekdays = [1, 1, 3]), 'bad-weekdays', 'Phần chung'],
    ['buổi mỗi tuần quá 7', (o) => (o.schedule.daysPerWeek = 8), 'bad-days-per-week', 'Phần chung'],
    ['tuần nhẹ ngoài chu kỳ', (o) => (o.deloadWeeks = [7]), 'bad-deload-weeks', 'Phần chung'],
    ['thiếu tên lịch', (o) => delete (o as Loose).title, 'missing-title', 'Phần chung'],
    ['thiếu danh sách bài', (o) => delete (o as Loose).exercises, 'missing-exercises', 'Phần chung'],
    ['buổi rỗng', (o) => (o.days[1].items = []), 'empty-day', 'Buổi B'],
    ['mã buổi trùng', (o) => (o.days[1].id = 'A'), 'duplicate-day-id', 'Buổi B'],
    ['buổi quá nhiều bài', (o) => (o.days[1].items = Array(13).fill(o.days[1].items[0])), 'too-many-items', 'Buổi B'],
    ['quá 7 buổi', (o) => (o.days = Array(8).fill(o.days[0]).map((d, i) => ({ ...d, id: `D${i}` }))), 'too-many-days', 'Phần chung'],
    ['tên buổi khác "Buổi …"', (o) => ((o.days[1].name = 'Thân trên'), (item(o, 1, 0).sets = 0)), 'bad-sets', 'Buổi Thân trên, bài 1 "Hack squat máy"'],
  ];

  for (const [label, mutate, code, where] of cases)
    it(label, () => {
      const errs = broken(mutate);
      expect(errs.map((e) => [e.code, e.where])).toEqual([[code, where]]);
      expect(errs[0].message.length).toBeGreaterThan(10);
    });

  it('sai phiên bản: đúng một lỗi, nói bản tìm thấy và bản app đọc', () => {
    const errs = broken((o) => {
      o.version = 2;
      o.weeks = 99; // lỗi khác bị nén
    });
    expect(errs).toHaveLength(1);
    expect(errs[0].code).toBe('unsupported-version');
    expect(errs[0].message).toContain('phiên bản 2');
    expect(errs[0].message).toContain('phiên bản 1');
  });

  it('thiếu dấu phẩy: lỗi chữ JSON, chỉ ra dòng', () => {
    const errs = errorsOf(parse(FULL.replace('"weeks": 6,', '"weeks": 6')));
    expect(errs.map((e) => e.code)).toEqual(['bad-json']);
    expect(errs[0].message).toMatch(/dòng \d+/);
  });

  it('lỗi chữ JSON trên Safari (không nói vị trí): không đoán dòng', () => {
    const real = JSON.parse;
    const spy = vi.spyOn(JSON, 'parse').mockImplementation((s: string) => {
      try {
        return real(s) as unknown;
      } catch {
        throw new SyntaxError("JSON Parse error: Expected '}'");
      }
    });
    try {
      const errs = errorsOf(parse(FULL.replace('"weeks": 6,', '"weeks": 6')));
      expect(errs.map((e) => e.code)).toEqual(['bad-json']);
      expect(errs[0].message).not.toMatch(/dòng/);
    } finally {
      spy.mockRestore();
    }
  });

  it('lỗi chữ JSON trên Firefox (dòng, cột): chỉ đúng dòng', () => {
    const real = JSON.parse;
    const spy = vi.spyOn(JSON, 'parse').mockImplementation((s: string) => {
      try {
        return real(s) as unknown;
      } catch {
        const at = s.indexOf('"startDate"');
        const line = s.slice(0, at).split('\n').length;
        throw new SyntaxError(`JSON.parse: expected ',' or '}' after property value in object at line ${line} column 3 of the JSON data`);
      }
    });
    try {
      const errs = errorsOf(parse(FULL.replace('"weeks": 6,', '"weeks": 6')));
      expect(errs[0].message).toContain('"startDate": "2026-12-14",');
    } finally {
      spy.mockRestore();
    }
  });

  it('version viết thành chuỗi "1" vẫn đọc được', () => {
    expect(okPlan(parse(FULL.replace('"version": 1', '"version": "1"')))).toEqual(FULL_PLAN);
  });

  it('mã bài quá 60 ký tự: lỗi, không cắt (cắt thì hỏng chỗ trỏ tới)', () => {
    const long = 'a'.repeat(LIMITS.nameChars + 1);
    const errs = broken((o) => {
      ex(o, 3).id = long;
      ex(o, 2).alternatives = [long];
      item(o, 1, 1).exercise = long;
    });
    expect(errs.map((e) => [e.code, e.where])).toEqual([['bad-id', 'Bài "Chèo tạ đơn"']]);
  });

  it('hai mã buổi dài chỉ khác nhau ở đuôi: trùng sau khi cắt là lỗi', () => {
    const errs = broken((o) => {
      o.days[0].id = 'x'.repeat(70) + '1';
      o.days[1].id = 'x'.repeat(70) + '2';
    });
    expect(errs.map((e) => [e.code, e.where])).toEqual([['duplicate-day-id', 'Buổi B']]);
  });

  it('format khác: không phải lịch của Orbit', () => {
    const errs = broken((o) => (o.format = 'orbit.workouts'));
    expect(errs.map((e) => e.code)).toEqual(['wrong-format']);
  });

  it('không có JSON nào', () => {
    const r = parse('Mình chưa soạn được lịch, bạn cho mình thêm thông tin nhé.');
    expect(!r.ok && r.errors.map((e) => e.code)).toEqual(['no-plan']);
    expect(!r.ok && r.truncated).toBe(false);
  });

  it('gom mọi lỗi một lượt, theo thứ tự trong file', () => {
    const errs = broken((o) => {
      o.weeks = 0;
      ex(o, 2).unit = 'lbs';
      item(o, 0, 0).sets = 0;
      item(o, 1, 2).restSec = -1;
    });
    expect(errs.map((e) => [e.code, e.where])).toEqual([
      ['bad-weeks', 'Phần chung'],
      ['bad-unit', 'Bài "Kéo xô máy"'],
      ['bad-sets', 'Buổi A, bài 1 "Đạp đùi máy"'],
      ['bad-rest', 'Buổi B, bài 3 "Plank"'],
    ]);
  });

  it('trần 20 chỗ, chỗ cuối gộp phần còn lại', () => {
    const errs = broken((o) => {
      (o as Loose).days = [0, 1, 2].map((d) => ({ id: `D${d}`, name: `Buổi ${d + 1}`, items: Array.from({ length: 10 }, () => ({ exercise: 'plank', sets: 0, sec: 30, restSec: 60 })) }));
    });
    expect(errs).toHaveLength(20);
    expect(errs[19]).toEqual({ code: 'more-issues', where: 'Phần chung', message: '…và 11 chỗ khác' });
  });
});

describe('Cảnh báo, không chặn', () => {
  it('máy không có bài thay thế, bài không dùng tới, chữ quá dài bị cắt', () => {
    const o = fullPlan() as ReturnType<typeof fullPlan> & Loose;
    o.exercises[0].alternatives = [];
    o.exercises[1].alternatives = [];
    o.exercises[3].name = 'Chèo tạ đơn ' + 'rất '.repeat(20);
    o.exercises[3].cues = ['a'.repeat(100), 'b', 'c', 'd', 'e'];
    o.days[1].items = o.days[1].items.filter((i) => i.exercise !== 'hack-squat-may');
    const r = parse(pretty(o));
    const p = okPlan(r);
    expect(r.warnings.map((w) => w.code)).toEqual(['no-alternative', 'no-alternative', 'name-too-long', 'cues-too-long', 'too-many-cues', 'unused-exercise']);
    expect(r.warnings[5].where).toBe('Bài "Hack squat máy"');
    expect([...p.exercises[3].name]).toHaveLength(LIMITS.nameChars);
    expect(p.exercises[3].name.endsWith('…')).toBe(true);
    expect(p.exercises[3].cues).toHaveLength(LIMITS.cues);
    expect([...p.exercises[3].cues[0]]).toHaveLength(LIMITS.cueChars);
  });
});

describe('Cảnh báo: vùng cơ thể lạ', () => {
  it('vùng ngoài chín vùng: bỏ vùng đó, cảnh báo, vẫn nhập được', () => {
    const o = fullPlan();
    o.exercises[1].regions = ['gối', 'bụng', 'ngực'];
    const r = parse(pretty(o));
    expect(okPlan(r).exercises[1].regions).toEqual(['gối']);
    expect(r.warnings.map((w) => [w.code, w.where])).toEqual([
      ['unknown-region', 'Bài "Hack squat máy"'],
      ['unknown-region', 'Bài "Hack squat máy"'],
    ]);
  });
});

describe('An toàn', () => {
  it('khóa __proto__ và constructor không làm bẩn nguyên mẫu, không lọt vào lịch', () => {
    const text = FULL.replace('"format": "orbit.workout",', '"format": "orbit.workout", "__proto__": { "polluted": 1, "title": "giả" }, "constructor": { "prototype": { "polluted": 2 } },')
      .replace('"id": "plank",', '"id": "plank", "__proto__": { "isAdmin": true },')
      .replace('"exercise": "dap-dui-may",', '"exercise": "dap-dui-may", "__proto__": { "sec": 30 },');
    const p = okPlan(parse(text));
    expect(({} as Loose).polluted).toBeUndefined();
    expect(({} as Loose).isAdmin).toBeUndefined();
    expect(p).toEqual(FULL_PLAN);
    expect(JSON.stringify(p)).not.toContain('polluted');
  });

  it('mã bài "constructor" là mã hợp lệ, không đụng nguyên mẫu', () => {
    const o = minimalPlan();
    o.exercises[0].id = 'constructor';
    o.days[0].items[0].exercise = 'constructor';
    expect(okPlan(parse(pretty(o))).exercises[0].id).toBe('constructor');
  });

  it('quá trần dung lượng: từ chối trước khi đọc', () => {
    const r = parse('x'.repeat(LIMITS.textBytes + 1));
    expect(!r.ok && r.errors.map((e) => e.code)).toEqual(['too-large']);
    const vi = parse('ệ'.repeat(LIMITS.textBytes / 3 + 1));
    expect(!vi.ok && vi.errors.map((e) => e.code)).toEqual(['too-large']);
  });

  it('nghìn dấu { lồng nhau trước "format": không treo', () => {
    const t0 = performance.now();
    const r = parse('{'.repeat(2000) + ' '.repeat(300_000) + '}'.repeat(2000) + '"format": "orbit.workout"}');
    expect(r.ok).toBe(false);
    expect(performance.now() - t0).toBeLessThan(2000);
  });

  it('dòng rất dài toàn dấu câu sau một xuống dòng: không treo', () => {
    const t0 = performance.now();
    parse('{"format": "orbit.workout",\n' + '-'.repeat(200_000) + 'x\n');
    parse('{"format": "orbit.workout", "title": "a\n' + '('.repeat(200_000) + 'x\n');
    expect(performance.now() - t0).toBeLessThan(2000);
  });

  it('200 đột biến ngẫu nhiên có hạt: không bao giờ ném; đọc được thì đủ bất biến', () => {
    const rand = rng(20261209);
    const alphabet = '{}[]",:0123456789-. \naz';
    let okCount = 0;
    for (let n = 0; n < 200; n++) {
      let t = '```json\n' + FULL + '\n```';
      const edits = 1 + Math.floor(rand() * 3);
      for (let e = 0; e < edits; e++) {
        const i = Math.floor(rand() * t.length);
        const op = Math.floor(rand() * 3);
        if (op === 0) t = t.slice(0, i) + t.slice(i + 1);
        else if (op === 1) t = t.slice(0, i) + t[i] + t.slice(i);
        else t = t.slice(0, i) + alphabet[Math.floor(rand() * alphabet.length)] + t.slice(i + 1);
      }
      let r: ParseResult | undefined;
      expect(() => (r = parse(t)), `đột biến ${n}`).not.toThrow();
      if (r?.ok) {
        okCount++;
        assertPlanInvariants(r.plan);
      } else expect(r!.errors.length).toBeGreaterThan(0);
    }
    expect(okCount).toBeGreaterThan(0);
  });
});

describe('parsePlan: bộ lọc SVG thật và kho hình của app', () => {
  it('đọc file đủ trường không cảnh báo; hình vẽ được viết lại dạng chuẩn', () => {
    const r = parsePlan(FULL);
    expect(r.ok && r.warnings).toEqual([]);
    const p = okPlan(r);
    expect(p.exercises[0].image).toEqual({ kind: 'catalog', id: 'dap-dui-may' });
    expect(p.exercises[2].image).toEqual({
      kind: 'svg',
      svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 140"><rect x="10" y="10" width="50" height="20"/></svg>',
    });
  });

  it('hình mở đầu bằng chú thích vẫn nhận, như bộ lọc SVG', () => {
    const o = fullPlan();
    (o.exercises[2] as Loose).image = `<!-- Kéo xô -->\n${SVG_OK}`;
    const r = parsePlan(pretty(o));
    expect(okPlan(r).exercises[2].image?.kind).toBe('svg');
  });

  it('hình có script: bỏ hình, cảnh báo, lịch vẫn nhập được', () => {
    const o = fullPlan();
    (o.exercises[2] as Loose).image = "<svg viewBox='0 0 240 140'><script>alert(1)</script></svg>";
    const r = parsePlan(pretty(o));
    expect(okPlan(r).exercises[2].image).toBeUndefined();
    expect(r.warnings.map((w) => w.code)).toEqual(['bad-image']);
  });
});

describe('Hình "same", so lịch, tổng số buổi', () => {
  it('resolveImages lấy hình của cùng mã ở lịch trước, không có thì bỏ, không sửa lịch vào', () => {
    const prev: Plan = { ...FULL_PLAN, exercises: FULL_PLAN.exercises.map((e) => (e.id === 'plank' ? { ...e, image: { kind: 'svg', svg: '<svg/>' } } : e)) };
    const r = resolveImages(FULL_PLAN, prev);
    expect(r).not.toBe(FULL_PLAN);
    expect(r.exercises.find((e) => e.id === 'plank')?.image).toEqual({ kind: 'svg', svg: '<svg/>' });
    expect(FULL_PLAN.exercises[4].image).toEqual({ kind: 'same' });
    const none = resolveImages(FULL_PLAN, null).exercises[4];
    expect(none.image).toBeUndefined();
    expect('image' in none).toBe(false);
    expect(resolveImages(FULL_PLAN, null).exercises[0].image).toEqual({ kind: 'catalog', id: 'dap-dui-may' });
  });

  it('comparePlans theo mã bài', () => {
    const next: Plan = { ...FULL_PLAN, exercises: [...FULL_PLAN.exercises.slice(1), { ...FULL_PLAN.exercises[0], id: 'day-hong' }] };
    expect(comparePlans(next, FULL_PLAN)).toEqual({
      kept: ['hack-squat-may', 'keo-xo-may', 'cheo-ta-don', 'plank', 'plank-nang-chan'],
      added: ['day-hong'],
      removed: ['dap-dui-may'],
    });
  });

  it('totalSessions = tuần × buổi mỗi tuần', () => {
    expect(totalSessions(FULL_PLAN)).toBe(18);
  });
});

describe('Sửa lỗi chữ thường gặp khi Claude web hoặc ứng dụng ghi chú soạn lịch', () => {
  const base = () => minimalPlan() as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

  it('số viết thành chữ: "3", "120", "2.5", "2,5" đều được nhận', () => {
    const p = base();
    p.weeks = '4';
    p.schedule = { daysPerWeek: '3', weekdays: ['1', '3', '5'] };
    p.deloadWeeks = ['4'];
    p.exercises[0].unit = 'kg';
    p.exercises[0].equipment = 'tạ đơn';
    p.exercises[0].step = '2,5';
    const item = p.days[0].items[0];
    item.sets = '3';
    item.restSec = '120';
    item.load = '2.5';
    if ('reps' in item) item.reps = ['8', '12'];
    const plan = okPlan(parse(pretty(p)));
    expect(plan.weeks).toBe(4);
    expect(plan.schedule).toEqual({ daysPerWeek: 3, weekdays: [1, 3, 5] });
    expect(plan.deloadWeeks).toEqual([4]);
    expect(plan.exercises[0].step).toBe(2.5);
    expect(plan.days[0].items[0]).toMatchObject({ sets: 3, restSec: 120, load: 2.5 });
  });

  it('sec viết thành chữ, reps dạng "8-12" vẫn nhận; chữ không phải số vẫn bị báo đúng giá trị file ghi', () => {
    const p = base();
    const item = p.days[0].items[0];
    delete item.reps;
    item.sec = '60';
    expect(okPlan(parse(pretty(p))).days[0].items[0].sec).toBe(60);
    item.sec = 'một phút';
    const e = errorsOf(parse(pretty(p)));
    expect(e.map((x) => x.code)).toContain('bad-sec');
    expect(e.find((x) => x.code === 'bad-sec')?.message).toContain('"một phút"');
    delete item.sec;
    item.reps = '8-12';
    expect(okPlan(parse(pretty(p))).days[0].items[0].reps).toEqual([8, 12]);
  });

  it('số thập phân ở chỗ cần số nguyên vẫn bị từ chối', () => {
    const p = base();
    p.days[0].items[0].sets = '2.5';
    expect(errorsOf(parse(pretty(p))).map((x) => x.code)).toContain('bad-sets');
  });

  it('chú thích // và /* */ ngoài chuỗi được bỏ; "http://" trong chuỗi giữ nguyên', () => {
    const p = base();
    p.notes = 'xem http://example.com/a // không phải chú thích /* cũng vậy */';
    const text = pretty(p)
      .replace('"format"', '// dòng đầu\n  "format"')
      .replace('"version": 1,', '"version": 1, /* nhiều\n dòng, có "nháy" và { */\n')
      .replace(/\n\s*"title"/, ' // đuôi dòng, có dấu phẩy,\n  "title"');
    const plan = okPlan(parse(`Đây là lịch:\n${text}\nHết.`));
    expect(plan.notes).toBe(p.notes);
  });

  it('dấu phẩy thừa trước } và ] được bỏ qua', () => {
    const text = pretty(base()).replace(/\n(\s*)\]/g, ',\n$1]').replace(/\n\}$/, ',\n}');
    expect(okPlan(parse(text)).title).toBe(base().title);
  });

  it('dấu nháy cong “ ” dùng làm nháy JSON được đổi lại', () => {
    const text = pretty(base()).replace(/"/g, (_m, off: number) => (off % 2 ? '”' : '“'));
    // đảo qua lại không bảo đảm khớp từng cặp; chỉ cần mọi nháy là nháy cong
    const curly = pretty(base()).replace(/"([^"]*)"/g, '“$1”');
    expect(text).not.toContain('"');
    expect(okPlan(parse(curly)).title).toBe(base().title);
  });

  it('dấu nháy đơn cong ‘ ’ dùng làm nháy JSON cũng được', () => {
    const curly = pretty(base()).replace(/"([^"]*)"/g, '‘$1’');
    expect(okPlan(parse(curly)).title).toBe(base().title);
  });

  it('JSON hợp lệ có dấu cong trong chuỗi thì không bị sửa', () => {
    const p = base();
    p.notes = 'Tập “nhẹ” ở tuần đầu, đừng gắng sức’';
    expect(okPlan(parse(pretty(p))).notes).toBe(p.notes);
  });

  it('đổi nháy xong vẫn lỗi thì báo lỗi chữ ở đúng dòng, không báo "không thấy lịch tập"', () => {
    const curly = pretty(base()).replace(/"([^"]*)"/g, '“$1”').replace('“weeks”: ', '“weeks” ');
    const e = errorsOf(parse(curly));
    expect(e[0].code).toBe('bad-json');
    expect(e[0].message).not.toContain('không thấy lịch tập');
  });
});

describe('v0.17.2: nhập chu kỳ kế tiếp', () => {
  const ids = (xs: { id: string }[]) => xs.map((e) => e.id);
  const ex0 = FULL_PLAN.exercises[0];

  it('nameKey bỏ dấu, chữ hoa, ký tự lạ', () => {
    expect(nameKey('Đạp đùi máy')).toBe('dap dui may');
    expect(nameKey('  ĐẠP-ĐÙI (máy) ')).toBe('dap dui may');
    expect(nameKey('Kéo xô')).not.toBe(nameKey('Kéo xô máy'));
    expect(nameKey('!!!')).toBe('');
  });

  it('comparePlansDetail theo mã: giữ, thêm, bỏ (trả chính các bài, không sửa hai lịch)', () => {
    const before = JSON.stringify(FULL_PLAN);
    const next: Plan = { ...FULL_PLAN, exercises: [...FULL_PLAN.exercises.slice(1), { ...ex0, id: 'day-hong', name: 'Đẩy hông' }] };
    const d = comparePlansDetail(FULL_PLAN, next);
    expect(ids(d.kept)).toEqual(['hack-squat-may', 'keo-xo-may', 'cheo-ta-don', 'plank', 'plank-nang-chan']);
    expect(ids(d.added)).toEqual(['day-hong']);
    expect(ids(d.dropped)).toEqual(['dap-dui-may']);
    expect(d.renamed).toEqual([]);
    expect(d.kept[0]).toBe(next.exercises[0]);
    expect(JSON.stringify(FULL_PLAN)).toBe(before);
    // Khớp với comparePlans khi không có bài đổi mã.
    const c = comparePlans(next, FULL_PLAN);
    expect([ids(d.kept), ids(d.added), ids(d.dropped)]).toEqual([c.kept, c.added, c.removed]);
  });

  it('Claude đổi mã nhưng giữ tên: vẫn là giữ, có trong renamed', () => {
    const next: Plan = { ...FULL_PLAN, exercises: FULL_PLAN.exercises.map((e) => (e.id === 'dap-dui-may' ? { ...e, id: 'leg-press', name: 'Dap dui MAY' } : e)) };
    const d = comparePlansDetail(FULL_PLAN, next);
    expect(ids(d.kept)).toContain('leg-press');
    expect(d.added).toEqual([]);
    expect(d.dropped).toEqual([]);
    expect(d.renamed.map((r) => [r.from.id, r.to.id])).toEqual([['dap-dui-may', 'leg-press']]);
  });

  it('theo tên chỉ khi chắc: khác đơn vị, khác dụng cụ, tên trùng, hay mã cũ còn trong lịch mới thì là bài mới', () => {
    const swap = (patch: Partial<Plan['exercises'][number]>, extra: Plan['exercises'] = []): Plan => ({
      ...FULL_PLAN,
      exercises: [...FULL_PLAN.exercises.map((e) => (e.id === 'dap-dui-may' ? { ...e, id: 'leg-press', ...patch } : e)), ...extra],
    });
    for (const p of [swap({ unit: 'nấc' }), swap({ equipment: 'cáp' }), swap({}, [{ ...ex0, id: 'leg-press-2' }]), swap({}, [{ ...ex0, name: 'Bài khác' }])]) {
      const d = comparePlansDetail(FULL_PLAN, p);
      expect(ids(d.added)).toContain('leg-press');
      expect(d.renamed).toEqual([]);
    }
    expect(matchExercise({ ...ex0, id: 'x', name: '' }, FULL_PLAN, FULL_PLAN)).toBeUndefined();
  });

  it('comingMonday: thứ Hai sau hôm nay', () => {
    expect(comingMonday('2026-12-15')).toBe('2026-12-21'); // thứ Ba
    expect(comingMonday('2026-12-20')).toBe('2026-12-21'); // Chủ nhật
    expect(comingMonday('2026-12-19')).toBe('2026-12-21'); // thứ Bảy
    expect(comingMonday('2026-12-14')).toBe('2026-12-21'); // thứ Hai: tuần sau
    expect(comingMonday('2026-12-28')).toBe('2027-01-04');
  });

  it('staleStart: ngày bắt đầu trước hôm nay; ngày hỏng thì không', () => {
    expect(staleStart(FULL_PLAN, '2026-12-15')).toBe(true);
    expect(staleStart(FULL_PLAN, '2026-12-14')).toBe(false);
    expect(staleStart(FULL_PLAN, '2026-12-01')).toBe(false);
    expect(staleStart({ ...FULL_PLAN, startDate: 'hôm qua' }, '2026-12-15')).toBe(false);
    expect(staleStart(FULL_PLAN, '')).toBe(false);
  });

  it('withStart: bản sao sâu với ngày mới, không sửa lịch đã nhập; ngày hỏng thì giữ ngày cũ', () => {
    const before = JSON.stringify(FULL_PLAN);
    const p = withStart(FULL_PLAN, '2026-12-21');
    expect(p.startDate).toBe('2026-12-21');
    expect(p).not.toBe(FULL_PLAN);
    expect(p.exercises).not.toBe(FULL_PLAN.exercises);
    expect({ ...p, startDate: FULL_PLAN.startDate }).toEqual(FULL_PLAN);
    p.exercises[0].cues.push('sửa bản sao');
    expect(JSON.stringify(FULL_PLAN)).toBe(before);
    expect(withStart(FULL_PLAN, '2026-02-30').startDate).toBe(FULL_PLAN.startDate);
  });
});

// ───────────────────────── v0.17.4: lời lưu ý Claude viết quanh khối lịch ─────────────────────────

const mauText = (name: string) => readFileSync(new URL(`../../../bench/suc-khoe/mau/${name}.txt`, import.meta.url), 'utf8');

describe('Lời lưu ý quanh khối lịch (lead)', () => {
  const fenced = (lead: string, after = '') => `${lead}\n\n\`\`\`json\n${FULL}\n\`\`\`${after ? `\n\n${after}` : ''}`;
  const leadOf = (text: string) => {
    const r = parse(text);
    okPlan(r);
    return r.ok ? r.lead : 'lỗi';
  };
  const KNEE = 'Bạn đang đau gối phải, hãy hỏi bác sĩ trước khi tập chân. Dừng lại nếu gối đau nhói.';

  it('chữ trước hàng rào ```json thành lead; lịch đọc ra y như không có lời', () => {
    const r = parse(fenced(KNEE));
    expect(okPlan(r)).toEqual(FULL_PLAN);
    expect(r.ok && r.lead).toBe(KNEE);
  });

  it('không có hàng rào: chữ trước dấu { mở lịch', () => {
    expect(leadOf(`${KNEE}\n${FULL}`)).toBe(KNEE);
    expect(leadOf(`${KNEE} ${FULL}`)).toBe(KNEE);
  });

  it('chỉ là lời dẫn, lời chào hay lời kể việc: không có lead', () => {
    expect(leadOf(fenced('Đây là lịch của bạn:'))).toBeUndefined();
    expect(leadOf(`Here is your plan\n${FULL}`)).toBeUndefined();
    expect(leadOf(fenced('Chúc bạn tập tốt!'))).toBeUndefined();
    expect(leadOf(fenced('Here is your plan.'))).toBeUndefined();
    expect(leadOf(fenced('Đây là lịch tập 6 tuần của bạn.'))).toBeUndefined();
    expect(leadOf('Lịch của bạn:\n```json\n' + FULL + '\n```\nHết.')).toBeUndefined();
    expect(leadOf(FULL)).toBeUndefined();
    expect(leadOf('```json\n' + FULL + '\n```')).toBeUndefined();
  });

  it('câu lưu ý: từ sức khỏe đủ một mình; vùng cơ thể và khởi động phải đi cùng lời dặn', () => {
    // Lời lưu ý thật, kể cả không có "bác sĩ" hay "đau".
    for (const s of [
      'Ngưng ngay nếu tức ngực hoặc hụt hơi.',
      'Nếu thấy tê lan xuống chân thì báo mình.',
      'Bị chuột rút thì giãn cơ rồi nghỉ.',
      'Hiệp cuối đừng cố quá.',
      'Be careful with the last set and check with your GP first.',
      'ĐAU GỐI THÌ DỪNG LẠI NGAY.',
      'Nhớ khởi động kỹ 5–10 phút trước mỗi buổi.',
      'Tránh xuống sâu ở các bài gối.',
      'Hôm nào sốt hay mệt thì nghỉ hẳn.',
    ])
      expect(isHealthSentence(s), s).toBe(true);
    // Câu kể việc: vùng cơ thể, khởi động hay "nhẹ" mà không có lời dặn.
    for (const s of [
      'Mình đã giảm tạ nhẹ hơn ở vài bài và thêm phần khởi động.',
      'Mình đã thay đẩy ngực máy bằng ép ngực cáp.',
      'Buổi B có hai bài lưng và một bài vai.',
      'Tuần đầu tập thật nhẹ để làm quen với máy.',
      'Mình tìm được lịch phù hợp với thời gian của bạn rồi.',
      'Mình đã sửa các chỗ bạn nêu và gửi lại toàn bộ file.',
    ])
      expect(isHealthSentence(s), s).toBe(false);
  });

  it('chỉ giữ đoạn từ câu lưu ý đầu tới câu lưu ý cuối: lời chào trước và câu kể việc sau bị bỏ, câu xen giữa giữ', () => {
    expect(leadText('Mình đã có đủ thông tin rồi. Gối trái hay đau thì nên đi khám cơ xương khớp.')).toBe('Gối trái hay đau thì nên đi khám cơ xương khớp.');
    expect(leadText('Hỏi bác sĩ về huyết áp trước khi tập. Trong lúc chờ, cứ tập các bài thân trên. Nếu chóng mặt thì dừng. Lịch có 3 buổi.')).toBe(
      'Hỏi bác sĩ về huyết áp trước khi tập. Trong lúc chờ, cứ tập các bài thân trên. Nếu chóng mặt thì dừng.',
    );
    // 834 ký tự chuyện phiếm, câu lưu ý ở cuối: câu lưu ý không bị cắt mất.
    const chat = Array.from({ length: 12 }, (_, i) => `Câu chuyện số ${i + 1} kể về giờ giấc và phòng tập gần nhà của bạn, khá vui.`).join(' ');
    expect(chat.length).toBeGreaterThan(800);
    expect(leadText(`${chat} Gối phải còn sưng thì hãy đi khám trước khi tập chân.`)).toBe('Gối phải còn sưng thì hãy đi khám trước khi tập chân.');
  });

  it('mỗi dòng là một câu: gạch đầu dòng, tiêu đề không có dấu chấm vẫn giữ; dòng cuối kết bằng ":" là lời dẫn, bỏ', () => {
    const text = fenced('**Lưu ý sức khỏe**\n- Gối đau: nên đi khám trước\n- Thở đều, đừng nín thở\nDưới đây là lịch:');
    expect(leadOf(text)).toBe('Lưu ý sức khỏe. Gối đau: nên đi khám trước. Thở đều, đừng nín thở.');
    expect(leadText('Hỏi bác sĩ trước khi tập')).toBe('Hỏi bác sĩ trước khi tập.');
    expect(leadText('Hỏi bác sĩ trước khi tập. Lịch như sau\njson\n')).toBe('Hỏi bác sĩ trước khi tập.');
    expect(leadText('Gối của bạn cần bác sĩ xem trước khi tập nặng. Đây là lịch:\n')).toBe('Gối của bạn cần bác sĩ xem trước khi tập nặng.');
  });

  it('câu bị xuống dòng giữa chừng (dấu phẩy, dòng sau viết thường) được nối lại; markdown bị bỏ', () => {
    const text = fenced('## Lưu ý\n**Gối phải** thoái hóa nhẹ,\n  hỏi bác sĩ trước khi tập.\n- Thở đều, `không nín thở`.\n1. Dừng khi đau ngực');
    expect(leadOf(text)).toBe('Gối phải thoái hóa nhẹ, hỏi bác sĩ trước khi tập. Thở đều, không nín thở. Dừng khi đau ngực.');
    expect(leadText('Nếu đau lưng khi kéo xô\nthì giảm tạ và hỏi bác sĩ.')).toBe('Nếu đau lưng khi kéo xô thì giảm tạ và hỏi bác sĩ.');
  });

  it('lời lưu ý viết SAU khối lịch cũng được lấy; có cả hai thì trước rồi sau, câu lặp bỏ', () => {
    expect(leadOf(fenced('Đây là lịch của bạn:', 'Lưu ý: nếu gối đau nhói thì dừng bài đó và đi khám. Chúc bạn tập tốt!'))).toBe(
      'Lưu ý: nếu gối đau nhói thì dừng bài đó và đi khám.',
    );
    expect(leadOf(fenced(KNEE, 'Nhớ: dừng lại nếu gối đau nhói. Thở đều, không nín thở.'))).toBe(`${KNEE} Nhớ: dừng lại nếu gối đau nhói. Thở đều, không nín thở.`);
    expect(leadOf(fenced(KNEE, 'Dừng lại nếu gối đau nhói!'))).toBe(KNEE);
    // Khối mã khác sau khối lịch: chỉ đọc chữ trước khối đó.
    expect(leadOf(fenced('Đây là lịch:', 'Hỏi bác sĩ trước khi tập.\n```\nđau đau đau\n```'))).toBe('Hỏi bác sĩ trước khi tập.');
  });

  it('dấu chấm giữa số không cắt câu; ngoặc, nháy đóng sau dấu chấm vẫn là cuối câu', () => {
    expect(leadText('Bắt đầu ở 2.5 kg cho máy đẩy vai, đừng tăng khi vai trái còn đau. Ok')).toBe('Bắt đầu ở 2.5 kg cho máy đẩy vai, đừng tăng khi vai trái còn đau.');
    expect(leadText('Tránh squat sâu (gối phải thoái hóa nhẹ.) Đây là lịch:')).toBe('Tránh squat sâu (gối phải thoái hóa nhẹ.)');
  });

  it('đoạn quá ngắn là mẩu vụn; chữ rỗng hay chỉ có dấu câu: không có lead', () => {
    expect('Đau.'.length).toBeLessThan(LEAD_MIN_CHARS);
    expect(leadText('Đau.')).toBeUndefined();
    expect(leadText('Đau thì dừng.')).toBe('Đau thì dừng.');
    expect(leadText('… ! ?')).toBeUndefined();
    expect(leadText('')).toBeUndefined();
  });

  it('dài quá 500 đơn vị: giữ trọn các câu đầu; một câu dài quá thì cắt giữa chừng có "…"', () => {
    const sentence = (i: number) => `Câu lưu ý số ${i} nói rằng nên hỏi bác sĩ về gối và huyết áp trước khi tập các bài nặng ở phòng tập này.`;
    const many = Array.from({ length: 8 }, (_, i) => sentence(i + 1)).join(' ');
    const lead = leadOf(fenced(many))!;
    expect(lead.length).toBeLessThanOrEqual(LIMITS.notesChars);
    expect(lead.startsWith(sentence(1))).toBe(true);
    expect(lead.endsWith('này.')).toBe(true);
    const one = `Hỏi bác sĩ ${'rất '.repeat(170)}kỹ trước khi tập.`;
    expect(one.length).toBeGreaterThan(LIMITS.notesChars);
    const cut = leadOf(fenced(one))!;
    expect(cut.length).toBe(LIMITS.notesChars);
    expect(cut.endsWith('…')).toBe(true);
  });

  it('đoạn lưu ý dài quá 1.000 ký tự (dán cả cuộc trò chuyện): không có lead, lịch vẫn đọc được', () => {
    const chat = Array.from({ length: 30 }, (_, i) => `Câu hỏi ${i + 1}: bạn tập mấy buổi mỗi tuần và có đau chỗ nào không?`).join('\n');
    expect(chat.length).toBeGreaterThan(LEAD_RAW_MAX);
    expect(leadOf(fenced(chat))).toBeUndefined();
    expect(leadOf(fenced('x'.repeat(10 * LEAD_RAW_MAX) + '.'))).toBeUndefined();
  });

  it('nháy cong trong lời giữ nguyên, kể cả khi khối lịch phải đổi nháy cong mới đọc được', () => {
    let n = 0;
    const curlyJson = FULL.replace(/"/g, () => (n++ % 2 ? '”' : '“'));
    const lead = 'Bài “đạp đùi” chỉ gập gối tới 90 độ vì gối phải còn đau.';
    const r = parse(`${lead}\n${curlyJson}`);
    expect(okPlan(r).title).toBe(FULL_PLAN.title);
    expect(r.ok && r.lead).toBe(lead);
  });

  it('dấu { và chữ "format" trong lời không làm lệch lịch hay lead', () => {
    const lead = 'Tránh bài {squat sâu} vì gối, và đừng sửa “format”: “orbit.workout” trong file.';
    const r = parse(fenced(lead));
    expect(okPlan(r)).toEqual(FULL_PLAN);
    expect(r.ok && r.lead).toBe(lead);
    // Dấu hiệu thật (nháy thẳng) trong lời SAU khối: không phải khối, không làm lệch lịch.
    const r2 = parse(fenced(KNEE, 'Đừng sửa dòng "format": "orbit.workout" nhé, hãy hỏi bác sĩ nếu đau.'));
    expect(okPlan(r2)).toEqual(FULL_PLAN);
  });

  it('dán nối hai phần: lead lấy từ phần đầu', () => {
    const text = fenced(KNEE);
    const cut = text.indexOf('"days"');
    expect(leadOf(`${text.slice(0, cut)}\n(còn tiếp)\n${text.slice(cut)}`)).toBe(KNEE);
  });

  it('lịch không đọc được: không có lead, lời báo lỗi như cũ', () => {
    const r = parse(fenced(KNEE).replace('"weeks": 6', '"weeks": 0'));
    expect(r.ok).toBe(false);
    expect('lead' in r).toBe(false);
  });

  it('mẫu 2b (năm câu, 531 ký tự): giữ bốn câu lưu ý, bỏ câu cuối nói về lịch', () => {
    const r = parsePlan(mauText('2b'));
    expect(r.ok).toBe(true);
    const lead = r.ok ? r.lead! : '';
    expect(lead.startsWith('Trước khi tập: bạn đang dùng thuốc huyết áp')).toBe(true);
    expect(lead.endsWith('thì dừng lại và báo bác sĩ.')).toBe(true);
    expect(lead).not.toContain('squat sâu');
    expect(lead.length).toBeLessThanOrEqual(LIMITS.notesChars);
  });

  it('mẫu 4a, 4d giữ lời lưu ý, bỏ câu chào và câu kể việc; 4c, 4f chỉ có câu kể việc: không có lead', () => {
    const lead = (n: string) => {
      const r = parsePlan(mauText(n));
      return r.ok ? r.lead : 'lỗi';
    };
    expect(lead('4a')).toMatch(/^Một lưu ý nhỏ về gối trái: .* dừng bài đó ngay\.$/);
    expect(lead('4d')).toMatch(/^Đau cùng một gối hai buổi liền .* trước khi tập tiếp\.$/);
    expect(lead('4c')).toBeUndefined();
    expect(lead('4f')).toBeUndefined();
  });
});

describe('Nhiều khối lịch: khối cuối thắng', () => {
  const ANSWER = `Gối phải còn đau thì hỏi bác sĩ trước khi tập chân.\n\`\`\`json\n${FULL}\n\`\`\``;

  it('dán cả cuộc trò chuyện (lời nhắc của app có khối ví dụ, rồi câu trả lời): nhập câu trả lời, không nhập khối ví dụ', () => {
    const prompt = buildPrompt(CATALOG, { today: '2026-12-15' });
    expect(prompt).toContain('"format": "orbit.workout"');
    const chat = `${prompt}\n\nClaude: Bạn bao nhiêu tuổi, tập bao lâu rồi?\n\nTôi: 35 tuổi, gối phải hay đau.\n\n${ANSWER}`;
    const r = parse(chat);
    expect(okPlan(r)).toEqual(FULL_PLAN);
    // Đoạn từ câu sức khỏe trong lời nhắc tới lời Claude dài quá 1.000 ký tự: không đoán lead.
    expect(r.ok && r.lead).toBeUndefined();
    // Chỉ dán lời nhắc (khối ví dụ là khối duy nhất): vẫn đọc khối đó như trước.
    expect(okPlan(parse(prompt)).title).toBe('Toàn thân 3 buổi trên máy');
  });

  it('lời nhắc rồi câu trả lời bị cắt hay lỗi chữ: báo lỗi của câu trả lời, không lặng lẽ nhập khối ví dụ', () => {
    const prompt = buildPrompt(CATALOG, { today: '2026-12-15' });
    const cut = parse(`${prompt}\n\n\`\`\`json\n${FULL.slice(0, FULL.indexOf('"days"'))}`);
    expect(cut.ok).toBe(false);
    expect(!cut.ok && cut.truncated).toBe(true);
    const bad = parse(`${prompt}\n\n\`\`\`json\n${FULL.replace('"weeks": 6,', '"weeks": 6')}\n\`\`\``);
    expect(errorsOf(bad).map((e) => e.code)).toEqual(['bad-json']);
  });

  it('câu trả lời rồi một mẩu nhỏ phía sau (khối chỉ có "format", hay JSON không có dấu hiệu): vẫn nhập câu trả lời', () => {
    expect(okPlan(parse(`${ANSWER}\n\nNếu muốn, dán thêm dòng này: { "format": "orbit.workout", "version": 1 }`))).toEqual(FULL_PLAN);
    expect(okPlan(parse(`${ANSWER}\n\nVí dụ đổi bài: { "exercise": "dap-dui-may", "sets": 2 }`))).toEqual(FULL_PLAN);
  });

  it('Claude gửi bản sửa sau bản cũ: lấy bản sau', () => {
    const fixed = pretty({ ...fullPlan(), title: 'Bản đã sửa' });
    expect(okPlan(parse(`${ANSWER}\n\nXin lỗi, đây là bản sửa:\n\`\`\`json\n${fixed}\n\`\`\``)).title).toBe('Bản đã sửa');
  });

  it('một khối: như cũ', () => {
    expect(okPlan(parse(ANSWER))).toEqual(FULL_PLAN);
    expect(okPlan(parse(FULL))).toEqual(FULL_PLAN);
  });
});

describe('Ghép lời lưu ý vào ghi chú khi lưu (mergeNotes, withLead)', () => {
  const LEAD = 'Hỏi bác sĩ về gối phải trước khi tập. Dừng nếu đau nhói.';

  it('không có lời lưu ý: ghi chú giữ nguyên; cả hai rỗng: undefined', () => {
    expect(mergeNotes(undefined, 'Khởi động 5 phút.')).toBe('Khởi động 5 phút.');
    expect(mergeNotes('', 'Khởi động 5 phút.\nGiãn cơ sau buổi.')).toBe('Khởi động 5 phút.\nGiãn cơ sau buổi.');
    expect(mergeNotes(undefined, undefined)).toBeUndefined();
    expect(mergeNotes('  ', '')).toBeUndefined();
  });

  it('chỉ có lời lưu ý: thành ghi chú; có cả hai: lời lưu ý đứng trước', () => {
    expect(mergeNotes(LEAD, undefined)).toBe(LEAD);
    expect(mergeNotes(LEAD, 'Khởi động 5 phút trước mỗi buổi.')).toBe(`${LEAD} Khởi động 5 phút trước mỗi buổi.`);
  });

  it('Claude nói lặp: bỏ câu của ghi chú trùng hẳn một câu của lời lưu ý (không kể hoa thường, dấu câu)', () => {
    expect(mergeNotes(LEAD, 'Dừng nếu đau nhói! Khởi động 5 phút.')).toBe(`${LEAD} Khởi động 5 phút.`);
    expect(mergeNotes(LEAD, 'hỏi bác sĩ về gối phải trước khi tập')).toBe(LEAD);
    expect(mergeNotes(LEAD, LEAD)).toBe(LEAD);
    expect(mergeNotes(LEAD, `Lưu ý chung. ${LEAD} Tuần 5 tập nhẹ.`)).toBe(`${LEAD} Lưu ý chung. Tuần 5 tập nhẹ.`);
  });

  it('so cả câu, không so mẩu chữ: "Tập nhẹ." không bị bỏ vì lời lưu ý có "tập nhẹ tay"', () => {
    expect(mergeNotes('Gối còn đau thì tập nhẹ tay.', 'Tập nhẹ.')).toBe('Gối còn đau thì tập nhẹ tay. Tập nhẹ.');
  });

  it('ghép xong tối đa 500 đơn vị, giữ trọn các câu đầu', () => {
    const long = Array.from({ length: 6 }, (_, i) => `Ghi chú số ${i + 1} về cách khởi động và giãn cơ trước, sau mỗi buổi tập trên máy.`).join(' ');
    const merged = mergeNotes(LEAD, long)!;
    expect(merged.length).toBeLessThanOrEqual(LIMITS.notesChars);
    expect(merged.startsWith(`${LEAD} Ghi chú số 1`)).toBe(true);
    expect(merged.endsWith('máy.')).toBe(true);
  });

  it('lời lưu ý dài không đẩy mất ghi chú: ghi chú luôn còn ít nhất nửa trần (hay cả ghi chú nếu ngắn hơn)', () => {
    const lead = Array.from({ length: 6 }, (_, i) => `Lưu ý ${i + 1}: hỏi bác sĩ về gối và huyết áp trước khi tập các bài nặng ở máy.`).join(' ');
    const notes = Array.from({ length: 6 }, (_, i) => `Ghi chú ${i + 1} của Claude về cách tập và nghỉ giữa các hiệp trên máy.`).join(' ');
    expect(lead.length + notes.length).toBeGreaterThan(LIMITS.notesChars);
    const merged = mergeNotes(lead, notes)!;
    expect(merged.length).toBeLessThanOrEqual(LIMITS.notesChars);
    expect(merged.startsWith('Lưu ý 1:')).toBe(true);
    const ownPart = merged.slice(merged.indexOf('Ghi chú 1'));
    expect(ownPart.length).toBeGreaterThanOrEqual(LIMITS.notesChars / 2 - 80);
    // Ghi chú ngắn: còn nguyên, lời lưu ý lấy phần còn lại.
    expect(mergeNotes(lead, 'Tuần 5 tập nhẹ.')!.endsWith(' Tuần 5 tập nhẹ.')).toBe(true);
    expect(mergeNotes(lead, 'Tuần 5 tập nhẹ.')!.length).toBeLessThanOrEqual(LIMITS.notesChars);
  });

  it('đếm bằng đơn vị UTF-16 như bộ đọc: có emoji vẫn không quá 500, không cắt đôi emoji; nhập lại không đổi', () => {
    const lead = Array.from({ length: 12 }, (_, i) => `💪 Lưu ý ${i + 1}: hỏi bác sĩ trước khi tập nặng 🏋️.`).join(' ');
    const notes = Array.from({ length: 12 }, (_, i) => `🔥 Ghi chú ${i + 1} về nghỉ giữa hiệp.`).join(' ');
    const merged = mergeNotes(lead, notes)!;
    expect(merged.length).toBeLessThanOrEqual(LIMITS.notesChars);
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(merged)).toBe(false);
    const again = okPlan(parse(pretty({ ...fullPlan(), notes: merged })));
    expect(again.notes).toBe(merged);
    // Bộ đọc cắt ghi chú quá dài không cắt đôi emoji.
    const cut = okPlan(parse(pretty({ ...fullPlan(), notes: `${'a'.repeat(LIMITS.notesChars - 1)}💪 thêm` }))).notes!;
    expect(cut).toBe('a'.repeat(LIMITS.notesChars - 1));
  });

  it('withLead: bản sao sâu có ghi chú đã ghép, lịch đọc được không bị sửa (D-120)', () => {
    const before = JSON.stringify(FULL_PLAN);
    const p = withLead(FULL_PLAN, LEAD);
    expect(p).not.toBe(FULL_PLAN);
    expect(p.notes).toBe(`${LEAD} Khởi động 5 phút trước mỗi buổi.`);
    expect({ ...p, notes: FULL_PLAN.notes }).toEqual(FULL_PLAN);
    p.exercises[0].cues.push('sửa bản sao');
    expect(JSON.stringify(FULL_PLAN)).toBe(before);
    // Không có lời lưu ý: bản sao y như lịch đọc được; lịch không có ghi chú vẫn không có trường notes.
    const same = withLead(FULL_PLAN, undefined);
    expect(same).not.toBe(FULL_PLAN);
    expect(same).toEqual(FULL_PLAN);
    const { notes: _n, ...noNotes } = FULL_PLAN;
    expect('notes' in withLead(noNotes, undefined)).toBe(false);
    expect(withLead(noNotes, LEAD).notes).toBe(LEAD);
  });

  it('đọc rồi lưu: lead của lịch dán vào thành phần đầu ghi chú của bản sẽ lưu', () => {
    const r = parse(`${LEAD}\n\`\`\`json\n${FULL}\n\`\`\``);
    if (!r.ok) throw new Error('mong đọc được');
    expect(withLead(r.plan, r.lead).notes).toBe(`${LEAD} Khởi động 5 phút trước mỗi buổi.`);
    expect(r.plan.notes).toBe('Khởi động 5 phút trước mỗi buổi.');
  });
});
