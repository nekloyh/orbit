/**
 * Trang Quỹ (D-74): núm Quỹ trên khối Trăng của Ngân sách mở trang này (trước đây là nhóm Quỹ ngay trên tab).
 * Mỗi quỹ một dòng có vòng nhỏ: Nắng khi đang góp, Cực quang khi đã đủ. Chạm một quỹ để góp, rút, sửa.
 */
import { useGoals, useLinkedSums } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { goalStatusesFrom } from '../../domain/ledgers';
import { floorTo, formatCompact, formatNumber, formatPercent } from '../../domain/money';
import { Button, EmptyState, TextAction } from '../../ui/controls';
import { ListGroup, ListRow } from '../../ui/List';
import { MiniRing } from '../../ui/MiniRing';
import { Page } from '../../ui/Page';

const short = (n: number) => (Math.abs(n) < 1_000 ? formatNumber(n) : formatCompact(n));
/** Làm tròn xuống theo bậc rút gọn, để quỹ 5.960.000 / 6tr không hiện thành "6tr / 6tr" khi chưa đủ. */
const shortDown = (n: number) => short(n >= 1_000_000 ? floorTo(n, 100_000) : n >= 1_000 ? floorTo(n, 100) : n);

export function GoalsPage({ onBack }: { onBack: () => void }) {
  const ui = useUI();
  const goals = useGoals().filter((g) => !g.archived);
  const linked = useLinkedSums();
  const statuses = goalStatusesFrom(goals, linked);
  const create = () => ui.openSheet({ name: 'new-goal' });
  return (
    <Page title="Quỹ" onBack={onBack} right={statuses.length > 0 ? <TextAction onClick={create}>+ Quỹ</TextAction> : undefined}>
      {statuses.length === 0 ? (
        <EmptyState
          title="Chưa có quỹ nào"
          text="Quỹ là tiền để riêng cho một việc: khẩn cấp, du lịch, món đồ lớn."
          action={
            <Button variant="secondary" size="md" onClick={create} data-testid="create-goal">
              Tạo quỹ
            </Button>
          }
        />
      ) : (
        <div className="-mx-4" data-testid="goals-section">
          <ListGroup>
            {statuses.map((s) => (
              <ListRow
                key={s.goal.id}
                glyph={{ char: '💰' }}
                title={s.goal.name}
                sub={s.goal.target > 0 ? undefined : 'chưa đặt mục tiêu'}
                value={
                  <span className="flex items-center gap-2.5 text-[13px] text-chu-phu">
                    {s.goal.target > 0 && <MiniRing ratio={s.ratio} tone={s.ratio >= 1 ? 'done' : 'on'} />}
                    {s.goal.target <= 0 ? short(s.balance) : s.ratio >= 1 ? 'Đã đủ' : `${shortDown(s.balance)} / ${formatCompact(s.goal.target)}`}
                  </span>
                }
                onClick={() => ui.push({ name: 'goal', goalId: s.goal.id })}
                ariaLabel={`${s.goal.name}: ${s.goal.target > 0 ? `${formatNumber(s.balance)} trên ${formatNumber(s.goal.target)} ₫, ${formatPercent(s.ratio)}` : `${formatNumber(s.balance)} ₫, chưa đặt mục tiêu`}`}
              />
            ))}
          </ListGroup>
        </div>
      )}
    </Page>
  );
}
