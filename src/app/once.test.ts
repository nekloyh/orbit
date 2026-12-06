import { describe, expect, it, vi } from 'vitest';
import { onceGuard } from './once';

describe('v0.16.3 khóa một việc ghi', () => {
  it('chạm hai lần trong lúc đang ghi: chỉ chạy một lần, xong thì vẫn khóa (lớp sắp đóng)', async () => {
    const busy: boolean[] = [];
    const run = onceGuard((b) => busy.push(b), () => undefined);
    let release!: () => void;
    const job = vi.fn(() => new Promise<void>((r) => (release = r)));
    const first = run(job);
    expect(await run(job)).toBe(false);
    release();
    expect(await first).toBe(true);
    expect(await run(job)).toBe(false);
    expect(job).toHaveBeenCalledTimes(1);
    expect(busy).toEqual([true]);
  });

  it('lỗi thì báo, mở khóa để thử lại', async () => {
    const errors: unknown[] = [];
    const busy: boolean[] = [];
    const run = onceGuard((b) => busy.push(b), (e) => errors.push(e));
    const boom = new Error('QuotaExceededError');
    expect(await run(() => Promise.reject(boom))).toBe(false);
    expect(errors).toEqual([boom]);
    expect(busy).toEqual([true, false]);
    expect(await run(() => Promise.resolve())).toBe(true);
  });
});
