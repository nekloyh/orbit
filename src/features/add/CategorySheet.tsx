/**
 * Bảng "Tất cả danh mục" của màn Ghi (D-71), tải khi mở: hóa đơn chưa trả và ghi nhanh (chỉ với khoản chi mới),
 * rồi mọi danh mục của loại khoản dạng núm, cuối cùng là núm thêm danh mục.
 */
import type { Category } from '../../domain/types';
import { formatCompact } from '../../domain/money';
import { Chip } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { GlyphMark } from '../../ui/List';
import { Sheet } from '../../ui/Sheet';
import { glyphOf } from '../ledger/txDisplay';
import { Knob, shortName } from './CategoryKnobs';

interface Shortcut {
  id: string;
  name: string;
  amount: number;
}

export function CategorySheet({
  cats,
  selected,
  onPick,
  bills,
  billId,
  onBill,
  quick,
  onQuick,
  addLabel,
  onAdd,
  onClose,
}: {
  cats: Category[];
  selected: string | null;
  onPick: (c: Category) => void;
  bills: Shortcut[];
  billId: string | null;
  onBill: (id: string) => void;
  quick: Shortcut[];
  onQuick: (id: string) => void;
  /** null: loại khoản này không thêm danh mục ở đây. */
  addLabel: string | null;
  onAdd: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet title="Chọn danh mục" onClose={onClose}>
      {bills.length > 0 && (
        <div className="mb-4">
          <p className="m-0 mb-2 text-[13px] font-semibold">Chưa trả</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Hóa đơn chưa trả">
            {bills.map((b) => (
              <Chip key={b.id} selected={billId === b.id} onClick={() => onBill(b.id)} className={billId === b.id ? '' : 'bg-giay!'}>
                {b.name} <span className="opacity-70">{formatCompact(b.amount)}</span>
              </Chip>
            ))}
          </div>
        </div>
      )}
      {quick.length > 0 && (
        <div className="mb-4">
          <p className="m-0 mb-2 text-[13px] font-semibold">Ghi nhanh</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Ghi nhanh">
            {quick.map((q) => (
              <Chip key={q.id} action onClick={() => onQuick(q.id)} className="bg-giay!">
                {q.name} {formatCompact(q.amount)}
              </Chip>
            ))}
          </div>
        </div>
      )}
      <div className="grid grid-cols-4 gap-x-1 gap-y-4 pb-2" role="group" aria-label="Tất cả danh mục">
        {cats.map((c) => (
          <Knob key={c.id} label={c.name} short={shortName(c.name)} selected={c.id === selected} onClick={() => onPick(c)}>
            <GlyphMark char={glyphOf(c.icon, c.name)} size={24} />
          </Knob>
        ))}
        {addLabel && (
          <Knob label={addLabel} short="Thêm" onClick={onAdd}>
            <Icon name="plus" size={22} stroke={2} />
          </Knob>
        )}
      </div>
    </Sheet>
  );
}
