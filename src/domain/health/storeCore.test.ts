import { describe, expect, it } from 'vitest';
import { nextSession } from './engine';
import {
  DUPLICATE_PLAN_MS,
  EMPTY_HEALTH,
  PREF_NOTE_CHARS,
  HEALTH_EXPORT_FORMAT,
  HEALTH_EXPORT_VERSION,
  HealthDataError,
  activatePlan,
  activePlanOf,
  addMetric,
  deleteMetric,
  deletePlan,
  deleteSession,
  discardSession,
  editSession,
  editableDates,
  exportAll,
  finishSession,
  healthCounts,
  importAll,
  openEnvelope,
  prefillLog,
  prefillLogs,
  LEGACY_PREFIX,
  readLegacy,
  readMetric,
  readMetrics,
  readPlans,
  readSession,
  readSessions,
  readSetup,
  readStoredPlan,
  stableJson,
  restoreSession,
  revertEdit,
  saveSetup,
  savePlan,
  sealEnvelope,
  sessionsOf,
  sortedMetrics,
  startSession,
  updatePrefs,
  updateSession,
  type HealthData,
  type RawBroken,
} from './storeCore';
import { WORKOUT_FORMAT, WORKOUT_VERSION, type Exercise, type Plan, type Readiness, type Session, type Target } from './types';

const ex = (id: string, p: Partial<Exercise> = {}): Exercise => ({
  id,
  name: id,
  equipment: 'máy',
  unit: 'kg',
  step: 5,
  setup: [],
  regions: [],
  cues: [],
  alternatives: [],
  ...p,
});

function plan(title = 'Lịch thử', p: Partial<Plan> = {}): Plan {
  return {
    format: WORKOUT_FORMAT,
    version: WORKOUT_VERSION,
    title,
    weeks: 2,
    startDate: '2026-12-01',
    schedule: { daysPerWeek: 2, weekdays: [1, 4] },
    exercises: [ex('dap-dui', { regions: ['gối'] }), ex('keo-xo', { image: { kind: 'svg', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>' } }), ex('plank', { unit: 'thân', step: 0 })],
    days: [
      {
        id: 'A',
        name: 'Buổi A',
        items: [
          { exercise: 'dap-dui', sets: 3, reps: [10, 12], load: 50, restSec: 90 },
          { exercise: 'keo-xo', sets: 2, reps: [8, 10], load: 30, restSec: 60 },
          { exercise: 'plank', sets: 2, sec: 30, load: null, restSec: 45 },
        ],
      },
      { id: 'B', name: 'Buổi B', items: [{ exercise: 'keo-xo', sets: 3, reps: [10, 12], load: 30, restSec: 60 }] },
    ],
    deloadWeeks: [],
    ...p,
  };
}

function withPlan(): { d: HealthData; planId: string } {
  const r = savePlan(EMPTY_HEALTH, plan(), { activate: false }, 'p1', 1000);
  return { d: r.data, planId: r.stored.id };
}

describe('lịch', () => {
  it('lịch đầu tiên luôn là lịch đang dùng; lịch sau chỉ thành đang dùng khi activate, lịch cũ vẫn giữ', () => {
    const { d } = withPlan();
    expect(activePlanOf(d)?.id).toBe('p1');
    const kept = savePlan(d, plan('Lịch 2'), { activate: false }, 'p2', 2000).data;
    expect(activePlanOf(kept)?.id).toBe('p1');
    const switched = savePlan(d, plan('Lịch 2'), { activate: true }, 'p2', 2000).data;
    expect(switched.plans.map((p) => [p.id, p.active])).toEqual([
      ['p1', false],
      ['p2', true],
    ]);
  });

  it('không sửa lịch đưa vào và không sửa dữ liệu cũ', () => {
    const p = plan();
    const before = JSON.stringify(p);
    const { d } = withPlan();
    const frozen = JSON.stringify(d);
    savePlan(d, p, { activate: true }, 'p2', 2);
    expect(JSON.stringify(p)).toBe(before);
    expect(JSON.stringify(d)).toBe(frozen);
  });

  it('hình "same" lấy từ lịch đang dùng', () => {
    const { d } = withPlan();
    const next = plan('Lịch 2', { exercises: [ex('keo-xo', { image: { kind: 'same' } })] });
    const r = savePlan(d, next, { activate: true }, 'p2', 2);
    expect(r.stored.plan.exercises[0].image?.kind).toBe('svg');
  });

  it('đổi lịch đang dùng thì bỏ buổi đang tập của lịch cũ; xóa lịch đang dùng thì lịch nhập gần nhất lên thay', () => {
    const { d, planId } = withPlan();
    const p = activePlanOf(d)!.plan;
    const started = startSession(d, { planId, next: nextSession(p, [], { kind: 'khỏe' }, '2026-12-01'), readiness: { kind: 'khỏe' }, today: '2026-12-01' }, 's1', 5).data;
    const two = savePlan(started, plan('Lịch 2'), { activate: false }, 'p2', 2000).data;
    const three = savePlan(two, plan('Lịch 3'), { activate: false }, 'p3', 3000).data;
    expect(three.current?.id).toBe('s1');
    expect(activatePlan(three, 'p2').current).toBeNull();
    expect(activatePlan(three, 'khong-co')).toBe(three);
    const after = deletePlan(three, 'p1');
    expect(after.current).toBeNull();
    expect(activePlanOf(after)?.id).toBe('p3');
    expect(deletePlan(after, 'khong-co')).toBe(after);
  });
});

describe('buổi tập', () => {
  const target = (p: Partial<Target>): Target => ({ exercise: 'x', planned: 'x', sets: 3, reps: [10, 12], load: 40, unit: 'kg', restSec: 60, previous: [], reasons: [], ...p });

  it('điền sẵn: số lần theo hiệp của lần trước, chưa có thì đáy khoảng lần; bài giữ thì số giây; mức theo đề bài; chưa xong, chưa sửa', () => {
    expect(prefillLog(target({ previous: [{ reps: 12, load: 40, done: true }, { reps: 11, load: 40, done: true }] })).sets).toEqual([
      { reps: 12, load: 40, done: false },
      { reps: 11, load: 40, done: false },
      { reps: 10, load: 40, done: false },
    ]);
    expect(prefillLog(target({ reps: undefined, sec: 30, load: null, sets: 2 })).sets).toEqual([
      { reps: 30, load: null, done: false },
      { reps: 30, load: null, done: false },
    ]);
    // Bài giữ: số giây của lần trước theo từng hiệp.
    expect(prefillLog(target({ reps: undefined, sec: 30, load: null, sets: 2, previous: [{ reps: 35, load: null, done: true }] })).sets.map((x) => x.reps)).toEqual([35, 30]);
    // Bài thân người: số lần lần trước, mức trống.
    expect(prefillLog(target({ unit: 'thân', load: null, previous: [{ reps: 11, load: null, done: true }, { reps: 10, load: null, done: true }] })).sets.map((x) => x.reps)).toEqual([11, 10, 10]);
    // Số điền sẵn là gợi ý: không có `entered`.
    expect(prefillLog(target({})).sets.every((x) => !('entered' in x))).toBe(true);
  });

  it('điền sẵn khi mức đổi (tăng hay giảm): số lần của lần trước là ở mức khác, nên mọi hiệp lấy đáy khoảng lần', () => {
    const prev = [
      { reps: 12, load: 35, done: true },
      { reps: 12, load: 35, done: true },
      { reps: 11, load: 35, done: true },
    ];
    // Mức cao hơn mức làm việc lần trước (40 > 35), dù không có lý do.
    expect(prefillLog(target({ previous: prev })).sets.map((x) => x.reps)).toEqual([10, 10, 10]);
    // Có lý do "tăng" (kể cả khi mức lần trước không ghi).
    const unlogged = prev.map((x) => ({ ...x, load: null }));
    expect(prefillLog(target({ previous: unlogged, reasons: [{ kind: 'tăng', text: 'Tăng 5 kg' }] })).sets.map((x) => x.reps)).toEqual([10, 10, 10]);
    expect(prefillLog(target({ previous: unlogged })).sets.map((x) => x.reps)).toEqual([12, 12, 11]);
    // Mức làm việc là mức nhiều hiệp nhất (40, 40, 30 là 40): bằng mức hôm nay thì không phải tăng.
    const mixed = [
      { reps: 12, load: 40, done: true },
      { reps: 11, load: 40, done: true },
      { reps: 12, load: 30, done: true },
    ];
    expect(prefillLog(target({ previous: mixed })).sets.map((x) => x.reps)).toEqual([12, 11, 12]);
    // Mức giảm sau những buổi hụt (8, 7, 6 ở 40 kg, khoảng 8–12): đáy khoảng lần, không điền lại số hụt ở mức nhẹ hơn.
    const missed = [8, 7, 6].map((reps) => ({ reps, load: 40, done: true }));
    expect(prefillLog(target({ reps: [8, 12], load: 35, previous: missed })).sets.map((x) => x.reps)).toEqual([8, 8, 8]);
    expect(prefillLog(target({ load: 30, previous: prev })).sets.map((x) => x.reps)).toEqual([10, 10, 10]);
    // Giữ mức hay chưa biết mức: vẫn lấy số lần trước.
    expect(prefillLog(target({ load: 35, previous: prev })).sets.map((x) => x.reps)).toEqual([12, 12, 11]);
    expect(prefillLog(target({ load: null, previous: prev })).sets.map((x) => x.reps)).toEqual([12, 12, 11]);
    // Bài giữ có lý do tăng: số giây theo đề bài.
    expect(prefillLog(target({ reps: undefined, sec: 40, load: 10, sets: 2, previous: [{ reps: 45, load: 5, done: true }] })).sets.map((x) => x.reps)).toEqual([40, 40]);
  });

  it('`entered` của hiệp: đọc lại được từ kho và file xuất; dữ liệu cũ không có thì không thêm', () => {
    const { d, planId } = withPlan();
    const p = activePlanOf(d)!.plan;
    const today = '2026-12-01';
    const started = startSession(d, { planId, next: nextSession(p, [], { kind: 'khỏe' }, today), readiness: { kind: 'khỏe' }, today }, 's1', 10);
    const s = started.session;
    const edited = { ...s, exercises: s.exercises.map((l, i) => (i === 0 ? { ...l, sets: l.sets.map((x, j) => (j === 0 ? { ...x, reps: 11, entered: true } : x)) } : l)) };
    const data = updateSession(started.data, edited);
    const back = importAll(JSON.parse(JSON.stringify(exportAll(data))));
    expect(back.current?.exercises[0].sets.map((x) => x.entered ?? null)).toEqual([true, null, null]);
    // Giá trị lạ (không phải true) bị bỏ.
    const odd = JSON.parse(JSON.stringify(exportAll(data))) as { current: { exercises: { sets: Record<string, unknown>[] }[] } };
    odd.current.exercises[0].sets[1].entered = 'có';
    expect(importAll(odd).current?.exercises[0].sets[1]).not.toHaveProperty('entered');
  });

  it('bài bị bỏ vì đau vẫn có một dòng trong nhật ký, đúng thứ tự dòng lịch', () => {
    const p = plan();
    const next = nextSession(p, [], { kind: 'đau', regions: ['gối'] }, '2026-12-01');
    expect(next.dropped.map((x) => x.planned)).toEqual(['dap-dui']);
    expect(prefillLogs(next).map((l) => [l.planned, l.skipped ?? null, l.sets.length])).toEqual([
      ['dap-dui', 'đau', 0],
      ['keo-xo', null, 2],
      ['plank', null, 2],
    ]);
    // `row`: chỉ số dòng lịch trong buổi, kể cả dòng bị bỏ vì đau.
    expect(prefillLogs(next).map((l) => l.row)).toEqual([0, 1, 2]);
  });

  it('bắt đầu, ghi từng hiệp, xong: buổi xong sang danh sách đã xong, nextSession đi tiếp sang buổi B', () => {
    const { d, planId } = withPlan();
    const p = activePlanOf(d)!.plan;
    const today = '2026-12-01';
    const s = startSession(d, { planId, next: nextSession(p, [], { kind: 'khỏe' }, today), readiness: { kind: 'khỏe' }, today }, 's1', 10);
    expect(s.session.status).toBe('đang tập');
    // Chạm hai lần không ra hai buổi.
    expect(startSession(s.data, { planId, next: nextSession(p, [], { kind: 'mệt' }, today), readiness: { kind: 'mệt' }, today }, 's2', 11).session.id).toBe('s1');

    const ticked: Session = { ...s.session, index: 99, status: 'xong', exercises: s.session.exercises.map((e) => ({ ...e, sets: e.sets.map((x) => ({ ...x, done: true })) })) };
    const u = updateSession(s.data, ticked);
    expect(u.current?.index).toBe(0);
    expect(u.current?.status).toBe('đang tập');
    expect(u.current?.exercises[0].sets.every((x) => x.done)).toBe(true);

    const f = finishSession(u, 's1', '  nhẹ  ', 20);
    expect(f.data.current).toBeNull();
    expect(f.session).toMatchObject({ status: 'xong', finishedAt: 20, note: 'nhẹ' });
    expect(sessionsOf(f.data, planId).map((x) => x.id)).toEqual(['s1']);
    expect(nextSession(p, sessionsOf(f.data, planId), { kind: 'khỏe' }, today).day.id).toBe('B');
  });

  it('ghi hay xong một buổi không còn đang tập là lỗi dữ liệu; bỏ buổi', () => {
    const { d, planId } = withPlan();
    const p = activePlanOf(d)!.plan;
    const s = startSession(d, { planId, next: nextSession(p, [], { kind: 'khỏe' }, '2026-12-01'), readiness: { kind: 'khỏe' }, today: '2026-12-01' }, 's1', 1);
    expect(() => updateSession(d, s.session)).toThrow(HealthDataError);
    expect(() => finishSession(d, 's1', undefined, 2)).toThrow(HealthDataError);
    expect(discardSession(s.data, 's1').current).toBeNull();
    expect(discardSession(s.data, 'khac')).toBe(s.data);
    expect(() => startSession(EMPTY_HEALTH, { planId: 'x', next: nextSession(p, [], { kind: 'khỏe' }, '2026-12-01'), readiness: { kind: 'khỏe' }, today: '2026-12-01' }, 's', 1)).toThrow(HealthDataError);
  });

  it('xóa buổi đã xong: tiến độ lùi đúng một buổi, buổi đang tập và buổi khác không đổi', () => {
    const { d, planId } = withPlan();
    const p = activePlanOf(d)!.plan;
    const today = '2026-12-01';
    let data = d;
    for (const id of ['s1', 's2']) {
      const st = startSession(data, { planId, next: nextSession(p, sessionsOf(data, planId), { kind: 'khỏe' }, today), readiness: { kind: 'khỏe' }, today }, id, 1);
      data = finishSession(st.data, id, undefined, 2).data;
    }
    const cur = startSession(data, { planId, next: nextSession(p, sessionsOf(data, planId), { kind: 'khỏe' }, today), readiness: { kind: 'khỏe' }, today }, 's3', 3).data;
    expect(nextSession(p, sessionsOf(cur, planId), { kind: 'khỏe' }, today).index).toBe(2);

    const gone = deleteSession(cur, 's2');
    expect(gone.sessions.map((s) => s.id)).toEqual(['s1']);
    expect(gone.current?.id).toBe('s3');
    expect(nextSession(p, sessionsOf(gone, planId), { kind: 'khỏe' }, today).index).toBe(1);
    // Buổi đang tập không xóa bằng lệnh này; id lạ không đổi gì.
    expect(deleteSession(cur, 's3')).toBe(cur);
    expect(deleteSession(cur, 'khac')).toBe(cur);
  });
});

describe('hoàn tác xóa buổi (restoreSession)', () => {
  const today = '2026-12-01';
  /** Lịch có `n` buổi đã xong s1…sn, buổi k bắt đầu lúc k×100. `start`/`save`: bắt đầu (và lưu) buổi kế tiếp trên `x`. */
  function done(n: number) {
    const { d, planId } = withPlan();
    const p = activePlanOf(d)!.plan;
    const start = (x: HealthData, id: string, at: number) =>
      startSession(x, { planId, next: nextSession(p, sessionsOf(x, planId), { kind: 'khỏe' }, today), readiness: { kind: 'khỏe' }, today }, id, at).data;
    const save = (x: HealthData, id: string, at: number) => finishSession(start(x, id, at), id, undefined, at + 50).data;
    let data = d;
    for (let k = 1; k <= n; k++) data = save(data, `s${k}`, k * 100);
    return { data, planId, start, save, next: (x: HealthData) => nextSession(p, sessionsOf(x, planId), { kind: 'khỏe' }, today).index };
  }
  const byId = (x: HealthData, id: string): Session => x.sessions.find((s) => s.id === id)!;

  it('xóa không đánh số lại buổi nào; xóa rồi đưa lại thì kho y như trước, kể cả thứ tự trong danh sách', () => {
    const { data, next } = done(3);
    for (const id of ['s3', 's2', 's1']) {
      const gone = deleteSession(data, id);
      expect(gone.sessions.map((s) => s.index)).toEqual(data.sessions.filter((s) => s.id !== id).map((s) => s.index));
      const r = restoreSession(gone, byId(data, id));
      expect(r.ok).toBe(true);
      expect(r.data).toEqual(data);
    }
    // Xóa buổi cuối lùi tiến độ một buổi; đưa lại thì tiến độ về như cũ.
    const gone = deleteSession(data, 's3');
    expect(next(gone)).toBe(2);
    expect(next(restoreSession(gone, byId(data, 's3')).data)).toBe(3);
  });

  it('id đã có (chạm Hoàn tác hai lần): không đổi gì, vẫn báo có', () => {
    const { data } = done(2);
    const r = restoreSession(data, byId(data, 's2'));
    expect(r).toEqual({ data, ok: true });
    expect(r.data).toBe(data);
  });

  it('lịch đã bị xóa: không đưa lại', () => {
    const { data, planId } = done(2);
    const gone = deletePlan(deleteSession(data, 's2'), planId);
    const r = restoreSession(gone, byId(data, 's2'));
    expect(r.ok).toBe(false);
    expect(r.data).toBe(gone);
  });

  it('buổi lưu sau lúc xóa đã lấy đúng thứ tự đó: buổi mới thắng, không đưa lại, không có hai buổi cùng thứ tự', () => {
    const x = done(3);
    // Xóa buổi cuối: buổi kế tiếp lấy lại thứ tự 2, và được lưu trước khi chạm Hoàn tác (cửa sổ khác).
    const withNew = x.save(deleteSession(x.data, 's3'), 's4', 1000);
    expect(byId(withNew, 's4').index).toBe(2);
    const r = restoreSession(withNew, byId(x.data, 's3'));
    expect(r.ok).toBe(false);
    expect(r.data).toBe(withNew);
    expect(sessionsOf(r.data, x.planId).map((s) => `${s.id}:${s.index}`)).toEqual(['s1:0', 's2:1', 's4:2']);
  });

  it('đã có sẵn một bản ẩn cùng thứ tự (bắt đầu trước) từ trước lúc xóa: vẫn đưa lại được buổi đã xóa', () => {
    const x = done(2);
    // Dữ liệu cũ: s0 cùng thứ tự với s2 nhưng bắt đầu trước, là bản ẩn; xóa s2 thì s0 hiện ra, Hoàn tác phải đưa s2 về.
    const hidden: Session = { ...byId(x.data, 's2'), id: 's0', startedAt: 150, finishedAt: 160 };
    const data = { ...x.data, sessions: [...x.data.sessions, hidden] };
    const r = restoreSession(deleteSession(data, 's2'), byId(x.data, 's2'));
    expect(r.ok).toBe(true);
    expect(r.data.sessions.map((s) => s.id).sort()).toEqual(['s0', 's1', 's2']);
  });

  it('buổi bắt đầu sau lúc xóa (còn đang tập) ở đúng thứ tự đó: cũng không đưa lại', () => {
    const x = done(3);
    const cur = x.start(deleteSession(x.data, 's3'), 's4', 1000);
    expect(cur.current?.index).toBe(2);
    const r = restoreSession(cur, byId(x.data, 's3'));
    expect(r.ok).toBe(false);
    expect(r.data).toBe(cur);
  });

  it('buổi khác thứ tự lưu sau lúc xóa không cản: đưa lại về đúng chỗ, các màn vẫn xếp theo thứ tự rồi giờ bắt đầu', () => {
    const x = done(3);
    const s2 = byId(x.data, 's2');
    // Xóa buổi giữa (thứ tự 1): buổi kế tiếp vẫn là thứ tự 3, lưu xong rồi mới Hoàn tác.
    const gone = deleteSession(x.data, 's2');
    expect(x.next(gone)).toBe(3);
    const saved = x.save(gone, 's4', 1000);
    const r = restoreSession(saved, s2);
    expect(r.ok).toBe(true);
    expect(sessionsOf(r.data, x.planId).map((s) => `${s.id}:${s.index}`)).toEqual(['s1:0', 's2:1', 's3:2', 's4:3']);
    // Trong danh sách lưu, buổi đưa lại nằm trước buổi đầu tiên bắt đầu sau nó.
    expect(r.data.sessions.map((s) => s.id)).toEqual(['s1', 's2', 's3', 's4']);
    expect(byId(r.data, 's2')).toEqual(s2);
    expect(x.next(r.data)).toBe(4);
  });

  it('buổi không phải buổi đã xong hay hỏng: lỗi dữ liệu, kho không đổi', () => {
    const { data } = done(1);
    const s1 = byId(data, 's1');
    expect(() => restoreSession(data, { ...s1, id: 'x', status: 'đang tập' })).toThrow(HealthDataError);
    expect(() => restoreSession(data, { ...s1, id: 'y', date: 'hôm qua' })).toThrow(HealthDataError);
  });
});

describe('cân nặng và số chỉnh máy', () => {
  it('mỗi ngày một số, ghi lại cùng ngày là thay; ngoài 20–300 kg là lỗi; xếp mới nhất trước', () => {
    let d = addMetric(EMPTY_HEALTH, { date: '2026-12-01', kg: 72.456 }, 'm1').data;
    d = addMetric(d, { date: '2026-12-03', kg: 72 }, 'm2').data;
    const again = addMetric(d, { date: '2026-12-01', kg: 71.5 }, 'm3');
    expect(again.metric).toEqual({ id: 'm1', date: '2026-12-01', kg: 71.5 });
    expect(sortedMetrics(again.data).map((m) => [m.id, m.kg])).toEqual([
      ['m2', 72],
      ['m1', 71.5],
    ]);
    expect(sortedMetrics(d)[1].kg).toBe(72.46);
    expect(() => addMetric(d, { date: '2026-12-02', kg: 19.9 }, 'x')).toThrow(HealthDataError);
    expect(() => addMetric(d, { date: '2026-12-02', kg: Number.NaN }, 'x')).toThrow(HealthDataError);
    expect(() => addMetric(d, { date: '2/12', kg: 70 }, 'x')).toThrow(HealthDataError);
    expect(deleteMetric(d, 'm1').metrics.map((m) => m.id)).toEqual(['m2']);
  });

  it('vòng eo: ghi kèm cân nặng; không đưa thì giữ, null thì xóa; ngoài khoảng thì từ chối', () => {
    const d = addMetric(EMPTY_HEALTH, { date: '2026-12-01', kg: 72, waistCm: 84 }, 'm1').data;
    expect(d.metrics).toEqual([{ id: 'm1', date: '2026-12-01', kg: 72, waistCm: 84 }]);
    expect(addMetric(d, { date: '2026-12-01', kg: 71 }, 'x').metric).toEqual({ id: 'm1', date: '2026-12-01', kg: 71, waistCm: 84 });
    expect(addMetric(d, { date: '2026-12-01', kg: 71, waistCm: null }, 'x').metric).toEqual({ id: 'm1', date: '2026-12-01', kg: 71 });
    expect(() => addMetric(d, { date: '2026-12-02', kg: 71, waistCm: 29 }, 'x')).toThrow(HealthDataError);
    expect(() => addMetric(d, { date: '2026-12-02', kg: 71, waistCm: Number.NaN }, 'x')).toThrow(HealthDataError);
  });

  it('số chỉnh máy: bỏ ô trống, cắt chữ dài, không còn ô nào thì quên bài', () => {
    const d = saveSetup(EMPTY_HEALTH, 'dap-dui', { ghế: ' 5 ', 'tựa lưng': '', đệm: 'x'.repeat(40) });
    expect(d.setups).toEqual([{ exercise: 'dap-dui', values: { ghế: '5', đệm: 'x'.repeat(12) } }]);
    expect(saveSetup(d, 'dap-dui', { ghế: '' }).setups).toEqual([]);
  });
});

describe('xuất, nhập, phong bì', () => {
  function full(): HealthData {
    const { d, planId } = withPlan();
    const p = activePlanOf(d)!.plan;
    let data = startSession(d, { planId, next: nextSession(p, [], { kind: 'khỏe' }, '2026-12-01'), readiness: { kind: 'khỏe' }, today: '2026-12-01' }, 's1', 1).data;
    data = finishSession(data, 's1', undefined, 2).data;
    data = startSession(data, { planId, next: nextSession(p, data.sessions, { kind: 'đau', regions: ['vai', 'gối'] }, '2026-12-03'), readiness: { kind: 'đau', regions: ['vai', 'gối'] }, today: '2026-12-03' }, 's2', 3).data;
    data = addMetric(data, { date: '2026-12-01', kg: 70 }, 'm1').data;
    return saveSetup(data, 'dap-dui', { ghế: '5' });
  }

  it('xuất rồi nhập ra đúng dữ liệu cũ', () => {
    const d = full();
    const out = exportAll(d);
    expect(out.format).toBe(HEALTH_EXPORT_FORMAT);
    expect(out.version).toBe(HEALTH_EXPORT_VERSION);
    expect(importAll(out)).toEqual(d);
    expect(importAll(JSON.stringify(out))).toEqual(d);
  });

  it('nhập chặt: một mục hỏng là từ chối cả file', () => {
    const out = exportAll(full());
    expect(() => importAll({ ...out, metrics: [...out.metrics, { id: 'x', date: 'hôm qua', kg: 70 }] })).toThrow(/1 mục hỏng/);
    expect(() => importAll({ ...out, format: 'khac' })).toThrow(HealthDataError);
    expect(() => importAll('{không phải json')).toThrow(HealthDataError);
  });

  it('số phiên bản: thiếu hay sai thì nói thiếu (không "bản undefined"), bản mới hơn thì bảo cập nhật app', () => {
    const out = exportAll(full());
    const { version: _, ...noVersion } = out;
    for (const bad of [noVersion, { ...out, version: '1' }, { ...out, version: 0 }, { ...out, version: 1.5 }, { ...out, version: null }]) {
      expect(() => importAll(bad)).toThrow('File dữ liệu Sức khỏe thiếu số phiên bản');
    }
    expect(() => importAll({ ...out, version: 2 })).toThrow('File dữ liệu Sức khỏe được tạo từ bản Orbit mới hơn, hãy cập nhật app rồi thử lại');
  });

  it('rt1 F6: nhập file có mục trùng mã thì từ chối cả file (không thì xóa một buổi mất cả hai, Hoàn tác chỉ đưa lại một)', () => {
    const out = exportAll(full());
    const s = out.sessions[0];
    expect(() => importAll({ ...out, sessions: [s, { ...s, index: 1, date: '2026-12-02' }] })).toThrow(/1 mục trùng mã/);
    expect(() => importAll({ ...out, plans: [...out.plans, { ...out.plans[0], active: false }] })).toThrow(/trùng mã/);
    expect(() => importAll({ ...out, metrics: [...out.metrics, { ...out.metrics[0], date: '2026-12-02' }] })).toThrow(/trùng mã/);
    expect(() => importAll({ ...out, setups: [...out.setups, { ...out.setups[0], values: { ghế: '6' } }] })).toThrow(/trùng mã/);
    // Buổi đang tập mang mã của một buổi đã xong.
    expect(() => importAll({ ...out, current: { ...out.current!, id: s.id } })).toThrow(/trùng mã/);
    expect(() => importAll({ ...out, sessions: [s, s] })).toThrow(HealthDataError);
  });

  it('đọc từ kho (localStorage) mục trùng mã: mục đứng sau thắng, mục bị thay đếm là đã bỏ', () => {
    const out = exportAll(full());
    const s = out.sessions[0];
    const later = { ...s, note: 'bản sau' };
    expect(readSessions([s, later])).toEqual({ value: [later], dropped: 1 });
    expect(readMetrics([...out.metrics, { ...out.metrics[0], kg: 71 }])).toEqual({ value: [{ ...out.metrics[0], kg: 71 }], dropped: 1 });
  });

  it('đọc từ kho thì khoan dung: bỏ mục hỏng, đếm số đã bỏ, giữ đúng một lịch đang dùng', () => {
    const out = exportAll(full());
    const two = [...out.plans, { ...out.plans[0], id: 'p2', active: true }];
    const r = readPlans([...two, { id: 'hong' }]);
    expect(r.dropped).toBe(1);
    expect(r.value.filter((p) => p.active).map((p) => p.id)).toEqual(['p1']);
    const none = readPlans(out.plans.map((p) => ({ ...p, active: false })));
    expect(none.value[0].active).toBe(true);
    // Buổi đang tập không được lẫn vào danh sách đã xong.
    expect(readSessions([out.current]).value).toEqual([]);
  });

  it('SVG trong lịch đọc lại qua bộ lọc: hình hỏng thì bỏ hình, không bỏ lịch', () => {
    const out = exportAll(full());
    const bad = JSON.parse(JSON.stringify(out.plans));
    bad[0].plan.exercises[1].image = { kind: 'svg', svg: '<svg><script>alert(1)</script></svg>' };
    const r = readPlans(bad);
    expect(r.dropped).toBe(0);
    expect(r.value[0].plan.exercises[1].image).toBeUndefined();
  });

  it('lịch đã lưu có chỗ hỏng: bỏ đúng bài, dòng hay buổi hỏng và đếm; không còn buổi nào có bài thì bỏ cả lịch', () => {
    const out = exportAll(full());
    const bad = JSON.parse(JSON.stringify(out.plans));
    bad[0].plan.exercises[0].unit = 'lạ'; // dap-dui hỏng: dòng của nó ở Buổi A cũng bỏ
    bad[0].plan.days[0].items[1].sets = 'ba'; // dòng keo-xo ở Buổi A hỏng
    const r = readPlans(bad);
    expect(r.value).toHaveLength(1);
    expect(r.dropped).toBe(3);
    expect(r.value[0].plan.days.map((d) => d.items.map((it) => it.exercise))).toEqual([['plank'], ['keo-xo']]);
    bad[0].plan.days[0].items = [];
    bad[0].plan.days[1] = { id: 'B' };
    expect(readPlans(bad)).toEqual({ value: [], dropped: 1 });
  });

  it('lưu lại đúng lịch vừa lưu trong vài giây thì không thêm bản sao; quá thời gian thì là lần nhập mới', () => {
    const { d } = withPlan();
    const again = savePlan(d, plan(), { activate: true }, 'p2', 1000 + DUPLICATE_PLAN_MS - 1);
    expect(again.stored.id).toBe('p1');
    expect(again.data).toBe(d);
    expect(savePlan(d, plan(), { activate: true }, 'p2', 1000 + DUPLICATE_PLAN_MS).data.plans).toHaveLength(2);
    expect(savePlan(d, plan('Khác'), { activate: true }, 'p2', 1001).data.plans).toHaveLength(2);
  });

  it('xuất kèm bản gốc hỏng khi có; nhập lại bỏ qua trường đó', () => {
    const d = full();
    const out = exportAll(d, [{ key: 'orbit.health.metrics.hong.1', raw: '{h' }]);
    expect(out.rawBroken).toEqual([{ key: 'orbit.health.metrics.hong.1', raw: '{h' }]);
    expect(importAll(out)).toEqual(d);
    expect('rawBroken' in exportAll(d)).toBe(false);
    expect(healthCounts(d)).toEqual({ plans: 1, sessions: 1, metrics: 1, current: true });
  });

  it('phong bì: null là rỗng, chữ hỏng hay bản lạ là hỏng', () => {
    expect(openEnvelope(sealEnvelope([1]))).toEqual({ data: [1], corrupt: false });
    expect(openEnvelope(null)).toEqual({ data: undefined, corrupt: false });
    expect(openEnvelope('{"v":9,"data":[]}').corrupt).toBe(true);
    expect(openEnvelope('{hỏng').corrupt).toBe(true);
  });
});

/** Kho đủ mọi phần: một lịch, một buổi đã xong, một buổi đang tập (báo đau), một lần cân, một bài có số chỉnh máy. */
function fullData(): HealthData {
  const { d, planId } = withPlan();
  const p = activePlanOf(d)!.plan;
  let data = startSession(d, { planId, next: nextSession(p, [], { kind: 'khỏe' }, '2026-12-01'), readiness: { kind: 'khỏe' }, today: '2026-12-01' }, 's1', 1).data;
  data = finishSession(data, 's1', 'Ổn', 2).data;
  const sore: Readiness = { kind: 'đau', regions: ['vai'] };
  data = startSession(data, { planId, next: nextSession(p, data.sessions, sore, '2026-12-03'), readiness: sore, today: '2026-12-03' }, 's2', 3).data;
  data = addMetric(data, { date: '2026-12-01', kg: 70 }, 'm1').data;
  return saveSetup(data, 'dap-dui', { ghế: '5' });
}

/** Kho có đủ các trường dành sẵn ở mọi chỗ (buổi đã xong, buổi đang tập, bài, hiệp, cân, số chỉnh máy). */
function withReserved(): HealthData {
  const d = fullData();
  const mark = (s: Session): Session => ({
    ...s,
    kind: 'tự do',
    editedAt: 50,
    exercises: s.exercises.map((l, i) =>
      i === 0 ? { ...l, extra: true, group: 'A', note: 'Đổi tay cầm', sets: l.sets.map((x, k) => (k === 0 ? { ...x, kind: 'khởi động' as const, extra: false } : { ...x, kind: 'kiệt' as const, extra: true })) } : l,
    ),
  });
  return {
    ...d,
    sessions: d.sessions.map(mark),
    current: mark(d.current!),
    metrics: d.metrics.map((m) => ({ ...m, waistCm: 82.5 })),
    setups: d.setups.map((x) => ({ ...x, unit: 'nấc' as const, step: 1, restSec: 90, note: 'Máy số 3 cạnh cửa sổ' })),
  };
}

describe('trường dành sẵn (M-32)', () => {
  it('đọc lại giữ đủ trường dành sẵn hợp lệ; xuất rồi nhập (bộ đọc chặt) ra đúng như cũ', () => {
    const d = withReserved();
    const back = importAll(JSON.parse(JSON.stringify(exportAll(d))));
    expect(back).toEqual(d);
    expect(back.current!.exercises[0].sets.map((x) => [x.kind, x.extra])).toEqual([
      ['khởi động', false],
      ['kiệt', true],
      ['kiệt', true],
    ]);
    expect(back.setups[0]).toEqual({ exercise: 'dap-dui', values: { ghế: '5' }, unit: 'nấc', step: 1, restSec: 90, note: 'Máy số 3 cạnh cửa sổ' });
  });

  it('không có là không có: bộ đọc không thêm trường nào, không ghi giá trị mặc định', () => {
    const d = fullData();
    const back = importAll(exportAll(d));
    expect(back).toEqual(d);
    const keys = (o: object) => Object.keys(o).sort();
    expect(keys(back.sessions[0])).toEqual(keys(d.sessions[0]));
    expect(back.sessions[0].exercises.every((l) => !('extra' in l) && !('group' in l) && !('note' in l))).toBe(true);
    expect(back.sessions[0].exercises.flatMap((l) => l.sets).every((x) => !('kind' in x) && !('extra' in x))).toBe(true);
    expect(back.metrics[0]).toEqual({ id: 'm1', date: '2026-12-01', kg: 70 });
    expect(back.setups[0]).toEqual({ exercise: 'dap-dui', values: { ghế: '5' } });
  });

  it('trường dành sẵn sai kiểu hay ngoài khoảng: bỏ trường, giữ mục, không tính là mục hỏng; chữ dài thì cắt', () => {
    const d = fullData();
    const s = JSON.parse(JSON.stringify(d.sessions[0]));
    Object.assign(s, { kind: 'lạ', editedAt: -1 });
    Object.assign(s.exercises[0], { extra: 'có', group: 5, note: '' });
    Object.assign(s.exercises[0].sets[0], { kind: 'nặng', extra: 1 });
    Object.assign(s.exercises[1], { group: 'G'.repeat(80), note: 'n'.repeat(600) });
    const read = readSession(s)!;
    expect(read).not.toBeNull();
    expect('kind' in read || 'editedAt' in read).toBe(false);
    expect(['extra', 'group', 'note'].some((k) => k in read.exercises[0])).toBe(false);
    expect(['kind', 'extra'].some((k) => k in read.exercises[0].sets[0])).toBe(false);
    expect(read.exercises[1].group).toHaveLength(60);
    expect(read.exercises[1].note).toHaveLength(500);
    expect(readSession({ ...s, editedAt: Number.NaN })).not.toHaveProperty('editedAt');

    expect(readMetric({ id: 'm', date: '2026-12-01', kg: 70, waistCm: 10 })).toEqual({ id: 'm', date: '2026-12-01', kg: 70 });
    expect(readMetric({ id: 'm', date: '2026-12-01', kg: 70, waistCm: '80' })).toEqual({ id: 'm', date: '2026-12-01', kg: 70 });
    expect(readMetric({ id: 'm', date: '2026-12-01', kg: 70, waistCm: 80 })).toEqual({ id: 'm', date: '2026-12-01', kg: 70, waistCm: 80 });
    const bad = { exercise: 'x', values: { ghế: '1' }, unit: 'lb', step: -1, restSec: 1.5, note: 7 };
    expect(readSetup(bad)).toEqual({ exercise: 'x', values: { ghế: '1' } });
    expect(readSetup({ ...bad, step: 0, restSec: 99_999 })).toEqual({ exercise: 'x', values: { ghế: '1' }, step: 0 });
    expect(readSetup({ ...bad, restSec: 0, unit: 'thân' })).toEqual({ exercise: 'x', values: { ghế: '1' }, unit: 'thân', restSec: 0 });

    const file = exportAll(d);
    file.sessions = [s];
    expect(() => importAll(file)).not.toThrow();
  });

  it('các lệnh ghi của kho giữ trường dành sẵn của mục chúng không định đổi', () => {
    const d = withReserved();
    // Ghi buổi đang tập (tích một hiệp): loại buổi, lần sửa giữ nguyên.
    const cur = d.current!;
    const ticked = updateSession(d, { ...cur, exercises: cur.exercises.map((l, i) => (i === 0 ? { ...l, sets: l.sets.map((x) => ({ ...x, done: true })) } : l)) });
    expect(ticked.current).toMatchObject({ kind: 'tự do', editedAt: 50 });
    expect(ticked.current!.exercises[0]).toMatchObject({ extra: true, group: 'A', note: 'Đổi tay cầm' });
    // Xong buổi.
    const done = finishSession(ticked, cur.id, undefined, 9).session;
    expect(done).toMatchObject({ kind: 'tự do', editedAt: 50, status: 'xong' });
    // Xóa rồi hoàn tác.
    const gone = d.sessions[0];
    expect(restoreSession(deleteSession(d, gone.id), gone).data.sessions).toEqual(d.sessions);
    // Cân lại cùng ngày: thay số cân, giữ vòng eo và id.
    const kg = addMetric(d, { date: '2026-12-01', kg: 69.5 }, 'm-moi').metric;
    expect(kg).toEqual({ id: 'm1', date: '2026-12-01', kg: 69.5, waistCm: 82.5 });
    // Số chỉnh máy: đổi số giữ các trường khác; xóa hết ô vẫn giữ bài vì còn trường dành sẵn.
    expect(saveSetup(d, 'dap-dui', { ghế: '6' }).setups).toEqual([{ exercise: 'dap-dui', values: { ghế: '6' }, unit: 'nấc', step: 1, restSec: 90, note: 'Máy số 3 cạnh cửa sổ' }]);
    expect(saveSetup(d, 'dap-dui', { ghế: ' ' }).setups).toEqual([{ exercise: 'dap-dui', values: {}, unit: 'nấc', step: 1, restSec: 90, note: 'Máy số 3 cạnh cửa sổ' }]);
    // Bài không có trường dành sẵn: như trước, hết ô là quên bài.
    expect(saveSetup(fullData(), 'dap-dui', {}).setups).toEqual([]);
  });
});

describe('readStoredPlan: một dòng của bảng healthPlans', () => {
  it('dựng lại lịch đã lưu; đếm phần hỏng bên trong; hỏng cả lịch thì null; active chỉ true khi đúng là true', () => {
    const d = fullData();
    const row = JSON.parse(JSON.stringify(d.plans[0]));
    expect(readStoredPlan(row)).toEqual({ value: d.plans[0], dropped: 0 });
    expect(readStoredPlan({ ...row, active: 'true' })!.value.active).toBe(false);
    const bad = JSON.parse(JSON.stringify(row));
    bad.plan.exercises[0].unit = 'lạ';
    const r = readStoredPlan(bad)!;
    expect(r.dropped).toBe(2); // bài dap-dui và dòng của nó ở Buổi A
    expect(r.value.plan.exercises.map((e) => e.id)).toEqual(['keo-xo', 'plank']);
    for (const x of [null, 5, 'lịch', [], {}, { ...row, id: 1 }, { ...row, importedAt: '1' }, { ...row, plan: { ...row.plan, format: 'khac' } }]) {
      expect(readStoredPlan(x)).toBeNull();
    }
  });

  it('số ngoài khoảng của bộ đọc file lịch (LIMITS): dòng bài, bài hay buổi đó là phần hỏng; số tuần, số buổi mỗi tuần sai thì cả lịch hỏng', () => {
    type Raw = { weeks: unknown; schedule: Record<string, unknown>; exercises: Record<string, unknown>[]; days: { items: Record<string, unknown>[] }[] };
    const row = JSON.parse(JSON.stringify(fullData().plans[0]));
    const dropped = (edit: (p: Raw) => void) => {
      const x = JSON.parse(JSON.stringify(row));
      edit(x.plan);
      return readStoredPlan(x)?.dropped ?? null;
    };
    // Dòng bài của Buổi A: số hiệp, số lần, số giây, mức tạ, nghỉ.
    for (const item of [{ sets: 2 ** 32 }, { sets: 0 }, { sets: 2.5 }, { reps: [12, 10] }, { reps: [0, 10] }, { reps: [10, 101] }, { load: -5 }, { restSec: 601 }, { restSec: 1.5 }]) {
      expect(dropped((p) => Object.assign(p.days[0]!.items[0]!, item)), JSON.stringify(item)).toBe(1);
    }
    expect(dropped((p) => Object.assign(p.days[0]!.items[2]!, { sec: 4 }))).toBe(1);
    expect(dropped((p) => Object.assign(p.days[0]!.items[2]!, { sec: 601 }))).toBe(1);
    // Bài: dụng cụ lạ, bước tăng 0 khi không phải thân người (bài hỏng kéo theo dòng của nó ở Buổi A).
    expect(dropped((p) => (p.exercises[0]!.equipment = 'xà'))).toBe(2);
    expect(dropped((p) => (p.exercises[0]!.step = 0))).toBe(2);
    // Buổi quá nhiều dòng bài.
    expect(dropped((p) => (p.days[1]!.items = Array.from({ length: 13 }, () => p.days[1]!.items[0]!)))).toBe(1);
    // Cả lịch.
    for (const edit of [(p: Raw) => (p.weeks = 2 ** 32), (p: Raw) => (p.weeks = 13), (p: Raw) => (p.schedule.daysPerWeek = 8)]) {
      expect(dropped(edit)).toBeNull();
    }
    // Biên còn nhận.
    expect(dropped((p) => Object.assign(p.days[0]!.items[0]!, { sets: 10, reps: [100, 100], restSec: 600, load: 0 }))).toBe(0);
    expect(dropped((p) => (p.weeks = 12))).toBe(0);
  });
});

describe('readLegacy: đọc kho localStorage cũ để chép sang IndexedDB', () => {
  const PARTS = ['plans', 'sessions', 'current', 'metrics', 'setups'] as const;
  const keyOf = (p: (typeof PARTS)[number]) => `${LEGACY_PREFIX}${p}`;
  const entriesOf = (d: HealthData) => PARTS.map((p) => ({ key: keyOf(p), raw: sealEnvelope(d[p]) }));
  const set = (entries: { key: string; raw: string | null }[], key: string, raw: string | null) => entries.map((e) => (e.key === key ? { key, raw } : e));
  const rawOf = (x: unknown) => JSON.stringify(x);

  it('không có khóa nào dưới tiền tố (cờ giao diện, cờ tracker không tính; chuỗi null là không có khóa): state none', () => {
    const r = readLegacy([
      { key: 'orbit.healthRest', raw: '{"sessionId":"s"}' },
      { key: 'orbit.tracker.health', raw: '1' },
      { key: keyOf('plans'), raw: null },
    ]);
    expect(r).toEqual({ state: 'none', data: EMPTY_HEALTH, broken: [] });
    expect(readLegacy([]).state).toBe('none');
  });

  it('dữ liệu lành: ra đúng như kho, kể cả buổi đang tập và trường dành sẵn; không có gì vào broken', () => {
    for (const d of [fullData(), withReserved()]) {
      const r = readLegacy(entriesOf(d));
      expect(r.state).toBe('found');
      expect(r.data).toEqual(d);
      expect(r.broken).toEqual([]);
    }
    // Thiếu khóa nào thì phần đó rỗng, không hỏng.
    const r = readLegacy(entriesOf(fullData()).filter((e) => e.key === keyOf('metrics')));
    expect(r).toEqual({ state: 'found', data: { ...EMPTY_HEALTH, metrics: fullData().metrics }, broken: [] });
  });

  it('phong bì hỏng: phần đó rỗng, cả chuỗi vào broken; phần khác đọc đủ', () => {
    const d = fullData();
    for (const raw of ['{hỏng', '{"v":9,"data":[]}', '', 'null', '[]']) {
      const r = readLegacy(set(entriesOf(d), keyOf('metrics'), raw));
      expect(r.data).toEqual({ ...d, metrics: [] });
      expect(r.broken).toEqual([{ key: keyOf('metrics'), raw }]);
    }
  });

  it('mục hỏng bị bỏ: chuỗi của từng mục và cả chuỗi của phần vào broken', () => {
    const d = fullData();
    const bad = { ...d.sessions[0], id: 's9', date: 'hôm qua' };
    const dang = { ...d.sessions[0], id: 's8', status: 'đang tập' }; // buổi đang tập lẫn vào các buổi đã xong
    const raw = sealEnvelope([bad, d.sessions[0], dang, 7]);
    const r = readLegacy(set(entriesOf(d), keyOf('sessions'), raw));
    expect(r.data.sessions).toEqual(d.sessions);
    expect(r.broken).toEqual([
      { key: `${keyOf('sessions')}#0`, raw: rawOf(bad) },
      { key: `${keyOf('sessions')}#2`, raw: rawOf(dang) },
      { key: `${keyOf('sessions')}#3`, raw: '7' },
      { key: keyOf('sessions'), raw },
    ]);
  });

  it('trùng id: mục đứng sau thắng và giữ chỗ của nó; mục bị thay vào broken; lịch vẫn đúng một lịch đang dùng', () => {
    const d = fullData();
    const s1 = d.sessions[0];
    const s2 = { ...s1, id: 's2b', index: 1, startedAt: 5 };
    const s1b = { ...s1, note: 'Sửa lại' };
    const sessions = sealEnvelope([s1, s2, s1b]);
    const metrics = sealEnvelope([d.metrics[0], { ...d.metrics[0], kg: 71 }]);
    const setups = sealEnvelope([{ exercise: 'dap-dui', values: { ghế: '5' } }, { exercise: 'dap-dui', values: { ghế: '6' } }]);
    const p1 = d.plans[0];
    const plans = sealEnvelope([p1, { ...p1, plan: { ...p1.plan, title: 'Bản sau' }, active: false }]);
    let entries = set(entriesOf(d), keyOf('sessions'), sessions);
    entries = set(entries, keyOf('metrics'), metrics);
    entries = set(entries, keyOf('setups'), setups);
    entries = set(entries, keyOf('plans'), plans);
    const r = readLegacy(entries);
    expect(r.data.sessions).toEqual([s2, s1b]);
    expect(r.data.metrics).toEqual([{ ...d.metrics[0], kg: 71 }]);
    expect(r.data.setups).toEqual([{ exercise: 'dap-dui', values: { ghế: '6' } }]);
    expect(r.data.plans).toEqual([{ ...p1, plan: { ...p1.plan, title: 'Bản sau' }, active: true }]);
    const b = new Map(r.broken.map((x) => [x.key, x.raw]));
    expect(b.get(`${keyOf('sessions')}#0`)).toBe(rawOf(s1));
    expect(b.get(`${keyOf('metrics')}#0`)).toBe(rawOf(d.metrics[0]));
    expect(b.get(`${keyOf('setups')}#0`)).toBe(rawOf({ exercise: 'dap-dui', values: { ghế: '5' } }));
    expect(b.get(`${keyOf('plans')}#0`)).toBe(rawOf(p1));
    for (const [k, raw] of [['sessions', sessions], ['metrics', metrics], ['setups', setups], ['plans', plans]] as const) expect(b.get(keyOf(k))).toBe(raw);
  });

  it('buổi đang tập mà id đã là một buổi đã xong: bỏ buổi đang tập, giữ buổi đã xong, chuỗi gốc vào broken', () => {
    const d = fullData();
    const current = { ...d.current!, id: 's1' };
    const raw = sealEnvelope(current);
    const r = readLegacy(set(entriesOf(d), keyOf('current'), raw));
    expect(r.data.current).toBeNull();
    expect(r.data.sessions).toEqual(d.sessions);
    expect(r.broken).toEqual([{ key: keyOf('current'), raw }]);
    // Buổi "xong" nằm ở khóa buổi đang tập: cũng bỏ và giữ chuỗi gốc.
    const xong = sealEnvelope({ ...d.current!, status: 'xong' });
    expect(readLegacy(set(entriesOf(d), keyOf('current'), xong))).toMatchObject({ data: { current: null }, broken: [{ key: keyOf('current'), raw: xong }] });
  });

  it('bộ đọc có sửa gì (trường lạ, chữ bị cắt, bài hỏng trong lịch, không có lịch đang dùng) thì cả chuỗi của phần vào broken', () => {
    const d = fullData();
    const odd = sealEnvelope([{ ...d.sessions[0], banLa: 1 }]);
    expect(readLegacy(set(entriesOf(d), keyOf('sessions'), odd)).broken).toEqual([{ key: keyOf('sessions'), raw: odd }]);
    const long = sealEnvelope({ ...d.current!, note: 'n'.repeat(600) });
    const r = readLegacy(set(entriesOf(d), keyOf('current'), long));
    expect(r.data.current!.note).toHaveLength(500);
    expect(r.broken).toEqual([{ key: keyOf('current'), raw: long }]);
    const plan = JSON.parse(JSON.stringify(d.plans[0]));
    plan.plan.exercises[0].unit = 'lạ';
    const plans = sealEnvelope([plan]);
    const p = readLegacy(set(entriesOf(d), keyOf('plans'), plans));
    expect(p.data.plans[0].plan.exercises.map((e) => e.id)).toEqual(['keo-xo', 'plank']);
    expect(p.broken).toEqual([{ key: keyOf('plans'), raw: plans }]);
    const inactive = sealEnvelope([{ ...d.plans[0], active: false }]);
    const q = readLegacy(set(entriesOf(d), keyOf('plans'), inactive));
    expect(q.data.plans.map((x) => x.active)).toEqual([true]);
    expect(q.broken).toEqual([{ key: keyOf('plans'), raw: inactive }]);
    // Số ngoài khoảng (sửa tay): bỏ dòng bài đó, chuỗi của phần giữ trong broken, không ném; cả lịch hỏng thì mục vào broken.
    const huge = JSON.parse(JSON.stringify(d.plans[0]));
    huge.plan.days[0].items[0].sets = 2 ** 32;
    const hugeRaw = sealEnvelope([huge]);
    const h = readLegacy(set(entriesOf(d), keyOf('plans'), hugeRaw));
    expect(h.data.plans[0].plan.days[0].items.map((it) => it.exercise)).toEqual(['keo-xo', 'plank']);
    expect(h.broken).toEqual([{ key: keyOf('plans'), raw: hugeRaw }]);
    const weeks = { ...d.plans[0], plan: { ...d.plans[0].plan, weeks: 2 ** 32 } };
    const weeksRaw = sealEnvelope([weeks]);
    let w: ReturnType<typeof readLegacy> | undefined;
    expect(() => (w = readLegacy(set(entriesOf(d), keyOf('plans'), weeksRaw)))).not.toThrow();
    expect(w!.data.plans).toEqual([]);
    expect(w!.broken).toEqual([
      { key: `${keyOf('plans')}#0`, raw: rawOf(weeks) },
      { key: keyOf('plans'), raw: weeksRaw },
    ]);
  });

  it('bản gốc .hong (có giờ hay không) và khóa lạ dưới tiền tố giữ nguyên văn; chỉ có bản .hong thì vẫn là found', () => {
    const d = fullData();
    const hong: RawBroken[] = [
      { key: `${keyOf('metrics')}.hong`, raw: 'bản v0.17.0' },
      { key: `${keyOf('metrics')}.hong.1765000000000`, raw: '{h1' },
      { key: `${LEGACY_PREFIX}la`, raw: 'gì đó' },
    ];
    const r = readLegacy([...entriesOf(d), ...hong, { key: 'orbit.healthEarly', raw: '2026-12-16|5' }]);
    expect(r.data).toEqual(d);
    expect(r.broken).toEqual(hong);
    expect(readLegacy(hong.slice(1))).toEqual({ state: 'found', data: EMPTY_HEALTH, broken: hong.slice(1) });
  });

  it('khóa trong broken không trùng nhau (thêm ~2), cùng khóa cùng chuỗi thì chỉ một', () => {
    const r = readLegacy([
      { key: keyOf('metrics'), raw: '{h' },
      { key: keyOf('metrics'), raw: '{h2' },
      { key: `${keyOf('metrics')}#0`, raw: 'x' },
      { key: `${keyOf('metrics')}#0`, raw: 'x' },
    ]);
    expect(r.broken).toEqual([
      { key: keyOf('metrics'), raw: '{h2' },
      { key: `${keyOf('metrics')}~2`, raw: '{h' },
      { key: `${keyOf('metrics')}#0`, raw: 'x' },
    ]);
    expect(new Set(r.broken.map((b) => b.key)).size).toBe(r.broken.length);
  });

  it('không bao giờ ném, kể cả dữ liệu rất lạ; mọi chuỗi gốc của phần đọc không trọn đều còn trong broken', () => {
    const deep = `{"v":1,"data":${'['.repeat(20_000)}${']'.repeat(20_000)}}`;
    const odd = ['{"v":1,"data":5}', '{"v":1,"data":{}}', '{"v":1,"data":[null,1,"x",[],{}]}', '{"v":1,"data":"chữ"}', '{"v":1}', deep, '\u0000'];
    for (const raw of odd) {
      const entries = PARTS.map((p) => ({ key: keyOf(p), raw }));
      let r: ReturnType<typeof readLegacy> | undefined;
      expect(() => (r = readLegacy(entries))).not.toThrow();
      expect(r!.data).toEqual(EMPTY_HEALTH);
      for (const e of entries) expect(r!.broken).toContainEqual(e);
    }
  });

  it('stableJson: cùng dữ liệu khác thứ tự trường cho cùng chuỗi; mảng giữ thứ tự', () => {
    expect(stableJson({ b: 1, a: { d: [2, { y: 1, x: 0 }], c: null } })).toBe(stableJson({ a: { c: null, d: [2, { x: 0, y: 1 }] }, b: 1 }));
    expect(stableJson([1, 2])).not.toBe(stableJson([2, 1]));
    expect(stableJson({ a: undefined })).toBe('{}');
  });
});

// ───────────────────────── Chặng 1: lựa chọn riêng của bài, lịch thắng, hiệp thêm, sửa buổi đã lưu ─────────────────────────

describe('lựa chọn riêng của bài (updatePrefs)', () => {
  const base = (): HealthData => saveSetup(EMPTY_HEALTH, 'dap-dui', { ghế: '5' });

  it('ghi giờ nghỉ, ghi chú, đơn vị, bước; trường không có thì giữ, null thì xóa; số chỉnh máy giữ nguyên', () => {
    const d = updatePrefs(base(), 'dap-dui', { restSec: 75, note: 'Máy số 3', unit: 'nấc', step: 1 });
    expect(d.setups).toEqual([{ exercise: 'dap-dui', values: { ghế: '5' }, restSec: 75, note: 'Máy số 3', unit: 'nấc', step: 1 }]);
    const e = updatePrefs(d, 'dap-dui', { restSec: null, step: 2.555 });
    expect(e.setups).toEqual([{ exercise: 'dap-dui', values: { ghế: '5' }, note: 'Máy số 3', unit: 'nấc', step: 2.56 }]);
    expect(updatePrefs(e, 'dap-dui', { values: null }).setups[0].values).toEqual({});
    // Bài chưa có dòng nào: thêm dòng mới chỉ có trường đã đặt.
    expect(updatePrefs(e, 'keo-mat-cap', { unit: 'kg', step: 2.5 }).setups.at(-1)).toEqual({ exercise: 'keo-mat-cap', values: {}, unit: 'kg', step: 2.5 });
  });

  it('ghi chú: bỏ khoảng trắng hai đầu, cắt ở 120 ký tự; chỉ còn khoảng trắng là xóa', () => {
    const d = updatePrefs(base(), 'dap-dui', { note: `  ${'g'.repeat(130)}  ` });
    expect(d.setups[0].note).toHaveLength(PREF_NOTE_CHARS);
    expect(PREF_NOTE_CHARS).toBe(120);
    expect(updatePrefs(d, 'dap-dui', { note: '   ' }).setups[0]).not.toHaveProperty('note');
  });

  it('số sai kiểu hay ngoài khoảng là HealthDataError', () => {
    const d = base();
    for (const patch of [{ restSec: 1.5 }, { restSec: -1 }, { restSec: 601 }, { step: -1 }, { step: 101 }, { step: Number.NaN }, { unit: 'lb' }, { note: 5 }]) {
      expect(() => updatePrefs(d, 'dap-dui', patch as never), JSON.stringify(patch)).toThrow(HealthDataError);
    }
    expect(() => updatePrefs(d, '', { restSec: 60 })).toThrow(HealthDataError);
    expect(updatePrefs(d, 'dap-dui', { restSec: 0 }).setups[0].restSec).toBe(0);
    expect(updatePrefs(d, 'dap-dui', { restSec: 600 }).setups[0].restSec).toBe(600);
  });

  it('không đổi gì thì trả lại đúng dữ liệu cũ; hết mọi thứ thì quên bài; dòng đã có giữ chỗ cũ', () => {
    const d = updatePrefs(saveSetup(base(), 'keo-xo', { tay: '2' }), 'dap-dui', { restSec: 60 });
    expect(updatePrefs(d, 'dap-dui', { restSec: 60, values: { ghế: '5' } })).toBe(d);
    expect(updatePrefs(d, 'khong-co', { note: null, restSec: null })).toBe(d);
    expect(updatePrefs(d, 'dap-dui', { note: 'x' }).setups.map((s) => s.exercise)).toEqual(['dap-dui', 'keo-xo']);
    expect(updatePrefs(d, 'dap-dui', { values: {}, restSec: null }).setups.map((s) => s.exercise)).toEqual(['keo-xo']);
  });

  it('dòng ghi ra đọc lại bằng bộ đọc của bản 0.17.5 (readSetup) y hệt: không trường nào ngoài các trường dành sẵn', () => {
    const d = updatePrefs(base(), 'dap-dui', { restSec: 75, note: 'Hạ tới ngang cằm thôi', unit: 'kg', step: 2.5 });
    expect(readSetup(JSON.parse(JSON.stringify(d.setups[0])))).toEqual(d.setups[0]);
    expect(importAll(exportAll(d))).toEqual(d);
  });
});

describe('luật lịch thắng: đổi lịch đang dùng thì bỏ giờ nghỉ đã nhớ khi dòng đầu của hai lịch ghi nghỉ khác nhau', () => {
  /** Lịch 1: Đạp đùi nghỉ 90, Kéo xô 60, Plank 45. Nhớ: Đạp đùi 150 (kèm số ghế), Kéo xô 75 (chỉ giờ nghỉ), Plank 40. */
  function remembered(): HealthData {
    let d = withPlan().d;
    d = updatePrefs(saveSetup(d, 'dap-dui', { ghế: '5' }), 'dap-dui', { restSec: 150 });
    d = updatePrefs(d, 'keo-xo', { restSec: 75 });
    return updatePrefs(d, 'plank', { restSec: 40 });
  }
  /** Lịch 2: Đạp đùi nghỉ `dap`, Kéo xô `keo`, không có Plank. */
  const plan2 = (dap: number, keo: number, title = 'Lịch 2') =>
    plan(title, {
      days: [
        {
          id: 'A',
          name: 'Buổi A',
          items: [
            { exercise: 'dap-dui', sets: 3, reps: [10, 12], load: 50, restSec: dap },
            { exercise: 'keo-xo', sets: 2, reps: [8, 10], load: 30, restSec: keo },
          ],
        },
      ],
    });

  it('lưu lịch mới làm lịch đang dùng: bỏ giờ nghỉ của bài nghỉ khác, giữ số chỉnh máy; dòng chỉ còn giờ nghỉ thì bỏ cả dòng; bài lịch mới không có thì giữ', () => {
    const d = savePlan(remembered(), plan2(120, 45), { activate: true }, 'p2', 2000).data;
    expect(d.setups).toEqual([
      { exercise: 'dap-dui', values: { ghế: '5' } },
      { exercise: 'plank', values: {}, restSec: 40 },
    ]);
  });

  it('nghỉ của dòng đầu không đổi thì giữ; lưu mà không dùng ngay thì không đổi gì', () => {
    const d = remembered();
    const same = savePlan(d, plan2(90, 60), { activate: true }, 'p2', 2000).data;
    expect(same.setups).toBe(d.setups);
    expect(savePlan(d, plan2(120, 45), { activate: false }, 'p2', 2000).data.setups).toBe(d.setups);
  });

  it('dùng lại lịch cũ và xóa lịch đang dùng (lịch khác thành đang dùng) cũng theo luật này', () => {
    const two = savePlan(withPlan().d, plan2(120, 45), { activate: true }, 'p2', 2000).data;
    const mem = updatePrefs(two, 'dap-dui', { restSec: 100 });
    expect(activatePlan(mem, 'p1').setups).toEqual([]);
    expect(activatePlan(mem, 'p2').setups).toBe(mem.setups);
    const gone = deletePlan(mem, 'p2');
    expect(activePlanOf(gone)?.id).toBe('p1');
    expect(gone.setups).toEqual([]);
    // Xóa lịch không đang dùng: lịch đang dùng không đổi, giờ nghỉ giữ.
    expect(deletePlan(mem, 'p1').setups).toBe(mem.setups);
  });
});

/** Ngày giờ theo giờ máy. */
const atTime = (date: string, h: number): number => new Date(`${date}T${String(h).padStart(2, '0')}:00:00`).getTime();

/** Buổi đã xong của lịch p1 (Buổi A): Đạp đùi 3 hiệp, Kéo xô 2 hiệp, đều đã tích. */
function savedSession(id: string, index: number, date: string, h = 18, p: Partial<Session> = {}): Session {
  const set = (load: number) => ({ reps: 10, load, done: true });
  return {
    id,
    planId: 'p1',
    index,
    date,
    readiness: { kind: 'khỏe' },
    exercises: [
      { exercise: 'dap-dui', planned: 'dap-dui', row: 0, effort: 1, sets: [set(50), set(50), set(50)] },
      { exercise: 'keo-xo', planned: 'keo-xo', row: 1, note: 'Tay cầm rộng', sets: [set(30), set(30)] },
    ],
    status: 'xong',
    startedAt: atTime(date, h),
    finishedAt: atTime(date, h + 1),
    ...p,
  };
}

/** Ba buổi đã xong: 5/12 18 giờ, 8/12 18 giờ, 11/12 7 giờ. Hôm nay 16/12. */
function threeSaved(): HealthData {
  return { ...withPlan().d, sessions: [savedSession('s0', 0, '2026-12-05'), savedSession('s1', 1, '2026-12-08'), savedSession('s2', 2, '2026-12-11', 7)] };
}
const NOW = atTime('2026-12-16', 12);
const byId = (d: HealthData, id: string): Session => d.sessions.find((s) => s.id === id)!;

describe('xong buổi: bỏ hiệp thêm còn nguyên', () => {
  it('hiệp thêm chưa tích và chưa sửa bị bỏ; hiệp thêm đã tích hay đã sửa số, và hiệp đề bài chưa tích, thì giữ', () => {
    const { d, planId } = withPlan();
    const p = activePlanOf(d)!.plan;
    const st = startSession(d, { planId, next: nextSession(p, [], { kind: 'khỏe' }, '2026-12-01'), readiness: { kind: 'khỏe' }, today: '2026-12-01' }, 's1', 1);
    const cur = st.session;
    const extras = [
      { reps: 8, load: 50, done: true, extra: true },
      { reps: 8, load: 50, done: false, extra: true, entered: true },
      { reps: 8, load: 50, done: false, extra: true },
    ];
    const u = updateSession(st.data, { ...cur, exercises: cur.exercises.map((l, i) => (i === 0 ? { ...l, sets: [...l.sets, ...extras] } : l)) });
    const done = finishSession(u, 's1', undefined, 2).session;
    expect(done.exercises[0].sets.map((x) => [x.extra ?? false, x.done])).toEqual([
      [false, false],
      [false, false],
      [false, false],
      [true, true],
      [true, false],
    ]);
    expect(done.exercises[1]).toBe(u.current!.exercises[1]);
  });
});

describe('sửa buổi đã lưu (editSession)', () => {
  it('đổi hiệp và câu trả lời "Còn sức"; giữ mọi thứ khác; ghi editedAt; dữ liệu cũ không đổi', () => {
    const d = threeSaved();
    const frozen = JSON.stringify(d);
    const s1 = byId(d, 's1');
    const input: Session = {
      ...s1,
      readiness: { kind: 'mệt' },
      status: 'đang tập',
      index: 7,
      note: 'đổi',
      exercises: s1.exercises.map((l, i) => (i === 0 ? { ...l, effort: 0, sets: l.sets.map((x, j) => (j === 2 ? { ...x, reps: 12, entered: true } : x)) } : { ...l, effort: 3 as never })),
    };
    const r = editSession(d, input, NOW);
    expect(JSON.stringify(d)).toBe(frozen);
    expect(r.before).toBe(s1);
    const after = byId(r.data, 's1');
    expect(after).toBe(r.after);
    expect(after).toMatchObject({ id: 's1', planId: 'p1', index: 1, readiness: { kind: 'khỏe' }, status: 'xong', date: '2026-12-08', editedAt: NOW });
    expect(after).not.toHaveProperty('note');
    expect(after.exercises[0]).toMatchObject({ effort: 0 });
    expect(after.exercises[0].sets[2]).toEqual({ reps: 12, load: 50, done: true, entered: true });
    expect(after.exercises[1]).not.toHaveProperty('effort');
    expect(after.exercises[1].note).toBe('Tay cầm rộng');
    // Các buổi khác giữ nguyên đối tượng, thứ tự trong danh sách giữ nguyên.
    expect(r.data.sessions.map((s) => s.id)).toEqual(['s0', 's1', 's2']);
    expect(byId(r.data, 's0')).toBe(byId(d, 's0'));
  });

  it('thêm, bớt hiệp thêm được; số hiệp đề bài và số bài thì không; hiệp thêm còn nguyên bị bỏ', () => {
    const d = threeSaved();
    const s1 = byId(d, 's1');
    const withSets = (sets: SetLogLike[]): Session => ({ ...s1, exercises: s1.exercises.map((l, i) => (i === 0 ? { ...l, sets } : l)) });
    const planned = s1.exercises[0].sets;
    const added = editSession(d, withSets([...planned, { reps: 8, load: 45, done: true, extra: true }, { reps: 8, load: 45, done: false, extra: true }]), NOW);
    expect(byId(added.data, 's1').exercises[0].sets.map((x) => [x.reps, x.extra ?? false])).toEqual([
      [10, false],
      [10, false],
      [10, false],
      [8, true],
    ]);
    // Bớt lại hiệp thêm vừa thêm.
    const removed = editSession(added.data, withSets(planned), NOW + 5);
    expect(byId(removed.data, 's1').exercises[0].sets).toEqual(planned);
    expect(() => editSession(d, withSets(planned.slice(0, 2)), NOW)).toThrow(/số hiệp của đề bài/);
    expect(() => editSession(d, withSets([...planned, { reps: 8, load: 45, done: true }]), NOW)).toThrow(HealthDataError);
    expect(() => editSession(d, { ...s1, exercises: s1.exercises.slice(0, 1) }, NOW)).toThrow(/thêm hay bớt bài/);
  });

  it('bài, bài theo lịch, dòng lịch, bỏ bài và loại hiệp của hiệp đề bài giữ như cũ dù bản đưa vào khác', () => {
    const base = threeSaved();
    const s1 = byId(base, 's1');
    const kinded: Session = { ...s1, exercises: s1.exercises.map((l, i) => (i === 0 ? { ...l, sets: l.sets.map((x, j) => (j === 0 ? { ...x, kind: 'khởi động' as const } : x)) } : l)) };
    const d: HealthData = { ...base, sessions: base.sessions.map((s) => (s.id === 's1' ? kinded : s)) };
    const input: Session = {
      ...kinded,
      exercises: kinded.exercises.map((l, i) =>
        i === 0 ? { ...l, exercise: 'plank', planned: 'plank', row: 5, skipped: 'đau' as const, sets: l.sets.map((x, j) => ({ ...x, kind: j === 0 ? undefined : ('drop' as const), reps: 9 })) } : l,
      ),
    };
    const after = editSession(d, input, NOW).after;
    expect(after.exercises[0]).toMatchObject({ exercise: 'dap-dui', planned: 'dap-dui', row: 0 });
    expect(after.exercises[0]).not.toHaveProperty('skipped');
    expect(after.exercises[0].sets.map((x) => [x.kind, x.reps])).toEqual([
      ['khởi động', 9],
      [undefined, 9],
      [undefined, 9],
    ]);
  });

  it('đang tập dở một buổi thì từ chối; buổi không còn trong nhật ký thì từ chối', () => {
    const d = threeSaved();
    const s1 = byId(d, 's1');
    const busy: HealthData = { ...d, current: { ...savedSession('s3', 3, '2026-12-16'), status: 'đang tập' } };
    expect(() => editSession(busy, s1, NOW)).toThrow(/Xong buổi đang tập rồi sửa/);
    expect(() => editSession(d, { ...s1, id: 'khac' }, NOW)).toThrow(HealthDataError);
    expect(() => editSession(d, busy.current!, NOW)).toThrow(HealthDataError);
  });

  it('số sai thì từ chối; bỏ tích hết mọi hiệp thì từ chối "không còn hiệp nào"', () => {
    const d = threeSaved();
    const s1 = byId(d, 's1');
    const set0 = (x: object): Session => ({ ...s1, exercises: s1.exercises.map((l, i) => (i === 0 ? { ...l, sets: l.sets.map((t, j) => (j === 0 ? { ...t, ...x } : t)) } : l)) });
    for (const bad of [{ reps: -1 }, { reps: Number.NaN }, { load: -5 }, { load: '50' }, { done: 'có' }, { reps: 20_000 }]) {
      expect(() => editSession(d, set0(bad), NOW), JSON.stringify(bad)).toThrow(HealthDataError);
    }
    const none: Session = { ...s1, exercises: s1.exercises.map((l) => ({ ...l, sets: l.sets.map((t) => ({ ...t, done: false })) })) };
    expect(() => editSession(d, none, NOW)).toThrow(/không còn hiệp nào/);
  });

  it('không đổi gì thì không ghi: trả lại đúng dữ liệu, `after` là bản cũ, không ghi editedAt', () => {
    const d = threeSaved();
    const s1 = byId(d, 's1');
    const r = editSession(d, JSON.parse(JSON.stringify(s1)), NOW);
    expect(r.data).toBe(d);
    expect(r.after).toBe(s1);
    expect(r.after).not.toHaveProperty('editedAt');
  });

  it('đổi ngày: giờ bắt đầu, giờ xong dời đúng số ngày, giữ giờ trong ngày; ngày ngoài khoảng hay không phải ngày thì từ chối', () => {
    const d = threeSaved();
    const s1 = byId(d, 's1');
    const after = editSession(d, { ...s1, date: '2026-12-10' }, NOW).after;
    expect(after).toMatchObject({ date: '2026-12-10', startedAt: atTime('2026-12-10', 18), finishedAt: atTime('2026-12-10', 19) });
    expect(() => editSession(d, { ...s1, date: '2026-12-11' }, NOW)).toThrow(/lệch thứ tự/);
    expect(() => editSession(d, { ...s1, date: '2026-12-05' }, NOW)).toThrow(/lệch thứ tự/);
    expect(() => editSession(d, { ...byId(d, 's2'), date: '2026-12-17' }, NOW)).toThrow(/lệch thứ tự/);
    expect(() => editSession(d, { ...s1, date: '8/12' }, NOW)).toThrow(HealthDataError);
    // Buổi cuối dời tới hôm nay được.
    expect(editSession(d, { ...byId(d, 's2'), date: '2026-12-16' }, NOW).after.date).toBe('2026-12-16');
  });

  it('editedAt luôn lớn hơn lần sửa trước, kể cả hai lần sửa trong cùng một mili giây', () => {
    const d = threeSaved();
    const one = editSession(d, { ...byId(d, 's1'), date: '2026-12-09' }, NOW);
    const two = editSession(one.data, { ...one.after, date: '2026-12-10' }, NOW);
    expect(two.after.editedAt).toBe(NOW + 1);
  });

  it('buổi đã sửa đọc lại bằng bộ đọc (readSession) y hệt; xuất rồi nhập y hệt', () => {
    const d = threeSaved();
    const s1 = byId(d, 's1');
    const r = editSession(d, { ...s1, date: '2026-12-09', exercises: s1.exercises.map((l, i) => (i === 0 ? { ...l, sets: [...l.sets, { reps: 6, load: 55, done: true, extra: true, entered: true }] } : l)) }, NOW);
    expect(readSession(JSON.parse(JSON.stringify(r.after)))).toEqual(r.after);
    expect(importAll(exportAll(r.data))).toEqual(r.data);
  });
});

type SetLogLike = { reps: number; load: number | null; done: boolean; extra?: boolean; entered?: boolean };

describe('editableDates: khoảng ngày của Đổi ngày tập', () => {
  it('giữa buổi trước và buổi sau cùng lịch, không sau hôm nay; buổi của lịch khác không tính', () => {
    const d = threeSaved();
    const other = { ...savedSession('x', 1, '2026-12-07'), planId: 'p2' };
    const r = editableDates({ ...d, sessions: [...d.sessions, other] }, byId(d, 's1'), '2026-12-16');
    expect([r.min, r.max, r.prev?.id, r.next?.id]).toEqual(['2026-12-06', '2026-12-10', 's0', 's2']);
    expect(editableDates(d, byId(d, 's2'), '2026-12-16')).toMatchObject({ min: '2026-12-09', max: '2026-12-16', next: null });
    expect(editableDates(d, byId(d, 's2'), '2026-12-12').max).toBe('2026-12-12');
    expect(editableDates(d, byId(d, 's0'), '2026-12-16')).toMatchObject({ min: null, max: '2026-12-07', prev: null });
  });

  it('ngày của buổi kề chỉ được khi giờ bắt đầu (dời theo) vẫn đứng đúng phía buổi đó', () => {
    const d = threeSaved();
    // Buổi 1 bắt đầu 17 giờ, buổi 2 lúc 18 giờ: dời buổi 2 về đúng ngày của buổi 1 vẫn sau buổi 1.
    const early: HealthData = { ...d, sessions: d.sessions.map((s) => (s.id === 's0' ? savedSession('s0', 0, '2026-12-05', 17) : s)) };
    expect(editableDates(early, byId(early, 's1'), '2026-12-16').min).toBe('2026-12-05');
    // Buổi 3 lúc 7 giờ: buổi 2 (18 giờ) dời tới ngày đó sẽ đứng sau buổi 3, nên không được.
    expect(editableDates(d, byId(d, 's1'), '2026-12-16').max).toBe('2026-12-10');
  });

  it('ngày hiện tại của buổi luôn nằm trong khoảng, kể cả dữ liệu cũ lệch thứ tự', () => {
    const d = threeSaved();
    const odd: HealthData = { ...d, sessions: d.sessions.map((s) => (s.id === 's1' ? savedSession('s1', 1, '2026-12-03') : s)) };
    expect(editableDates(odd, byId(odd, 's1'), '2026-12-16')).toMatchObject({ min: '2026-12-03', max: '2026-12-10' });
    expect(editableDates(d, byId(d, 's2'), '2026-12-01').max).toBe('2026-12-11');
  });
});

describe('hoàn tác lần sửa (revertEdit)', () => {
  it('đưa lại bản cũ; chạm hai lần vẫn đúng, không đổi gì thêm', () => {
    const d = threeSaved();
    const r = editSession(d, { ...byId(d, 's1'), date: '2026-12-09' }, NOW);
    const back = revertEdit(r.data, r.before, r.after.editedAt!);
    expect(back.ok).toBe(true);
    expect(back.data.sessions).toEqual(d.sessions);
    const again = revertEdit(back.data, r.before, r.after.editedAt!);
    expect(again).toEqual({ data: back.data, ok: true });
    expect(again.data).toBe(back.data);
  });

  it('đã sửa lần nữa, đã xóa buổi, đang tập dở một buổi: không hoàn tác', () => {
    const d = threeSaved();
    const r = editSession(d, { ...byId(d, 's1'), date: '2026-12-09' }, NOW);
    const later = editSession(r.data, { ...r.after, date: '2026-12-10' }, NOW + 10);
    expect(revertEdit(later.data, r.before, r.after.editedAt!)).toEqual({ data: later.data, ok: false });
    const gone = deleteSession(r.data, 's1');
    expect(revertEdit(gone, r.before, r.after.editedAt!).ok).toBe(false);
    const busy: HealthData = { ...r.data, current: { ...savedSession('s3', 3, '2026-12-16'), status: 'đang tập' } };
    expect(revertEdit(busy, r.before, r.after.editedAt!)).toEqual({ data: busy, ok: false });
  });

  it('ngày cũ nay lệch thứ tự vì buổi kề đã dời: không hoàn tác', () => {
    const d = threeSaved();
    const r1 = editSession(d, { ...byId(d, 's1'), date: '2026-12-10' }, NOW);
    const r0 = editSession(r1.data, { ...byId(r1.data, 's0'), date: '2026-12-09' }, NOW + 1);
    expect(revertEdit(r0.data, r1.before, r1.after.editedAt!).ok).toBe(false);
  });

  it('bản cũ hỏng hay không phải buổi đã xong: HealthDataError', () => {
    const d = threeSaved();
    expect(() => revertEdit(d, { ...byId(d, 's1'), date: 'hôm qua' }, 1)).toThrow(HealthDataError);
    expect(() => revertEdit(d, { ...byId(d, 's1'), status: 'đang tập' }, 1)).toThrow(HealthDataError);
  });
});
