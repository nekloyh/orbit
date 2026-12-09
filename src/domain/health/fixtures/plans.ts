/** File mẫu cho test bộ đọc lịch tập (plan.test.ts): một lịch đủ trường và một lịch tối thiểu, dạng đối tượng để test sửa từng chỗ. */

export const SVG_OK = "<svg viewBox='0 0 240 140'><rect x='10' y='10' width='50' height='20'/></svg>";

export const fullPlan = () => ({
  format: 'orbit.workout',
  version: 1,
  title: 'Toàn thân 3 buổi trên máy',
  weeks: 6,
  startDate: '2026-12-14',
  schedule: { daysPerWeek: 3, weekdays: [1, 3, 5] },
  deloadWeeks: [5],
  notes: 'Khởi động 5 phút trước mỗi buổi.',
  exercises: [
    {
      id: 'dap-dui-may',
      name: 'Đạp đùi máy',
      equipment: 'máy',
      unit: 'kg',
      step: 5,
      setup: ['ghế'],
      regions: ['gối', 'hông'],
      cues: ['Lưng áp đệm', 'Không khóa gối'],
      alternatives: ['hack-squat-may'],
      catalog: 'dap-dui-may',
    },
    {
      id: 'hack-squat-may',
      name: 'Hack squat máy',
      equipment: 'máy',
      unit: 'kg',
      step: 5,
      setup: ['đệm vai'],
      regions: ['gối', 'hông', 'lưng dưới'],
      cues: ['Gót chân bám sàn'],
      alternatives: ['dap-dui-may'],
    },
    {
      id: 'keo-xo-may',
      name: 'Kéo xô máy',
      equipment: 'máy',
      unit: 'nấc',
      step: 1,
      setup: ['ghế', 'đệm đùi'],
      regions: ['vai', 'khuỷu'],
      cues: ['Kéo về ngực trên'],
      alternatives: ['cheo-ta-don'],
      image: SVG_OK,
    },
    {
      id: 'cheo-ta-don',
      name: 'Chèo tạ đơn',
      equipment: 'tạ đơn',
      unit: 'kg',
      step: 2,
      setup: [],
      regions: ['lưng trên', 'khuỷu'],
      cues: ['Kéo khuỷu về hông'],
      alternatives: ['keo-xo-may'],
    },
    {
      id: 'plank',
      name: 'Plank',
      equipment: 'thân người',
      unit: 'thân',
      step: 0,
      setup: [],
      regions: ['lưng dưới'],
      cues: ['Thân thẳng'],
      alternatives: [],
      next: 'plank-nang-chan',
      image: 'same',
    },
    {
      id: 'plank-nang-chan',
      name: 'Plank nâng chân',
      equipment: 'thân người',
      unit: 'thân',
      step: 0,
      setup: [],
      regions: ['lưng dưới', 'hông'],
      cues: ['Hông không xoay'],
      alternatives: [],
    },
  ],
  days: [
    {
      id: 'A',
      name: 'Buổi A',
      items: [
        { exercise: 'dap-dui-may', sets: 3, reps: [10, 12], load: 60, restSec: 120 },
        { exercise: 'keo-xo-may', sets: 3, reps: [10, 12], load: 7, restSec: 90 },
        { exercise: 'plank', sets: 3, sec: 40, load: null, restSec: 60 },
      ],
    },
    {
      id: 'B',
      name: 'Buổi B',
      items: [
        { exercise: 'hack-squat-may', sets: 3, reps: [8, 10], load: 40, restSec: 120 },
        { exercise: 'cheo-ta-don', sets: 3, reps: [10, 12], load: 14, restSec: 90 },
        { exercise: 'plank', sets: 3, sec: 45, load: null, restSec: 60 },
      ],
    },
  ],
});

export const minimalPlan = () => ({
  format: 'orbit.workout',
  version: 1,
  title: 'Một bài',
  weeks: 4,
  startDate: '2026-12-14',
  schedule: { daysPerWeek: 2 },
  exercises: [{ id: 'chong-day', name: 'Chống đẩy', equipment: 'thân người', unit: 'thân' }],
  days: [{ id: 'A', items: [{ exercise: 'chong-day', sets: 3, reps: 10, restSec: 60 }] }],
});

export const pretty = (o: unknown) => JSON.stringify(o, null, 2);
