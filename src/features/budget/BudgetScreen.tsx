/**
 * Ngân sách (D-66, bản final v0.7 "Tiền của tôi đang ở đâu, sắp phải trả gì?"): dải Trăng có số Thực có (tiền trong ví
 * trừ tiền đang nợ); tờ giấy chia bằng tiêu đề nhóm: Lưu ý, Sắp tới (hóa đơn và thu nhập dự kiến, cùng dấu với lịch), Ví,
 * Quỹ, Vay nợ, Hạn mức, Kế hoạch tháng. Không còn mục gập (D-60): mỗi nhóm ngắn và luôn mở.
 */
import { useCategoryMap, useDebts, useGoals, useLinkedTxs, useMonthTxs, usePlan, useSettings, useWalletBalances, useWallets } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { type Budget, billsOf, computeBudget, dailyRangeLabel, fixedTotal, incomeStatus, limitStatuses } from '../../domain/budget';
import { addMonths, formatDMShort, formatDue, formatMonthName, monthOf, toISODate } from '../../domain/dates';
import { debtNetTotals, debtStatuses, goalStatuses, openDebts } from '../../domain/ledgers';
import { floorTo, formatCompact, formatNumber, formatPercent } from '../../domain/money';
import type { MonthPlan, Transaction } from '../../domain/types';
import { walletName } from '../../domain/wallets';
import { amountSize } from '../../ui/AmountField';
import { Button, DropButton, EmptyState, IconButton, ProgressBar, TextAction } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { GroupHeader, ListGroup, ListRow } from '../../ui/List';
import { BillMark, IncomeMark } from '../../ui/Marks';
import { TabScroll } from '../../ui/TabFrame';
import { glyphOf } from '../ledger/txDisplay';
import { NoticeSection } from '../insights/CardSlot';

/** Số tiền chi linh hoạt hôm nay vượt cận trên hạn mức ngày (0 nếu chưa vượt). */
export function todayOver(b: Budget): number {
  return b.daily && b.todayFlexSpent > b.daily.upper ? b.todayFlexSpent - b.daily.upper : 0;
}

const signed = (n: number) => `${n < 0 ? '−' : ''}${formatNumber(Math.abs(n))}`;
/** Số gọn không kèm ₫ cho số nhỏ (D-66: số trong danh sách không kèm ₫): 0 → "0", 2.700.000 → "2,7tr". */
const short = (n: number) => (Math.abs(n) < 1_000 ? formatNumber(n) : formatCompact(n));
/** Như short nhưng làm tròn xuống theo bậc rút gọn, để quỹ 5.960.000 / 6tr không hiện thành "6tr / 6tr" khi chưa đủ. */
const shortDown = (n: number) => short(n >= 1_000_000 ? floorTo(n, 100_000) : n >= 1_000 ? floorTo(n, 100) : n);

export function BudgetScreen() {
  const ui = useUI();
  const { today, month } = ui;
  const plan = usePlan(month);
  const txs = useMonthTxs(month);
  const monthNo = Number(month.slice(5, 7));

  return (
    <TabScroll
      testId="budget-scroll"
      flush
      band={
        <>
          <header className="flex h-11 items-center justify-between">
            <h1 className="ten-man m-0">Ngân sách</h1>
            <div className="flex items-center gap-1">
              <DropButton label={`Chọn tháng, đang xem tháng ${monthNo}`} onClick={() => ui.openSheet({ name: 'month', current: month })}>
                {formatMonthName(month, today)}
              </DropButton>
              <IconButton icon="plus" label="Sửa ngân sách" className="-mr-2.5" onClick={() => ui.push({ name: 'plan', month })} />
            </div>
          </header>
          <RealMoney />
        </>
      }
    >
      {plan === null && (
        <div className="mt-3 px-5">
          <EmptyState
            title={`Chưa có ngân sách tháng ${monthNo}`}
            text="Thu nhập, khoản cố định, hạn mức. Khoảng 1 phút."
            action={<Button onClick={() => ui.push({ name: 'plan', month })}>Lập ngân sách tháng {monthNo}</Button>}
          />
        </div>
      )}
      <div className="px-5">
        <NoticeSection />
      </div>
      {plan && txs && <Upcoming plan={plan} txs={txs} today={today} />}
      <Wallets />
      <Goals />
      <Debts today={today} />
      {plan && txs && <Limits plan={plan} txs={txs} />}
      <PlanGroup plan={plan ?? null} txs={txs} today={today} month={month} />
    </TabScroll>
  );
}

/** Dải Trăng: số Thực có = tổng các ví trừ tiền đang nợ (tiền đi vay nằm trong ví nhưng phải trả, D-60). */
function RealMoney() {
  const ui = useUI();
  const balances = useWalletBalances();
  const debts = useDebts();
  const linked = useLinkedTxs();
  if (!balances) return null;
  const inWallets = Object.values(balances).reduce((a, b) => a + b, 0);
  const owe = debtNetTotals(debts, linked, ui.today).borrowed;
  const real = inWallets - owe;
  const text = signed(real);
  return (
    <>
      <div className="mt-3 text-[15px] leading-5">Thực có</div>
      <div className="flex items-baseline gap-1.5 whitespace-nowrap">
        <span className="font-so font-extrabold tracking-[-1px] tabular" style={{ fontSize: amountSize(text), lineHeight: '56px' }} data-testid="budget-real">
          {text}
        </span>
        <span className="don-vi">₫</span>
      </div>
      {owe > 0 && (
        <p className="m-0 mt-1 text-[13px] leading-[18px] text-chu-phu tabular" data-testid="wallets-owe">
          Trong ví <b className="font-semibold text-muc">{formatCompact(inWallets)}</b> · đang nợ <b className="font-semibold text-muc">{formatCompact(owe)}</b>
        </p>
      )}
    </>
  );
}

/**
 * Sắp tới: hóa đơn chưa trả (hình thoi) và thu nhập dự kiến chưa nhận (chấm Cực quang), mỗi dòng một nút "Đã trả" / "Đã nhận"
 * mở màn Thêm đã điền sẵn. Khoản đã xong vẫn ở cuối nhóm, chữ phụ, để biết tháng này đã trả gì.
 */
function Upcoming({ plan, txs, today }: { plan: MonthPlan; txs: Transaction[]; today: string }) {
  const ui = useUI();
  const settings = useSettings();
  const bills = billsOf(plan, txs, today);
  const income = incomeStatus(plan, txs, today, settings ? toISODate(new Date(settings.installedAt)) : undefined);
  if (bills.length === 0 && !income) return null;
  const pendingBills = bills.filter((b) => b.paidAmount === null);
  const paidBills = bills.filter((b) => b.paidAmount !== null);
  const incomeDone = income ? income.received !== null || income.beforeStart || income.covered : false;
  const doneCount = paidBills.length + (incomeDone ? 1 : 0);
  const total = bills.length + (income ? 1 : 0);
  const check = { mark: <Icon name="check" size={16} stroke={2.5} className="text-thu" /> };
  const when = (s: NonNullable<typeof income>) =>
    s.date === null ? 'chưa đặt ngày' : s.daysUntil === 0 ? 'nhận hôm nay' : s.daysUntil! < 0 ? `nhận ${formatDMShort(s.date)} (đã qua)` : `nhận ${formatDue(s.date, today)}`;

  const incomeRow =
    income &&
    (incomeDone ? (
        <ListRow
          glyph={check}
          title={<span className="text-chu-phu">{income.received !== null ? 'Đã nhận thu nhập' : income.beforeStart ? 'Đã nằm trong số dư ví đầu' : 'Đã ghi thu tháng này'}</span>}
          value={income.received !== null ? formatNumber(income.received) : income.covered && !income.beforeStart ? formatNumber(income.recorded) : undefined}
          testId="income-done"
        />
      ) : (
        <ListRow
          glyph={{ mark: <IncomeMark size={12} /> }}
          title={`Thu nhập ${short(income.amount)}`}
          sub={
            // Số tiền lên dòng chính để dòng phụ (ngày nhận, ví nhận) không bị cắt cạnh nút "Đã nhận" trên màn 375 pt.
            <span className={income.daysUntil !== null && income.daysUntil <= 0 ? 'font-semibold text-muc' : ''} data-testid="income-when">
              {when(income)} · {walletName(income.walletId)}
            </span>
          }
          trailing={
            <Button variant="secondary" size="md" onClick={() => ui.openAdd({ income: plan.month })}>
              Đã nhận
            </Button>
          }
          testId="income-section"
        />
      ));

  return (
    <section className="flex flex-col" data-testid="upcoming-section">
      <GroupHeader title="Sắp tới" total={doneCount > 0 ? `đã xong ${doneCount}/${total}` : undefined} />
      <ListGroup>
        {!incomeDone && incomeRow}
        {pendingBills.map((b) => (
          <ListRow
            key={b.item.id}
            glyph={{ mark: <BillMark size={12} /> }}
            title={b.item.name}
            sub={
              <span className={b.daysUntilDue < 0 ? 'font-semibold text-vuot' : b.daysUntilDue <= 3 ? 'font-semibold text-muc' : ''}>
                {short(b.item.amount)} · {b.daysUntilDue < 0 ? formatDue(b.dueDate, today) : `hạn ${formatDue(b.dueDate, today)}`}
              </span>
            }
            trailing={
              <Button variant="secondary" size="md" onClick={() => ui.openAdd({ bill: { month: plan.month, fixedItemId: b.item.id } })}>
                Đã trả
              </Button>
            }
            testId="bill-row"
          />
        ))}
        {incomeDone && incomeRow}
        {paidBills.map((b) => (
          <ListRow
            key={b.item.id}
            glyph={check}
            title={
              <span className="text-chu-phu">
                {b.item.name}
                <span className="sr-only">, đã trả</span>
              </span>
            }
            value={formatNumber(b.paidAmount!)}
            testId="bill-paid"
          />
        ))}
      </ListGroup>
    </section>
  );
}

function Wallets() {
  const ui = useUI();
  const wallets = useWallets();
  const balances = useWalletBalances();
  if (!balances) return null;
  const total = Object.values(balances).reduce((a, b) => a + b, 0);
  return (
    <section className="flex flex-col" data-testid="wallets-section">
      <GroupHeader title="Ví" total={signed(total)} action={<TextAction onClick={() => ui.push({ name: 'wallets' })}>Sửa ví</TextAction>} />
      <ListGroup>
        {wallets.all
          .filter((w) => !w.archived || (balances[w.id] ?? 0) !== 0)
          .map((w) => (
            <ListRow key={w.id} compact title={w.name} value={signed(balances[w.id] ?? 0)} onClick={() => ui.push({ name: 'wallets' })} testId="wallet-balance" />
          ))}
      </ListGroup>
    </section>
  );
}

function Goals() {
  const ui = useUI();
  const goals = useGoals().filter((g) => !g.archived);
  const linked = useLinkedTxs();
  const statuses = goalStatuses(goals, linked);
  return (
    <section className="flex flex-col" data-testid="goals-section">
      <GroupHeader title="Quỹ" action={statuses.length > 0 ? <TextAction onClick={() => ui.openSheet({ name: 'new-goal' })}>+ Quỹ</TextAction> : undefined} />
      {statuses.length === 0 ? (
        <div className="flex flex-col items-start px-5 pt-1.5 pb-1">
          <Button variant="secondary" size="md" onClick={() => ui.openSheet({ name: 'new-goal' })} data-testid="create-goal">
            Tạo quỹ
          </Button>
        </div>
      ) : (
        <ListGroup>
          {statuses.map((s) => (
            <ListRow
              key={s.goal.id}
              title={s.goal.name}
              sub={s.goal.target > 0 ? <ProgressBar value={s.ratio} tone={s.ratio >= 1 ? 'good' : 'sun'} label={s.goal.name} /> : 'chưa đặt mục tiêu'}
              value={
                <span className="text-[13px] text-chu-phu">
                  {s.goal.target <= 0 ? short(s.balance) : s.ratio >= 1 ? 'Đã đủ' : `${shortDown(s.balance)} / ${formatCompact(s.goal.target)}`}
                </span>
              }
              onClick={() => ui.push({ name: 'goal', goalId: s.goal.id })}
              ariaLabel={`${s.goal.name}: ${s.goal.target > 0 ? `${formatNumber(s.balance)} trên ${formatNumber(s.goal.target)} ₫, ${formatPercent(s.ratio)}` : `${formatNumber(s.balance)} ₫, chưa đặt mục tiêu`}`}
            />
          ))}
        </ListGroup>
      )}
    </section>
  );
}

function Debts({ today }: { today: string }) {
  const ui = useUI();
  const debts = useDebts();
  const linked = useLinkedTxs();
  const statuses = debtStatuses(debts, linked, today);
  const open = openDebts(statuses);
  const totals = debtNetTotals(debts, linked, today);
  // Khoản chia tiền (G-10) gộp thành một dòng mở trang Chia tiền; danh sách dưới chỉ còn khoản vay thường.
  const splitOpen = open.filter((s) => s.debt.split);
  const splitPeople = new Set(splitOpen.map((s) => s.debt.person.trim().toLowerCase())).size;
  if (debts.length === 0) return null;
  const summary = [totals.lent > 0 ? `cho ${formatCompact(totals.lent)}` : '', totals.borrowed > 0 ? `nợ ${formatCompact(totals.borrowed)}` : ''].filter(Boolean).join(' · ');
  return (
    <section className="flex flex-col" data-testid="debts-section">
      <GroupHeader title="Vay nợ" total={summary || 'đã xong'} action={<TextAction onClick={() => ui.push({ name: 'debts' })}>Tất cả</TextAction>} />
      <ListGroup>
        {debts.some((d) => d.split) && (
          <ListRow
            compact
            title="Chia tiền"
            value={<span className="text-chu-phu">{splitPeople ? `${splitPeople} người chưa xong` : 'Đã xong hết'}</span>}
            onClick={() => ui.push({ name: 'splits' })}
            testId="open-splits"
          />
        )}
        {open
          .filter((s) => !s.debt.split)
          .slice(0, 5)
          .map((s) => (
            <ListRow
              key={s.debt.id}
              title={`${s.debt.direction === 'lent' ? 'Cho' : 'Vay'} ${s.debt.person}`}
              sub={s.debt.dueDate ? <span className={s.overdueDays ? 'font-semibold text-vuot' : ''}>hẹn {formatDMShort(s.debt.dueDate)}</span> : undefined}
              value={`còn ${short(s.remaining)}`}
              onClick={() => ui.push({ name: 'debt', debtId: s.debt.id })}
            />
          ))}
      </ListGroup>
    </section>
  );
}

/** Hạn mức theo danh mục: chỉ hiện khi đã đặt. Thanh mảnh đổi màu theo mức (Hoàng hôn sắp hết, Sao Hỏa vượt); chữ không tô màu. */
function Limits({ plan, txs }: { plan: MonthPlan; txs: Transaction[] }) {
  const ui = useUI();
  const cats = useCategoryMap();
  const rows = limitStatuses(plan, txs).sort((a, b) => b.ratio - a.ratio);
  if (rows.length === 0) return null;
  const over = rows.filter((r) => r.ratio > 1).length;
  return (
    <section className="flex flex-col" data-testid="limits-section">
      <GroupHeader title="Hạn mức" total={over > 0 ? `${over} vượt` : undefined} action={<TextAction onClick={() => ui.push({ name: 'plan', month: plan.month })}>Sửa</TextAction>} />
      <ListGroup>
        {rows.map((r) => {
          const c = cats.get(r.categoryId);
          const name = c?.name ?? 'Danh mục đã xóa';
          const left = r.limit - r.spent;
          const tone = r.ratio > 1 ? 'bad' : r.ratio >= 0.9 ? 'warn' : 'ink';
          return (
            <ListRow
              key={r.categoryId}
              glyph={{ char: c ? glyphOf(c.icon, c.name) : '•' }}
              title={name}
              sub={<ProgressBar value={r.ratio} tone={tone} label={`Hạn mức ${name}`} />}
              value={
                <span className="flex flex-col items-end">
                  <span>{r.ratio > 1 ? `vượt ${short(-left)}` : `còn ${short(left)}`}</span>
                  <span className="text-[13px] leading-[17px] text-chu-phu">{formatPercent(r.ratio)}</span>
                </span>
              }
              testId="limit-row"
            />
          );
        })}
      </ListGroup>
    </section>
  );
}

/**
 * Kế hoạch tháng: để tiêu (chạm để sửa), đã tiêu, còn lại; tháng đang sống thêm "Hôm nay nên tiêu".
 * Cuối nhóm là Tổng kết tháng trước (hoặc tháng đang xem nếu đã qua).
 */
function PlanGroup({ plan, txs, today, month }: { plan: MonthPlan | null; txs: Transaction[] | undefined; today: string; month: string }) {
  const ui = useUI();
  const current = monthOf(today);
  const summaryMonth = month < current ? month : addMonths(current, -1);
  const b = plan && txs ? computeBudget(plan, txs, today) : null;
  const flex = plan ? plan.expectedIncome + plan.carryOver - fixedTotal(plan) - plan.savingTarget : 0;
  const overToday = b ? todayOver(b) : 0;
  const summary = (
    <ListRow compact title={`Tổng kết tháng ${Number(summaryMonth.slice(5, 7))}`} value={<Icon name="forward" size={18} />} onClick={() => ui.push({ name: 'summary', month: summaryMonth })} />
  );
  if (!plan || !b)
    return (
      <div className="mt-3">
        <ListGroup>{summary}</ListGroup>
      </div>
    );
  return (
    <section className="flex flex-col" data-testid="plan-section">
      <GroupHeader
        title={`Kế hoạch tháng ${Number(month.slice(5, 7))}`}
        total={b.flexMonth > 0 && b.pctSpent !== null ? `đã tiêu ${formatPercent(b.pctSpent)}` : undefined}
        action={<TextAction onClick={() => ui.push({ name: 'plan', month: plan.month })}>Sửa</TextAction>}
      />
      {b.flexMonth <= 0 && <p className="m-0 px-5 pb-1 text-[13px] leading-[18px] font-semibold text-vuot">Khoản cố định và tiết kiệm đã vượt thu nhập dự kiến, không còn tiền để tiêu linh hoạt.</p>}
      <ListGroup>
        <ListRow compact title="Để tiêu" value={formatNumber(Math.max(0, flex))} onClick={() => ui.push({ name: 'plan', month: plan.month })} />
        <ListRow compact title="Đã tiêu" value={formatNumber(b.flexSpent)} />
        <ListRow compact title={b.flexLeft < 0 ? 'Chi vượt kế hoạch' : 'Còn lại'} value={<span data-testid="budget-left">{formatNumber(Math.abs(b.flexLeft))}</span>} />
        {monthOf(today) === plan.month && (
          <ListRow
            title="Hôm nay nên tiêu"
            sub={b.overspent ? `Vượt ${formatNumber(-b.flexLeft)} ₫ so với kế hoạch` : `Đã chi ${formatNumber(b.todayFlexSpent)} ₫, còn ${b.daysLeft} ngày`}
            value={
              <span className="flex flex-col items-end" data-testid="daily-range">
                <span>{dailyRangeLabel(b)}</span>
                {overToday > 0 && <span className="text-[13px] leading-[17px] text-chu-phu">vượt {formatNumber(overToday)} ₫</span>}
              </span>
            }
          />
        )}
        {summary}
      </ListGroup>
    </section>
  );
}
