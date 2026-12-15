/**
 * Bộ đo nhập lịch tập (D-120): sáu câu trả lời do model đóng vai Claude web viết từ lời nhắc mẫu ngày 09/12/2026,
 * ba hồ sơ người tập × hai lượt; lượt 3b tách làm hai tin nhắn theo thủ tục "còn tiếp".
 * Cổng: ít nhất 5 trên 6 nhập được ngay. Sửa bộ đọc mà làm tụt số này là hồi quy.
 * Đây là dữ liệu do model viết, không phải Claude web thật: số đo lạc quan.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { nextSession } from '../../src/domain/health/engine';
import { comparePlansDetail, mergeNotes, nameKey, parsePlan } from '../../src/domain/health/plan';
import { fixRequest } from '../../src/domain/health/texts';
import type { Plan } from '../../src/domain/health/types';
import { BIG_DAY_NAME_CHARS, dayHero } from '../../src/domain/health/view';
import { SAMPLE_1A } from '../../src/features/health/devSeed';

const read = (name: string) => readFileSync(new URL(`./mau/${name}.txt`, import.meta.url), 'utf8');
const RUNS: [string, string][] = [
  ['1a', read('1a')],
  ['1b', read('1b')],
  ['2a', read('2a')],
  ['2b', read('2b')],
  ['3a', read('3a')],
  ['3b', `${read('3b-phan-1')}\n${read('3b-phan-2')}`],
];

describe('nhập lịch do Claude soạn', () => {
  const results = RUNS.map(([name, text]) => [name, parsePlan(text)] as const);

  it('ít nhất 5 trên 6 nhập được ngay', () => {
    const ok = results.filter(([, r]) => r.ok).map(([n]) => n);
    expect(ok.length, `nhập được: ${ok.join(', ')}`).toBeGreaterThanOrEqual(5);
  });

  it('lịch nhập được thì bộ luật ra được buổi đầu, bài nào cũng có hình', () => {
    for (const [name, r] of results) {
      if (!r.ok) continue;
      const first = nextSession(r.plan, [], { kind: 'khỏe' }, r.plan.startDate);
      expect(first.finished, name).toBe(false);
      expect(first.targets.length, name).toBe(first.day.items.length);
      expect(r.plan.exercises.filter((e) => !e.image).map((e) => e.id), name).toEqual([]);
    }
  });

  it('phần đầu của lượt hai tin nhắn được báo là bị cắt', () => {
    const r = parsePlan(read('3b-phan-1'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.truncated).toBe(true);
  });
});

// ───────────── Đợt v0.17.4: lời nhờ mới (ngày hôm nay, mức đã biết, tên buổi ≤ 12 ký tự, sửa lịch, nhật ký hết chu kỳ) ─────────────
// Sáu lượt do model đóng vai Claude web, dữ liệu lịch sử là bộ demo (mẫu 1a + 4 buổi đã tập, hôm nay 15/12/2026).
//   4a  buildPrompt, đau gối, 3 buổi          (khối ```json, có câu lưu ý sức khỏe)
//   4b  buildPrompt, trên/dưới 4 buổi, mức đã biết (chỉ JSON thô, như dán từ artifact)
//   4c  reviseRequest 'lịch bận'              (khối ```json, một câu tóm tắt)
//   4d  injuryRequest, đau gối 2 buổi liền    (lưu ý sức khỏe + khối ```json, một mã kho hình đoán sai)
//   4e  exportLog, chu kỳ kế tiếp             (JSON thô)
//   4f-loi  câu trả lời sai (bài thay thế trỏ tới mã chưa khai) → fixRequest → 4f là bản đã sửa
// Đây vẫn là dữ liệu do model viết, không phải Claude web thật.
describe('nhập lịch do Claude soạn: các lời nhờ mới của v0.17.4', () => {
  const old = parsePlan(SAMPLE_1A);
  if (!old.ok) throw new Error('mẫu 1a không đọc được');
  const oldIds = old.plan.exercises.map((e) => e.id);
  const NEW = ['4a', '4b', '4c', '4d', '4e', '4f'] as const;
  const parsed = Object.fromEntries(NEW.map((n) => [n, parsePlan(read(n))]));
  const okPlan = (n: string): Plan => {
    const r = parsed[n];
    if (!r.ok) throw new Error(`${n} không nhập được: ${r.errors.map((e) => e.message).join('; ')}`);
    return r.plan;
  };

  it('cả sáu câu trả lời đều nhập được', () => {
    for (const n of NEW) expect(parsed[n].ok, n).toBe(true);
  });

  it('tên buổi: phần trước dấu hai chấm tối đa 12 ký tự, và chữ lớn của app không vượt 12', () => {
    for (const n of NEW) {
      okPlan(n).days.forEach((d, i) => {
        expect([...d.name.split(':')[0].trim()].length, `${n}/${d.name}`).toBeLessThanOrEqual(BIG_DAY_NAME_CHARS);
        expect([...dayHero(d.name, i).big].length, `${n}/${d.name}`).toBeLessThanOrEqual(BIG_DAY_NAME_CHARS);
      });
    }
  });

  it('lịch lần đầu: startDate là thứ Hai tới (21/12/2026) và có buổi đầu, bài nào cũng có hình hoặc cảnh báo', () => {
    for (const n of ['4a', '4b']) {
      const plan = okPlan(n);
      expect(plan.startDate, n).toBe('2026-12-21');
      const first = nextSession(plan, [], { kind: 'khỏe' }, plan.startDate);
      expect(first.finished, n).toBe(false);
      expect(plan.exercises.filter((e) => !e.image).map((e) => e.id), n).toEqual([]);
    }
  });

  it('4a, 4b: tên buổi dài có ":" thì phần đầu là chữ lớn; mọi bài máy và cáp đều có bài thay thế (không cảnh báo)', () => {
    for (const n of ['4a', '4b']) {
      const r = parsed[n];
      expect(r.ok && r.warnings.map((w) => w.code), n).toEqual([]);
    }
    expect(okPlan('4a').days.map((d) => dayHero(d.name, 0).big)).toEqual(['Buổi A', 'Buổi B', 'Buổi C']);
  });

  it('4b: mức đã biết được dùng làm load (đạp đùi 80 kg, đẩy ngực máy 40 kg, kéo xô nấc 7)', () => {
    const plan = okPlan('4b');
    const load = (id: string) => plan.days.flatMap((d) => d.items).find((i) => i.exercise === id)?.load;
    expect(load('dap-dui-may')).toBe(80);
    expect(load('day-nguc-may')).toBe(40);
    expect(load('keo-xo-may')).toBe(7);
  });

  it('sửa lịch (4c, 4d) và chu kỳ kế tiếp (4e): bài giữ lại giữ nguyên mã, lịch sử nối được', () => {
    for (const n of ['4c', '4d', '4e']) {
      const plan = okPlan(n);
      const diff = comparePlansDetail(old.plan, plan);
      expect(diff.renamed, `${n}: không bài nào bị đổi mã`).toEqual([]);
      expect(diff.kept.length, n).toBeGreaterThanOrEqual(8);
      // Mọi mã bài cũ có trong lịch mới thì đúng là mã cũ: không có mã "gần giống" bị tạo thêm.
      const near = diff.added.filter((e) => oldIds.some((o) => nameKey(o) === nameKey(e.id)));
      expect(near, n).toEqual([]);
    }
  });

  it('4c: lịch bận còn 2 buổi, thứ Ba và thứ Sáu, bắt đầu hôm nay, không thêm bài mới, mức tạ để null', () => {
    const plan = okPlan('4c');
    expect(plan.schedule.daysPerWeek).toBe(2);
    expect(plan.schedule.weekdays).toEqual([2, 5]);
    expect(plan.startDate).toBe('2026-12-15');
    expect(comparePlansDetail(old.plan, plan).added).toEqual([]);
    expect(plan.days.flatMap((d) => d.items).every((i) => i.load === null)).toBe(true);
  });

  it('4d: bài dồn lực lên gối (đạp đùi, đá đùi) đã bị bỏ; mã kho hình đoán sai chỉ bị cảnh báo, không chặn nhập', () => {
    const plan = okPlan('4d');
    const ids = plan.exercises.map((e) => e.id);
    expect(ids).not.toContain('dap-dui-may');
    expect(ids).not.toContain('da-dui-may');
    const r = parsed['4d'];
    expect(r.ok && r.warnings.map((w) => w.code)).toEqual(['unknown-catalog']);
    expect(plan.exercises.filter((e) => !e.image).map((e) => e.id)).toEqual(['cau-mong']);
  });

  it('4e: chu kỳ kế tiếp bỏ bài người tập không thích hoặc làm đau, giữ bài tiến bộ', () => {
    const ids = okPlan('4e').exercises.map((e) => e.id);
    expect(ids).not.toContain('plank');
    expect(ids).not.toContain('day-tay-sau-cap');
    expect(ids).toContain('dap-dui-may');
    expect(ids).toContain('keo-xo-may');
  });

  it('lời lưu ý quanh khối lịch: 4a, 4d giữ câu lưu ý (bỏ câu chào, câu kể việc); 4c, 4f chỉ kể việc nên không có', () => {
    const lead = (n: string) => {
      const r = parsed[n];
      return r.ok ? r.lead : undefined;
    };
    expect(lead('4a')).toMatch(/^Một lưu ý nhỏ về gối trái: .*đi khám cơ xương khớp.* dừng bài đó ngay\.$/);
    expect(lead('4a')).not.toContain('Mình đã có đủ thông tin rồi');
    expect(lead('4d')).toMatch(/^Đau cùng một gối hai buổi liền .*đi khám cơ xương khớp trước khi tập tiếp\.$/);
    expect(lead('4d')).not.toContain('chuyển trọng tâm');
    for (const n of ['4b', '4c', '4e', '4f']) expect(lead(n), n).toBeUndefined();
    // Ghi chú sẽ lưu: lời lưu ý trước, ghi chú của Claude sau, không quá 500 đơn vị.
    for (const n of ['4a', '4d']) {
      const merged = mergeNotes(lead(n), okPlan(n).notes)!;
      expect(merged.startsWith(lead(n)!), n).toBe(true);
      expect(merged.endsWith(okPlan(n).notes!), n).toBe(true);
      expect(merged.length, n).toBeLessThanOrEqual(500);
    }
  });

  it('4f-loi: bài thay thế trỏ tới mã chưa khai bị từ chối; lời nhờ sửa nêu đúng chỗ; bản đã sửa (4f) nhập được sạch', () => {
    const bad = parsePlan(read('4f-loi'));
    expect(bad.ok).toBe(false);
    if (bad.ok) return;
    expect(bad.truncated).toBe(false);
    expect(bad.errors.map((e) => e.code)).toEqual(['unknown-exercise']);
    expect(bad.warnings.map((w) => w.code).sort()).toEqual(['no-alternative', 'unknown-catalog']);
    const fix = fixRequest(bad.errors, bad.warnings);
    expect(fix).toContain('chưa nhập được');
    expect(fix).toContain('ep-nguc-cap');
    expect(fix).toContain('TOÀN BỘ');
    const good = parsed['4f'];
    expect(good.ok && good.warnings).toEqual([]);
  });

  it('4f-loi: sửa riêng chỗ lỗi thì tên buổi dài vẫn nhập được (bộ đọc không chặn tên buổi dài; app tự cắt thành chữ lớn ≤ 12)', () => {
    const r = parsePlan(read('4f-loi').replace(",\"ep-nguc-cap\"", ""));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.days.some((d) => [...d.name.split(':')[0]].length > BIG_DAY_NAME_CHARS)).toBe(true);
    r.plan.days.forEach((d, i) => expect([...dayHero(d.name, i).big].length).toBeLessThanOrEqual(BIG_DAY_NAME_CHARS));
  });
});
