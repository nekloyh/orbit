/**
 * Phần thuần của cổng AI (A-02): dựng yêu cầu Chat Completions, đọc kết quả, tính hạn mức.
 * Không gọi mạng, không đọc IndexedDB, để test được bằng Vitest. Lời gọi thật nằm ở client.ts.
 */

import type { AiFeature, AiSettings } from '../domain/types';

export type { AiFeature, AiSettings };
export type AiTier = 'small' | 'large';

/** Tác vụ nhỏ dùng model nhỏ; nhận xét dùng model lớn (D-03, D-20). */
export const FEATURE_TIER: Record<AiFeature, AiTier> = {
  parse: 'small',
  categorize: 'small',
  review: 'large',
  ask: 'small',
  habits: 'large',
};

export const SMALL_MODELS = ['gpt-5-mini', 'gpt-4.1-mini', 'gpt-5.4-mini', 'gpt-5-nano'] as const;
export const LARGE_MODELS = ['gpt-5', 'gpt-5.1', 'gpt-4.1', 'gpt-5.4'] as const;

export const DEFAULT_AI: AiSettings = {
  smallModel: 'gpt-5-mini',
  largeModel: 'gpt-5',
  smallLimit: 300_000,
  largeLimit: 50_000,
  features: { parse: false, categorize: false, review: false, ask: false, habits: false },
};

export type AiFailReason = 'no-key' | 'off' | 'offline' | 'limit' | 'timeout' | 'auth' | 'rate' | 'http' | 'invalid';

/** Câu ngắn hiện dưới ô nhập khi AI không chạy (A-06). */
export const FAIL_TEXT: Record<AiFailReason, string> = {
  'no-key': 'Chưa có key AI, đã dùng cách trên máy.',
  off: 'Tính năng AI này đang tắt, đã dùng cách trên máy.',
  offline: 'Đang mất mạng, đã dùng cách trên máy.',
  limit: 'Đã hết hạn mức token hôm nay, đã dùng cách trên máy.',
  timeout: 'AI trả lời quá 20 giây, đã dùng cách trên máy.',
  auth: 'Key AI không hợp lệ, đã dùng cách trên máy.',
  rate: 'OpenAI đang giới hạn lượt gọi, đã dùng cách trên máy.',
  http: 'AI đang lỗi, đã dùng cách trên máy.',
  invalid: 'AI trả kết quả không đọc được, đã dùng cách trên máy.',
};

/**
 * Mức suy luận thấp nhất cho mọi việc: họ gpt-5 "minimal", họ gpt-5.x "none"; model khác không gửi.
 * Đo thật (D-20): nhận xét tháng với gpt-5 mức "low" mất 13–15 giây, sát hạn 20 giây; mức "minimal" 3 giây, chất lượng tương đương.
 */
export function reasoningEffort(model: string): string | undefined {
  if (/^gpt-5\.\d/.test(model)) return 'none';
  if (/^gpt-5(-|$)/.test(model)) return 'minimal';
  return undefined;
}

export interface ChatRequest {
  model: string;
  tier: AiTier;
  system: string;
  user: string;
  schemaName: string;
  schema: object;
  maxTokens: number;
}

/** Thân yêu cầu POST /v1/chat/completions với JSON Schema chặt. */
export function chatBody(r: ChatRequest): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: r.model,
    messages: [
      { role: 'system', content: r.system },
      { role: 'user', content: r.user },
    ],
    response_format: { type: 'json_schema', json_schema: { name: r.schemaName, strict: true, schema: r.schema } },
    max_completion_tokens: r.maxTokens,
    store: false,
  };
  const effort = reasoningEffort(r.model);
  if (effort) body.reasoning_effort = effort;
  return body;
}

export type ChatParse = { ok: true; data: unknown; tokens: number } | { ok: false; reason: 'invalid'; tokens: number };

/** Đọc kết quả: lấy JSON trong message.content và tổng token (vào + ra, gồm token suy luận). */
export function readChat(json: unknown): ChatParse {
  const j = json as { usage?: { total_tokens?: number; prompt_tokens?: number; completion_tokens?: number }; choices?: { message?: { content?: string | null; refusal?: string | null } }[] };
  const u = j?.usage;
  const tokens = u?.total_tokens ?? (u?.prompt_tokens ?? 0) + (u?.completion_tokens ?? 0);
  const content = j?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) return { ok: false, reason: 'invalid', tokens };
  try {
    return { ok: true, data: JSON.parse(content), tokens };
  } catch {
    return { ok: false, reason: 'invalid', tokens };
  }
}

/** Còn được gọi không: đã dùng + ước lượng của lần này không vượt hạn mức ngày. */
export function withinLimit(used: number, estimate: number, limit: number): boolean {
  return limit > 0 && used + estimate <= limit;
}

/** Ước lượng token trước khi gọi: khoảng 1 token cho 3 ký tự tiếng Việt, cộng phần trả lời tối đa. */
export function estimateTokens(text: string, maxOut: number): number {
  return Math.ceil(text.length / 3) + maxOut;
}

/** Key chỉ hiện 4 ký tự cuối. */
export function maskKey(key: string): string {
  return `sk-…${key.slice(-4)}`;
}

/** Kiểm tra dạng key trước khi lưu (không gọi mạng). */
export function looksLikeKey(key: string): boolean {
  return /^sk-[A-Za-z0-9_-]{20,}$/.test(key.trim());
}

export function failFromStatus(status: number): AiFailReason {
  return status === 401 || status === 403 ? 'auth' : status === 429 ? 'rate' : 'http';
}
