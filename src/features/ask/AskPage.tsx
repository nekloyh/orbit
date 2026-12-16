/**
 * Q-03 trang "Hỏi Orbit": ô hỏi, chip câu mẫu, câu trả lời có số lớn, bảng số liệu và "Vì sao?".
 * Mọi số do app tính (Q-01). Có AI (Q-04): model nhỏ chọn hàm, rồi diễn đạt từ số tổng hợp; câu AI sai số thì dùng câu trên máy.
 * Loại câu chỉ có trên máy (gói H: kỳ mới, so hai kỳ bất kỳ, theo ghi chú, ngân sách, quỹ, vay nợ) không gọi AI.
 * Mỗi câu hỏi chỉ đọc các khoảng ngày nó cần (chỉ mục date), số dư ví từ ledgerSums, quỹ và vay nợ qua chỉ mục goalId/debtId.
 */
import { useRef, useState } from 'react';
import { useCategories, useGoals, usePeopleNames, useSettings } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { askAI } from '../../ai/client';
import { acceptAnswer, acceptRoute, askAnswerRequest, askRouteRequest, mentionsDebt, mentionsPerson, mentionsSplit } from '../../ai/features';
import { type AiFailReason, FAIL_TEXT } from '../../ai/openai';
import { formatNumber } from '../../domain/money';
import {
  ASK_FN_INFO,
  NOT_UNDERSTOOD,
  type Query,
  type QueryAnswer,
  type QueryContext,
  SAMPLE_QUESTIONS,
  askOnDevice,
  fixedNamesOf,
  isLocalQuery,
  mentionsOwnWallet,
  queryNeeds,
  resolvePeriod,
  runQuery,
  understandQuestion,
} from '../../domain/query';
import type { Category, Settings, Transaction } from '../../domain/types';
import { balancesFromNets, walletListOf, walletName } from '../../domain/wallets';
import { readWalletNets } from '../../db/repo';
import { db } from '../../db/schema';
import { amountSize } from '../../ui/AmountField';
import { Button, Chip, FIELD, SectionTitle } from '../../ui/controls';
import { PANEL } from '../../ui/Group';
import { Page } from '../../ui/Page';

interface AiUse {
  model: string;
  /** Token của câu hỏi này (cộng cả lời gọi bị loại); 0 nếu mọi lời gọi lấy từ lưu đệm. */
  tokens: number;
  /** Mọi lời gọi đều lấy từ lưu đệm: lần này không gửi gì mới. */
  cached: boolean;
  /** Dữ liệu đã tới OpenAI, theo thứ tự lời gọi (kể cả lời gọi lỗi sau khi đã gửi). */
  sent: string[];
  /** AI chọn hàm (không phải quy tắc trên máy). */
  routed: boolean;
}

interface Shown {
  question: string;
  answer: QueryAnswer | null;
  text: string;
  by: 'ai' | 'device';
  ai: AiUse | null;
  note: string | null;
}

/** Lỗi xảy ra sau khi yêu cầu đã tới OpenAI (dữ liệu đã gửi đi). */
const reached = (r: AiFailReason) =>
  r === 'timeout' || r === 'auth' || r === 'rate' || r === 'quota' || r === 'model' || r === 'http' || r === 'invalid' || r === 'cancelled';
const READ_FAIL = 'Không đọc được dữ liệu để trả lời. Thử hỏi lại.';

/** Đọc đúng dữ liệu câu hỏi cần (queryNeeds), không đọc cả bảng giao dịch. */
async function loadContext(q: Query, today: string, categories: Category[], settings: Settings | undefined): Promise<QueryContext> {
  const need = queryNeeds(q, today);
  const [lists, plan, goals, goalTxs, debts, debtTxs, nets, fixedPlans] = await Promise.all([
    Promise.all(need.ranges.map(([from, to]) => db.transactions.where('date').between(from, to, true, true).toArray())),
    need.plan ? db.monthPlans.get(need.plan) : undefined,
    need.goals ? db.goals.toArray() : [],
    need.goals ? db.transactions.where('goalId').above('').toArray() : [],
    need.debts ? db.debts.toArray() : [],
    need.debts ? db.transactions.where('debtId').above('').toArray() : [],
    need.wallets ? readWalletNets() : null,
    // Hỏi theo ghi chú: tên khoản cố định của các tháng trong kỳ ("tiền nhà" khớp khoản trả cho "Tiền nhà").
    need.fixedMonths.length ? db.monthPlans.bulkGet(need.fixedMonths) : [],
  ]);
  // Các khoảng có thể chồng nhau: mỗi giao dịch chỉ tính một lần.
  const byId = new Map<string, Transaction>();
  for (const t of [...lists.flat(), ...goalTxs, ...debtTxs]) byId.set(t.id, t);
  return {
    txs: [...byId.values()],
    categories,
    today,
    walletOpening: settings?.walletOpening,
    ...(nets ? { walletBalances: balancesFromNets(nets, settings?.walletOpening, walletListOf(settings?.wallets)) } : {}),
    plan: plan ?? null,
    goals,
    debts,
    ...(fixedPlans.length ? { fixedNames: fixedNamesOf(fixedPlans) } : {}),
  };
}

export function AskPage({ onBack }: { onBack: () => void }) {
  const ui = useUI();
  const categories = useCategories();
  const settings = useSettings();
  const people = usePeopleNames();
  const goals = useGoals();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<Shown | null>(null);
  const [why, setWhy] = useState(false);
  const run = useRef(0);
  /** Lượt hỏi đang chạy: nút Hủy dừng lời gọi AI của lượt này. */
  const pending = useRef<AbortController | null>(null);

  const cancel = () => {
    run.current++;
    pending.current?.abort();
    pending.current = null;
    setBusy(false);
  };

  const ask = async (raw: string) => {
    const question = raw.trim();
    if (!question) return;
    pending.current?.abort();
    const id = ++run.current;
    const ctrl = new AbortController();
    pending.current = ctrl;
    setText(question);
    setWhy(false);
    const today = ui.today;

    // Vay nợ theo kỳ, kỳ chưa hỗ trợ, so hai kỳ khác loại, xếp hạng khoản thu: nói rõ, không hỏi AI.
    const understood = understandQuestion(question, categories, today, goals, people);
    if (understood.unsupported) {
      setShown({ question, answer: null, text: understood.unsupported, by: 'device', ai: null, note: null });
      return;
    }

    setBusy(true);
    try {
      await respond(id, question, understood, ctrl.signal);
    } catch (e) {
      // Đọc dữ liệu lỗi: báo lỗi, không để nút kẹt ở "Đang tính…".
      console.error('Lỗi Hỏi Orbit', e instanceof Error ? e.name : 'không rõ');
      if (id === run.current) setShown({ question, answer: null, text: READ_FAIL, by: 'device', ai: null, note: null });
    } finally {
      if (id === run.current) {
        setBusy(false);
        pending.current = null;
      }
    }
  };

  const respond = async (id: number, question: string, understood: ReturnType<typeof understandQuestion>, signal: AbortSignal) => {
    const today = ui.today;
    const load = (q: Query) => loadContext(q, today, categories, settings);
    // Loại câu chỉ có trên máy (ngân sách, quỹ, vay nợ, theo ghi chú, hai danh mục…): bộ định tuyến AI không biết các hàm
    // này, nên không gọi AI. Cùng đường với bộ chấm bench/hoi-dap.
    if (understood.query && isLocalQuery(understood.query)) {
      const ctx = await load(understood.query);
      if (id !== run.current) return;
      const r = askOnDevice(understood, ctx);
      setShown({ question, answer: r.answer, text: r.text, by: 'device', ai: null, note: null });
      return;
    }

    let query: Query | null = understood.query;
    let note: string | null = null;
    let model: string | null = null;
    let tokens = 0;
    let fresh = false;
    let routed = false;
    const sent: string[] = [];
    const failed = (r: { reason: AiFailReason; tokens?: number }, payload: string) => {
      if (reached(r.reason)) {
        sent.push(payload);
        fresh = true;
        tokens += r.tokens ?? 0;
      }
    };

    if (mentionsPerson(question, people)) {
      note = 'Câu hỏi có tên người trong sổ vay nợ nên chỉ trả lời trên máy (không gửi lên AI).';
    } else if (mentionsSplit(question)) {
      note = 'Câu hỏi có chữ "chia" nên chỉ trả lời trên máy (không gửi lên AI).';
    } else if (mentionsDebt(question)) {
      note = 'Câu hỏi nói về vay nợ nên chỉ trả lời trên máy (không gửi lên AI).';
    } else if (mentionsOwnWallet(question)) {
      note = 'Câu hỏi có tên ví bạn đặt nên chỉ trả lời trên máy (không gửi lên AI).';
    } else {
      const route = askRouteRequest(question, categories, today);
      const r = await askAI({ feature: 'ask', ...route, signal, accept: (d) => acceptRoute(d, categories) });
      if (id !== run.current) return;
      if (r.ok) {
        model = r.model;
        sent.push(r.user);
        tokens += r.tokens;
        fresh ||= !r.cached;
        // AI nói "unknown" thì giữ cách hiểu trên máy (nếu có).
        if (r.data !== 'unknown') {
          query = r.data;
          routed = true;
        }
      } else {
        failed(r, route.user);
        if (r.reason !== 'no-key' && r.reason !== 'off') note = FAIL_TEXT[r.reason];
      }
    }
    // Tên không bắt đầu bằng "use": ESLint (rules-of-hooks) coi hàm "use" là hook của React.
    const aiUse = (): AiUse | null => (sent.length ? { model: model ?? '', tokens, cached: !fresh, sent, routed } : null);

    if (!query) {
      const askedAi = model ? `Đã hỏi AI (${model}) nhưng AI cũng chưa hiểu.` : null;
      setShown({ question, answer: null, text: NOT_UNDERSTOOD, by: 'device', ai: aiUse(), note: note ?? askedAi });
      return;
    }
    const ctx = await load(query);
    if (id !== run.current) return;
    // Không có AI (hoặc AI không chọn hàm): đúng đường trên máy; AI chọn hàm: chạy hàm AI chọn.
    const local = routed ? null : askOnDevice(understood, ctx);
    const answer = routed ? runQuery(query, ctx) : local!.answer;
    let sentence = routed ? answer!.headline : local!.text;
    let by: Shown['by'] = 'device';
    if (model && answer) {
      const req = askAnswerRequest(question, answer, settings?.ai?.tone);
      const r = await askAI({ feature: 'ask', ...req, signal, accept: (d) => acceptAnswer(d, question, answer, categories) });
      if (id !== run.current) return;
      if (r.ok) {
        sentence = r.data;
        by = 'ai';
        model = r.model;
        sent.push(r.user);
        tokens += r.tokens;
        fresh ||= !r.cached;
      } else {
        failed(r, req.user);
        if (r.reason === 'invalid') note = 'Câu AI không khớp số app tính, nên dùng câu trả lời trên máy.';
        else if (r.reason !== 'no-key' && r.reason !== 'off') note = FAIL_TEXT[r.reason];
      }
    }
    setShown({ question, answer, text: sentence, by, ai: aiUse(), note });
  };

  const a = shown?.answer ?? null;
  const bigText = a && a.big !== null ? `${a.big < 0 ? '−' : ''}${formatNumber(Math.abs(a.big))}` : null;

  return (
    <Page title="Hỏi Orbit" onBack={onBack}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(text);
        }}
      >
        {/* D-133: ô hỏi là rãnh lõm; câu trả lời trong một thẻ trắng; "Vì sao?" là nút chữ 13/600 không gạch chân. */}
        <label className="flex flex-col gap-1">
          <span className="text-[13px] leading-[18px] font-semibold">Hỏi về chi tiêu</span>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            enterKeyHint="send"
            placeholder="Tháng này ăn uống bao nhiêu?"
            className={FIELD}
          />
        </label>
        <Button type="submit" block disabled={!text.trim() || busy} data-testid="ask-submit">
          {busy ? 'Đang tính…' : 'Hỏi'}
        </Button>
        {/* Lời gọi AI có thể mất tới 20 giây mỗi lượt: cho dừng, giữ câu trả lời trước đó. */}
        {busy && (
          <Button variant="secondary" block onClick={cancel} data-testid="ask-cancel">
            Hủy
          </Button>
        )}
      </form>

      {/* Một hàng chip cuộn ngang, để câu trả lời không bị đẩy xuống dưới. */}
      <div className="-mx-4 mt-2 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none]" role="group" aria-label="Câu mẫu">
        {SAMPLE_QUESTIONS.map((q) => (
          // Chip trắng trên Nền đất (chip thường nền Nền phím gần trùng nền trang).
          <Chip key={q} action onClick={() => void ask(q)} disabled={busy} className="shrink-0 whitespace-nowrap bg-giay!">
            {q}
          </Chip>
        ))}
      </div>

      {shown && (
        <section className="mt-3 flex flex-col" data-testid="ask-answer" aria-live="polite">
          <div className="px-4">
            <SectionTitle>Trả lời</SectionTitle>
          </div>
          <div className={PANEL}>
            <p className="m-0 text-[15px] leading-6 font-semibold" data-testid="ask-text">
              {shown.text}
            </p>
            {bigText && (
              <div className="mt-2 flex items-baseline gap-1.5 whitespace-nowrap">
                <span className="font-so font-extrabold tracking-[-1px] tabular" style={{ fontSize: amountSize(bigText), lineHeight: 1 }} data-testid="ask-big">
                  {bigText}
                </span>
                <span className="don-vi">₫</span>
              </div>
            )}
            {a && a.rows.length > 0 && (
              <dl className="m-0 mt-3">
                {a.rows.map((r, i) => (
                  <div key={i} className="flex min-h-9 items-center justify-between gap-3 py-1 text-[15px]">
                    <dt className="text-chu-phu">{r.label}</dt>
                    <dd className="m-0 text-right font-semibold tabular">{r.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <p className="chu-thich m-0 mt-2 text-chu-phu" data-testid="ask-source">
              {shown.by === 'ai' && shown.ai
                ? `Diễn đạt bằng AI · ${shown.ai.model} · ${shown.ai.cached ? 'đã lưu, không tốn thêm token' : `${formatNumber(shown.ai.tokens)} token`}`
                : 'Trả lời trên máy'}
            </p>
            {shown.note && (
              <p className="chu-thich m-0 mt-1 text-chu-phu" role="status" data-testid="ask-note">
                {shown.note}
              </p>
            )}
            {!a && (
              <p className="chu-thich m-0 mt-1 text-chu-phu">
                Orbit hiểu: tổng chi, tổng thu (một hay vài danh mục), chi nhiều nhất, ngày hay tháng chi nhiều nhất, khoản lớn nhất, trung bình mỗi ngày, so hai kỳ, số
                dư ví, hỏi theo ghi chú ("trà sữa", "grab") và số lần, còn tiêu được bao nhiêu, có vượt hạn mức không, quỹ và vay nợ.
              </p>
            )}
            {a && (
              <>
                <button type="button" onClick={() => setWhy((w) => !w)} aria-expanded={why} className="press mt-1 -ml-1 h-11 self-start px-1 text-[13px] font-semibold text-muc">
                  Vì sao?
                </button>
                {why && (
                  <div className="pt-1" data-testid="ask-why">
                    <dl className="m-0">
                      <WhyRow label="Hàm đã chạy" value={`${a.query.fn} (${ASK_FN_INFO[a.query.fn]})`} />
                      <WhyRow label="Kỳ" value={`${a.period.label}: ${a.period.from} đến ${a.period.to}`} />
                      {a.query.against && <WhyRow label="Kỳ để so" value={againstLabel(a.query, ui.today)} />}
                      {a.query.categoryId && <WhyRow label="Danh mục" value={categories.find((c) => c.id === a.query.categoryId)?.name ?? a.query.categoryId} />}
                      {a.query.categoryIds && (
                        <WhyRow label="Danh mục" value={a.query.categoryIds.map((id) => categories.find((c) => c.id === id)?.name ?? id).join(', ')} />
                      )}
                      {a.query.fn === 'wallet_balance' && <WhyRow label="Ví" value={a.query.walletId ? walletName(a.query.walletId) : 'Tất cả ví'} />}
                      <WhyRow label="Hiểu câu hỏi bằng" value={shown.ai?.routed ? `AI (${shown.ai.model})` : 'quy tắc trên máy'} />
                      {shown.ai && (
                        <WhyRow
                          label="Token AI"
                          value={shown.ai.cached ? 'lấy từ lưu đệm, không tốn thêm' : shown.ai.tokens > 0 ? `${formatNumber(shown.ai.tokens)} token` : 'chưa đo được (lời gọi lỗi)'}
                        />
                      )}
                    </dl>
                    {shown.ai ? (
                      <>
                        <p className="chu-thich m-0 mt-2 text-chu-phu">
                          {shown.ai.cached ? 'Dữ liệu đã gửi cho AI ở lần hỏi trước' : 'Dữ liệu đã gửi cho AI'} (câu hỏi, tên danh mục, số tổng hợp; không có ghi chú, tên
                          người hay từng giao dịch):
                        </p>
                        {shown.ai.sent.map((s, i) => (
                          <pre key={i} className="m-0 mt-1 rounded-xl bg-nen-phim p-2 text-[13px] leading-4 whitespace-pre-wrap" data-testid="ask-sent">
                            {s}
                          </pre>
                        ))}
                      </>
                    ) : (
                      <p className="chu-thich m-0 mt-2 text-chu-phu">Không gửi gì lên AI.</p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      )}
    </Page>
  );
}

/** Kỳ để so của câu so sánh hai kỳ bất kỳ, như dòng "Kỳ". */
function againstLabel(q: Query, today: string): string {
  const p = resolvePeriod(q.against!.period, today, q.against!.month, q.against!.days);
  return `${p.label}: ${p.from} đến ${p.to}`;
}

function WhyRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 py-1.5 text-[13px]">
      <dt className="shrink-0 text-chu-phu">{label}</dt>
      <dd className="m-0 text-right font-semibold">{value}</dd>
    </div>
  );
}
