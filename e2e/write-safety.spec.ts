/**
 * v0.16.3 "Không mất tiền, không sai tiền": lưu lỗi không mất số đã gõ, chạm hai lần không ra hai bản, xóa khoản vay và lần
 * chia trọn vẹn có Hoàn tác, sửa có Hoàn tác, lỗi giao diện có màn "Orbit gặp lỗi" kèm sao lưu.
 */
import { readFile } from 'node:fs/promises';
import type { Locator, Page } from '@playwright/test';
import {
  addScreen,
  back,
  editScreen,
  expect,
  finishOnboarding,
  openAdd,
  openBackupPage,
  openSettings,
  openTab,
  pickCategory,
  pickType,
  record,
  tapSplit,
  test,
  typeKeys,
} from './fixtures';

/** IndexedDB từ chối mọi lần ghi, như khi ổ đầy hay iOS mất kết nối IndexedDB lúc app quay lại từ nền. */
async function breakWrites(page: Page) {
  await page.evaluate(() => {
    const proto = IDBObjectStore.prototype as unknown as Record<string, unknown>;
    (window as unknown as { __idb: unknown }).__idb = { add: proto.add, put: proto.put, delete: proto.delete };
    const fail = () => {
      throw new DOMException('Không còn chỗ trống', 'QuotaExceededError');
    };
    proto.add = fail;
    proto.put = fail;
    proto.delete = fail;
  });
}

async function fixWrites(page: Page) {
  await page.evaluate(() => Object.assign(IDBObjectStore.prototype, (window as unknown as { __idb: object }).__idb));
}

/** Vuốt trái một dòng của tab Giao dịch để lộ nút. */
async function swipe(page: Page, row: Locator) {
  const box = (await row.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width - 20, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 220, y, { steps: 12 });
  await page.mouse.up();
}

test('v0.16.3: lưu lỗi thì màn Ghi giữ nguyên số đã gõ và báo "Chưa lưu được"; thử lại thì lưu, không trùng', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await typeKeys(add, '35');
  await pickCategory(add, 'Ăn uống');
  await add.getByLabel('Ghi chú').fill('phở');
  await add.getByLabel('Ghi chú').blur();
  await breakWrites(page);
  await add.getByTestId('add-save').click();
  await expect(page.getByTestId('toast')).toHaveText('Chưa lưu được. Thử lại.');
  await expect(addScreen(page)).toBeVisible();
  await expect(add.getByTestId('amount-preview')).toHaveText('35.000');
  await expect(add.getByLabel('Ghi chú')).toHaveValue('phở');
  await expect(add.getByTestId('add-save')).toBeEnabled();

  await fixWrites(page);
  await add.getByTestId('add-save').click();
  await expect(addScreen(page)).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã lưu 35.000 ₫ · Ăn uống');
  await openTab(page, 'Giao dịch');
  await expect(page.getByTestId('tx-row')).toHaveCount(1);

  // Sửa lỗi cũng giữ màn Sửa; xóa lỗi cũng vậy.
  await page.getByTestId('tx-row').click();
  const edit = editScreen(page);
  await typeKeys(edit, '40');
  await breakWrites(page);
  await edit.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByTestId('toast')).toHaveText('Chưa lưu được. Thử lại.');
  await expect(edit.getByTestId('amount-preview')).toHaveText('40.000');
  await edit.getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect(edit).toBeVisible();
  await fixWrites(page);
  await edit.getByRole('button', { name: 'Đóng' }).click();
  await expect(page.getByTestId('tx-row')).toContainText('−35.000');
});

test('v0.16.3: chạm hai lần liền nút Lưu, Tạo quỹ chỉ ra một bản', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await typeKeys(add, '35');
  await pickCategory(add, 'Ăn uống');
  // Hai lần chạm trong cùng một nhịp, trước khi màn kịp vẽ lại nút đã tắt.
  await add.getByTestId('add-save').evaluate((b: HTMLElement) => {
    b.click();
    b.click();
  });
  await expect(addScreen(page)).toHaveCount(0);

  await openTab(page, 'Ngân sách');
  await page.getByTestId('tile-goals').click();
  await page.getByTestId('create-goal').click();
  const sheet = page.getByRole('dialog', { name: 'Quỹ mới' });
  await sheet.getByLabel('Tên quỹ').fill('Quỹ xe');
  await sheet.getByTestId('goal-create').evaluate((b: HTMLElement) => {
    b.click();
    b.click();
  });
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Quỹ xe/ })).toHaveCount(1);
  await back(page);
  await openTab(page, 'Giao dịch');
  await expect(page.getByTestId('tx-row')).toHaveCount(1);
});

test('v0.16.3: sửa giao dịch có Hoàn tác, trả lại đúng bản trước khi sửa', async ({ app: page }) => {
  await finishOnboarding(page);
  await record(page, '35', 'Ăn uống', { note: 'phở' });
  await openTab(page, 'Giao dịch');
  await page.getByTestId('tx-row').click();
  const edit = editScreen(page);
  await typeKeys(edit, '40');
  await pickCategory(edit, 'Mua sắm');
  await edit.getByLabel('Ghi chú').fill('áo');
  await edit.getByLabel('Ghi chú').blur();
  await edit.getByRole('button', { name: 'Lưu thay đổi' }).click();
  await expect(page.getByTestId('tx-row')).toContainText('−40.000');
  await expect(page.getByTestId('toast')).toContainText('Đã lưu thay đổi');
  await page.getByTestId('toast').getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByTestId('tx-row')).toContainText('−35.000');
  await expect(page.getByTestId('tx-row')).toContainText('phở');
  await page.getByTestId('tx-row').click();
  await expect(editScreen(page).getByRole('button', { name: 'Ăn uống', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('v0.16.3 Vay nợ: không nhân bản; xóa khoản gốc là xóa cả khoản vay sau khi hỏi lại, Hoàn tác trả lại đủ', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await pickType(add, 'Vay nợ');
  await typeKeys(add, '500');
  await add.getByRole('button', { name: '+ Người mới' }).click();
  await add.getByLabel('Tên người').fill('Hoàng');
  await add.getByLabel('Tên người').press('Enter');
  await add.getByRole('button', { name: 'Lưu khoản cho vay' }).click();
  await expect(addScreen(page)).toHaveCount(0);
  await openTab(page, 'Ngân sách');
  await page.getByTestId('tile-debts').click();
  await page.getByRole('region', { name: 'Vay nợ' }).getByRole('button', { name: /Hoàng/ }).first().click();
  await page.getByRole('button', { name: 'Ghi khoản thu nợ' }).click();
  await typeKeys(addScreen(page), '100');
  await addScreen(page).getByRole('button', { name: 'Lưu khoản thu nợ' }).click();
  await expect(addScreen(page)).toHaveCount(0);
  await back(page);
  await back(page);

  await openTab(page, 'Giao dịch');
  const rows = page.getByTestId('tx-row');
  await expect(rows).toHaveCount(2);
  // Vuốt một lần thu nợ: chỉ có Xóa, không có Nhân bản.
  await swipe(page, rows.filter({ hasText: '100.000' }));
  await expect(page.getByRole('button', { name: 'Xóa', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nhân bản', exact: true })).toHaveCount(0);
  await rows.filter({ hasText: '100.000' }).click(); // chạm dòng đang mở thì đóng lại

  await rows.filter({ hasText: '500.000' }).click();
  const edit = editScreen(page);
  await expect(edit.getByRole('button', { name: 'Nhân bản sang hôm nay' })).toHaveCount(0);
  await edit.getByRole('button', { name: 'Xóa', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Xóa khoản cho vay Hoàng?' });
  await expect(confirm.getByTestId('delete-linked-body')).toContainText('2 giao dịch, gồm khoản gốc và 1 lần thu nợ');
  await confirm.getByRole('button', { name: 'Xóa 2 giao dịch' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(rows).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã xóa khoản vay Hoàng (2 giao dịch)');
  await page.getByTestId('toast').getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(rows).toHaveCount(2);
  await openTab(page, 'Ngân sách');
  await page.getByTestId('tile-debts').click();
  await expect(page.getByRole('region', { name: 'Vay nợ' }).getByRole('button', { name: /Hoàng/ }).first()).toContainText('còn 400k');
});

test('v0.16.3 Chia tiền: xóa một khoản của lần chia là xóa cả lần chia sau khi hỏi lại; Hoàn tác trả lại đủ', async ({ app: page }) => {
  await finishOnboarding(page);
  const add = await openAdd(page);
  await typeKeys(add, '90');
  await pickCategory(add, 'Ăn uống');
  await add.getByLabel('Ghi chú').fill('Lẩu');
  await add.getByLabel('Ghi chú').blur();
  await tapSplit(add);
  const sheet = page.getByRole('dialog', { name: 'Chia tiền' });
  await sheet.getByLabel('Tên người 2').fill('Minh');
  if ((await sheet.getByLabel('Tên người 3').count()) === 0) await sheet.getByTestId('split-add-person').click();
  await sheet.getByLabel('Tên người 3').fill('Lan');
  await sheet.getByTestId('split-save').click();
  await expect(addScreen(page)).toHaveCount(0);

  await openTab(page, 'Giao dịch');
  const rows = page.getByTestId('tx-row');
  await expect(rows).toHaveCount(3);
  // Màn Sửa: không có Xóa thường, không có Nhân bản; chỉ "Xóa cả lần chia".
  await rows.first().click();
  const edit = editScreen(page);
  await expect(edit.getByTestId('edit-split')).toBeVisible();
  await expect(edit.getByRole('button', { name: 'Xóa', exact: true })).toHaveCount(0);
  await expect(edit.getByRole('button', { name: 'Nhân bản sang hôm nay' })).toHaveCount(0);
  await edit.getByRole('button', { name: 'Đóng' }).click();
  await expect(edit).toHaveCount(0);

  await swipe(page, rows.first());
  await expect(page.getByRole('button', { name: 'Nhân bản', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Xóa', exact: true }).click();
  const confirm = page.getByRole('dialog', { name: 'Xóa cả lần chia?' });
  await expect(confirm.getByTestId('delete-linked-body')).toContainText('lần chia "Lẩu"');
  await confirm.getByRole('button', { name: 'Xóa 3 giao dịch' }).click();
  await expect(rows).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã xóa lần chia "Lẩu" (3 khoản)');
  await page.getByTestId('toast').getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(rows).toHaveCount(3);

  // "Xóa cả lần chia" ở màn Sửa cũng hỏi lại.
  await rows.first().click();
  await editScreen(page).getByRole('button', { name: 'Xóa cả lần chia' }).click();
  await page.getByRole('dialog', { name: 'Xóa cả lần chia?' }).getByRole('button', { name: 'Xóa 3 giao dịch' }).click();
  await expect(editScreen(page)).toHaveCount(0);
  await expect(rows).toHaveCount(0);
});

test('v0.16.3: "Ghi" khoản định kỳ đến hạn có Hoàn tác, hỏi lại đúng lần đến hạn đó', async ({ app: page }) => {
  await finishOnboarding(page);
  await openBackupPage(page);
  const backup = {
    app: 'orbit',
    version: 1,
    exportedAt: 1_796_000_000_000,
    data: {
      transactions: [],
      categories: [{ id: 'giai-tri', name: 'Giải trí', icon: '🎬', type: 'expense', order: 0, archived: false }],
      monthPlans: [],
      dayMarks: [],
      quickAdds: [],
      recurrings: [
        { id: 'r1', template: { kind: 'expense', amount: 260_000, categoryId: 'giai-tri', note: 'Netflix' }, rule: 'monthly', dayOfMonth: 1, nextDate: '2026-12-01', active: true },
      ],
      debts: [],
      goals: [],
      insightLogs: [],
      settings: [{ id: 'app', installedAt: 1_790_000_000_000, mutedRules: [], onboardingDone: true, lastKind: 'expense', schemaVersion: 1, lastBackupAt: 1_796_000_000_000 }],
    },
  };
  await page.getByTestId('restore-input').setInputFiles({ name: 'orbit.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.getByTestId('restore-confirm').click();
  await expect(page.getByTestId('toast')).toContainText('Đã khôi phục');
  await page.reload();
  await openTab(page, 'Ngân sách');
  const card = page.getByTestId('recurring-card');
  await expect(card).toContainText('Netflix');
  await card.getByRole('button', { name: 'Ghi', exact: true }).click();
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId('toast')).toContainText('Đã ghi khoản định kỳ');
  await page.getByTestId('toast').getByRole('button', { name: 'Hoàn tác' }).click();
  await expect(page.getByTestId('toast')).toContainText('Đã hoàn tác');
  // Lưu ý định kỳ chỉ dựng lúc mở app: mở lại thì lần đến hạn 1/12 được hỏi lại, không có khoản nào đã ghi.
  await page.reload();
  await openTab(page, 'Ngân sách');
  await expect(page.getByTestId('recurring-card')).toContainText('ngày 1/12');
  await openTab(page, 'Giao dịch');
  await expect(page.getByTestId('tx-row')).toHaveCount(0);
});

test('v0.16.3: lỗi giao diện không phải lỗi mạng: màn "Orbit gặp lỗi" có Tải lại và Sao lưu dữ liệu', async ({ app: page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
  });
  await finishOnboarding(page);
  await record(page, '35', 'Ăn uống');
  // Dữ liệu hỏng làm trang Cài đặt lỗi khi vẽ (mutedRules không phải danh sách).
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('orbit');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('settings', 'readwrite');
          const store = tx.objectStore('settings');
          const get = store.get('app');
          get.onsuccess = () => store.put({ ...get.result, mutedRules: null });
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
  );
  await page.reload();
  await openSettings(page);
  const crash = page.getByTestId('crash-screen');
  await expect(crash.getByRole('heading', { name: 'Orbit gặp lỗi' })).toBeVisible();
  await expect(page.getByText('Chưa mở được trang')).toHaveCount(0);
  await expect(crash.getByRole('button', { name: 'Tải lại' })).toBeVisible();
  const download = page.waitForEvent('download');
  await crash.getByTestId('crash-backup').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('orbit-sao-luu-2026-12-01-0900.json');
  const data = JSON.parse(await readFile((await file.path())!, 'utf8'));
  expect(data.app).toBe('orbit');
  expect(data.data.transactions).toHaveLength(1);
  await expect(crash.getByRole('status')).toHaveText('Đã tải file sao lưu.');
});

test('v0.16.3: lỗi không ai bắt báo một câu chung, gộp các lỗi lặp lại', async ({ app: page }) => {
  await finishOnboarding(page);
  await page.evaluate(() => {
    void Promise.reject(new Error('a'));
    void Promise.reject(new Error('b'));
  });
  const toast = page.getByTestId('toast');
  await expect(toast).toHaveText('Có lỗi, việc vừa làm chưa xong');
  await expect(toast).toHaveCount(1);
});
