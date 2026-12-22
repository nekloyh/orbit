/**
 * "Hết vòng chu kỳ" (D-131): khoảnh khắc khép một chu kỳ tập, cùng khuôn với Hết vòng tháng (src/features/round/RoundScreen.tsx):
 * một kết quả, một câu có số, một nút. Vòng chu kỳ khép lại (vẽ một lần trong 900 ms), "Đã tập 17/18" ở giữa, dòng số tuần, câu
 * "Đạp đùi máy 50 → 65 kg, mức tăng nhiều nhất" (src/domain/health/cycle.ts), nút Đêm "Gửi nhật ký cho Claude" mở bảng Chép nhật
 * ký sẵn có (không có hộp thư), "Để sau" đóng lặng lẽ. Hiện một lần mỗi chu kỳ (HealthShell giữ cờ đã xem), mở lại được từ vòng ở
 * tab Lịch. Che cả thanh tab (z 45); vẽ qua cổng ra body như màn Đang tập.
 */
import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBackClose } from '../../app/backStack';
import { cycleEndSentence, cycleGain, cycleSpanLine } from '../../domain/health/cycle';
import { cycleHero } from '../../domain/health/progress';
import type { Plan, Session } from '../../domain/health/types';
import { RoundOrbit } from '../../ui/BigOrbit';
import { Button, TextAction } from '../../ui/controls';
import { LAYER, useLayer } from '../../ui/inert';

export function CycleEndScreen({ plan, sessions, onSend, onClose }: { plan: Plan; sessions: readonly Session[]; onSend: () => void; onClose: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  useLayer(root, LAYER.round, true);
  // Quay lại của Android đóng như "Để sau", không thoát app.
  useBackClose(onClose);
  const hero = cycleHero(plan, sessions);
  const gain = cycleGain(plan, sessions);
  const rest = gain.change && gain.name ? gain.text.slice(gain.name.length + 1 + gain.change.length) : null;
  return createPortal(
    <div
      ref={root}
      tabIndex={-1}
      className="anim-fade-in fixed inset-0 z-[45] overflow-y-auto overscroll-contain bg-nen text-muc outline-none"
      role="dialog"
      aria-modal="true"
      aria-label="Hết vòng chu kỳ"
      aria-describedby="cycle-end-sentence"
      data-testid="cycle-end-screen"
    >
      <div className="mx-auto flex min-h-full w-full max-w-lg flex-col">
        <p id="cycle-end-sentence" className="sr-only">
          {cycleEndSentence(plan, sessions)}
        </p>
        {/* Khối Cực quang như các tab Sức khỏe (không vàng): tên khoảnh khắc, vòng khép với số buổi ở giữa, câu có số. */}
        <section className="hero-suc-khoe pt-safe shrink-0 px-4 pb-8">
          <h1 className="ten-man m-0 mt-11 text-center">Hết vòng chu kỳ</h1>
          <div className="relative -mx-4 mt-2" aria-hidden="true">
            <div className="mx-auto w-full max-w-[430px]">
              <RoundOrbit spent={hero.total > 0 ? hero.done / hero.total : 0} tone="cycle" />
            </div>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-[13px] leading-[18px] text-chu-phu">Đã tập</span>
              <span className="so-lon tabular whitespace-nowrap" data-testid="cycle-end-count">
                {hero.done}/{hero.total}
              </span>
              <span className="text-[13px] leading-[18px] text-chu-phu">{cycleSpanLine(plan)}</span>
            </div>
          </div>
          <p className="m-0 mt-3 text-center text-[15px] leading-[22px] text-balance tabular" data-testid="cycle-end-gain">
            {gain.name && gain.change ? (
              <>
                {gain.name} <b className="font-semibold whitespace-nowrap">{gain.change}</b>
                <span className="text-chu-phu">{rest}</span>
              </>
            ) : (
              gain.text
            )}
          </p>
        </section>
        <div className="mt-auto flex flex-col items-center gap-2 px-4 pt-8" style={{ paddingBottom: 'max(24px, calc(var(--home) + 22px))' }}>
          <Button block onClick={onSend} data-testid="cycle-end-send">
            Gửi nhật ký cho Claude
          </Button>
          <TextAction onClick={onClose} data-testid="cycle-end-close">
            Để sau
          </TextAction>
        </div>
      </div>
    </div>,
    document.body,
  );
}
