/**
 * Smoke test gọi OpenAI thật, chạy tay trên máy phát triển: `pnpm ai:smoke`.
 * Đọc OPENAI_API_KEY trong .env (không in key, không ghi key ra đâu). Dùng đúng prompt, schema và bước kiểm tra
 * của app (nạp src/ai/*.ts qua Vite). Ba lời gọi: tách câu, đoán danh mục (model nhỏ), nhận xét tháng (model lớn).
 * Dừng ngay nếu tổng token vượt 5.000. Không chạy trong CI.
 */
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

const BUDGET = 5_000;

function readKey(): string {
  let env = '';
  try {
    env = readFileSync(new URL('../.env', import.meta.url), 'utf8');
  } catch {
    throw new Error('Không có file .env');
  }
  const key = /^OPENAI_API_KEY=(.+)$/m.exec(env)?.[1]?.trim().replace(/^["']|["']$/g, '');
  if (!key) throw new Error('.env không có OPENAI_API_KEY');
  return key;
}

const vite = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
let failed = false;
try {
  const openai = await vite.ssrLoadModule('/src/ai/openai.ts');
  const features = await vite.ssrLoadModule('/src/ai/features.ts');
  const { DEFAULT_CATEGORIES } = await vite.ssrLoadModule('/src/domain/defaults.ts');
  const key = readKey();
  const today = new Date().toISOString().slice(0, 10);
  let spent = 0;

  async function call(tier: 'small' | 'large', req: { system: string; user: string; schemaName: string; schema: object }, maxTokens: number) {
    const model = tier === 'small' ? openai.DEFAULT_AI.smallModel : openai.DEFAULT_AI.largeModel;
    if (spent + openai.estimateTokens(req.system + req.user, maxTokens) > BUDGET) throw new Error(`Sắp vượt ${BUDGET} token, dừng.`);
    const started = Date.now();
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(openai.chatBody({ model, tier, ...req, maxTokens })),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) throw new Error(`${req.schemaName}: HTTP ${res.status}`);
    const parsed = openai.readChat(await res.json());
    spent += parsed.tokens;
    console.log(`${req.schemaName.padEnd(14)} ${model.padEnd(12)} ${String(Date.now() - started).padStart(6)} ms ${String(parsed.tokens).padStart(5)} token`);
    if (!parsed.ok) throw new Error(`${req.schemaName}: kết quả không đọc được`);
    return parsed.data;
  }

  const check = (ok: boolean, what: string) => {
    console.log(`  ${ok ? 'ĐẠT ' : 'LỖI '} ${what}`);
    if (!ok) failed = true;
  };

  // A-03: câu mẫu của SPEC ra đúng 3 khoản.
  const parseData = await call('small', features.parseRequest('sáng phở 45, grab 60, tối siêu thị 320', DEFAULT_CATEGORIES, today), 1_200);
  const items = features.acceptParse(parseData, DEFAULT_CATEGORIES, today);
  check(!!items && items.length === 3, 'tách được 3 khoản');
  check(JSON.stringify(items?.map((i: { amount: number }) => i.amount)) === '[45000,60000,320000]', 'số tiền 45.000, 60.000, 320.000');
  check(items?.[1]?.categoryId === 'di-lai', 'grab → Đi lại');

  // A-04: ghi chú không có trong từ khóa.
  const req = features.categorizeRequest('bộ lego cho bé', 'expense', DEFAULT_CATEGORIES);
  const catData = await call('small', req, 300);
  const cat = features.acceptCategory(catData, 'expense', DEFAULT_CATEGORIES);
  check(cat === 'mua-sam' || cat === 'hieu-hi' || cat === 'giai-tri', `"bộ lego cho bé" → ${cat ?? 'không đoán'}`);

  // A-05: nhận xét tháng từ số tổng hợp.
  const lines = features.monthReviewLines({
    label: 'Tháng 11/2026',
    finished: true,
    income: 15_000_000,
    expense: 9_400_000,
    prevExpense: 8_100_000,
    byCategory: [
      { name: 'Ăn uống', amount: 4_200_000, prev: 3_300_000 },
      { name: 'Đi lại', amount: 1_100_000, prev: 1_200_000 },
    ],
    plan: { expectedIncome: 15_000_000, flexMonth: 6_000_000, flexSpent: 6_900_000 },
  });
  const review = features.acceptReview(await call('large', features.reviewRequest('month', lines), 2_500));
  check(!!review, 'nhận xét đúng dạng');
  if (review) console.log(`  → ${review.title}\n    - ${review.points.join('\n    - ')}\n    * ${review.suggestion}`);

  // Q-04: hỏi đáp, AI chọn hàm rồi diễn đạt; số trong câu phải khớp số app tính.
  const query = await vite.ssrLoadModule('/src/domain/query.ts');
  const question = 'tháng này ăn uống hết bao nhiêu?';
  const route = features.askRouteRequest(question, DEFAULT_CATEGORIES, today);
  const chosen = features.acceptRoute(await call('small', route, 400), DEFAULT_CATEGORIES);
  check(!!chosen && chosen !== 'unknown' && chosen.fn === 'total_expense' && chosen.categoryId === 'an-uong' && chosen.period === 'this_month', `chọn hàm: ${JSON.stringify(chosen)}`);
  const sample = [
    { id: 's1', kind: 'expense', amount: 45_000, categoryId: 'an-uong', walletId: 'cash', note: 'riêng tư', date: today, createdAt: 1, updatedAt: 1 },
    { id: 's2', kind: 'expense', amount: 1_250_000, categoryId: 'an-uong', walletId: 'cash', note: 'riêng tư', date: today, createdAt: 2, updatedAt: 2 },
  ];
  const answer = query.runQuery(chosen && chosen !== 'unknown' ? chosen : { fn: 'total_expense', period: 'this_month', categoryId: 'an-uong' }, { txs: sample, categories: DEFAULT_CATEGORIES, today });
  const phrase = features.askAnswerRequest(question, answer);
  const sentence = features.acceptAnswer(await call('small', phrase, 400), question, answer);
  check(!!sentence, `câu trả lời khớp số: ${sentence ?? '(không khớp, dùng câu trên máy)'}`);

  // H-07: gợi ý thói quen tuần bằng model lớn.
  const habitRows = [
    { name: 'Đọc sách 20 phút', perWeek: 7, last7: 2, prev7: 6, streak: { value: 0, unit: 'ngày' }, doneToday: false, young: false, need: 7, daysLeft: 6 },
    { name: 'Tập gym', perWeek: 3, last7: 3, prev7: 3, streak: { value: 4, unit: 'tuần' }, doneToday: true, young: false, need: 2, daysLeft: 6 },
  ];
  const tips = features.acceptTips(await call('large', features.habitTipsRequest(habitRows, today), 1_500));
  check(!!tips, 'gợi ý thói quen đúng dạng');
  if (tips) console.log(`  → ${tips.join('\n  → ')}`);

  console.log(`Tổng: ${spent} token (giới hạn ${BUDGET})`);
  check(spent <= BUDGET, 'dưới 5.000 token');
} catch (e) {
  failed = true;
  console.error('LỖI', e instanceof Error ? e.message : 'không rõ');
} finally {
  await vite.close();
}
process.exit(failed ? 1 : 0);
