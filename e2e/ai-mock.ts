/** Giả lập OpenAI cho test giao diện bằng page.route: không gọi mạng thật, không cần key thật. */
import type { Page } from '@playwright/test';
import { expect, openSettings } from './fixtures';

/** Key giả đúng dạng; không phải key thật. */
export const FAKE_KEY = 'sk-test-0000000000000000000000000000abcd';

/** Tên schema của yêu cầu (tach_cau, doan_danh_muc, nhan_xet) để giả lập trả lời theo tính năng. */
export function schemaName(body: Record<string, unknown>): string {
  return ((body.response_format as { json_schema?: { name?: string } } | undefined)?.json_schema?.name ?? '') as string;
}

export async function mockOpenAI(
  page: Page,
  opts: { models?: number; chat?: (body: Record<string, unknown>) => unknown; status?: number | (() => number | undefined); tokens?: number } = {},
) {
  const calls: { url: string; body: Record<string, unknown> | null; auth: string | null }[] = [];
  await page.route('https://api.openai.com/**', async (route) => {
    const req = route.request();
    const body = req.postData() ? (JSON.parse(req.postData()!) as Record<string, unknown>) : null;
    calls.push({ url: req.url(), body, auth: req.headers().authorization ?? null });
    const status = typeof opts.status === 'function' ? opts.status() : opts.status;
    if (status) return route.fulfill({ status, json: { error: { message: 'mock error' } } });
    if (req.url().endsWith('/v1/models')) {
      return route.fulfill({ json: { data: Array.from({ length: opts.models ?? 3 }, (_, i) => ({ id: `gpt-mock-${i}` })) } });
    }
    const content = opts.chat ? opts.chat(body ?? {}) : {};
    return route.fulfill({ json: { choices: [{ message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 300, completion_tokens: 120, total_tokens: opts.tokens ?? 420 } } });
  });
  return calls;
}

export async function openAiPage(page: Page) {
  await openSettings(page);
  await page.getByRole('button', { name: /^AI/ }).click();
  await expect(page.getByRole('region', { name: 'AI' })).toBeVisible();
}

export async function saveFakeKey(page: Page) {
  await openAiPage(page);
  await page.getByLabel('Dán key (bắt đầu bằng sk-)').fill(FAKE_KEY);
  await page.getByRole('button', { name: 'Lưu key' }).click();
  await expect(page.getByTestId('ai-key-mask')).toHaveText('sk-…abcd');
}
