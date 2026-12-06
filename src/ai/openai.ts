/**
 * Phần thuần của cổng AI (A-02): dựng yêu cầu Chat Completions, đọc kết quả, tính hạn mức.
 * Không gọi mạng, không đọc IndexedDB, để test được bằng Vitest. Lời gọi thật nằm ở client.ts.
 */

import type { AiFeature, AiSettings, AiTone } from '../domain/types';

export type { AiFeature, AiSettings, AiTone };
export type AiTier = 'small' | 'large';

/** Tác vụ nhỏ dùng model nhỏ; nhận xét dùng model lớn (D-03, D-20). */
export const FEATURE_TIER: Record<AiFeature, AiTier> = {
  parse: 'small',
  categorize: 'small',
  review: 'large',
  ask: 'small',
  habits: 'large',
  photo: 'small',
  voice: 'small',
};

/**
 * Giọng của Orbit (D-78): chỉ đổi dòng giọng văn trong lời nhắc của Nhận xét AI và Hỏi Orbit. Số liệu, bước kiểm số (D-33)
 * và chi phí không đổi theo giọng.
 */
export const TONES: { id: AiTone; label: string; sample: string; prompt: string }[] = [
  { id: 'diu', label: 'Dịu', sample: 'Tuần tới thử bớt vài ly xem sao.', prompt: 'Giọng thân thiện, nhẹ nhàng, động viên, không rao giảng.' },
  { id: 'thang', label: 'Thẳng', sample: 'Đây là chỗ dễ cắt nhất.', prompt: 'Giọng thẳng, ngắn gọn như một người bạn thẳng tính: nói thẳng vấn đề, không vòng vo, không khen xã giao.' },
  {
    id: 'khia',
    label: 'Cà khịa',
    sample: 'Quán sắp khắc tên bạn lên ghế rồi.',
    prompt:
      'Giọng cà khịa vui kiểu bạn thân trêu nhau: hài hước, châm chọc nhẹ chuyện tiêu tiền. Không xúc phạm, không nói tục, không đụng tới ngoại hình, gia đình hay hoàn cảnh. Chỉ trêu khi có số để trêu; tiêu ít thì khen theo kiểu trêu.',
  },
];

export function tonePrompt(tone: AiTone | undefined): string {
  return (TONES.find((t) => t.id === tone) ?? TONES[0]).prompt;
}

/** Tính năng gửi ảnh hoặc ghi âm (D-77): chỉ bật khi người dùng tự bật, kể cả lúc lưu key hay cập nhật app (D-05, D-38). */
export const OPT_IN_FEATURES: readonly AiFeature[] = ['photo', 'voice'];

/**
 * Model chuyển giọng nói thành chữ (D-77): đo 04/12/2026, câu 6,5 giây mất 1–2 giây, khoảng 120 token.
 * Không có model chuyển giọng nói nào trong phần token miễn phí của tài khoản chủ dự án (ảnh chụp ngày 04/12/2026), nên
 * phần này tính phí theo giá thường; các model nhỏ, lớn mặc định đều nằm trong phần miễn phí.
 */
export const TRANSCRIBE_MODEL = 'gpt-4o-mini-transcribe';

export const SMALL_MODELS = ['gpt-5.4-mini', 'gpt-5-mini', 'gpt-4.1-mini', 'gpt-5-nano'] as const;
/** Model nhỏ mặc định trước D-77; OpenAI đã đánh dấu Deprecated. Máy còn giữ model này thì chuyển sang mặc định mới. */
export const RETIRED_SMALL_DEFAULT = 'gpt-5-mini';
export const LARGE_MODELS = ['gpt-5', 'gpt-5.1', 'gpt-4.1', 'gpt-5.4'] as const;

export const DEFAULT_AI: AiSettings = {
  smallModel: 'gpt-5.4-mini',
  largeModel: 'gpt-5',
  smallLimit: 300_000,
  largeLimit: 50_000,
  features: { parse: false, categorize: false, review: false, ask: false, habits: false, photo: false, voice: false },
};

export type AiFailReason = 'no-key' | 'off' | 'offline' | 'limit' | 'timeout' | 'auth' | 'rate' | 'quota' | 'model' | 'http' | 'invalid' | 'cancelled';

/** Câu ngắn hiện dưới ô nhập khi AI không chạy (A-06). */
export const FAIL_TEXT: Record<AiFailReason, string> = {
  'no-key': 'Chưa có key AI, đã dùng cách trên máy.',
  off: 'Tính năng AI này đang tắt, đã dùng cách trên máy.',
  offline: 'Đang mất mạng, đã dùng cách trên máy.',
  limit: 'Đã hết hạn mức token hôm nay, đã dùng cách trên máy.',
  timeout: 'AI trả lời quá 20 giây, đã dùng cách trên máy.',
  auth: 'Key AI không hợp lệ, đã dùng cách trên máy.',
  rate: 'OpenAI đang giới hạn lượt gọi, đã dùng cách trên máy. Thử lại sau ít phút.',
  quota: 'Tài khoản OpenAI hết tiền hoặc đã chạm hạn mức chi tiêu, đã dùng cách trên máy. Cần nạp thêm hoặc nâng hạn mức trên trang OpenAI.',
  model: 'Model đang chọn không dùng được với key này, đã dùng cách trên máy. Chọn model khác ở Cài đặt → AI.',
  http: 'AI đang lỗi, đã dùng cách trên máy.',
  invalid: 'AI trả kết quả không dùng được (sai dạng hoặc số không khớp số liệu), đã dùng cách trên máy.',
  cancelled: 'Đã hủy, đã dùng cách trên máy.',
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
  /** Ảnh kèm theo (data URL JPEG), cho tính năng đọc ảnh. */
  image?: string;
}

/** Thân yêu cầu POST /v1/chat/completions với JSON Schema chặt. */
export function chatBody(r: ChatRequest): Record<string, unknown> {
  const body: Record<string, unknown> = {
    model: r.model,
    messages: [
      { role: 'system', content: r.system },
      { role: 'user', content: r.image ? [{ type: 'text', text: r.user }, { type: 'image_url', image_url: { url: r.image } }] : r.user },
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

/** Token ước lượng cho một ảnh cạnh dài 1.024 điểm: đo 04/12/2026 được 1.100–1.300 token vào (D-77). */
export const IMAGE_TOKENS = 1_500;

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

/**
 * Lý do lỗi từ mã HTTP và thân lỗi của OpenAI (`{ error: { code, type, message } }`). 429 có hai loại: hết tiền hoặc hết hạn
 * mức tài khoản (`insufficient_quota`, thử lại không giúp được) và gọi quá dày (`rate_limit_exceeded`). Model không có hoặc
 * key không được dùng model đó (`model_not_found`, thường là 404) khác với key sai (`invalid_api_key`, 401).
 */
export function failFromResponse(status: number, body?: unknown): AiFailReason {
  const err = (body as { error?: { code?: unknown; type?: unknown; message?: unknown } } | null | undefined)?.error;
  const code = typeof err?.code === 'string' ? err.code : '';
  const type = typeof err?.type === 'string' ? err.type : '';
  const message = typeof err?.message === 'string' ? err.message : '';
  if (code === 'insufficient_quota' || type === 'insufficient_quota' || code === 'billing_hard_limit_reached') return 'quota';
  if (code === 'model_not_found' || /\bmodel\b.*(?:does not exist|do not have access)/i.test(message)) return 'model';
  if (code === 'invalid_api_key' || status === 401) return 'auth';
  if (status === 403) return 'auth';
  if (status === 404) return 'model';
  if (status === 429) return 'rate';
  return 'http';
}
