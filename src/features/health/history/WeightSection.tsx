/**
 * Mục Cân nặng của tab Tiến bộ (D-120): số mới nhất, thay đổi từ lần cân đầu của chu kỳ, biểu đồ chấm. Một lần cân thì chỉ có số
 * và lời mời ghi thêm; chưa có lần nào thì một dòng. "Ghi cân nặng" mở Ghi nhanh. Màu Đêm cho số liệu: tăng hay giảm cân đều không phải
 * "tốt" hay "xấu" khi app không biết mục tiêu của người dùng.
 */
import { useUI } from '../../../app/ui';
import { formatDayLabel } from '../../../domain/dates';
import { weightTrend } from '../../../domain/health/progress';
import type { BodyMetric } from '../../../domain/health/types';
import { formatKg } from '../../../domain/health/view';
import { SectionTitle, TextAction } from '../../../ui/controls';
import { openQuickLog } from '../nav';
import { WeightChart } from './WeightChart';

export function WeightSection({ metrics, cycleStart }: { metrics: BodyMetric[]; cycleStart: string }) {
  const ui = useUI();
  const t = weightTrend(metrics, cycleStart, ui.today);
  return (
    <section className="flex flex-col" data-testid="health-weight">
      <SectionTitle
        action={
          <TextAction onClick={() => openQuickLog(ui)} data-testid="health-weight-add">
            Ghi cân nặng
          </TextAction>
        }
      >
        Cân nặng
      </SectionTitle>
      {!t.latest ? (
        <p className="m-0 text-[13px] leading-5 text-chu-phu">Chưa có lần cân nào. Ghi lần đầu để thấy cân nặng đổi theo chu kỳ.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-baseline gap-x-3">
            <span className="ten-man tabular" data-testid="health-weight-latest">
              {formatKg(t.latest.kg)}
            </span>
            <span className="text-[13px] leading-[18px] text-chu-phu">{formatDayLabel(t.latest.date, ui.today)}</span>
          </div>
          {t.changeText ? (
            <>
              <p className="m-0 text-[13px] leading-[18px] font-semibold tabular" data-testid="health-weight-change">
                {t.changeText}
              </p>
              <div className="mt-2">
                <WeightChart series={t.series} />
              </div>
            </>
          ) : (
            <p className="m-0 text-[13px] leading-5 text-chu-phu" data-testid="health-weight-more">
              Ghi thêm để thấy xu hướng
            </p>
          )}
        </>
      )}
    </section>
  );
}
