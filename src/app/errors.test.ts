import { afterEach, describe, expect, it, vi } from 'vitest';
import { isChunkLoadError, isNoise, onAppError, quietGate, reportAppError } from './errors';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('v0.16.3 lỗi không ai bắt', () => {
  it('chỉ lỗi tải gói mới là lỗi "Kiểm tra mạng"', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/orbit/assets/Plan-1.js'))).toBe(true);
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module: https://x/a.js'))).toBe(true);
    expect(isChunkLoadError(Object.assign(new Error('Loading chunk 3 failed'), { name: 'ChunkLoadError' }))).toBe(true);
    expect(isChunkLoadError(new TypeError("Cannot read properties of null (reading 'length')"))).toBe(false);
    expect(isChunkLoadError(new Error('Không tìm thấy khoản vay'))).toBe(false);
    expect(isChunkLoadError('Failed to fetch dynamically imported module')).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });

  it('gộp lỗi lặp lại: tối đa một lần trong khoảng chờ', () => {
    const open = quietGate(10_000);
    expect(open(0)).toBe(true);
    expect(open(3_000)).toBe(false);
    expect(open(9_999)).toBe(false);
    expect(open(10_000)).toBe(true);
    expect(open(10_001)).toBe(false);
  });

  it('báo lên thanh thông báo một lần cho nhiều lỗi liền nhau; lỗi vô hại của trình duyệt chỉ ghi console', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const heard = vi.fn();
    const off = onAppError(heard);
    expect(isNoise(new Error('ResizeObserver loop completed with undelivered notifications.'))).toBe(true);
    reportAppError(new Error('ResizeObserver loop completed with undelivered notifications.'));
    expect(heard).not.toHaveBeenCalled();
    reportAppError(new Error('a'));
    reportAppError(new Error('b'));
    expect(heard).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledTimes(3);
    off();
  });
});
