import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportBackup, importBackup, parseBackupText } from '../db/backup';
import * as repo from '../db/repo';
import { db } from '../db/schema';
import fixture from '../db/fixtures/backup-v1.json';
import { aiAvailable, askAI, checkKey, deleteKey, enableNewAiFeatures, getKey, getAiSettings, pruneAi, saveKey, transcribe, usageToday } from './client';
import { DEFAULT_AI, estimateTokens } from './openai';

const KEY = 'sk-test-0000000000000000000000000000abcd';
const ALL_ON = { parse: true, categorize: true, review: true, ask: true, habits: true, photo: true, voice: true };

type FetchArgs = [string, RequestInit | undefined];

function okChat(content: unknown, total = 420) {
  return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }], usage: { total_tokens: total } }), { status: 200 });
}

const req = (over: Partial<Parameters<typeof askAI>[0]> = {}) => ({
  feature: 'parse' as const,
  system: 'Tách câu.',
  user: 'phở 45',
  schemaName: 'parse',
  schema: { type: 'object' },
  accept: (d: unknown) => ((d as { items?: unknown[] }).items ? (d as { items: unknown[] }) : null),
  ...over,
});

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  await repo.wipeAllData();
  await repo.ensureSeed();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('A-02 cổng gọi AI', () => {
  it('chưa có key hoặc công tắc tắt: không gọi mạng', async () => {
    expect(await askAI(req())).toEqual({ ok: false, reason: 'no-key' });
    await saveKey(KEY);
    expect(await askAI(req())).toEqual({ ok: false, reason: 'off' }); // mặc định tắt
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('gọi đúng địa chỉ, đúng model nhỏ, cộng token vào bộ đếm ngày', async () => {
    await saveKey(KEY);
    await repo.updateSettings({ ai: { ...DEFAULT_AI, features: ALL_ON } });
    fetchMock.mockResolvedValueOnce(okChat({ items: [1] }, 450));
    const r = await askAI(req());
    expect(r).toEqual({ ok: true, data: { items: [1] }, model: 'gpt-5.4-mini', tokens: 450, cached: false, user: 'phở 45' });
    const [url, init] = fetchMock.mock.calls[0] as FetchArgs;
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`);
    expect(JSON.parse(String(init?.body))).toMatchObject({ model: 'gpt-5.4-mini', reasoning_effort: 'none', store: false });
    expect(await usageToday('small')).toBe(450);
    expect(await usageToday('large')).toBe(0);
  });

  it('nhận xét dùng model lớn và bộ đếm riêng', async () => {
    await saveKey(KEY);
    await repo.updateSettings({ ai: { ...DEFAULT_AI, features: ALL_ON } });
    fetchMock.mockResolvedValueOnce(okChat({ items: [] }, 1_200));
    const r = await askAI(req({ feature: 'review' }));
    expect(r.ok && r.model).toBe('gpt-5');
    expect(await usageToday('large')).toBe(1_200);
  });

  it('hết hạn mức ngày: không gọi, trả "limit"', async () => {
    await saveKey(KEY);
    await repo.updateSettings({ ai: { ...DEFAULT_AI, smallLimit: 50_000, features: ALL_ON } });
    fetchMock.mockResolvedValue(okChat({ items: [] }, 49_500));
    expect((await askAI(req())).ok).toBe(true);
    expect(await askAI(req())).toEqual({ ok: false, reason: 'limit' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('lỗi HTTP, mất mạng, kết quả sai dạng: trả lý do, không ném lỗi', async () => {
    await saveKey(KEY);
    await repo.updateSettings({ ai: { ...DEFAULT_AI, features: ALL_ON } });
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 401 }));
    expect(await askAI(req())).toEqual({ ok: false, reason: 'auth' });
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    expect(await askAI(req())).toEqual({ ok: false, reason: 'http' });
    fetchMock.mockRejectedValueOnce(new TypeError('Load failed'));
    expect(await askAI(req())).toEqual({ ok: false, reason: 'offline' });
    fetchMock.mockResolvedValueOnce(okChat({ wrong: true }, 100));
    expect(await askAI(req())).toEqual({ ok: false, reason: 'invalid', tokens: 100 });
    expect(await usageToday('small')).toBe(100); // token đã tốn vẫn được đếm
    fetchMock.mockResolvedValueOnce(new Response('{"choices":', { status: 200 }));
    expect(await askAI(req())).toEqual({ ok: false, reason: 'invalid' });
    expect(await usageToday('small')).toBe(100 + estimateTokens('Tách câu.phở 45', 1_200));
  });

  it('quá 20 giây thì hủy, trả "timeout"', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      await saveKey(KEY);
      await repo.updateSettings({ ai: { ...DEFAULT_AI, features: ALL_ON } });
      fetchMock.mockImplementationOnce(
        (_url: string, init?: RequestInit) =>
          new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
      );
      const pending = askAI(req());
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
      await vi.advanceTimersByTimeAsync(20_000);
      expect(await pending).toEqual({ ok: false, reason: 'timeout' });
      // OpenAI vẫn tính token của yêu cầu đã gửi: cộng phần ước lượng vào bộ đếm.
      expect(await usageToday('small')).toBe(estimateTokens('Tách câu.phở 45', 1_200));
    } finally {
      vi.useRealTimers();
    }
  });

  it('v0.16.3: bấm Hủy giữa chừng thì dừng lời gọi, trả "cancelled", không chờ đủ 20 giây', async () => {
    await saveKey(KEY);
    await repo.updateSettings({ ai: { ...DEFAULT_AI, features: ALL_ON } });
    fetchMock.mockImplementationOnce(
      (_url: string, init?: RequestInit) =>
        new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
    );
    const stop = new AbortController();
    const pending = askAI(req({ signal: stop.signal }));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    stop.abort();
    expect(await pending).toEqual({ ok: false, reason: 'cancelled' });
    // Đã hủy trước khi gọi thì không gọi.
    expect(await askAI(req({ signal: stop.signal }))).toEqual({ ok: false, reason: 'cancelled' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('v0.16.3: 429 hết tiền khác 429 gọi dày; 404 model không có', async () => {
    await saveKey(KEY);
    await repo.updateSettings({ ai: { ...DEFAULT_AI, features: ALL_ON } });
    const fail = (status: number, code: string, type = 'invalid_request_error') => new Response(JSON.stringify({ error: { code, type, message: '' } }), { status });
    fetchMock.mockResolvedValueOnce(fail(429, 'insufficient_quota', 'insufficient_quota'));
    expect(await askAI(req())).toEqual({ ok: false, reason: 'quota' });
    fetchMock.mockResolvedValueOnce(fail(429, 'rate_limit_exceeded', 'requests'));
    expect(await askAI(req())).toEqual({ ok: false, reason: 'rate' });
    fetchMock.mockResolvedValueOnce(fail(404, 'model_not_found'));
    expect(await askAI(req())).toEqual({ ok: false, reason: 'model' });
    fetchMock.mockResolvedValueOnce(new Response('lỗi', { status: 401 }));
    expect(await askAI(req())).toEqual({ ok: false, reason: 'auth' });
  });

  it('lưu đệm theo khóa: lần sau không gọi lại; "Viết lại" thì gọi', async () => {
    await saveKey(KEY);
    await repo.updateSettings({ ai: { ...DEFAULT_AI, features: ALL_ON } });
    fetchMock.mockResolvedValue(okChat({ items: ['a'] }, 300));
    await askAI(req({ cacheKey: 'parse:phở' }));
    const again = await askAI(req({ cacheKey: 'parse:phở' }));
    expect(again).toMatchObject({ ok: true, cached: true, tokens: 300, user: 'phở 45' }); // "Vì sao?" hiện lại đúng nội dung đã gửi
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await askAI(req({ cacheKey: 'parse:phở', refresh: true }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('kiểm tra key gọi GET /v1/models', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: 'gpt-5' }, { id: 'gpt-5-mini' }] }), { status: 200 }));
    expect(await checkKey(KEY)).toEqual({ ok: true, models: ['gpt-5', 'gpt-5-mini'] });
    expect((fetchMock.mock.calls[0] as FetchArgs)[0]).toBe('https://api.openai.com/v1/models');
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 401 }));
    expect(await checkKey(KEY)).toEqual({ ok: false, reason: 'auth' });
  });

  it('dọn lưu đệm và bộ đếm cũ', async () => {
    const now = new Date('2026-12-01T09:00:00').getTime();
    await db.aiCache.bulkPut([
      { key: 'old', feature: 'categorize', value: 1, model: 'm', tokens: 1, createdAt: now - 200 * 86_400_000 },
      { key: 'new', feature: 'categorize', value: 1, model: 'm', tokens: 1, createdAt: now },
    ]);
    await db.aiUsage.bulkPut([
      { id: '2026-08-01:small', date: '2026-08-01', tier: 'small', tokens: 5, calls: 1 },
      { id: '2026-11-30:small', date: '2026-11-30', tier: 'small', tokens: 5, calls: 1 },
    ]);
    await pruneAi(now);
    expect((await db.aiCache.toArray()).map((c) => c.key)).toEqual(['new']);
    expect((await db.aiUsage.toArray()).map((u) => u.date)).toEqual(['2026-11-30']);
  });
});

describe('D-77 ảnh và giọng nói', () => {
  it('ảnh đi kèm trong nội dung người dùng, ước lượng cộng thêm token ảnh, không lưu đệm', async () => {
    await saveKey(KEY);
    await repo.updateSettings({ ai: { ...DEFAULT_AI, features: ALL_ON } });
    fetchMock.mockResolvedValueOnce(okChat({ items: [1] }, 1_400));
    const r = await askAI(req({ feature: 'photo', image: 'data:image/jpeg;base64,AAAA', cacheKey: 'khong-luu' }));
    expect(r.ok).toBe(true);
    const body = JSON.parse(String((fetchMock.mock.calls[0] as FetchArgs)[1]?.body));
    expect(body.messages[1].content).toEqual([
      { type: 'text', text: 'phở 45' },
      { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,AAAA' } },
    ]);
    expect(await db.aiCache.count()).toBe(0);
    expect(await usageToday('small')).toBe(1_400);
  });

  it('chuyển giọng nói: công tắc riêng, gửi multipart tiếng Việt, cộng token, chữ rỗng là không đọc được', async () => {
    const clip = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mp4' });
    await saveKey(KEY);
    await repo.updateSettings({ ai: { ...DEFAULT_AI, features: { ...ALL_ON, voice: false } } });
    expect(await transcribe(clip, 'noi.m4a')).toEqual({ ok: false, reason: 'off' });
    await repo.updateSettings({ ai: { ...DEFAULT_AI, features: ALL_ON } });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ text: ' phở 45 nghìn ', usage: { total_tokens: 116 } }), { status: 200 }));
    expect(await transcribe(clip, 'noi.m4a')).toEqual({ ok: true, text: 'phở 45 nghìn', tokens: 116 });
    const [url, init] = fetchMock.mock.calls[0] as FetchArgs;
    expect(url).toBe('https://api.openai.com/v1/audio/transcriptions');
    const form = init?.body as FormData;
    expect([form.get('model'), form.get('language')]).toEqual(['gpt-4o-mini-transcribe', 'vi']);
    expect((form.get('file') as File).name).toBe('noi.m4a');
    expect((init?.headers as Record<string, string>)['Content-Type']).toBeUndefined();
    expect(await usageToday('small')).toBe(116);
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ text: '' }), { status: 200 }));
    expect(await transcribe(clip, 'noi.m4a')).toEqual({ ok: false, reason: 'invalid' });
    fetchMock.mockResolvedValueOnce(new Response('{}', { status: 401 }));
    expect(await transcribe(clip, 'noi.m4a')).toEqual({ ok: false, reason: 'auth' });
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: 'insufficient_quota', type: 'insufficient_quota' } }), { status: 429 }));
    expect(await transcribe(clip, 'noi.m4a')).toEqual({ ok: false, reason: 'quota' });
  });

  it('v0.16.3: chuyển giọng nói có phản hồi nhưng phần thân treo thì vẫn hủy sau 20 giây', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const clip = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/mp4' });
      await saveKey(KEY);
      await repo.updateSettings({ ai: { ...DEFAULT_AI, features: ALL_ON } });
      // Phản hồi tới ngay, nhưng đọc thân chỉ xong khi bị hủy.
      fetchMock.mockImplementationOnce((_url: string, init?: RequestInit) =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () => new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))),
        }),
      );
      const pending = transcribe(clip, 'noi.m4a');
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
      await vi.advanceTimersByTimeAsync(20_000);
      expect(await pending).toEqual({ ok: false, reason: 'timeout' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('D-38 tính năng AI mới sau khi cập nhật', () => {
  const V02 = { parse: true, categorize: false, review: true };
  const setV02 = async (features: Record<string, boolean>) => {
    const s = await db.settings.get('app');
    await db.settings.put({ ...s!, ai: { ...DEFAULT_AI, features: features as typeof ALL_ON } });
  };

  it('đã có key và đang dùng AI: bật sẵn tính năng mới, giữ nguyên công tắc cũ', async () => {
    await saveKey(KEY);
    await setV02(V02);
    await enableNewAiFeatures();
    // Đọc ảnh, giọng nói không tự bật (D-77).
    expect((await getAiSettings()).features).toEqual({ parse: true, categorize: false, review: true, ask: true, habits: true, photo: false, voice: false });
  });

  it('D-77: máy còn giữ model nhỏ mặc định cũ thì chuyển sang mặc định mới; model tự chọn khác thì giữ', async () => {
    await saveKey(KEY);
    const s = await db.settings.get('app');
    await db.settings.put({ ...s!, ai: { ...DEFAULT_AI, smallModel: 'gpt-5-mini', features: { ...ALL_ON, photo: false, voice: false } } });
    await enableNewAiFeatures();
    expect((await getAiSettings()).smallModel).toBe('gpt-5.4-mini');
    expect((await getAiSettings()).features.photo).toBe(false);
    await db.settings.put({ ...s!, ai: { ...DEFAULT_AI, smallModel: 'gpt-4.1-mini', features: ALL_ON } });
    await enableNewAiFeatures();
    expect((await getAiSettings()).smallModel).toBe('gpt-4.1-mini');
  });

  it('chưa có key, hoặc đã tắt hết, hoặc đã có công tắc: không đổi', async () => {
    await setV02(V02);
    await enableNewAiFeatures();
    expect((await getAiSettings()).features.ask).toBe(false);
    await saveKey(KEY);
    await setV02({ parse: false, categorize: false, review: false });
    await enableNewAiFeatures();
    expect((await getAiSettings()).features.ask).toBe(false);
    await setV02({ ...ALL_ON, ask: false });
    await enableNewAiFeatures();
    expect((await getAiSettings()).features.ask).toBe(false);
  });
});

describe('Bảo mật key (SPEC-v0.2 §3)', () => {
  it('key không nằm trong file sao lưu; khôi phục không xóa key; xóa toàn bộ dữ liệu xóa key', async () => {
    await saveKey(KEY);
    await repo.updateSettings({ ai: { ...DEFAULT_AI, features: ALL_ON } });
    await db.aiUsage.put({ id: '2026-12-01:small', date: '2026-12-01', tier: 'small', tokens: 9, calls: 1 });
    const file = await exportBackup();
    const text = JSON.stringify(file);
    expect(text).not.toContain(KEY);
    expect(text).not.toContain('abcd');
    expect(text).toContain('"smallModel":"gpt-5.4-mini"'); // cài đặt AI (không có key) vẫn được sao lưu
    await importBackup(parseBackupText(text));
    expect(await getKey()).toBe(KEY);
    expect(await db.aiUsage.count()).toBe(1);
    await repo.wipeAllData();
    expect(await getKey()).toBeNull();
    expect(await db.aiUsage.count()).toBe(0);
  });

  it('khôi phục file không có cài đặt AI (file v0.1) thì giữ cài đặt AI của máy', async () => {
    await saveKey(KEY);
    await repo.updateSettings({ ai: { ...DEFAULT_AI, smallLimit: 100_000, features: ALL_ON } });
    await importBackup(parseBackupText(JSON.stringify(fixture)));
    expect(await aiAvailable('parse')).toBe(true);
    expect((await repo.getSettings()).ai?.smallLimit).toBe(100_000);
    expect(await db.transactions.count()).toBeGreaterThan(0);
  });

  it('xóa key', async () => {
    await saveKey(` ${KEY} `);
    expect(await getKey()).toBe(KEY);
    await deleteKey();
    expect(await getKey()).toBeNull();
  });
});
