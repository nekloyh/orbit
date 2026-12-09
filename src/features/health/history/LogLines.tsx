/**
 * Danh sách bài của một buổi (Nhật ký buổi): tên bài, "thay cho …" khi tập bài khác, các hiệp, còn sức, hoặc lý do bỏ.
 * Chữ dựng ở src/domain/health/progress.ts (sessionLines); đây chỉ xếp chữ.
 */
import type { LogLine } from '../../../domain/health/progress';

export function LogLines({ lines }: { lines: LogLine[] }) {
  return (
    <ul className="m-0 flex list-none flex-col p-0" aria-label="Các bài trong buổi">
      {lines.map((l, i) => (
        <li key={`${l.exercise}-${i}`} className="flex flex-col border-b border-ke-nhat py-3 last:border-b-0" data-testid="health-log-line">
          <span className="text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]">{l.name}</span>
          {l.replaced && <span className="text-[13px] leading-[18px] text-chu-phu">thay cho {l.replaced}</span>}
          {l.skipped ? (
            <span className="text-[13px] leading-[18px] text-chu-phu">{l.skipped}</span>
          ) : (
            <span className="text-[15px] leading-5 tabular">
              {l.sets || 'Chưa xong hiệp nào'}
              {l.effort && <span className="text-[13px] leading-[18px] text-chu-phu"> · {l.effort}</span>}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
