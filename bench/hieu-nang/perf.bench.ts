/**
 * `pnpm perf`: đo cục bộ trên bản build (Chromium, khổ Galaxy S9+, CPU chậm 6 lần), ba cỡ dữ liệu, 3 lần mỗi cỡ, in bảng
 * Markdown các trung vị. Mỗi lần: xóa đệm Kỷ lục → mở (lần mở đầu của ngày) → chờ yên → mở lại (ngày đã có đệm) → chờ
 * yên → lưu một khoản. Không khẳng định gì; cổng CI là e2e/perf.spec.ts.
 *
 * Đổi số lần bằng PERF_RUNS, mức giả lập CPU bằng PERF_CPU.
 */
import { test } from '@playwright/test';
import { NOW } from '../../e2e/fixtures';
import { makeSeed, seedInPage } from './seed';
import { instrument, median, openApp, perfState, rowsOf, saveExpense, setCpuRate, waitRecordsCache, waitSettled } from './measure';

const RATE = Number(process.env.PERF_CPU ?? 6);
const RUNS = Number(process.env.PERF_RUNS ?? 3);
const SIZES: { label: string; total: number; years: number }[] = [
  { label: '0', total: 0, years: 1 },
  { label: '2.000 / 1 năm', total: 2_000, years: 1 },
  { label: '20.000 / 3 năm', total: 20_000, years: 3 },
];

interface Run {
  save: number;
  warm: number;
  cold: number;
  coldFull: number;
  rowsOpen: number;
  rowsSave: number;
}

test('đo hiệu năng', async ({ browser }) => {
  const rows: string[] = [];
  for (const size of SIZES) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.addInitScript(instrument, { now: NOW.getTime() });
    await page.goto('./');
    await page.getByTestId('onboarding-step').waitFor();
    await waitSettled(page, 500);
    await page.evaluate(seedInPage, size.total ? makeSeed(size.total, size.years) : null);
    await setCpuRate(page, RATE);
    const runs: Run[] = [];
    for (let i = 0; i < RUNS; i++) {
      await page.evaluate(() => localStorage.removeItem('orbit.records.cache'));
      await openApp(page, 120_000);
      await waitRecordsCache(page, 120_000);
      const cold = await waitSettled(page, 1500, 120_000);
      const coldFull = Math.max(0, ...(await perfState(page)).log.filter((e) => e.store === 'transactions').map((e) => e.rows));
      await openApp(page, 120_000);
      const warm = await waitSettled(page, 1500, 120_000);
      const rowsOpen = await rowsOf(page, 'transactions');
      const s = await saveExpense(page, 1500);
      runs.push({ save: s.toast, warm, cold, coldFull, rowsOpen, rowsSave: await rowsOf(page, 'transactions') });
    }
    const m = (k: keyof Run) => Math.round(median(runs.map((r) => r[k])));
    rows.push(`| ${size.label} | ${m('save')} | ${m('warm')} | ${m('cold')} | ${m('coldFull')} | ${m('rowsOpen')} | ${m('rowsSave')} |`);
    console.log(`[perf] ${size.label}: ${JSON.stringify(runs.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v)]))))}`);
    await ctx.close();
  }
  console.log(
    [
      '',
      `Chromium, khổ Galaxy S9+, CPU chậm ${RATE} lần, trung vị ${RUNS} lần (ms; dòng = số dòng đọc từ transactions)`,
      '',
      '| Dữ liệu | Lưu → thông báo | Mở → yên (đã có đệm) | Mở → yên (lần đầu của ngày) | Lần đọc lớn nhất lúc mở đầu ngày (dòng) | Dòng lúc mở | Dòng lúc lưu |',
      '|---|---:|---:|---:|---:|---:|---:|',
      ...rows,
      '',
    ].join('\n'),
  );
});
