import { describe, expect, it } from 'vitest';
import { DEFAULT_AI, FEATURE_TIER, chatBody, estimateTokens, failFromResponse, looksLikeKey, maskKey, readChat, reasoningEffort, withinLimit } from './openai';

describe('A-02 dựng yêu cầu', () => {
  it('mức suy luận thấp nhất theo họ model', () => {
    expect(reasoningEffort('gpt-5-mini')).toBe('minimal');
    expect(reasoningEffort('gpt-5-nano')).toBe('minimal');
    expect(reasoningEffort('gpt-5')).toBe('minimal');
    expect(reasoningEffort('gpt-5.4-mini')).toBe('none');
    expect(reasoningEffort('gpt-5.1')).toBe('none');
    expect(reasoningEffort('gpt-4.1-mini')).toBeUndefined();
    expect(reasoningEffort('gpt-4.1')).toBeUndefined();
  });

  it('thân yêu cầu có JSON Schema chặt, giới hạn token ra, không lưu phía OpenAI', () => {
    const body = chatBody({ model: 'gpt-5-mini', tier: 'small', system: 'S', user: 'U', schemaName: 'parse', schema: { type: 'object' }, maxTokens: 800 });
    expect(body).toEqual({
      model: 'gpt-5-mini',
      messages: [
        { role: 'system', content: 'S' },
        { role: 'user', content: 'U' },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'parse', strict: true, schema: { type: 'object' } } },
      max_completion_tokens: 800,
      store: false,
      reasoning_effort: 'minimal',
    });
    expect(chatBody({ model: 'gpt-4.1-mini', tier: 'small', system: '', user: '', schemaName: 'x', schema: {}, maxTokens: 1 })).not.toHaveProperty('reasoning_effort');
  });

  it('tác vụ nhỏ dùng model nhỏ, nhận xét dùng model lớn; mặc định tắt mọi tính năng', () => {
    expect(FEATURE_TIER.parse).toBe('small');
    expect(FEATURE_TIER.categorize).toBe('small');
    expect(FEATURE_TIER.review).toBe('large');
    expect(Object.values(DEFAULT_AI.features).every((v) => v === false)).toBe(true);
  });
});

describe('A-02 đọc kết quả và đếm token', () => {
  it('lấy JSON và tổng token (gồm token suy luận)', () => {
    const r = readChat({ choices: [{ message: { content: '{"items":[]}' } }], usage: { prompt_tokens: 300, completion_tokens: 150, total_tokens: 450 } });
    expect(r).toEqual({ ok: true, data: { items: [] }, tokens: 450 });
  });

  it('không có total_tokens thì cộng vào + ra', () => {
    expect(readChat({ choices: [{ message: { content: '{}' } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }).tokens).toBe(15);
  });

  it('nội dung rỗng, từ chối, JSON hỏng: không dùng được nhưng vẫn đếm token đã tốn', () => {
    expect(readChat({ choices: [{ message: { content: null, refusal: 'no' } }], usage: { total_tokens: 99 } })).toEqual({ ok: false, reason: 'invalid', tokens: 99 });
    expect(readChat({ choices: [{ message: { content: '{"a":' } }], usage: { total_tokens: 7 } })).toEqual({ ok: false, reason: 'invalid', tokens: 7 });
    expect(readChat(null)).toEqual({ ok: false, reason: 'invalid', tokens: 0 });
  });

  it('hạn mức ngày: tính cả phần ước lượng của lần gọi này', () => {
    expect(withinLimit(0, 1_000, 300_000)).toBe(true);
    expect(withinLimit(299_500, 1_000, 300_000)).toBe(false);
    expect(withinLimit(0, 1, 0)).toBe(false);
    expect(estimateTokens('a'.repeat(300), 800)).toBe(900);
  });

  it('mã lỗi HTTP', () => {
    expect(failFromResponse(401)).toBe('auth');
    expect(failFromResponse(403)).toBe('auth');
    expect(failFromResponse(429)).toBe('rate');
    expect(failFromResponse(500)).toBe('http');
  });

  it('v0.16.3: đọc error.code để nói đúng lỗi (hết tiền, model không dùng được, key sai)', () => {
    const body = (code: string, type = 'invalid_request_error', message = '') => ({ error: { code, type, message } });
    expect(failFromResponse(429, body('insufficient_quota', 'insufficient_quota'))).toBe('quota');
    expect(failFromResponse(429, { error: { code: null, type: 'insufficient_quota', message: 'You exceeded your current quota' } })).toBe('quota');
    expect(failFromResponse(400, body('billing_hard_limit_reached'))).toBe('quota');
    expect(failFromResponse(429, body('rate_limit_exceeded', 'requests'))).toBe('rate');
    expect(failFromResponse(404, body('model_not_found'))).toBe('model');
    expect(failFromResponse(403, body('', 'invalid_request_error', 'The model `gpt-9` does not exist or you do not have access to it.'))).toBe('model');
    expect(failFromResponse(401, body('invalid_api_key'))).toBe('auth');
    expect(failFromResponse(500, null)).toBe('http');
  });
});

describe('A-01 key', () => {
  it('chỉ hiện 4 ký tự cuối', () => {
    expect(maskKey('sk-test-0000000000000000000000000000abcd')).toBe('sk-…abcd');
  });

  it('kiểm tra dạng key trước khi lưu', () => {
    expect(looksLikeKey('sk-test-0000000000000000000000000000abcd')).toBe(true);
    expect(looksLikeKey('  sk-proj-AbC_def-0123456789012345678901  ')).toBe(true);
    expect(looksLikeKey('sk-short')).toBe(false);
    expect(looksLikeKey('pk-0000000000000000000000000000')).toBe(false);
    expect(looksLikeKey('sk-có dấu cách 00000000000000000000')).toBe(false);
  });
});
