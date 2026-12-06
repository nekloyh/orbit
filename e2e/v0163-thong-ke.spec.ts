/** v0.16.3 mục 10: Thống kê không hiện "0" hay "chưa có khoản chi" trong lúc còn đang đọc dữ liệu. */
import { expect, finishOnboarding, openTab, record, test } from './fixtures';

test('Thống kê: đang đọc dữ liệu thì hiện khối chờ, không hiện số 0; đọc xong mới hiện tổng', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '35', 'Ăn uống');

  // Giữ một giao dịch ghi trên bảng transactions: mọi lần đọc bảng này phải chờ, như máy chậm lúc mở tab.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('orbit');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const store = req.result.transaction('transactions', 'readwrite').objectStore('transactions');
          const w = window as unknown as { holdTxs?: boolean };
          w.holdTxs = true;
          const spin = () => {
            if (w.holdTxs) store.get('khong-co').onsuccess = spin;
          };
          spin();
          resolve();
        };
      }),
  );
  await openTab(page, 'Thống kê');
  await expect(page.getByTestId('stats-loading')).toBeVisible();
  await expect(page.getByTestId('stats-total')).toHaveCount(0);
  await expect(page.getByText('Tháng này chưa có khoản chi nào.')).toHaveCount(0);

  await page.evaluate(() => {
    (window as unknown as { holdTxs?: boolean }).holdTxs = false;
  });
  await expect(page.getByTestId('stats-total')).toHaveText('35.000');
  await expect(page.getByTestId('stats-loading')).toHaveCount(0);
});
