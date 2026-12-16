/**
 * Sân tượng của Tiến bộ (D-130, trang phác vòng 2 mục 4.2): tượng bên trái (BodyFigure), bộ đọc số bên phải. Không có WebGL thì
 * bộ đọc giãn hết bề ngang và mười nhóm hiện thành danh sách chạm được: không mất thông tin nào. Màu chỉ có một dải (mệt thì
 * đậm), không đỏ, không vàng; số 64 là số duy nhất của màn và đổi ngay khi đổi nhóm (mờ vào 150 ms, không chạy số).
 */
import { muscleTitle } from '../../../domain/health/library';
import {
  readyAtText,
  recoveryColor,
  recoveryLine,
  recoveryPercent,
  type FigureState,
  type GroupRecovery,
  type WeekDots,
} from '../../../domain/health/recovery';
import { MUSCLES, type Muscle } from '../../../domain/health/types';
import { Icon } from '../../../ui/Icon';
import { BodyFigure } from './BodyFigure';

export interface RecoveryFieldProps {
  state: FigureState;
  groups: readonly GroupRecovery[];
  now: number;
  selected: Muscle | null;
  /** Nhóm đang chọn là nhóm app tự chọn: hiện "Cần nghỉ nhất". */
  auto: boolean;
  week: WeekDots | null;
  /** Dưới 3 buổi: thêm "Càng đậm, càng cần nghỉ" (và "Kéo để xoay" khi Giảm chuyển động). */
  firstWeek: boolean;
  /** Dòng thứ hai của "Đủ sức": "Hôm nay: Buổi B · đùi, vai". */
  restedLine: string | null;
  noGL: boolean;
  reducedMotion: boolean;
  intro: boolean;
  colorIn: boolean;
  label: string;
  /** Tăng mỗi lần người dùng đổi nhóm: số 64 mờ vào. 0 lúc mở màn. */
  fade: number;
  onPick: (m: Muscle) => void;
  onStep: (dir: 1 | -1) => void;
  onOpen: () => void;
  onFigureReady: () => void;
  onUnsupported: () => void;
}

/** Hàng chấm: đặc Đêm là hiệp đã tập, vòng rỗng Bụi sao là hiệp lịch còn lại. `className` đặt bề rộng (136: 10 chấm một hàng). */
export function SetDots({ done, planned, className }: { done: number; planned: number; className: string }) {
  const n = Math.max(done, planned);
  if (n === 0) return null;
  return (
    <span aria-hidden="true" className={`flex flex-wrap gap-1 ${className}`}>
      {Array.from({ length: n }, (_, i) => (
        <span key={i} className={`h-2.5 w-2.5 rounded-full ${i < done ? 'bg-muc' : 'border border-chu-phu'}`} />
      ))}
    </span>
  );
}

function Week({ week, firstWeek }: { week: WeekDots | null; firstWeek: boolean }) {
  return (
    <div className="mt-3.5" data-testid="health-recovery-week">
      {!week || week.inPlan ? (
        <>
          <p className="m-0 text-[13px] leading-[18px]">
            <span className="sr-only">
              Tuần này {week?.done ?? 0} trên {week?.planned ?? 0} hiệp
            </span>
            <span aria-hidden="true" className="tabular">
              Tuần này <span className="font-semibold">{week?.done ?? 0}</span>/{week?.planned ?? 0}
            </span>
          </p>
          <SetDots done={week?.done ?? 0} planned={week?.planned ?? 0} className="mt-1.5 max-w-[136px]" />
        </>
      ) : (
        <p className="m-0 text-[13px] leading-[18px] text-chu-phu">Lịch không có bài cho nhóm này</p>
      )}
      {firstWeek && <p className="m-0 mt-2 text-[13px] leading-[18px] text-chu-phu">Càng đậm, càng cần nghỉ</p>}
    </div>
  );
}

function Knobs({ onStep, noGL }: { onStep: (dir: 1 | -1) => void; noGL: boolean }) {
  return (
    <div className={`absolute right-0 flex gap-3 ${noGL ? 'bottom-0' : 'top-[288px]'}`}>
      <button type="button" aria-label="Nhóm trước" onClick={() => onStep(-1)} className="knob press no-select flex h-11 w-11 items-center justify-center rounded-full text-muc" data-testid="health-recovery-prev">
        <Icon name="back" size={20} />
      </button>
      <button type="button" aria-label="Nhóm sau" onClick={() => onStep(1)} className="knob press no-select flex h-11 w-11 items-center justify-center rounded-full text-muc" data-testid="health-recovery-next">
        <Icon name="forward" size={20} />
      </button>
    </div>
  );
}

function Readout(p: RecoveryFieldProps) {
  const { state, groups, now, selected } = p;
  const g = selected ? groups[MUSCLES.indexOf(selected)] : null;
  if (state === 'chưa tập') {
    return (
      <>
        <p aria-hidden="true" className="m-0 h-[18px]" />
        <p className="ten-man m-0" data-testid="health-recovery-name">
          Chưa tập buổi nào
        </p>
        <p className="m-0 mt-2 text-[13px] leading-[18px]">Tập xong buổi đầu, cơ vừa tập sẽ lên màu.</p>
      </>
    );
  }
  if (!g) {
    return (
      <>
        <p aria-hidden="true" className="m-0 h-[18px]" />
        <p className="ten-man m-0" data-testid="health-recovery-name">
          Đủ sức
        </p>
        <p className="m-0 mt-2 text-[13px] leading-[18px]">
          <span className="block">Cả 10 nhóm đã hồi.</span>
          {p.restedLine && <span className="block text-chu-phu">{p.restedLine}</span>}
        </p>
      </>
    );
  }
  const percent = recoveryPercent(g.r);
  const when = readyAtText(g, now);
  return (
    <>
      <p className="m-0 h-[18px] text-[13px] leading-[18px] font-semibold whitespace-nowrap text-chu-phu" data-testid="health-recovery-auto">
        {p.auto ? 'Cần nghỉ nhất' : ''}
      </p>
      <button type="button" aria-haspopup="dialog" onClick={p.onOpen} className="press -mx-1.5 block w-[calc(100%+12px)] rounded-2xl px-1.5 text-left" data-testid="health-recovery-open">
        <span className="ten-man block h-8 whitespace-nowrap" data-testid="health-recovery-name">
          {muscleTitle(g.muscle)}
        </span>
        <span className="mt-1 flex h-16 items-baseline whitespace-nowrap">
          <span key={p.fade} className={`so-lon tabular ${p.fade ? 'anim-fade-fast' : ''}`} data-testid="health-recovery-percent">
            {percent}
          </span>
          <span className="don-vi ml-[3px]">%</span>
        </span>
        <span className="mt-2 block min-h-9 text-[13px] leading-[18px]">
          <span className="block" data-testid="health-recovery-line">
            {recoveryLine(g, now)}
          </span>
          {when && <span className="block text-chu-phu">{when}</span>}
        </span>
        <span className="sr-only">Xem cách tính</span>
      </button>
      <Week week={p.week} firstWeek={p.firstWeek} />
    </>
  );
}

/** Danh sách mười nhóm khi không có tượng: chấm màu dải, tên, số; chạm là chọn. */
function GroupList({ groups, selected, onPick }: { groups: readonly GroupRecovery[]; selected: Muscle | null; onPick: (m: Muscle) => void }) {
  return (
    <ul className="m-0 mt-4 grid list-none grid-cols-2 gap-x-2 gap-y-1 p-0" aria-label="Mười nhóm cơ" data-testid="health-recovery-list">
      {groups.map((g) => {
        const on = g.muscle === selected;
        return (
          <li key={g.muscle}>
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onPick(g.muscle)}
              className={`press no-select flex min-h-11 w-full items-center gap-2 rounded-2xl px-2.5 text-left text-[13px] leading-[18px] font-semibold ${on ? 'well' : ''}`}
              data-testid="health-recovery-item"
              data-muscle={g.muscle}
            >
              <span aria-hidden="true" className="recovery-dot" style={{ background: recoveryColor(g.r) }} />
              <span className="min-w-0 flex-1">{muscleTitle(g.muscle)}</span>
              <span className="tabular">{recoveryPercent(g.r)}%</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function RecoveryField(p: RecoveryFieldProps) {
  const { state, groups, now, noGL } = p;
  const values = state === 'chưa tập' ? groups.map(() => 1) : groups.map((g) => g.r);
  const knobs = state !== 'chưa tập';
  const hint = p.reducedMotion && p.firstWeek && state !== 'chưa tập' ? 'Kéo để xoay' : null;
  return (
    <>
      <div className={`relative -mb-2 flex ${noGL ? 'min-h-[260px]' : 'mt-1 h-[340px]'}`} data-testid="health-recovery">
        {!noGL && (
          <div className="-ml-3 shrink-0">
            <BodyFigure
              values={values}
              selected={state === 'chưa tập' || !p.selected ? null : MUSCLES.indexOf(p.selected)}
              onSelect={(i) => p.onPick(MUSCLES[i])}
              reducedMotion={p.reducedMotion}
              intro={p.intro}
              colorIn={p.colorIn && state !== 'chưa tập'}
              label={p.label}
              hint={hint}
              onReady={p.onFigureReady}
              onUnsupported={p.onUnsupported}
            />
          </div>
        )}
        <div className={`relative min-w-0 flex-1 ${noGL ? 'pt-6 pb-14' : 'ml-2 pt-10'}`} aria-live="polite" data-testid="health-recovery-readout">
          <Readout {...p} />
        </div>
        {knobs && <Knobs onStep={p.onStep} noGL={noGL} />}
      </div>
      {noGL ? (
        state !== 'chưa tập' && <GroupList groups={groups} selected={p.selected} onPick={p.onPick} />
      ) : (
        <ul className="sr-only" aria-label="Mười nhóm cơ">
          {groups.map((g) => {
            const line = recoveryLine(g, now);
            return (
              <li key={g.muscle}>
                {muscleTitle(g.muscle)}: {recoveryPercent(g.r)} phần trăm, {line.charAt(0).toLocaleLowerCase('vi') + line.slice(1)}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
