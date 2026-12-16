/**
 * "Đau chỗ nào?" (D-120): chọn một hay nhiều trong chín vùng cố định (REGIONS). Bộ luật đổi bài đau sang bài thay thế, không có
 * bài hợp thì bỏ bài. Đóng không bấm Xong thì giữ câu trả lời cũ.
 */
import { useState } from 'react';
import { REGIONS, type Region } from '../../domain/health/types';
import { Button, Chip } from '../../ui/controls';
import { Sheet } from '../../ui/Sheet';

export function RegionSheet({ initial, onDone, onClose }: { initial: readonly Region[]; onDone: (regions: Region[]) => void; onClose: () => void }) {
  const [picked, setPicked] = useState<Region[]>(() => REGIONS.filter((r) => initial.includes(r)));
  const toggle = (r: Region) => setPicked((p) => (p.includes(r) ? p.filter((x) => x !== r) : REGIONS.filter((x) => x === r || p.includes(x))));
  return (
    <Sheet
      title="Đau chỗ nào?"
      onClose={onClose}
      footer={
        <Button block disabled={picked.length === 0} onClick={() => onDone(picked)} data-testid="region-done">
          Xong
        </Button>
      }
    >
      {/* D-133: chip chưa chọn nền trắng trên Nền đất của bảng (Nền phím gần trùng nền). */}
      <div className="flex flex-wrap gap-2 pt-1" role="group" aria-label="Vùng đau">
        {REGIONS.map((r) => (
          <Chip key={r} selected={picked.includes(r)} onClick={() => toggle(r)} className={picked.includes(r) ? '' : 'bg-giay!'}>
            {r[0].toUpperCase() + r.slice(1)}
          </Chip>
        ))}
      </div>
      <p className="phu m-0 mt-3 text-chu-phu">Bài chạm vùng đau được đổi sang bài thay thế; không có bài hợp thì bỏ hôm nay.</p>
    </Sheet>
  );
}
