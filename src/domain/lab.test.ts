import { describe, expect, it } from 'vitest';
import {
  type ColdRun,
  type ScrollRun,
  coldStartSummary,
  emptyResults,
  formatResults,
  frameStats,
  intervals,
  keepRecent,
  median,
  ms,
  percentile,
  refreshPeriod,
  scrollSmooth,
  scrollVerdict,
} from './lab';

/** Mốc khung đều đặn `n` khoảng, chu kỳ `p` ms, chèn thêm các khung trễ ở vị trí cho trước. */
function frames(n: number, p: number, late: Record<number, number> = {}): number[] {
  const out = [0];
  for (let i = 0; i < n; i++) out.push(out.at(-1)! + (late[i] ?? p));
  return out;
}

const run = (o: Partial<ColdRun>): ColdRun => ({ at: 0, screen: 'overview', shownMs: 1000, settledMs: 1500, firstAfterInstall: false, dataset: '20000', ...o });

describe('median, percentile', () => {
  it('trung vị lẻ, chẵn, rỗng', () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNaN();
  });
  it('không đổi mảng gốc', () => {
    const xs = [3, 1, 2];
    median(xs);
    percentile(xs, 50);
    expect(xs).toEqual([3, 1, 2]);
  });
  it('phân vị hạng gần nhất', () => {
    const xs = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(xs, 95)).toBe(95);
    expect(percentile(xs, 100)).toBe(100);
    expect(percentile(xs, 0)).toBe(1);
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 95)).toBeNaN();
  });
});

describe('frameStats', () => {
  it('60 Hz đều: không khung trễ, mượt', () => {
    const s = frameStats(frames(300, 16.67));
    expect(s.frames).toBe(300);
    expect(s.hz).toBeCloseTo(60, 0);
    expect(s.lateRatio).toBe(0);
    expect(scrollSmooth(s)).toBe(true);
  });
  it('khung trễ là lớn hơn 1,5 chu kỳ; dùng chu kỳ đo lúc rảnh', () => {
    const late = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [i * 10, 34]));
    const s = frameStats(frames(300, 16.67, late), 16.67);
    expect(s.lateRatio).toBeCloseTo(0.1, 5);
    expect(s.maxMs).toBe(34);
    expect(scrollSmooth(s)).toBe(false);
    // 25 ms = 1,5 chu kỳ: chưa tính là trễ
    expect(frameStats(frames(10, 16.67, { 3: 25 }), 16.67).lateRatio).toBe(0);
  });
  it('một khung dài quá 100 ms là chưa mượt dù tỉ lệ trễ thấp', () => {
    const s = frameStats(frames(300, 16.67, { 150: 140 }), 16.67);
    expect(s.lateRatio).toBeLessThan(0.05);
    expect(scrollSmooth(s)).toBe(false);
  });
  it('p95, trung vị; không có khung thì chưa mượt', () => {
    const s = frameStats(frames(100, 10, { 0: 50, 1: 40, 2: 30, 3: 20, 4: 15, 5: 12 }), 10);
    expect(s.medianMs).toBe(10);
    expect(s.p95Ms).toBe(12);
    expect(scrollSmooth(frameStats([0]))).toBe(false);
  });
  it('intervals và chu kỳ màn hình', () => {
    expect(intervals([0, 8, 16, 33])).toEqual([8, 8, 17]);
    expect(refreshPeriod([0, 8.3, 16.6, 24.9, 40])).toBeCloseTo(8.3, 5);
  });
});

describe('keepRecent', () => {
  it('mới nhất ở đầu, giữ 10 lần', () => {
    let xs: number[] = [];
    for (let i = 1; i <= 12; i++) xs = keepRecent(xs, i);
    expect(xs).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
  });
});

describe('cổng', () => {
  it('khởi động nguội: trung vị tới lúc yên, bỏ lần đầu sau khi cài và màn chào', () => {
    const runs = [run({ settledMs: 2000 }), run({ settledMs: 2400 }), run({ settledMs: 9000, firstAfterInstall: true }), run({ screen: 'onboarding', settledMs: 9000 })];
    const c = coldStartSummary(runs);
    expect(c.n).toBe(2);
    expect(c.settledMs).toBe(2200);
    expect(c.verdict).toBe('pass');
    expect(c.first?.settledMs).toBe(9000);
    expect(coldStartSummary([run({ settledMs: 2500 })]).verdict).toBe('fail');
    expect(coldStartSummary([]).verdict).toBe('none');
  });
  it('khởi động nguội: chỉ trộn các lần cùng bộ dữ liệu với lần gần nhất', () => {
    const c = coldStartSummary([run({ set: '20000', settledMs: 3000 }), run({ set: 'thật', settledMs: 500 }), run({ set: '20000', settledMs: 2800 })]);
    expect(c.n).toBe(2);
    expect(c.settledMs).toBe(2900);
    expect(c.verdict).toBe('fail');
  });
  it('cuộn: xét lần gần nhất', () => {
    const ok: ScrollRun = { ...frameStats(frames(300, 16.67), 16.67), at: 1, dataset: '20000', rows: 20000 };
    const bad: ScrollRun = { ...frameStats(frames(300, 16.67, { 5: 300 }), 16.67), at: 2, dataset: '20000', rows: 20000 };
    expect(scrollVerdict([ok, bad])).toBe('pass');
    expect(scrollVerdict([bad, ok])).toBe('fail');
    expect(scrollVerdict([])).toBe('none');
  });
});

describe('formatResults', () => {
  it('có mọi khối và cổng; số trống hiện —', () => {
    const r = emptyResults();
    r.cold = [run({ shownMs: 1234.4, settledMs: 1800 }), run({ firstAfterInstall: true, settledMs: 4000 })];
    r.save = [{ at: 0, ms: 41.2, dataset: '20000' }];
    r.speech = [{ sentence: 'phở 45k', heard: 'phở 45 ca', ok: false }];
    r.device = { model: 'SM-G965F', android: '10', sdk: 29, webView: '131.0', totalRam: 6 * 1024 ** 3 };
    const t = formatResults(r, { version: '0.16.0', now: new Date('2026-12-06T00:00:00Z') });
    expect(t).toContain('SM-G965F · Android 10 (SDK 29) · WebView 131.0');
    expect(t).toContain('RAM: 6,00 GB');
    expect(t).toContain('[Khởi động nguội] cổng < 2.500 ms (trung vị tới lúc yên): ĐẠT');
    expect(t).toContain('hiện 1.234 ms');
    expect(t).toContain('LẦN ĐẦU SAU KHI CÀI');
    expect(t).toContain('[Lưu → thông báo] trung vị 1 lần: 41 ms');
    expect(t).toContain('[Cuộn Giao dịch]');
    expect(t).toContain('chưa đo');
    expect(t).toContain('0/1 câu đúng');
    expect(t).toContain('S "phở 45k" → "phở 45 ca"');
    expect(ms(NaN)).toBe('—');
  });
});
