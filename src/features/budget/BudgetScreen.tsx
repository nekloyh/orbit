/**
 * Ngân sách (thiết kế "Budget"): còn lại để tiêu của tháng, thanh tổng, hạn mức hôm nay (N-06), mục "Lưu ý"
 * (thông điệp và khoản định kỳ đến hạn), từng danh mục, hóa đơn (F-50), số dư ví (B-02), quỹ mục tiêu, vay nợ, kế hoạch tháng.
 */
import { useCategoryMap, useDebts, useGoals, useLinkedTxs, useMonthTxs, usePlan, useSettings, useWalletBalances, useWallets } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { type Budget, billsOf, computeBudget, fixedTotal, incomeStatus, limitStatuses } from '../../domain/budget';
import { addMonths, formatDMShort, formatDue, formatMonthName, monthOf, toISODate } from '../../domain/dates';
import { debtNetTotals, debtStatuses, goalStatuses, openDebts } from '../../domain/ledgers';
import { formatCompact, formatNumber, formatPercent } from '../../domain/money';
import type { MonthPlan, Transaction } from '../../domain/types';
import { amountSize } from '../../ui/AmountField';
import { Balance, Button, DropButton, EmptyState, Fold, IconButton, ProgressBar, TextAction, TotalBar } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { walletName } from '../../domain/wallets';
import { NoticeSection } from '../insights/CardSlot';

export function dailyRangeLabel(b: Budget): string {
  if (b.overspent) return 'Đã vượt kế hoạch tháng';
  if (!b.daily) return '—';
  if (b.daily.upper < 10_000) return 'dưới 10.000 ₫';
  return `${formatNumber(b.daily.lower)}–${formatNumber(b.daily.upper)} ₫`;
}

/** Số tiền chi linh hoạt hôm nay vượt cận trên hạn mức ngày (0 nếu chưa vượt). */
export function todayOver(b: Budget): number {
  return b.daily && b.todayFlexSpent > b.daily.upper ? b.todayFlexSpent - b.daily.upper : 0;
}

export function BudgetScreen() {
  const ui = useUI();
  const { today, month } = ui;
  const plan = usePlan(month);
  const txs = useMonthTxs(month);
  const monthNo = Number(month.slice(5, 7));
  const current = monthOf(today);

  return (
    <div className="band-top h-full overflow-y-auto overscroll-contain" data-testid="budget-scroll">
      <div className="flex flex-col px-4 pb-6">
        <header className="flex h-11 items-center justify-between">
          <h1 className="ten-man m-0">Ngân sách</h1>
          <div className="flex items-center gap-1">
            <DropButton label={`Chọn tháng, đang xem tháng ${monthNo}`} onClick={() => ui.openSheet({ name: 'month', current: month })}>
              {formatMonthName(month, today)}
            </DropButton>
            <IconButton icon="plus" label="Sửa ngân sách" className="-mr-2.5" onClick={() => ui.push({ name: 'plan', month })} />
          </div>
        </header>

        {plan === null && (
          <div className="mt-3">
            <EmptyState
              title={`Chưa có ngân sách tháng ${monthNo}`}
              text="Thu nhập, khoản cố định, hạn mức. Khoảng 1 phút."
              action={<Button onClick={() => ui.push({ name: 'plan', month })}>Lập ngân sách tháng {monthNo}</Button>}
            />
          </div>
        )}
        {plan && txs && <Totals plan={plan} txs={txs} today={today} />}

        <NoticeSection />

        {plan && txs && <Limits plan={plan} txs={txs} />}
        {plan && txs && plan.expectedIncome > 0 && <Income plan={plan} txs={txs} today={today} />}
        {plan && txs && plan.fixedItems.length > 0 && <Bills plan={plan} txs={txs} today={today} />}
        <Wallets />
        <Goals />
        <Debts today={today} />
        {plan && <PlanLines plan={plan} />}

        <button
          type="button"
          onClick={() => ui.push({ name: 'summary', month: month < current ? month : addMonths(current, -1) })}
          className="mt-5 flex h-12 w-full items-center justify-between border-y border-muc text-[15px] font-semibold"
        >
          Tổng kết tháng {Number((month < current ? month : addMonths(current, -1)).slice(5, 7))}
          <Icon name="forward" size={18} />
        </button>
      </div>
    </div>
  );
}

function Totals({ plan, txs, today }: { plan: MonthPlan; txs: Transaction[]; today: string }) {
  const b = computeBudget(plan, txs, today);
  const over = b.flexLeft < 0;
  const text = formatNumber(Math.abs(b.flexLeft));
  const ratio = b.flexMonth > 0 ? b.flexSpent / b.flexMonth : b.flexSpent > 0 ? 2 : 0;
  const inMonth = monthOf(today) === plan.month;
  const overToday = todayOver(b);
  return (
    <>
      <div className="mt-3 text-[15px] leading-5 font-medium">{over ? 'Đã chi vượt kế hoạch' : 'Còn lại để tiêu'}</div>
      <div className={`flex items-baseline gap-1.5 whitespace-nowrap ${over ? 'text-vuot' : ''}`}>
        <span className="font-so font-extrabold tracking-[-1px] tabular" style={{ fontSize: amountSize(text, 48), lineHeight: '48px' }} data-testid="budget-left">
          {text}
        </span>
        <span className="text-[16px] font-bold">₫</span>
      </div>
      <div className="mt-2.5">
        <TotalBar value={ratio} label={`Đã dùng ${formatPercent(Math.min(ratio, 9.99))} ngân sách tháng`} />
      </div>
      <div className="mt-1.5 flex justify-between text-[13px] leading-[18px] tabular" data-testid="pace-text">
        <span>
          Đã chi {formatNumber(b.flexSpent)} trong {formatNumber(Math.max(0, b.flexMonth))} ₫
        </span>
        <span className="font-bold">{b.pctSpent === null ? '—' : formatPercent(b.pctSpent)}</span>
      </div>
      {b.flexMonth <= 0 && (
        <p className="m-0 mt-1 text-[13px] leading-[18px] font-bold text-vuot">Khoản cố định và tiết kiệm đã vượt thu nhập dự kiến, không còn tiền để tiêu linh hoạt.</p>
      )}
      {inMonth && (
        <div className="mt-4 flex items-center justify-between border-y border-ke-nhat py-2.5">
          <div className="min-w-0">
            <div className="text-[13px] leading-[18px] font-semibold">Hôm nay có thể chi</div>
            <div className="text-[12px] leading-4 text-chu-phu tabular">
              {b.overspent
                ? `Vượt ${formatNumber(-b.flexLeft)} ₫ so với kế hoạch`
                : `Đã chi ${formatNumber(b.todayFlexSpent)} ₫, còn ${b.daysLeft} ngày tính cả hôm nay`}
            </div>
          </div>
          <div className={`shrink-0 text-right text-[15px] font-bold whitespace-nowrap tabular ${b.overspent || overToday > 0 ? 'text-vuot' : ''}`} data-testid="daily-range">
            {dailyRangeLabel(b)}
            {overToday > 0 && <div className="text-[12px] leading-4">vượt {formatNumber(overToday)} ₫</div>}
          </div>
        </div>
      )}
    </>
  );
}

function Limits({ plan, txs }: { plan: MonthPlan; txs: Transaction[] }) {
  const ui = useUI();
  const cats = useCategoryMap();
  const rows = limitStatuses(plan, txs).sort((a, b) => b.ratio - a.ratio);
  return (
    <Fold
      id="limits"
      title="Hạn mức"
      open={rows.some((r) => r.ratio >= 0.9)}
      summary={rows.length === 0 ? 'chưa đặt' : rows.some((r) => r.ratio > 1) ? `${rows.filter((r) => r.ratio > 1).length} vượt` : `${rows.length} danh mục`}
      action={<TextAction onClick={() => ui.push({ name: 'plan', month: plan.month })}>{rows.length === 0 ? 'Đặt hạn mức' : 'Sửa'}</TextAction>}
    >
      {rows.length > 0 &&
        rows.map((r) => {
          const left = r.limit - r.spent;
          const tone = r.ratio > 1 ? 'bad' : r.ratio >= 0.9 ? 'warn' : 'ink';
          return (
            <div key={r.categoryId} className="flex h-[68px] flex-col justify-center gap-[5px] border-b border-ke-nhat" data-testid="limit-row">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[15px] leading-5 font-semibold">{cats.get(r.categoryId)?.name ?? 'Danh mục đã xóa'}</span>
                <span className={`shrink-0 text-[13px] leading-[18px] tabular ${tone === 'bad' ? 'font-bold text-vuot' : tone === 'warn' ? 'font-bold' : 'text-chu-phu'}`}>
                  {r.ratio > 1 ? `Vượt ${formatNumber(-left)} ₫` : tone === 'warn' ? `Sắp hết, còn ${formatNumber(left)} ₫` : `Còn ${formatNumber(left)} ₫`}
                </span>
              </div>
              <ProgressBar value={r.ratio} tone={tone} label={`Hạn mức ${cats.get(r.categoryId)?.name}`} />
              <div className="flex justify-between text-[12px] leading-4 text-chu-phu tabular">
                <span>
                  {formatNumber(r.spent)} trên {formatNumber(r.limit)}
                </span>
                <span>{formatPercent(r.ratio)}</span>
              </div>
            </div>
          );
        })}
    </Fold>
  );
}

/** Thu nhập dự kiến: ngày nhận, ví nhận, "Đã nhận" (D-40). */
function Income({ plan, txs, today }: { plan: MonthPlan; txs: Transaction[]; today: string }) {
  const ui = useUI();
  const settings = useSettings();
  const s = incomeStatus(plan, txs, today, settings ? toISODate(new Date(settings.installedAt)) : undefined);
  if (!s) return null;
  const when = s.date === null ? 'chưa đặt ngày' : s.daysUntil === 0 ? 'nhận hôm nay' : s.daysUntil! < 0 ? `nhận ${formatDMShort(s.date)} (đã qua)` : `nhận ${formatDue(s.date, today)}`;
  const done = (text: string, value?: number) => (
    <div className="flex min-h-11 items-center justify-between gap-3 border-b border-ke-nhat py-1.5 text-[14px] text-chu-phu" data-testid="income-done">
      <span className="flex items-center gap-1.5">
        <Icon name="check" size={16} stroke={2.5} className="shrink-0 text-thu" />
        {text}
      </span>
      {value !== undefined && <span className="tabular">{formatNumber(value)}</span>}
    </div>
  );
  return (
    <Fold id="income" title="Thu nhập" testId="income-section" open={!s.covered} summary={s.covered ? 'đã nhận' : `khoảng ${formatCompact(s.amount)}`}>
      {s.received !== null ? (
        done('Đã nhận thu nhập', s.received)
      ) : s.beforeStart ? (
        done('Đã nằm trong số dư ví đầu')
      ) : s.covered ? (
        done('Đã ghi thu tháng này', s.recorded)
      ) : (
        <div className="flex min-h-[52px] items-center gap-3 border-b border-ke-nhat py-1.5">
          <div className="min-w-0 flex-1">
            <div className="truncate text-[15px] leading-[22px] font-semibold">Thu nhập dự kiến</div>
            <div className={`text-[12px] leading-4 tabular ${s.daysUntil !== null && s.daysUntil <= 0 ? 'font-bold' : 'text-chu-phu'}`} data-testid="income-when">
              {formatCompact(s.amount)} · {when} · {walletName(s.walletId)}
            </div>
          </div>
          <Button variant="secondary" size="md" onClick={() => ui.openAdd({ income: plan.month })}>
            Đã nhận
          </Button>
        </div>
      )}
    </Fold>
  );
}

function Bills({ plan, txs, today }: { plan: MonthPlan; txs: Transaction[]; today: string }) {
  const ui = useUI();
  const bills = billsOf(plan, txs, today);
  const paid = bills.filter((b) => b.paidAmount !== null).length;
  return (
    <Fold id="bills" title="Hóa đơn" open={bills.some((b) => b.paidAmount === null && b.daysUntilDue <= 3)} summary={`đã trả ${paid}/${bills.length}`}>
      {bills.map((b) =>
        b.paidAmount === null ? (
          <div key={b.item.id} className="flex min-h-[52px] items-center gap-3 border-b border-ke-nhat py-1.5 last:border-b-0">
            <div className="min-w-0 flex-1">
              <div className="truncate text-[15px] leading-[22px] font-semibold">{b.item.name}</div>
              <div className={`text-[12px] leading-4 tabular ${b.daysUntilDue < 0 ? 'font-bold text-vuot' : b.daysUntilDue <= 3 ? 'font-bold' : 'text-chu-phu'}`}>
                {formatCompact(b.item.amount)} · {b.daysUntilDue < 0 ? formatDue(b.dueDate, today) : `hạn ${formatDue(b.dueDate, today)}`}
              </div>
            </div>
            <Button variant="secondary" size="md" onClick={() => ui.openAdd({ bill: { month: plan.month, fixedItemId: b.item.id } })}>
              Đã trả
            </Button>
          </div>
        ) : (
          <div key={b.item.id} className="flex h-11 items-center justify-between border-b border-ke-nhat text-[14px] text-chu-phu last:border-b-0">
            <span className="flex items-center gap-1.5 truncate">
              <Icon name="check" size={16} stroke={2.5} className="text-thu" />
              {b.item.name}
            </span>
            <span className="tabular">{formatNumber(b.paidAmount!)}</span>
          </div>
        ),
      )}
    </Fold>
  );
}

function Wallets() {
  const ui = useUI();
  const wallets = useWallets();
  const balances = useWalletBalances();
  const debts = useDebts();
  const linked = useLinkedTxs();
  if (!balances) return null;
  const total = Object.values(balances).reduce((a, b) => a + b, 0);
  // Tiền đi vay cộng vào ví nhưng là tiền phải trả: cho thấy số thực có sau khi trừ nợ (D-60).
  const owe = debtNetTotals(debts, linked, ui.today).borrowed;
  return (
    <Fold
      id="wallets"
      title="Ví"
      testId="wallets-section"
      summary={`${total < 0 ? '−' : ''}${formatCompact(Math.abs(total))}`}
      action={<TextAction onClick={() => ui.push({ name: 'wallets' })}>Sửa ví</TextAction>}
    >
      {wallets.all.filter((w) => !w.archived || (balances[w.id] ?? 0) !== 0).map((w) => (
        <button
          key={w.id}
          type="button"
          onClick={() => ui.push({ name: 'wallets' })}
          className="flex h-11 w-full items-center justify-between gap-3 border-b border-ke-nhat text-left text-[15px] last:border-b-0 active:bg-nen-phim"
          data-testid="wallet-balance"
        >
          <span className="font-semibold">{w.name}</span>
          <Balance value={balances[w.id] ?? 0} className="font-semibold" />
        </button>
      ))}
      {owe > 0 && (
        <>
          <div className="flex h-9 items-center justify-between border-b border-ke-nhat text-[14px] text-chu-phu" data-testid="wallets-owe">
            <span>Đang nợ</span>
            <Balance value={-owe} />
          </div>
          <div className="flex h-9 items-center justify-between text-[14px] font-bold">
            <span>Thực có</span>
            <Balance value={total - owe} />
          </div>
        </>
      )}
    </Fold>
  );
}

function Goals() {
  const ui = useUI();
  const goals = useGoals().filter((g) => !g.archived);
  const linked = useLinkedTxs();
  const statuses = goalStatuses(goals, linked);
  return (
    <Fold
      id="goals"
      title="Quỹ"
      summary={statuses.length === 0 ? 'chưa có' : `${statuses.length} quỹ`}
      action={statuses.length > 0 ? <TextAction onClick={() => ui.openSheet({ name: 'new-goal' })}>+ Quỹ</TextAction> : undefined}
    >
      {statuses.length === 0 ? (
        <div className="flex flex-col items-start gap-2 py-3">
          <Button variant="secondary" size="md" onClick={() => ui.openSheet({ name: 'new-goal' })} data-testid="create-goal">
            Tạo quỹ
          </Button>
        </div>
      ) : (
        statuses.map((s) => (
          <button
            key={s.goal.id}
            type="button"
            onClick={() => ui.push({ name: 'goal', goalId: s.goal.id })}
            className="flex h-[68px] w-full flex-col justify-center gap-[5px] border-b border-ke-nhat text-left last:border-b-0"
          >
            <div className="flex w-full items-baseline justify-between gap-2">
              <span className="truncate text-[15px] leading-5 font-semibold">{s.goal.name}</span>
              <span className={`shrink-0 text-[13px] leading-[18px] tabular ${s.ratio >= 1 ? 'font-bold text-thu' : 'text-chu-phu'}`}>
                {s.ratio >= 1 ? 'Đã đủ' : s.goal.deadline ? `hạn ${formatDMShort(s.goal.deadline)}` : ''}
              </span>
            </div>
            <ProgressBar value={s.ratio} tone={s.ratio >= 1 ? 'good' : 'ink'} label={s.goal.name} />
            <div className="flex w-full justify-between text-[12px] leading-4 text-chu-phu tabular">
              <span>{s.goal.target > 0 ? `${formatNumber(s.balance)} trên ${formatNumber(s.goal.target)}` : `${formatNumber(s.balance)} · chưa đặt mục tiêu`}</span>
              <span>{s.goal.target > 0 ? formatPercent(s.ratio) : ''}</span>
            </div>
          </button>
        ))
      )}
    </Fold>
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
  return (
    <Fold
      id="debts"
      title="Vay nợ"
      open={open.some((s) => s.overdueDays)}
      summary={[totals.lent > 0 ? `cho ${formatCompact(totals.lent)}` : '', totals.borrowed > 0 ? `nợ ${formatCompact(totals.borrowed)}` : ''].filter(Boolean).join(' · ') || 'đã xong'}
      action={<TextAction onClick={() => ui.push({ name: 'debts' })}>Tất cả</TextAction>}
    >
      <div className="grid grid-cols-2 gap-3 border-b border-ke-nhat py-2.5">
        <div>
          <div className="text-[12px] leading-4 text-chu-phu">Đang cho vay</div>
          <div className="text-[17px] font-bold tabular">{formatNumber(totals.lent)} ₫</div>
        </div>
        <div>
          <div className="text-[12px] leading-4 text-chu-phu">Đang nợ</div>
          <div className="text-[17px] font-bold tabular">{formatNumber(totals.borrowed)} ₫</div>
        </div>
      </div>
      {debts.some((d) => d.split) && (
        <button
          type="button"
          onClick={() => ui.push({ name: 'splits' })}
          className="flex min-h-12 w-full items-center justify-between gap-3 border-b border-ke-nhat text-left text-[14px]"
          data-testid="open-splits"
        >
          <span className="font-semibold">Chia tiền</span>
          <span className="flex shrink-0 items-center gap-1 text-chu-phu">
            {splitPeople ? `${splitPeople} người chưa xong` : 'Đã xong hết'}
            <Icon name="forward" size={16} className="text-muc" />
          </span>
        </button>
      )}
      {open.filter((s) => !s.debt.split).slice(0, 5).map((s) => (
        <button
          key={s.debt.id}
          type="button"
          onClick={() => ui.push({ name: 'debt', debtId: s.debt.id })}
          className="flex min-h-12 w-full items-center justify-between gap-3 border-b border-ke-nhat text-left text-[14px] last:border-b-0"
        >
          <span className="truncate">
            <span className="font-semibold">
              {s.debt.direction === 'lent' ? 'Cho' : 'Vay'} {s.debt.person}
            </span>
            {s.debt.dueDate && <span className={s.overdueDays ? 'font-bold text-vuot' : 'text-chu-phu'}> hẹn {formatDMShort(s.debt.dueDate)}</span>}
          </span>
          <span className="shrink-0 tabular">còn {formatCompact(s.remaining)}</span>
        </button>
      ))}
    </Fold>
  );
}

function PlanLines({ plan }: { plan: MonthPlan }) {
  const ui = useUI();
  const flex = plan.expectedIncome + plan.carryOver - fixedTotal(plan) - plan.savingTarget;
  const line = (label: string, value: string, strong = false) => (
    <div className={`flex h-9 items-center justify-between border-b border-ke-nhat text-[14px] last:border-b-0 ${strong ? 'font-bold' : ''}`}>
      <span className={strong ? '' : 'text-chu-phu'}>{label}</span>
      <span className="tabular">{value}</span>
    </div>
  );
  return (
    <Fold id="plan" title="Kế hoạch" summary={`để tiêu ${formatCompact(Math.max(0, flex))}`} action={<TextAction onClick={() => ui.push({ name: 'plan', month: plan.month })}>Sửa</TextAction>}>
      {line('Thu nhập dự kiến', formatNumber(plan.expectedIncome))}
      {plan.carryOver > 0 && line('Tiền dư tháng trước', `+${formatNumber(plan.carryOver)}`)}
      {line(`Khoản cố định (${plan.fixedItems.length})`, plan.fixedItems.length ? `−${formatNumber(fixedTotal(plan))}` : '0')}
      {line('Mục tiêu tiết kiệm', plan.savingTarget ? `−${formatNumber(plan.savingTarget)}` : '0')}
      {line('Tiền để tiêu', formatNumber(flex), true)}
    </Fold>
  );
}
