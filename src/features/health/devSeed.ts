/**
 * Dữ liệu mẫu cho người làm và người duyệt giao diện Sức khỏe (D-120): mở app với `?suckhoe-demo=1` khi đang ở tracker
 * Sức khỏe thì lưu một lịch 3 buổi trên máy (mẫu 1a của bench/suc-khoe/mau, chép nguyên văn), 4 buổi đã tập và 3 lần cân.
 * Chỉ chạy khi kho còn trống, nên không bao giờ đè dữ liệu thật. File này nằm trong gói tải sau của Sức khỏe (HealthShell
 * nhập động), không nằm trong gói chính.
 */
import { addDays } from '../../domain/dates';
import { nextSession } from '../../domain/health/engine';
import { parsePlan } from '../../domain/health/plan';
import { HEALTH_EXPORT_FORMAT, HEALTH_EXPORT_VERSION, type HealthExport } from '../../domain/health/storeCore';
import type { ExerciseLog, Session, Target } from '../../domain/health/types';
import { type HealthStore, healthStore } from './store';

/** Mẫu 1a: câu trả lời của Claude web cho hồ sơ "mới tập, chủ yếu dùng máy", kể cả hàng rào của khối JSON. */
export const SAMPLE_1A = `\`\`\`json
{
  "format": "orbit.workout", "version": 1,
  "title": "Toàn thân 3 buổi, chủ yếu trên máy", "weeks": 6, "startDate": "2026-12-14",
  "schedule": { "daysPerWeek": 3, "weekdays": [1, 3, 5] },
  "deloadWeeks": [6],
  "exercises": [
    { "id": "dap-dui-may", "name": "Đạp đùi máy", "equipment": "máy", "unit": "kg", "step": 5,
      "setup": ["ghế", "tựa lưng"], "regions": ["gối", "hông"], "cues": ["Lưng áp đệm", "Không khóa gối khi duỗi"],
      "alternatives": ["goblet-squat", "da-dui-may"], "catalog": "dap-dui-may" },
    { "id": "da-dui-may", "name": "Đá đùi máy", "equipment": "máy", "unit": "kg", "step": 5,
      "setup": ["tựa lưng", "đệm đùi"], "regions": ["gối"], "cues": ["Duỗi chậm, siết đùi trước", "Hạ xuống có kiểm soát"],
      "alternatives": ["dap-dui-may"], "catalog": "da-dui-may" },
    { "id": "moc-dui-may", "name": "Móc đùi máy ngồi", "equipment": "máy", "unit": "kg", "step": 5,
      "setup": ["tựa lưng", "đệm đùi"], "regions": ["gối"], "cues": ["Hông áp ghế", "Kéo gót về phía mông, thả chậm"],
      "alternatives": ["dap-dui-may", "goblet-squat"], "catalog": "moc-dui-may" },
    { "id": "day-nguc-may", "name": "Đẩy ngực máy", "equipment": "máy", "unit": "kg", "step": 5,
      "setup": ["ghế", "tay nắm"], "regions": ["vai", "khuỷu"], "cues": ["Bả vai ép về sau", "Đẩy ra, không khóa khuỷu"],
      "alternatives": ["day-nguc-ta-don", "ep-nguc-may"], "catalog": "day-nguc-may" },
    { "id": "ep-nguc-may", "name": "Ép ngực máy", "equipment": "máy", "unit": "kg", "step": 5,
      "setup": ["ghế", "tay nắm"], "regions": ["vai"], "cues": ["Khuỷu hơi gập, ép hai tay vào giữa", "Mở ra vừa tầm, không giật vai"],
      "alternatives": ["day-nguc-may"], "catalog": "ep-nguc-may" },
    { "id": "keo-xo-may", "name": "Kéo xô máy", "equipment": "máy", "unit": "kg", "step": 5,
      "setup": ["ghế", "đệm đùi"], "regions": ["vai", "khuỷu"], "cues": ["Kéo xuống ngực trên", "Ngực mở, không ngả người"],
      "alternatives": ["cheo-ta-don", "cheo-cap-ngoi"], "catalog": "keo-xo-may" },
    { "id": "cheo-may-ngoi", "name": "Chèo máy ngồi", "equipment": "máy", "unit": "kg", "step": 5,
      "setup": ["ghế", "đệm ngực"], "regions": ["lưng trên", "khuỷu"], "cues": ["Ngực áp đệm", "Kéo khuỷu ra sau, ép bả vai"],
      "alternatives": ["cheo-cap-ngoi", "cheo-ta-don"], "catalog": "cheo-may-ngoi" },
    { "id": "day-vai-may", "name": "Đẩy vai máy", "equipment": "máy", "unit": "kg", "step": 5,
      "setup": ["ghế"], "regions": ["vai"], "cues": ["Lưng áp đệm", "Đẩy lên, không nhún vai"],
      "alternatives": ["day-vai-ta-don"], "catalog": "day-vai-may" },
    { "id": "cheo-cap-ngoi", "name": "Chèo cáp ngồi", "equipment": "cáp", "unit": "kg", "step": 5,
      "setup": ["ghế", "tay cầm"], "regions": ["lưng trên"], "cues": ["Lưng thẳng, không ngả theo tạ", "Kéo về bụng, ép bả vai"],
      "alternatives": ["cheo-may-ngoi", "cheo-ta-don"], "catalog": "cheo-cap-ngoi" },
    { "id": "day-tay-sau-cap", "name": "Đẩy tay sau cáp", "equipment": "cáp", "unit": "kg", "step": 5,
      "setup": ["độ cao ròng rọc", "tay cầm"], "regions": ["khuỷu"], "cues": ["Khuỷu kẹp sát thân", "Duỗi hết tầm, thả chậm"],
      "alternatives": ["hit-dat"], "catalog": "day-tay-sau-cap" },
    { "id": "cuon-tay-truoc-cap", "name": "Cuốn tay trước cáp", "equipment": "cáp", "unit": "kg", "step": 5,
      "setup": ["độ cao ròng rọc"], "regions": ["khuỷu"], "cues": ["Khuỷu cố định cạnh thân", "Không vung người"],
      "alternatives": ["cuon-tay-ta-don"], "catalog": "cuon-tay-truoc-cap" },
    { "id": "goblet-squat", "name": "Goblet squat", "equipment": "tạ đơn", "unit": "kg", "step": 2,
      "setup": [], "regions": ["gối", "hông"], "cues": ["Ngực thẳng", "Gối theo mũi chân"],
      "alternatives": ["dap-dui-may"], "catalog": "goblet-squat" },
    { "id": "day-nguc-ta-don", "name": "Đẩy ngực tạ đơn trên ghế", "equipment": "tạ đơn", "unit": "kg", "step": 2,
      "setup": [], "regions": ["vai", "khuỷu"], "cues": ["Bả vai ép xuống ghế", "Hạ tạ chậm tới ngang ngực"],
      "alternatives": ["day-nguc-may"], "catalog": "day-nguc-ta-don" },
    { "id": "cheo-ta-don", "name": "Chèo tạ đơn một tay", "equipment": "tạ đơn", "unit": "kg", "step": 2,
      "setup": [], "regions": ["lưng dưới", "lưng trên"], "cues": ["Lưng phẳng, tay kia tì ghế", "Kéo khuỷu về hông"],
      "alternatives": ["cheo-may-ngoi"], "catalog": "cheo-ta-don" },
    { "id": "day-vai-ta-don", "name": "Đẩy vai tạ đơn ngồi", "equipment": "tạ đơn", "unit": "kg", "step": 2,
      "setup": [], "regions": ["vai"], "cues": ["Lưng áp tựa ghế", "Đẩy thẳng lên, không ưỡn lưng"],
      "alternatives": ["day-vai-may"], "catalog": "day-vai-ta-don" },
    { "id": "nang-ta-ngang-vai", "name": "Nâng tạ ngang vai", "equipment": "tạ đơn", "unit": "kg", "step": 2,
      "setup": [], "regions": ["vai"], "cues": ["Khuỷu hơi gập", "Nâng tới ngang vai, thả chậm"],
      "alternatives": ["day-vai-may"], "catalog": "nang-ta-ngang-vai" },
    { "id": "cuon-tay-ta-don", "name": "Cuốn tay tạ đơn", "equipment": "tạ đơn", "unit": "kg", "step": 2,
      "setup": [], "regions": ["khuỷu"], "cues": ["Khuỷu sát thân", "Cuốn lên, thả chậm"],
      "alternatives": ["cuon-tay-truoc-cap"], "catalog": "cuon-tay-ta-don" },
    { "id": "plank", "name": "Plank", "equipment": "thân người", "unit": "thân", "step": 0,
      "setup": [], "regions": ["lưng dưới", "vai"], "cues": ["Thân thẳng từ đầu tới gót", "Siết bụng, thở đều"],
      "alternatives": [], "catalog": "plank" },
    { "id": "hit-dat", "name": "Hít đất", "equipment": "thân người", "unit": "thân", "step": 0,
      "setup": [], "regions": ["vai", "cổ tay"], "cues": ["Thân thẳng, bụng siết", "Hạ ngực gần sàn"],
      "alternatives": ["day-nguc-may"], "catalog": "hit-dat" }
  ],
  "days": [
    { "id": "A", "name": "Buổi A", "items": [
      { "exercise": "dap-dui-may", "sets": 3, "reps": [10, 12], "load": 50, "restSec": 90 },
      { "exercise": "day-nguc-may", "sets": 3, "reps": [10, 12], "load": 25, "restSec": 90 },
      { "exercise": "keo-xo-may", "sets": 3, "reps": [10, 12], "load": 35, "restSec": 90 },
      { "exercise": "nang-ta-ngang-vai", "sets": 2, "reps": [12, 15], "load": 4, "restSec": 60 },
      { "exercise": "day-tay-sau-cap", "sets": 2, "reps": [12, 15], "load": 15, "restSec": 60 },
      { "exercise": "plank", "sets": 3, "sec": 30, "load": null, "restSec": 45 }
    ] },
    { "id": "B", "name": "Buổi B", "items": [
      { "exercise": "da-dui-may", "sets": 3, "reps": [12, 15], "load": 30, "restSec": 75 },
      { "exercise": "moc-dui-may", "sets": 3, "reps": [12, 15], "load": 30, "restSec": 75 },
      { "exercise": "day-vai-may", "sets": 3, "reps": [10, 12], "load": 20, "restSec": 90 },
      { "exercise": "cheo-may-ngoi", "sets": 3, "reps": [10, 12], "load": 35, "restSec": 90 },
      { "exercise": "cuon-tay-truoc-cap", "sets": 2, "reps": [12, 15], "load": 15, "restSec": 60 },
      { "exercise": "hit-dat", "sets": 3, "reps": [8, 12], "load": null, "restSec": 60 }
    ] },
    { "id": "C", "name": "Buổi C", "items": [
      { "exercise": "dap-dui-may", "sets": 3, "reps": [12, 15], "load": 50, "restSec": 90 },
      { "exercise": "ep-nguc-may", "sets": 3, "reps": [12, 15], "load": 25, "restSec": 75 },
      { "exercise": "cheo-cap-ngoi", "sets": 3, "reps": [10, 12], "load": 25, "restSec": 90 },
      { "exercise": "day-vai-ta-don", "sets": 3, "reps": [10, 12], "load": 8, "restSec": 90 },
      { "exercise": "cuon-tay-ta-don", "sets": 2, "reps": [10, 12], "load": 8, "restSec": 60 },
      { "exercise": "plank", "sets": 3, "sec": 30, "load": null, "restSec": 45 }
    ] }
  ]
}
\`\`\``;

/** Số ngày trước hôm nay của 4 buổi mẫu: buổi gần nhất cách 2 ngày, không buổi nào bị tính là nghỉ dài. */
const DAYS_AGO = [9, 7, 4, 2];

/**
 * Nhật ký một bài của buổi mẫu: bài đầu mỗi buổi đủ đỉnh khoảng lần (để buổi sau có lý do "Tăng"), bài khác hụt dần một lần
 * mỗi hiệp; bài giữ thì đủ số giây. Còn sức vừa phải.
 */
function demoLog(t: Target, first: boolean): ExerciseLog {
  const sets = Array.from({ length: t.sets }, (_, i) => {
    const reps = t.reps ? (first ? t.reps[1] : Math.max(t.reps[0], t.reps[1] - 1 - i)) : (t.sec ?? 30);
    return { reps, load: t.load, done: true };
  });
  return { exercise: t.exercise, planned: t.planned, sets, effort: 1 };
}

/** Dựng toàn bộ dữ liệu mẫu theo ngày `today` (không lưu). */
export function demoData(today: string): HealthExport {
  const parsed = parsePlan(SAMPLE_1A);
  if (!parsed.ok) throw new Error(`Mẫu 1a không đọc được: ${parsed.errors.map((e) => e.message).join('; ')}`);
  const plan = parsed.plan;
  const planId = 'demo-plan';
  const sessions: Session[] = [];
  DAYS_AGO.forEach((ago, k) => {
    const date = addDays(today, -ago);
    const next = nextSession(plan, sessions, { kind: 'khỏe' }, date);
    const startedAt = new Date(`${date}T18:00:00`).getTime();
    sessions.push({
      id: `demo-${k + 1}`,
      planId,
      index: next.index,
      date,
      readiness: { kind: 'khỏe' },
      exercises: next.targets.map((t, i) => demoLog(t, i === 0)),
      status: 'xong',
      startedAt,
      finishedAt: startedAt + 50 * 60_000,
    });
  });
  return {
    format: HEALTH_EXPORT_FORMAT,
    version: HEALTH_EXPORT_VERSION,
    plans: [{ id: planId, plan, importedAt: new Date(`${addDays(today, -10)}T20:00:00`).getTime(), active: true }],
    sessions,
    current: null,
    metrics: [
      { id: 'demo-kg-1', date: addDays(today, -9), kg: 72.4 },
      { id: 'demo-kg-2', date: addDays(today, -5), kg: 72 },
      { id: 'demo-kg-3', date: addDays(today, -1), kg: 71.8 },
    ],
    setups: [
      { exercise: 'dap-dui-may', values: { ghế: '5', 'tựa lưng': '3' } },
      { exercise: 'da-dui-may', values: { 'tựa lưng': '4', 'đệm đùi': '2' } },
    ],
  };
}

/** Lưu dữ liệu mẫu nếu kho còn trống. Trả true khi đã lưu. */
export async function seedDemo(today: string, store: HealthStore = healthStore): Promise<boolean> {
  if (store.plans().length > 0 || store.metrics().length > 0) return false;
  await store.importAll(demoData(today));
  return true;
}
