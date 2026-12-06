/**
 * Cổng gọi AI duy nhất (A-02). Mọi màn gọi `askAI`; đổi sang proxy (ví dụ Cloudflare Worker) chỉ sửa ENDPOINT và
 * authHeaders ở file này. Trước khi gọi: công tắc, key, mạng, hạn mức ngày. Sau khi gọi: cộng token vào bộ đếm.
 * Mọi lỗi trả về { ok: false } để màn hình dùng cách làm không cần AI (A-06); không bao giờ ném lỗi ra ngoài.
 */
import { todayISO } from '../domain/dates';
import { db } from '../db/schema';
import {
  type AiFailReason,
  type AiFeature,
  type AiSettings,
  type AiTier,
  DEFAULT_AI,
  FEATURE_TIER,
  IMAGE_TOKENS,
  OPT_IN_FEATURES,
  RETIRED_SMALL_DEFAULT,
  TRANSCRIBE_MODEL,
  chatBody,
  estimateTokens,
  failFromResponse,
  readChat,
  withinLimit,
} from './openai';

const ENDPOINT = 'https://api.openai.com/v1';
const TIMEOUT_MS = 20_000;
const KEY_ID = 'openai';

function authHeaders(key: string): Record<string, string> {
  return { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
}

/** Chỉ coi là mất mạng khi trình duyệt nói rõ như vậy. */
function offline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export type AiResult<T> =
  /** user: đúng nội dung đã gửi (lần gọi này, hoặc lần gọi đã lưu đệm), để "Vì sao?" hiện lại. */
  | { ok: true; data: T; model: string; tokens: number; cached: boolean; user: string }
  /** tokens: token đã tốn khi OpenAI có trả lời nhưng kết quả bị loại (invalid). */
  | { ok: false; reason: AiFailReason; tokens?: number };

export interface AiRequest<T> {
  feature: AiFeature;
  system: string;
  user: string;
  schemaName: string;
  schema: object;
  /** Kiểm tra và chuẩn hóa dữ liệu AI trả về; null = không dùng được. */
  accept: (data: unknown) => T | null;
  maxTokens?: number;
  /** Có thì lưu đệm theo khóa này; lần sau cùng khóa không gọi lại. */
  cacheKey?: string;
  /** Bỏ qua lưu đệm và gọi lại (nút "Viết lại"). */
  refresh?: boolean;
  /** Ảnh gửi kèm (data URL JPEG). Không lưu đệm, không ghi vào kết quả. */
  image?: string;
  /** Người dùng bấm Hủy: dừng lời gọi, trả { ok: false, reason: 'cancelled' }. */
  signal?: AbortSignal;
}

/** Thân lỗi của OpenAI (`{ error: { code, type } }`), để phân biệt hết tiền, model không dùng được, key sai. */
async function errorBody(res: Response): Promise<unknown> {
  return res.json().catch(() => null);
}

// ---------- Key ----------

export async function getKey(): Promise<string | null> {
  return (await db.secrets.get(KEY_ID))?.value ?? null;
}

export async function saveKey(key: string, now = Date.now()): Promise<void> {
  await db.secrets.put({ id: KEY_ID, value: key.trim(), savedAt: now });
}

export async function deleteKey(): Promise<void> {
  await db.secrets.delete(KEY_ID);
}

/** "Kiểm tra key": GET /v1/models, không tốn token. Trả danh sách id model để lọc lựa chọn. */
export async function checkKey(key?: string): Promise<{ ok: true; models: string[] } | { ok: false; reason: AiFailReason }> {
  const k = key ?? (await getKey());
  if (!k) return { ok: false, reason: 'no-key' };
  if (offline()) return { ok: false, reason: 'offline' };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${ENDPOINT}/models`, { headers: authHeaders(k), signal: ctrl.signal });
    if (!res.ok) return { ok: false, reason: failFromResponse(res.status, await errorBody(res)) };
    const j = (await res.json()) as { data?: { id?: unknown }[] };
    return { ok: true, models: (j.data ?? []).map((m) => String(m.id)).sort() };
  } catch {
    return { ok: false, reason: ctrl.signal.aborted ? 'timeout' : 'offline' };
  } finally {
    clearTimeout(timer);
  }
}

// ---------- Cài đặt, bộ đếm ----------

export async function getAiSettings(): Promise<AiSettings> {
  const s = await db.settings.get('app');
  return { ...DEFAULT_AI, ...s?.ai, features: { ...DEFAULT_AI.features, ...s?.ai?.features } };
}

export function usageId(date: string, tier: AiTier): string {
  return `${date}:${tier}`;
}

export async function usageToday(tier: AiTier, today = todayISO()): Promise<number> {
  return (await db.aiUsage.get(usageId(today, tier)))?.tokens ?? 0;
}

async function addUsage(tier: AiTier, tokens: number, today: string): Promise<void> {
  await db.transaction('rw', db.aiUsage, async () => {
    const id = usageId(today, tier);
    const row = (await db.aiUsage.get(id)) ?? { id, date: today, tier, tokens: 0, calls: 0 };
    await db.aiUsage.put({ ...row, tokens: row.tokens + tokens, calls: row.calls + 1 });
  });
}

/** Tính năng có dùng được không (để màn hình ẩn/hiện nút AI), không gọi mạng. */
export async function aiAvailable(feature: AiFeature): Promise<boolean> {
  const [key, s] = await Promise.all([getKey(), getAiSettings()]);
  return !!key && s.features[feature];
}

/** Kết quả đã lưu đệm (để hiện ngay khi mở trang), không gọi mạng. */
export async function cachedAI<T>(feature: AiFeature, cacheKey: string, accept: (data: unknown) => T | null): Promise<AiResult<T> | null> {
  const [key, s, hit] = await Promise.all([getKey(), getAiSettings(), db.aiCache.get(cacheKey)]);
  if (!key || !s.features[feature] || !hit) return null;
  const model = FEATURE_TIER[feature] === 'small' ? s.smallModel : s.largeModel;
  if (hit.model !== model) return null;
  const data = accept(hit.value);
  return data === null ? null : { ok: true, data, model, tokens: hit.tokens, cached: true, user: hit.user ?? '' };
}

// ---------- Gọi ----------

export async function askAI<T>(req: AiRequest<T>): Promise<AiResult<T>> {
  if (req.signal?.aborted) return { ok: false, reason: 'cancelled' };
  try {
    const [key, s] = await Promise.all([getKey(), getAiSettings()]);
    if (!key) return { ok: false, reason: 'no-key' };
    if (!s.features[req.feature]) return { ok: false, reason: 'off' };
    const tier = FEATURE_TIER[req.feature];
    const model = tier === 'small' ? s.smallModel : s.largeModel;

    if (req.cacheKey && !req.refresh) {
      const hit = await db.aiCache.get(req.cacheKey);
      if (hit && hit.model === model) {
        const data = req.accept(hit.value);
        if (data !== null) return { ok: true, data, model: hit.model, tokens: hit.tokens, cached: true, user: hit.user ?? req.user };
      }
    }

    if (offline()) return { ok: false, reason: 'offline' };
    const today = todayISO();
    const maxTokens = req.maxTokens ?? (tier === 'small' ? 1_200 : 2_500);
    const limit = tier === 'small' ? s.smallLimit : s.largeLimit;
    const estimate = estimateTokens(req.system + req.user, maxTokens) + (req.image ? IMAGE_TOKENS : 0);
    if (!withinLimit(await usageToday(tier, today), estimate, limit)) return { ok: false, reason: 'limit' };

    // Hạn 20 giây tính cho cả lúc chờ phản hồi lẫn lúc đọc phần thân. Nút Hủy của màn hình dừng cùng lời gọi đó.
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    const stop = () => ctrl.abort();
    req.signal?.addEventListener('abort', stop, { once: true });
    let status = 0;
    let json: unknown = null;
    try {
      const res = await fetch(`${ENDPOINT}/chat/completions`, {
        method: 'POST',
        headers: authHeaders(key),
        body: JSON.stringify(chatBody({ model, tier, system: req.system, user: req.user, schemaName: req.schemaName, schema: req.schema, maxTokens, image: req.image })),
        signal: ctrl.signal,
      });
      status = res.status;
      json = res.ok ? await res.json() : await errorBody(res);
    } catch (e) {
      const cancelled = req.signal?.aborted === true;
      if (status === 0 && !ctrl.signal.aborted) return { ok: false, reason: 'offline' };
      // Yêu cầu đã tới OpenAI (đã có phản hồi hoặc bị hủy vì quá giờ): OpenAI vẫn tính token, nên cộng phần ước lượng.
      await addUsage(tier, estimate, today);
      if (ctrl.signal.aborted) return { ok: false, reason: cancelled ? 'cancelled' : 'timeout' };
      return { ok: false, reason: e instanceof SyntaxError ? 'invalid' : 'offline' };
    } finally {
      clearTimeout(timer);
      req.signal?.removeEventListener('abort', stop);
    }
    if (status < 200 || status >= 300) return { ok: false, reason: failFromResponse(status, json) };
    const parsed = readChat(json);
    if (parsed.tokens > 0) await addUsage(tier, parsed.tokens, today);
    if (!parsed.ok) return { ok: false, reason: 'invalid', tokens: parsed.tokens };
    const data = req.accept(parsed.data);
    if (data === null) return { ok: false, reason: 'invalid', tokens: parsed.tokens };
    if (req.cacheKey && !req.image) {
      await db.aiCache.put({ key: req.cacheKey, feature: req.feature, value: parsed.data, model, tokens: parsed.tokens, createdAt: Date.now(), user: req.user });
    }
    return { ok: true, data, model, tokens: parsed.tokens, cached: false, user: req.user };
  } catch (e) {
    // Chỉ in tên lỗi: thông điệp lỗi mạng không chứa key, nhưng không in gì thêm cho chắc.
    console.error('Lỗi cổng AI', e instanceof Error ? e.name : 'không rõ');
    return { ok: false, reason: 'http' };
  }
}

/** Đang ghi âm thì không giới hạn độ dài ở đây; màn hình tự dừng sau 30 giây (D-77). Ước lượng token cho một lần chuyển. */
const TRANSCRIBE_ESTIMATE = 600;

/**
 * Chuyển ghi âm thành chữ (Nhập nhanh bằng giọng nói, D-77): POST /v1/audio/transcriptions, tiếng Việt.
 * Cùng các bước của askAI: key, công tắc "voice", mạng, hạn mức ngày của model nhỏ, hạn 20 giây, cộng token.
 * Ghi âm không lưu ở đâu cả.
 */
export async function transcribe(audio: Blob, filename: string): Promise<{ ok: true; text: string; tokens: number } | { ok: false; reason: AiFailReason }> {
  try {
    const [key, s] = await Promise.all([getKey(), getAiSettings()]);
    if (!key) return { ok: false, reason: 'no-key' };
    if (!s.features.voice) return { ok: false, reason: 'off' };
    if (offline()) return { ok: false, reason: 'offline' };
    const today = todayISO();
    if (!withinLimit(await usageToday('small', today), TRANSCRIBE_ESTIMATE, s.smallLimit)) return { ok: false, reason: 'limit' };
    const form = new FormData();
    form.append('file', audio, filename);
    form.append('model', TRANSCRIBE_MODEL);
    form.append('language', 'vi');
    form.append('prompt', 'Ghi chép chi tiêu bằng tiếng Việt: tên món, số tiền như 45 nghìn, 1 triệu 2.');
    // Hạn 20 giây tính cho cả lúc chờ phản hồi lẫn lúc đọc phần thân (đọc thân sau khi đã hủy hẹn giờ thì có thể treo).
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let status = 0;
    let j: { text?: unknown; usage?: { total_tokens?: number } } | null;
    try {
      // Không đặt Content-Type: trình duyệt tự đặt kèm ranh giới của multipart.
      const res = await fetch(`${ENDPOINT}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: form, signal: ctrl.signal });
      status = res.status;
      j = (await res.json().catch((e: unknown) => {
        if (ctrl.signal.aborted) throw e;
        return null;
      })) as typeof j;
    } catch {
      if (status === 0 && !ctrl.signal.aborted) return { ok: false, reason: 'offline' };
      await addUsage('small', TRANSCRIBE_ESTIMATE, today);
      return { ok: false, reason: ctrl.signal.aborted ? 'timeout' : 'offline' };
    } finally {
      clearTimeout(timer);
    }
    if (status < 200 || status >= 300) return { ok: false, reason: failFromResponse(status, j) };
    const tokens = j?.usage?.total_tokens ?? TRANSCRIBE_ESTIMATE;
    await addUsage('small', tokens, today);
    const text = typeof j?.text === 'string' ? j.text.trim() : '';
    return text ? { ok: true, text, tokens } : { ok: false, reason: 'invalid' };
  } catch (e) {
    console.error('Lỗi cổng AI', e instanceof Error ? e.name : 'không rõ');
    return { ok: false, reason: 'http' };
  }
}

/**
 * D-38: tính năng AI mới của bản cập nhật (v0.3: hỏi đáp, gợi ý thói quen) chưa có công tắc trong cài đặt đã lưu.
 * Đã có key và đang bật ít nhất một tính năng thì bật sẵn tính năng mới (như D-05 khi lưu key); tắt hết thì giữ tắt.
 */
export async function enableNewAiFeatures(): Promise<void> {
  const [key, s] = await Promise.all([getKey(), db.settings.get('app')]);
  const stored = s?.ai?.features as Partial<AiSettings['features']> | undefined;
  if (!key || !s?.ai || !stored || !Object.values(stored).some(Boolean)) return;
  // Tính năng gửi ảnh, ghi âm không bao giờ tự bật (D-77).
  const missing = (Object.keys(DEFAULT_AI.features) as AiFeature[]).filter((f) => stored[f] === undefined && !OPT_IN_FEATURES.includes(f));
  const retired = s.ai.smallModel === RETIRED_SMALL_DEFAULT;
  if (!missing.length && !retired) return;
  const features = { ...DEFAULT_AI.features, ...stored, ...Object.fromEntries(missing.map((f) => [f, true])) };
  // D-77: model nhỏ mặc định cũ đã bị OpenAI đánh dấu Deprecated; máy còn giữ nó (chưa ai chọn khác) thì chuyển sang mặc định mới.
  await db.settings.update('app', { ai: { ...s.ai, features, ...(retired ? { smallModel: DEFAULT_AI.smallModel } : {}) } });
}

/** Bỏ lưu đệm AI cũ hơn 120 ngày và bộ đếm cũ hơn 60 ngày. */
export async function pruneAi(now = Date.now()): Promise<void> {
  await db.aiCache.where('createdAt').below(now - 120 * 86_400_000).delete();
  await db.aiUsage.where('date').below(todayISO(new Date(now - 60 * 86_400_000))).delete();
}
