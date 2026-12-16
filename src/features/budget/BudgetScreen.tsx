/**
 * Ngân sách v0.9 (D-74, hướng B): "Tôi có bao nhiêu, nằm ở đâu, sắp phải trả gì?"
 * Khối Trăng: số Thực có (tiền trong ví trừ tiền mình nợ, D-60) và ba núm Ví · Quỹ · Vay nợ; mỗi núm mở trang chi tiết.
 * Nền đất: Lưu ý, rồi ba mục gập được (Sắp tới, Hạn mức, Kế hoạch tháng) và Tổng kết tháng trước. Gập thì chỉ còn dòng tiêu đề.
 * Những số đã có ở Tổng quan (đã tiêu, còn lại, hôm nay nên tiêu) không nhắc lại ở đây (SPEC-v0.8: một sự thật ở một chỗ).
 */
import { type ReactNode, useState } from 'react';
import { useCategoryMap, useDebts, useGoals, useLinkedSums, useMonthTxs, usePlan, useSettings, useWalletBalances } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { type Bill, billsOf, computeBudget, fixedTotal, incomeStatus, limitStatuses } from '../../domain/budget';
import { addMonths, formatDMShort, formatDue, formatMonthName, monthOf, toISODate } from '../../domain/dates';
import { debtNetTotalsFrom, debtStatusesFrom, goalStatusesFrom, openDebts } from '../../domain/ledgers';
import { formatCompact, formatNumber, formatPercent } from '../../domain/money';
import type { MonthPlan, Transaction } from '../../domain/types';
import { walletName } from '../../domain/wallets';
import { amountSize } from '../../ui/AmountField';
import { setFixedSettled } from '../../db/repo';
import { Button, DropButton, EmptyState } from '../../ui/controls';
import { TrackerHeader } from '../common/TrackerHeader';
import { FoldSection } from '../../ui/FoldSection';
import { Icon, type IconName } from '../../ui/Icon';
import { ListGroup, ListRow, type RowContent } from '../../ui/List';
import { MiniRing } from '../../ui/MiniRing';
import { Sheet } from '../../ui/Sheet';
import { TabScroll } from '../../ui/TabFrame';
import { glyphOf } from '../ledger/txDisplay';
import { NoticeSection } from '../insights/CardSlot';

const signed = (n: number) => `${n < 0 ? '−' : ''}${formatNumber(Math.abs(n))}`;
/** Số gọn không kèm ₫ cho số nhỏ (D-66: số trong danh sách không kèm ₫): 0 → "0", 2.700.000 → "2,7tr". */
const short = (n: number) => (Math.abs(n) < 1_000 ? formatNumber(n) : formatCompact(n));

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
          <TrackerHeader
            control={
              <DropButton label={`Chọn tháng, đang xem tháng ${monthNo}`} onClick={() => ui.openSheet({ name: 'month', current: month })}>
                {formatMonthName(month, today)}
              </DropButton>
            }
          />
          <h1 className="sr-only">Ngân sách</h1>
          <RealMoney />
        </>
      }
    >
      {plan === null && (
        <div className="mt-3 px-5">
          <EmptyState
            title={`Chưa có kế hoạch tháng ${monthNo}`}
            text="Thu nhập, khoản cố định, hạn mức. Khoảng 1 phút."
            action={<Button onClick={() => ui.push({ name: 'plan', month })}>Lập kế hoạch tháng {monthNo}</Button>}
          />
        </div>
      )}
      <div className="px-5">
        <NoticeSection />
      </div>
      {plan !== undefined && txs && <Upcoming plan={plan} txs={txs} today={today} month={month} />}
      {plan && txs && <Limits plan={plan} txs={txs} />}
      {plan && txs && <PlanFold plan={plan} txs={txs} today={today} />}
      <SummaryLink month={month} today={today} />
    </TabScroll>
  );
}

/**
 * Khối Trăng: số Thực có = tổng các ví trừ tiền mình nợ (tiền đi vay nằm trong ví nhưng phải trả, D-60), không kèm ₫.
 * Ba núm bên dưới nói số đó từ đâu ra: Ví − Vay nợ = Thực có; Quỹ là tiền đã để riêng. Số chính của núm Vay nợ là tiền
 * mình nợ; có người nợ mình thì thêm dòng nhỏ "được nợ X" (v0.16.3). Tiền người khác nợ mình không cộng vào Thực có:
 * chưa về ví thì chưa tiêu được.
 */
function RealMoney() {
  const ui = useUI();
  const balances = useWalletBalances();
  const debts = useDebts();
  const goals = useGoals();
  const linked = useLinkedSums();
  if (!balances) return null;
  const inWallets = Object.values(balances).reduce((a, b) => a + b, 0);
  const { borrowed: owe, lent } = debtNetTotalsFrom(debts, linked, ui.today);
  const funds = goalStatusesFrom(
    goals.filter((g) => !g.archived),
    linked,
  ).reduce((a, s) => a + s.balance, 0);
  const text = signed(inWallets - owe);
  return (
    <>
      <div className="mt-3 text-[15px] leading-5">Thực có</div>
      <div className="font-so font-extrabold tracking-[-1px] whitespace-nowrap tabular" style={{ fontSize: amountSize(text), lineHeight: 1 }} data-testid="budget-real">
        {text}
      </div>
      <div className="mt-4 grid grid-cols-3 gap-2">
        <Tile icon="wallet" label="Ví" value={inWallets} onClick={() => ui.push({ name: 'wallets' })} testId="tile-wallets" />
        <Tile icon="coins" label="Quỹ" value={funds} onClick={() => ui.push({ name: 'goals' })} testId="tile-goals" />
        <Tile
          icon="people"
          label="Vay nợ"
          value={owe}
          note={lent > 0 ? { text: `được nợ ${short(lent)}`, label: `người khác nợ mình ${formatNumber(lent)} đồng` } : undefined}
          onClick={() => ui.push({ name: 'debts' })}
          testId="tile-debts"
        />
      </div>
    </>
  );
}

/**
 * Núm trên khối Trăng: tên nhỏ có icon, số gọn, có thể thêm một dòng nhỏ (`note`); chạm mở trang chi tiết.
 * Lề ngang 10 để "được nợ 500k" vừa một dòng ở khổ 375 (núm rộng 109); số dài hơn ("được nợ 12,5tr") xuống dòng chứ không
 * bị cắt mất số (v0.16.3).
 */
function Tile({
  icon,
  label,
  value,
  note,
  onClick,
  testId,
}: {
  icon: IconName;
  label: string;
  value: number;
  /** text: chữ hiện dưới số; label: cách đọc cho VoiceOver. */
  note?: { text: string; label: string };
  onClick: () => void;
  testId: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label}: ${signed(value)} đồng${note ? `, ${note.label}` : ''}`}
      className="knob press flex min-h-[60px] min-w-0 flex-col items-start justify-center rounded-[20px] px-2.5 py-2 text-left"
      data-testid={testId}
    >
      <span className="flex items-center gap-1 text-[13px] leading-[18px] text-chu-phu">
        <Icon name={icon} size={15} stroke={2} />
        {label}
      </span>
      <span className="max-w-full truncate text-[15px] leading-5 font-semibold tabular">{value < 0 ? `−${short(-value)}` : short(value)}</span>
      {note && (
        <span className="max-w-full text-[13px] leading-4 break-words text-chu-phu tabular" data-testid={`${testId}-note`}>
          {note.text}
        </span>
      )}
    </button>
  );
}

interface Item {
  key: string;
  glyph: RowContent['glyph'];
  title: string;
  sub: ReactNode;
  date: string | null;
  order: number;
  action: string;
  run: () => void;
  /** Chạm vào dòng (hóa đơn trả một phần): mở bảng chọn "Trả tiếp" hoặc "Đủ rồi". */
  open?: () => void;
  ariaLabel?: string;
  testId: string;
}

/**
 * Sắp tới: thu nhập dự kiến, hóa đơn chưa trả xong và khoản vay có hẹn trong tháng, xếp theo ngày; mỗi dòng một nút
 * "Đã trả" / "Đã nhận" mở màn Ghi đã điền sẵn. Hóa đơn trả một phần (quyết định 1) ghi "đã trả X · còn Y", nút là
 * "Trả tiếp" (điền sẵn số còn lại); chạm vào dòng mở bảng có thêm "Đủ rồi". Việc đã xong gom thành một dòng chữ phụ ở cuối.
 */
function Upcoming({ plan, txs, today, month }: { plan: MonthPlan | null; txs: Transaction[]; today: string; month: string }) {
  const ui = useUI();
  const settings = useSettings();
  const cats = useCategoryMap();
  const debts = useDebts();
  const linked = useLinkedSums();
  const [choice, setChoice] = useState<Bill | null>(null);
  const items: Item[] = [];
  const done: string[] = [];
  const tone = (late: boolean, soon: boolean) => (late ? 'font-semibold text-vuot' : soon ? 'font-semibold text-muc' : '');

  if (plan) {
    const income = incomeStatus(plan, txs, today, settings ? toISODate(new Date(settings.installedAt)) : undefined);
    if (income && (income.received !== null || income.beforeStart || income.covered)) {
      // Đã nhận: số thực nhận; gõ tay từ 80% dự kiến: số đã ghi; ngày nhận trước ngày bắt đầu dùng: đã nằm trong số dư đầu.
      const got = income.received ?? (income.beforeStart ? null : income.recorded);
      done.push(got === null ? 'Thu nhập' : `Thu nhập ${short(got)}`);
    } else if (income) {
      const when =
        income.date === null
          ? 'chưa đặt ngày'
          : income.daysUntil === 0
            ? 'nhận hôm nay'
            : income.daysUntil! < 0
              ? `nhận ${formatDMShort(income.date)} (đã qua)`
              : `nhận ${formatDue(income.date, today)}`;
      items.push({
        key: 'income',
        glyph: { char: '💼', tone: 'in' },
        // Số tiền ở dòng chính để dòng phụ (ngày nhận, ví nhận) không bị cắt cạnh nút "Đã nhận" trên màn 375 pt (D-66).
        title: `Thu nhập ${short(income.amount)}`,
        sub: (
          <span className={tone(false, income.daysUntil !== null && income.daysUntil <= 0)} data-testid="income-when">
            {when} · {walletName(income.walletId)}
          </span>
        ),
        date: income.date,
        order: 0,
        action: 'Đã nhận',
        run: () => ui.openAdd({ income: plan.month }),
        testId: 'income-section',
      });
    }
    for (const b of billsOf(plan, txs, today)) {
      if (b.status === 'paid') {
        done.push(`${b.item.name} ${short(b.paidAmount ?? 0)}`);
        continue;
      }
      const c = cats.get(b.item.categoryId);
      const late = tone(b.daysUntilDue < 0, b.daysUntilDue <= 3);
      const pay = () => ui.openAdd({ bill: { month: plan.month, fixedItemId: b.item.id, amount: b.remaining } });
      if (b.status === 'partial') {
        const paid = b.paidAmount ?? 0;
        items.push({
          key: `bill:${b.item.id}`,
          glyph: { char: c ? glyphOf(c.icon, c.name) : '🧾' },
          title: b.item.name,
          sub: (
            <span className={late}>
              đã trả {short(paid)} · còn {short(b.remaining)}
            </span>
          ),
          date: b.dueDate,
          order: 1,
          action: 'Trả tiếp',
          run: pay,
          open: () => setChoice(b),
          ariaLabel: `${b.item.name}: đã trả ${formatNumber(paid)} đồng, còn ${formatNumber(b.remaining)} đồng. Chạm để chọn trả tiếp hoặc đủ rồi`,
          testId: 'bill-partial-row',
        });
        continue;
      }
      items.push({
        key: `bill:${b.item.id}`,
        glyph: { char: c ? glyphOf(c.icon, c.name) : '🧾' },
        title: b.item.name,
        sub: (
          <span className={late}>
            {short(b.item.amount)} · {b.daysUntilDue < 0 ? formatDue(b.dueDate, today) : `hạn ${formatDue(b.dueDate, today)}`}
          </span>
        ),
        date: b.dueDate,
        order: 1,
        action: 'Đã trả',
        run: pay,
        testId: 'bill-row',
      });
    }
  }
  // Khoản vay có hẹn trong tháng đang xem (tháng này thì cả khoản đã quá hẹn); khoản chia tiền ở trang Chia tiền.
  const current = monthOf(today);
  for (const s of openDebts(debtStatusesFrom(debts, linked, today))) {
    const due = s.debt.dueDate;
    if (s.debt.split || !due || (monthOf(due) !== month && !(month === current && due < today))) continue;
    const lent = s.debt.direction === 'lent';
    items.push({
      key: `debt:${s.debt.id}`,
      glyph: { char: '🤝' },
      title: lent ? `${s.debt.person} trả nợ` : `Trả nợ ${s.debt.person}`,
      sub: <span className={tone(due < today, false)}>{short(s.remaining)} · hẹn {formatDMShort(due)}</span>,
      date: due,
      order: 2,
      action: lent ? 'Đã nhận' : 'Đã trả',
      run: () => ui.openAdd({ debtId: s.debt.id }),
      testId: 'debt-due-row',
    });
  }
  if (items.length === 0 && done.length === 0) return null;
  items.sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999') || a.order - b.order);

  return (
    <FoldSection id="upcoming" title="Sắp tới" summary={items.length > 0 ? `còn ${items.length} việc` : 'đã xong hết'} testId="upcoming-section">
      <ListGroup>
        {items.map((i) => (
          <ListRow
            key={i.key}
            glyph={i.glyph}
            title={i.title}
            sub={i.sub}
            onClick={i.open}
            ariaLabel={i.ariaLabel}
            trailing={
              <Button variant="secondary" size="md" onClick={i.run}>
                {i.action}
              </Button>
            }
            testId={i.testId}
          />
        ))}
      </ListGroup>
      {choice && plan && <PartialBillSheet bill={choice} month={plan.month} onClose={() => setChoice(null)} />}
      {done.length > 0 && (
        <p className="m-0 flex items-center gap-2 px-5 pt-1 pb-1 text-[13px] leading-[18px] text-chu-phu" data-testid="upcoming-done">
          <Icon name="check" size={16} stroke={2.5} className="shrink-0 text-thu" />
          <span className="truncate">Đã xong: {done.join(', ')}</span>
        </p>
      )}
    </FoldSection>
  );
}

/**
 * Hóa đơn trả một phần (quyết định 1): "Trả tiếp" mở màn Ghi điền sẵn số còn lại; "Đủ rồi" chốt khoản này là đã trả xong
 * cho riêng tháng này (hóa đơn tháng này thấp hơn kế hoạch), phần còn lại trở về tiền để tiêu. Hoàn tác được.
 */
function PartialBillSheet({ bill, month, onClose }: { bill: Bill; month: string; onClose: () => void }) {
  const ui = useUI();
  const paid = bill.paidAmount ?? 0;
  const name = bill.item.name;
  return (
    <Sheet
      title={name}
      onClose={onClose}
      footer={
        <div className="flex flex-col gap-2">
          <Button
            block
            onClick={() => {
              onClose();
              ui.openAdd({ bill: { month, fixedItemId: bill.item.id, amount: bill.remaining } });
            }}
          >
            Trả tiếp {short(bill.remaining)}
          </Button>
          <Button
            variant="secondary"
            block
            onClick={async () => {
              onClose();
              await setFixedSettled(month, bill.item.id, true);
              ui.showToast({ text: `Đã chốt ${name} tháng ${Number(month.slice(5, 7))}: ${short(paid)}`, undo: () => setFixedSettled(month, bill.item.id, false) });
            }}
          >
            Đủ rồi
          </Button>
        </div>
      }
    >
      <p className="m-0 text-[15px] leading-[22px] tabular">
        Đã trả {formatNumber(paid)} ₫, còn {formatNumber(bill.remaining)} ₫ theo kế hoạch.
      </p>
      <p className="chu-thich m-0 mt-1 text-chu-phu">Hóa đơn tháng này ít hơn kế hoạch thì chọn Đủ rồi: phần còn lại trở về tiền để tiêu.</p>
    </Sheet>
  );
}

/** Hạn mức theo danh mục: vòng nhỏ đổi màu theo mức (Hoàng hôn từ 90%, Sao Hỏa khi vượt); chữ nói còn hay vượt bao nhiêu. */
function Limits({ plan, txs }: { plan: MonthPlan; txs: Transaction[] }) {
  const cats = useCategoryMap();
  const rows = limitStatuses(plan, txs).sort((a, b) => b.ratio - a.ratio);
  if (rows.length === 0) return null;
  const over = rows.filter((r) => r.ratio > 1).length;
  return (
    <FoldSection id="limits" title="Hạn mức" summary={over > 0 ? `${over} vượt` : `${rows.length} danh mục`} testId="limits-section">
      <ListGroup>
        {rows.map((r) => {
          const c = cats.get(r.categoryId);
          const left = r.limit - r.spent;
          return (
            <ListRow
              key={r.categoryId}
              glyph={{ char: c ? glyphOf(c.icon, c.name) : '•' }}
              title={c?.name ?? 'Danh mục đã xóa'}
              label={`đã dùng ${formatPercent(r.ratio)} hạn mức`}
              value={
                <span className="flex items-center gap-2.5">
                  <MiniRing ratio={r.ratio} />
                  <span>{r.ratio > 1 ? `vượt ${short(-left)}` : `còn ${short(left)}`}</span>
                </span>
              }
              testId="limit-row"
            />
          );
        })}
      </ListGroup>
    </FoldSection>
  );
}

/** Kế hoạch tháng: một dòng "Để tiêu" và phép tính ra nó; chạm là lối duy nhất vào trang Kế hoạch (sửa thu nhập, cố định, hạn mức). */
function PlanFold({ plan, txs, today }: { plan: MonthPlan; txs: Transaction[]; today: string }) {
  const ui = useUI();
  const b = computeBudget(plan, txs, today);
  const fixed = fixedTotal(plan);
  const flex = Math.max(0, plan.expectedIncome + plan.carryOver - fixed - plan.savingTarget);
  const math = [
    `Thu ${short(plan.expectedIncome)}`,
    plan.carryOver > 0 ? `+ dư ${short(plan.carryOver)}` : '',
    fixed > 0 ? `− cố định ${short(fixed)}` : '',
    plan.savingTarget > 0 ? `− tiết kiệm ${short(plan.savingTarget)}` : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <FoldSection id="plan" title={`Kế hoạch tháng ${Number(plan.month.slice(5, 7))}`} summary={`để tiêu ${short(flex)}`} testId="plan-section">
      {b.flexMonth <= 0 && <p className="m-0 px-5 pb-1 text-[13px] leading-[18px] font-semibold text-vuot">Khoản cố định và tiết kiệm đã vượt thu nhập dự kiến, không còn tiền để tiêu linh hoạt.</p>}
      <ListGroup>
        <ListRow
          glyph={{ char: '🎯' }}
          title={
            <>
              Để tiêu <span data-testid="budget-plan-flex">{formatNumber(flex)}</span>
            </>
          }
          sub={math}
          value={<Icon name="forward" size={18} />}
          onClick={() => ui.push({ name: 'plan', month: plan.month })}
          ariaLabel={`Kế hoạch tháng ${Number(plan.month.slice(5, 7))}: để tiêu ${formatNumber(flex)} đồng. ${math}. Chạm để sửa`}
          testId="plan-row"
        />
      </ListGroup>
    </FoldSection>
  );
}

/** Tổng kết tháng trước (hoặc tháng đang xem nếu đã qua). */
function SummaryLink({ month, today }: { month: string; today: string }) {
  const ui = useUI();
  const current = monthOf(today);
  const summaryMonth = month < current ? month : addMonths(current, -1);
  return (
    <div className="mt-3">
      <ListGroup>
        <ListRow compact title={`Tổng kết tháng ${Number(summaryMonth.slice(5, 7))}`} value={<Icon name="forward" size={18} />} onClick={() => ui.push({ name: 'summary', month: summaryMonth })} />
      </ListGroup>
    </div>
  );
}
