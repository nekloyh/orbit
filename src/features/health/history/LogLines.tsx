/**
 * Danh sách bài của một buổi (Nhật ký buổi): tên bài, "thay cho …" khi tập bài khác, các hiệp, còn sức, hoặc lý do bỏ.
 * Chữ dựng ở src/domain/health/progress.ts (sessionLines); đây chỉ xếp chữ.
 * Chặng 1 mục 7: có `onOpen` thì mỗi dòng (trừ bài bị bỏ lúc bắt đầu) là một nút có mũi tên ›, chạm mở bộ sửa đúng bài đó.
 * Khối "Buổi sau đổi theo bản sửa" (`EditEffects`) cũng ở đây: đầu Nhật ký buổi ngay sau khi lưu bản sửa.
 */
import type { LogLine } from '../../../domain/health/progress';
import type { EditEffect } from '../../../domain/health/view';
import { Icon } from '../../../ui/Icon';

function LineText({ l }: { l: LogLine }) {
  return (
    <>
      <span className="text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]">{l.name}</span>
      {l.replaced && <span className="text-[13px] leading-[18px] text-chu-phu">thay cho {l.replaced}</span>}
      {l.skipped ? (
        <span className="text-[13px] leading-[18px] text-chu-phu">
          {l.sets ? `${l.sets} · ` : ''}
          {l.skipped}
        </span>
      ) : (
        <span className="text-[15px] leading-5 tabular">
          {l.sets || 'Chưa xong hiệp nào'}
          {l.effort && <span className="text-[13px] leading-[18px] text-chu-phu"> · {l.effort}</span>}
        </span>
      )}
    </>
  );
}

export function LogLines({ lines, onOpen, canOpen }: { lines: LogLine[]; onOpen?: (li: number) => void; canOpen?: (li: number) => boolean }) {
  return (
    // D-133: các bài là một nhóm dòng trong thẻ trắng bo 20, không kẻ.
    <ul className="card m-0 flex list-none flex-col rounded-[20px] px-0 py-1" aria-label="Các bài trong buổi">
      {lines.map((l, i) => {
        const open = onOpen && (canOpen?.(i) ?? true);
        return (
          <li key={`${l.exercise}-${i}`} data-testid="health-log-line">
            {open ? (
              <button type="button" onClick={() => onOpen(i)} className="press flex min-h-14 w-full items-center gap-3 py-3 pr-3.5 pl-4 text-left text-muc active:bg-muc/[0.05]" data-testid="health-log-open">
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="sr-only">Sửa </span>
                  <LineText l={l} />
                </span>
                <Icon name="forward" size={20} stroke={2.2} className="shrink-0" />
              </button>
            ) : (
              <div className="flex flex-col px-4 py-3">
                <LineText l={l} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Mũi tên của một thay đổi: lên, xuống, hay giữ mức (bản sửa bỏ một lần tăng). Không có trong bộ icon chung. */
function DirMark({ dir }: { dir: EditEffect['dir'] }) {
  const d = dir === 'lên' ? 'M12 19V5M5.5 11.5L12 5l6.5 6.5' : dir === 'xuống' ? 'M12 5v14M5.5 12.5L12 19l6.5-6.5' : 'M5 9.5h14M5 14.5h14';
  return (
    <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-px shrink-0 text-thu">
      <path d={d} />
    </svg>
  );
}

/**
 * Khối xanh "Buổi sau đổi theo bản sửa" (D-120: đổi mức thì nói vì sao): mỗi thay đổi một dòng "↑ Đá đùi máy lên 35 kg" và dưới
 * là chữ lý do của luật. Không đổi gì: một dòng "Buổi sau không đổi".
 */
export function EditEffects({ effects }: { effects: EditEffect[] }) {
  return (
    <section className="mt-3 rounded-[16px] bg-cuc-quang-nhat px-3.5 py-3" aria-labelledby="health-effects-title" data-testid="health-edit-effects">
      <h3 id="health-effects-title" className="m-0 text-[13px] leading-[18px] font-semibold text-thu">
        {effects.length > 0 ? 'Buổi sau đổi theo bản sửa' : 'Buổi sau không đổi'}
      </h3>
      {effects.length > 0 && (
        <ul className="m-0 mt-1.5 flex list-none flex-col gap-2 p-0">
          {effects.map((e, i) => (
            <li key={`${e.exercise}-${i}`} className="flex gap-2.5" data-testid="health-edit-effect" data-dir={e.dir}>
              <DirMark dir={e.dir} />
              <span className="flex min-w-0 flex-col">
                <span className="text-[15px] leading-5 [overflow-wrap:anywhere]">{e.text}</span>
                <span className="text-[13px] leading-[18px] text-chu-phu [overflow-wrap:anywhere]">{e.why}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
