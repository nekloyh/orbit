import { expect, finishOnboarding, openTab, record, test } from './fixtures';

test('Chạy offline sau lần mở đầu (service worker precache)', async ({ app: page, context }) => {
  await finishOnboarding(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Lần tải kế tiếp được service worker phục vụ.
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('group', { name: 'Bàn phím số' })).toBeVisible();
  await record(page, '25', 'Cà phê/Đồ uống');
  await openTab(page, 'Sổ');
  await expect(page.getByTestId('tx-row')).toContainText('25.000đ');
});
