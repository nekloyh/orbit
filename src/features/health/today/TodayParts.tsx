/**
 * Mảnh dùng chung của màn Hôm nay (v0.17.2): dòng "Buổi tới" kèm "Tập sớm ›", dòng bài lên mức, danh sách đề bài (trạng thái Bắt
 * đầu và Nghỉ), danh sách "Buổi vừa tập" (trạng thái Đã xong) và dải nền sau nút nổi. Chữ dựng ở src/domain/health/view.ts.
 * v0.17.4: dòng "Claude lưu ý: …" ở buổi đầu của chu kỳ. Chặng 1: dòng "Buổi vừa tập" mở bộ sửa buổi, nhãn "Kỷ lục".
 */
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { formatTarget } from '../../../domain/health/engine';
import type { LogLine } from '../../../domain/health/progress';
import type { Exercise, MachineSetup, Plan, Target } from '../../../domain/health/types';
import { exerciseIn, setupText, targetNotes } from '../../../domain/health/view';
import { TextAction } from '../../../ui/controls';
import { Icon } from '../../../ui/Icon';
import { ExerciseThumb } from '../ExerciseThumb';

/** Mũi tên lên (không có trong bộ icon chung): bài lên mức. */
function UpArrow() {
  return (
    <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-thu">
      <path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" />
    </svg>
  );
}

/** "↑ Đạp đùi máy lên nấc 6, thêm 2 bài". */
export function RaisedLine({ text }: { text: string }) {
  return (
    <p className="m-0 flex items-center gap-2.5 py-1.5 text-[15px] leading-5" data-testid="health-raised">
      <UpArrow />
      <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
    </p>
  );
}

/** "📅 Buổi tới: thứ Năm 24/12 ……… Tập sớm ›". */
export function NextLine({ when, onEarly }: { when: string; onEarly: () => void }) {
  return (
    <div className="flex min-h-11 items-center gap-2.5">
      <Icon name="calendar" size={20} className="shrink-0" />
      <p className="m-0 min-w-0 flex-1 text-[15px] leading-5" data-testid="health-next-date">
        Buổi tới: <span className="font-semibold">{when}</span>
      </p>
      <TextAction onClick={onEarly} data-testid="health-early">
        Tập sớm
        <Icon name="forward" size={14} stroke={2.4} className="ml-0.5" />
      </TextAction>
    </div>
  );
}

export interface TargetRow {
  key: string;
  exercise: Exercise;
  target: Target | null;
  /** Buổi đang tập dở: "xong", "2/3 hiệp", "đã bỏ". */
  status?: string;
}

/**
 * "Claude lưu ý: …" ở buổi đầu của chu kỳ (v0.17.4, view.ts cycleNote): một dòng chữ phụ màu trung tính, không vàng không đỏ, gập
 * còn 2 dòng. Chữ dài hơn 2 dòng thì có "Xem" mở ngay tại chỗ (nhẹ hơn mở trang Kế hoạch), mở rồi là "Thu gọn". Gập chỉ là cách
 * vẽ: trình đọc màn hình luôn đọc đủ chữ.
 */
export function ClaudeNote({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const box = useRef<HTMLParagraphElement>(null);
  // Đo khi đang gập: chữ bị cắt thì cao thật lớn hơn cao hiện. Đo lại khi bề ngang đổi (xoay máy, nút "Xem" hiện ra).
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || open) return;
    const measure = () => setLong(el.scrollHeight > el.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, open]);
  return (
    <div className="mb-2 flex items-end gap-2" data-testid="health-claude-note">
      <p
        ref={box}
        id="health-claude-note-text"
        className={`m-0 min-w-0 flex-1 text-[13px] leading-[18px] text-chu-phu [overflow-wrap:anywhere] ${open ? '' : 'line-clamp-2'}`}
      >
        <span className="font-semibold text-muc">Claude lưu ý:</span> {text}
      </p>
      {(long || open) && (
        <TextAction aria-expanded={open} aria-controls="health-claude-note-text" onClick={() => setOpen((o) => !o)} data-testid="health-claude-note-more">
          {open ? 'Thu gọn' : 'Xem'}
        </TextAction>
      )}
    </div>
  );
}

/**
 * Mỗi đề bài một dòng: hình, tên, "3 × 10–12 · 25 kg · ghế 4", rồi lời riêng của bài (nếu có) màu thu. Buổi đang tập dở: trạng
 * thái ("xong", "2/3 hiệp") đứng cuối hàng tên, không nối vào dòng đề bài (nối vào thì dòng dài làm chữ "xong" rớt một mình xuống
 * dòng dưới).
 */
export function TargetList({ plan, rows, setups }: { plan: Plan; rows: TargetRow[]; setups: readonly MachineSetup[] }) {
  return (
    <ul className="m-0 flex list-none flex-col p-0" aria-label="Bài hôm nay">
      {rows.map(({ key, exercise: ex, target: t, status }) => {
        const line = [t ? formatTarget(t) : null, setupText(ex, setups)].filter(Boolean).join(' · ');
        return (
          <li key={key} className="flex gap-3 py-2.5" data-testid="health-target">
            <ExerciseThumb exercise={ex} decorative />
            <div className="flex min-w-0 flex-1 flex-col justify-center">
              <span className="flex items-baseline gap-3">
                <span className="min-w-0 flex-1 text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]">{ex.name}</span>
                {status && (
                  <span className="shrink-0 text-[13px] leading-[18px] whitespace-nowrap text-chu-phu tabular" data-testid="health-target-status">
                    {status}
                  </span>
                )}
              </span>
              {line && <span className="text-[13px] leading-[18px] text-chu-phu tabular">{line}</span>}
              {t &&
                targetNotes(plan, t).map((text, j) => (
                  <span key={j} className="text-[13px] leading-[18px] font-semibold text-thu" data-testid="health-reason">
                    {text}
                  </span>
                ))}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * "Buổi vừa tập": mỗi bài một dòng, hình, tên, các hiệp đã ghi (bài có kỷ lục thêm "· Kỷ lục"), dấu tích màu thu khi có hiệp xong
 * (bài bỏ thì không; bài bỏ giữa chừng vẫn hiện các hiệp đã tích). Chặng 1 mục 7: có `onOpen` thì mỗi dòng là một nút, chạm mở bộ
 * sửa buổi ở đúng bài đó (`canOpen`: dòng nào mở được, bài bị bỏ lúc bắt đầu thì không).
 */
export function DoneList({
  plan,
  lines,
  records,
  onOpen,
  canOpen,
}: {
  plan: Plan;
  lines: LogLine[];
  /** Chỉ số dòng nhật ký có kỷ lục (records.ts sessionRecords, `li`). */
  records?: ReadonlySet<number>;
  onOpen?: (li: number) => void;
  canOpen?: (li: number) => boolean;
}) {
  return (
    <ul className="m-0 flex list-none flex-col p-0" aria-label="Buổi vừa tập" data-testid="health-done-list">
      {lines.map((l, i) => {
        const ok = !l.skipped && l.sets !== '';
        const sets = l.skipped ? (l.sets ? `${l.sets} · ${l.skipped}` : l.skipped) : l.sets || 'Chưa xong hiệp nào';
        const body = (
          <>
            <ExerciseThumb exercise={exerciseIn(plan, l.exercise)} size={48} decorative />
            <span className="flex min-w-0 flex-1 flex-col justify-center">
              {onOpen && <span className="sr-only">Sửa </span>}
              <span className="text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]">{l.name}</span>
              <span className="text-[13px] leading-[18px] text-chu-phu tabular">
                {sets}
                {records?.has(i) && (
                  <span className="font-semibold text-thu" data-testid="health-done-record">
                    {' '}
                    · Kỷ lục
                  </span>
                )}
              </span>
            </span>
            {ok && (
              <span className="shrink-0 text-thu" data-testid="health-done-check">
                <Icon name="check" size={22} stroke={2.4} />
                <span className="sr-only">đã tập</span>
              </span>
            )}
          </>
        );
        return (
          <li key={`${l.exercise}-${i}`} data-testid="health-done-row">
            {onOpen && (canOpen?.(i) ?? true) ? (
              <button type="button" onClick={() => onOpen(i)} className="press flex w-full items-center gap-3 py-2.5 text-left text-muc" data-testid="health-done-open">
                {body}
              </button>
            ) : (
              <div className="flex items-center gap-3 py-2.5">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Hàng đầu danh sách ở trạng thái Nghỉ: "Thứ Năm: thân trên ……… 5 bài · khoảng 30 phút". */
export function NextDayHead({ title, summary }: { title: string; summary: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 pt-1 pb-1">
      <h2 id="health-next-day-title" className="m-0 text-[15px] leading-5 font-semibold [overflow-wrap:anywhere]" data-testid="health-next-day">
        {title}
      </h2>
      <span className="text-[13px] leading-[18px] text-chu-phu tabular" data-testid="health-next-summary">
        {summary}
      </span>
    </div>
  );
}

/**
 * Dải nền sau nút nổi "Bắt đầu buổi" (v0.17.2): nền đất đặc từ đáy màn tới trên nút 12 pt, mép trên tan dần 24 pt, để dòng danh
 * sách không lộ ra giữa nút và thanh tab. Thanh tab có dải riêng (BottomNav, chỉ ở Sức khỏe).
 */
export function CtaBand({ children }: { children: ReactNode }) {
  return (
    <>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-[19] h-[calc(var(--nav-bottom)+152px)] bg-[linear-gradient(to_top,var(--color-nen)_calc(100%-24px),rgb(236_234_228/0))]"
        data-testid="health-cta-band"
      />
      <div className="pointer-events-none absolute inset-x-0 z-20 px-4" style={{ bottom: 'calc(var(--nav-bottom) + 68px)' }}>
        <div className="pointer-events-auto mx-auto max-w-lg">{children}</div>
      </div>
    </>
  );
}

/** Chỗ trống cuối danh sách cho nút nổi và dải nền của nó: dòng cuối dừng trên mép tan của dải. */
export function CtaSpacer() {
  return <div aria-hidden="true" className="h-[72px] shrink-0" />;
}
