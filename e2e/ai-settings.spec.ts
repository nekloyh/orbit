/** A-01: Cài đặt → AI với OpenAI giả lập bằng page.route; không gọi mạng thật. Bảo mật: bản build không chứa key. */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { FAKE_KEY, mockOpenAI, openAiPage, saveFakeKey } from './ai-mock';
import { expect, finishOnboarding, test } from './fixtures';

test('A-01: chưa có key thì công tắc khóa; lưu key bật sẵn, chỉ hiện 4 ký tự cuối, kiểm tra key', async ({ app: page }) => {
  const calls = await mockOpenAI(page, { models: 5 });
  await finishOnboarding(page);
  await openAiPage(page);
  const parse = page.getByRole('switch', { name: 'Nhập bằng câu' });
  await expect(parse).toBeDisabled();
  await expect(parse).toHaveAttribute('aria-checked', 'false');
  await page.getByLabel('Dán key (bắt đầu bằng sk-)').fill('abc');
  await expect(page.getByRole('button', { name: 'Lưu key' })).toBeDisabled();
  await page.getByLabel('Dán key (bắt đầu bằng sk-)').fill(FAKE_KEY);
  await page.getByRole('button', { name: 'Lưu key' }).click();
  await expect(page.getByTestId('ai-key-mask')).toHaveText('sk-…abcd');
  await expect(page.getByText(FAKE_KEY)).toHaveCount(0);
  await expect(parse).toBeEnabled();
  await expect(parse).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('ai-usage-small')).toHaveText('0 / 300.000 token');

  await page.getByRole('button', { name: 'Kiểm tra key' }).click();
  await expect(page.getByTestId('ai-key-status')).toHaveText('Key hợp lệ, dùng được 5 model.');
  expect(calls).toHaveLength(1);
  expect(calls[0]!.url).toBe('https://api.openai.com/v1/models');
  expect(calls[0]!.auth).toBe(`Bearer ${FAKE_KEY}`);

  // Tắt riêng một tính năng, đổi giới hạn.
  await parse.click();
  await expect(parse).toHaveAttribute('aria-checked', 'false');
  await page.getByLabel('Giới hạn model nhỏ mỗi ngày').selectOption({ label: '100.000 token' });
  await expect(page.getByTestId('ai-usage-small')).toHaveText('0 / 100.000 token');

  await page.getByRole('button', { name: 'Xóa key' }).click();
  await expect(page.getByLabel('Dán key (bắt đầu bằng sk-)')).toBeVisible();
  await expect(parse).toBeDisabled();
  // Xóa nhầm thì hoàn tác được.
  await page.getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByTestId('ai-key-mask')).toHaveText('sk-…abcd');
});

test('A-01/D-05: đổi hạn mức trước khi có key, lưu key lần đầu vẫn bật sẵn tính năng và giữ hạn mức', async ({ app: page }) => {
  await mockOpenAI(page);
  await finishOnboarding(page);
  await openAiPage(page);
  await page.getByLabel('Giới hạn model nhỏ mỗi ngày').selectOption({ label: '1.000.000 token' });
  await page.getByLabel('Dán key (bắt đầu bằng sk-)').fill(FAKE_KEY);
  await page.getByRole('button', { name: 'Lưu key' }).click();
  await expect(page.getByRole('switch', { name: 'Nhập bằng câu' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('ai-usage-small')).toHaveText('0 / 1.000.000 token');
});

test('A-01: key sai báo không hợp lệ', async ({ app: page }) => {
  await mockOpenAI(page, { status: 401 });
  await finishOnboarding(page);
  await saveFakeKey(page);
  await page.getByRole('button', { name: 'Kiểm tra key' }).click();
  await expect(page.getByTestId('ai-key-status')).toHaveText('Key không hợp lệ hoặc đã bị thu hồi.');
});

test('Bảo mật: bản build không chứa chuỗi giống key OpenAI', () => {
  const dist = path.resolve('dist');
  const files: string[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = path.join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else files.push(p);
    }
  };
  walk(dist);
  expect(files.length).toBeGreaterThan(5);
  let realKey: string | null = null;
  try {
    realKey = /^OPENAI_API_KEY=(.+)$/m.exec(readFileSync('.env', 'utf8'))?.[1]?.trim().replace(/^["']|["']$/g, '') ?? null;
  } catch {
    realKey = null; // CI không có .env
  }
  for (const f of files) {
    const text = readFileSync(f, 'latin1');
    expect(/(?<![A-Za-z0-9])sk-(proj-)?[A-Za-z0-9_-]{20,}/.test(text), `chuỗi giống key trong ${path.basename(f)}`).toBe(false);
    if (realKey) expect(text.includes(realKey), `key thật trong ${path.basename(f)}`).toBe(false);
  }
});
