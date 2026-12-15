import { describe, expect, it } from 'vitest';
import { comparePlansDetail, parsePlanText, withStart } from './plan';
import {
  appendPasted,
  compareLine,
  dayThumbs,
  deleteQuestion,
  deloadLine,
  fileProblem,
  importedOn,
  issueMessage,
  itemDetailLine,
  itemLine,
  logFirst,
  problemTitle,
  spanLine,
  staleStartChoice,
  switchQuestion,
  weekdaysLine,
} from './planView';
import { LIMITS, type Plan } from './types';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const sample = (name: string): string => readFileSync(join(__dirname, '../../../bench/suc-khoe/mau', name), 'utf8');
const parsed = parsePlanText(sample('1a.txt'), { catalogIds: new Set(), sanitizeSvg: () => ({ ok: false, reason: 'test' }) });
if (!parsed.ok) throw new Error('mẫu 1a phải nhập được');
const plan: Plan = parsed.plan;

describe('chữ của tab Kế hoạch', () => {
  it('thứ trong tuần', () => {
    expect(weekdaysLine([1, 3, 5])).toBe('T2 · T4 · T6');
    expect(weekdaysLine([7, 2, 2, 9, 0])).toBe('T3 · CN');
    expect(weekdaysLine([])).toBe('');
  });
  it('thời gian và tuần nhẹ của lịch mẫu 1a', () => {
    expect(spanLine(plan)).toBe('6 tuần · 18 buổi · bắt đầu 14/12');
    expect(deloadLine(plan)).toBe('tuần 6');
    expect(deloadLine({ ...plan, deloadWeeks: [] })).toBe('không có');
    expect(deloadLine({ ...plan, deloadWeeks: [6, 3, 3] })).toBe('tuần 3, 6');
  });
  it('mức theo lịch của một bài', () => {
    const day = plan.days[0];
    const item = day.items[0];
    const ex = plan.exercises.find((e) => e.id === item.exercise)!;
    expect(itemLine({ ...item, sets: 3, reps: [10, 12], sec: undefined, load: 60 }, { unit: 'kg' })).toBe('3 × 10–12 · 60 kg');
    expect(itemLine({ ...item, sets: 2, reps: undefined, sec: 40, load: null }, { unit: 'thân' })).toBe('2 × 40 giây · thân người');
    expect(itemLine({ ...item, sets: 3, reps: [12, 12], sec: undefined, load: 7 }, { unit: 'nấc' })).toBe('3 × 12 · nấc 7');
    expect(itemDetailLine({ ...item, sets: 3, reps: [10, 12], sec: undefined, load: 60 }, { unit: 'kg', equipment: 'máy' })).toBe('3 × 10–12 · 60 kg · máy');
    expect(itemDetailLine({ ...item, sets: 3, reps: undefined, sec: 30, load: null }, { unit: 'thân', equipment: 'thân người' })).toBe('3 × 30 giây · thân người');
    expect(itemLine(item, ex)).toMatch(/^\d+ × /);
  });
  it('hình của buổi: tối đa 5, phần còn lại thành "+N", bài trùng chỉ tính một', () => {
    const items = plan.exercises.slice(0, 8).map((e) => ({ ...plan.days[0].items[0], exercise: e.id }));
    const t = dayThumbs(plan, { items }, 5);
    expect(t.shown).toHaveLength(5);
    expect(t.more).toBe(3);
    const dup = dayThumbs(plan, { items: [items[0], items[0], items[1]] });
    expect(dup.shown).toHaveLength(2);
    expect(dup.more).toBe(0);
  });
  it('so với lịch đang dùng', () => {
    expect(compareLine({ kept: ['a', 'b'], added: ['c'], removed: ['d', 'e', 'f'] })).toBe('giữ 2 bài · thêm 1 · bỏ 3');
    expect(compareLine({ kept: ['a'], added: [], removed: [] })).toBe('giữ 1 bài');
  });
});

describe('nhật ký và đổi lịch', () => {
  it('nhắc chép nhật ký khi hết chu kỳ hoặc còn tối đa 2 buổi', () => {
    expect(logFirst({ done: 18, remaining: 0 })).toBe(true);
    expect(logFirst({ done: 16, remaining: 2 })).toBe(true);
    expect(logFirst({ done: 15, remaining: 3 })).toBe(false);
    expect(logFirst({ done: 0, remaining: 2 })).toBe(false);
  });
  it('hỏi khi đổi lịch giữa chu kỳ', () => {
    expect(switchQuestion(5, 18)).toBe('Lịch đang dùng mới xong 5/18 buổi. Đổi sang lịch mới?');
    expect(switchQuestion(0, 18)).toBeNull();
    expect(switchQuestion(18, 18)).toBeNull();
  });
  it('lời xóa lịch nói đúng việc kho làm', () => {
    expect(deleteQuestion({ sessions: 4, inProgress: false, successor: null })).toBe('4 buổi đã tập theo lịch này cũng bị xóa khỏi Lịch và Tiến bộ. Không hoàn tác được.');
    const full = deleteQuestion({ sessions: 0, inProgress: true, successor: 'Lịch cũ' });
    expect(full).toContain('chưa có buổi nào đã tập');
    expect(full).toContain('Buổi đang tập dở cũng mất.');
    expect(full).toContain('"Lịch cũ" (nhập gần nhất) sẽ được dùng thay.');
  });
});

describe('chữ của trang Nhập lịch', () => {
  it('đếm chỗ cần sửa', () => {
    expect(problemTitle(2)).toBe('Chưa nhập được: 2 chỗ cần Claude sửa');
  });
  it('không để chữ kỹ thuật lọt ra giao diện', () => {
    const none = parsePlanText('xin chào', { catalogIds: new Set(), sanitizeSvg: () => ({ ok: false, reason: '' }) });
    if (none.ok) throw new Error('phải lỗi');
    expect(none.errors[0].message).not.toMatch(/JSON/);
    expect(issueMessage({ code: 'x', where: 'a', message: 'thiếu số lần' })).toBe('thiếu số lần');
  });
  it('bỏ tên trường tiếng Anh trên màn hình, giữ phần giải thích; lời cho Claude giữ nguyên', () => {
    const at = (message: string) => issueMessage({ code: 'x', where: 'a', message });
    expect(at('thiếu số lần (reps) hoặc số giây (sec)')).toBe('thiếu số lần hoặc số giây');
    expect(at('thiếu thời gian nghỉ giữa hiệp (restSec, tính bằng giây)')).toBe('thiếu thời gian nghỉ giữa hiệp (tính bằng giây)');
    expect(at('buổi này chưa có bài nào (items rỗng)')).toBe('buổi này chưa có bài nào');
    expect(at('bài thay thế "x" không có trong danh sách bài (exercises) của lịch')).toBe('bài thay thế "x" không có trong danh sách bài của lịch');
    expect(at('vùng cơ thể "y" không có trong danh sách ("gối", "vai"), đã bỏ')).toBe('vùng cơ thể "y" không có trong danh sách ("gối", "vai"), đã bỏ');
    const bad = parsePlanText('{"format": "orbit.workout", "version": 1}', { catalogIds: new Set(), sanitizeSvg: () => ({ ok: false, reason: '' }) });
    if (bad.ok) throw new Error('phải lỗi');
    for (const e of bad.errors) expect(issueMessage(e)).not.toMatch(/\([A-Za-z]+[,)]/);
    expect(bad.errors.some((e) => /\([A-Za-z]+[,)]/.test(e.message))).toBe(true);
  });
  it('dán nối cách một dòng, không để dòng trống thừa', () => {
    expect(appendPasted('abc\n\n', 'def')).toBe('abc\ndef');
    expect(appendPasted('', 'def')).toBe('def');
    expect(appendPasted('   ', 'def')).toBe('def');
  });
  it('file rỗng hoặc quá trần', () => {
    expect(fileProblem(0)).toMatch(/trống/);
    expect(fileProblem(LIMITS.textBytes)).toBeNull();
    expect(fileProblem(LIMITS.textBytes + 1)).toMatch(/1,5 MB/);
  });
  it('ngày nhập', () => {
    expect(importedOn(new Date(2026, 11, 9, 12).getTime())).toBe('09/12/2026');
  });
});

describe('v0.17.2: nhập chu kỳ kế tiếp', () => {
  it('compareLine nhận kết quả của comparePlansDetail', () => {
    const next: Plan = { ...plan, exercises: [...plan.exercises.slice(1), { ...plan.exercises[0], id: 'bai-moi', name: 'Bài mới hẳn' }] };
    expect(compareLine(comparePlansDetail(plan, next))).toBe(`giữ ${plan.exercises.length - 1} bài · thêm 1 · bỏ 1`);
  });

  it('staleStartChoice: hỏi khi ngày bắt đầu đã qua, kèm hôm nay và thứ Hai tới', () => {
    const p = withStart(plan, '2026-12-14');
    expect(staleStartChoice(p, '2026-12-16')).toEqual({
      question: 'Lịch ghi bắt đầu 14/12, đã qua. Bắt đầu từ hôm nay (16/12) hay thứ Hai tới (21/12)?',
      today: '2026-12-16',
      monday: '2026-12-21',
    });
    expect(staleStartChoice(p, '2026-12-14')).toBeNull();
    expect(staleStartChoice(p, '2026-12-01')).toBeNull();
  });
});
