/**
 * Tab Kế hoạch của tracker Sức khỏe (D-120): vòng làm việc với Claude. Chưa có lịch: thẻ ba bước "Tạo lịch với Claude" (chép lời
 * nhắc, dán vào Claude, nhập lịch Claude gửi). Có lịch: tóm tắt (thời gian, thứ tập, tiến độ, tuần nhẹ, ghi chú), mỗi buổi một
 * thẻ (chạm xem các bài), rồi các việc: chép nhật ký cho Claude, nhập lịch mới, chép lời nhắc, lịch cũ, xóa lịch này. Hết chu kỳ
 * hoặc còn tối đa 2 buổi thì "Chép nhật ký" lên đầu thành thẻ nhấn; cả hai chỗ mở bảng Chép nhật ký (v0.17.2). Ngay dưới tóm tắt
 * là "Nhờ Claude sửa lịch" (bảng chọn lý do, ba chạm). Lời nhắc tạo lịch kèm hôm nay và mức đã tập (`knownLoads`) để chu kỳ mới
 * bắt đầu từ số thật. Nhập xong lịch mới (từ tab này hay từ hai bảng trên) thì về Hôm nay.
 * Xóa lịch xóa luôn các buổi đã tập theo nó (storeCore.deletePlan); lịch nhập gần nhất còn lại thành lịch đang dùng.
 */
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useUI } from '../../app/ui';
import { CATALOG } from '../../domain/health/catalog';
import { cycleProgress } from '../../domain/health/engine';
import { buildPrompt, knownLoads } from '../../domain/health/texts';
import { deleteQuestion, deloadLine, logFirst, spanLine, weekdaysLine } from '../../domain/health/planView';
import type { Plan, PlanDay } from '../../domain/health/types';
import { Button, SectionTitle } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { TabScroll } from '../../ui/TabFrame';
import { TrackerHeader } from '../common/TrackerHeader';
import { type HealthTabProps, openImport } from './nav';
import { ConfirmSheet } from './plan/ConfirmSheet';
import { DayCard } from './plan/DayCard';
import { DaySheet } from './plan/DaySheet';
import { ExportLogSheet } from './plan/ExportLogSheet';
import { OldPlansSheet } from './plan/OldPlansSheet';
import { ReviseSheet } from './plan/ReviseSheet';
import { ActionRow, SummaryRow } from './plan/rows';
import { useAction } from './plan/useAction';
import { useCopy } from './plan/useCopy';
import { healthStore } from './store';
import { StorageNotice } from './StorageNotice';
import { HEALTH_TONE } from './tone';

const PROMPT_TITLE = 'Chép lời nhắc';
const LOG_SUB = 'Gồm số buổi, mức tạ, cân nặng của bạn; sẽ gửi cho Claude khi bạn dán';

export function KeHoachScreen({ health, goTab }: HealthTabProps) {
  const ui = useUI();
  const { copied, copy, sheet } = useCopy();
  const { plan: stored, sessions, activeSession } = health;
  const [openDay, setOpenDay] = useState<PlanDay | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [reviseOpen, setReviseOpen] = useState(false);
  const [oldOpen, setOldOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const remove = useAction();

  // Nhập lịch từ tab này xong (lịch đang dùng đổi) thì về Hôm nay: buổi đầu của lịch mới nằm ở đó.
  // Trang Nhập lịch đóng mà không đổi lịch (Quay lại) thì thôi chờ: xóa lịch hay dùng lại lịch cũ sau đó không nhảy tab.
  const importing = useRef(false);
  const planId = stored?.id ?? null;
  const seenPlan = useRef(planId);
  const importOpen = ui.pages.some((p) => p.name === 'health-import');
  useEffect(() => {
    if (importing.current && planId !== seenPlan.current) {
      importing.current = false;
      goTab('homnay');
    } else if (!importOpen) {
      importing.current = false;
    }
    seenPlan.current = planId;
  }, [planId, importOpen, goTab]);
  const startImport = () => {
    importing.current = true;
    openImport(ui);
  };

  // Chép trong cú chạm (iOS): tính lời nhắc ngay trong hàm này, không chờ gì trước writeText.
  const copyPrompt = () => copy('prompt', buildPrompt(CATALOG, { today: ui.today, knownLoads: knownLoads(health.plans, health.history) }), PROMPT_TITLE);
  const header = <TrackerHeader name="Sức khỏe" tone="cuc-quang" />;
  const note = (
    <p className="m-0 mt-6 mb-2 text-[13px] leading-[18px] text-chu-phu" data-testid="health-beta-note">
      Bản thử: dữ liệu Sức khỏe chưa nằm trong file sao lưu.
    </p>
  );

  if (!health.ready) return <TabScroll testId="health-kehoach-scroll" tone={HEALTH_TONE} band={header}>{null}</TabScroll>;

  if (!stored) {
    return (
      <TabScroll
        testId="health-kehoach-scroll"
        tone={HEALTH_TONE}
        paperClassName="pt-3"
        band={
          <>
            {header}
            <h1 className="ten-man m-0 mt-1">Chưa có lịch tập</h1>
          </>
        }
      >
        <StorageNotice error={health.storageError} />
        <section className="card flex flex-col gap-4 rounded-[20px] p-4" aria-labelledby="health-steps-title" data-testid="health-steps">
          <h2 id="health-steps-title" className="m-0 text-[15px] leading-[22px] font-semibold">
            Tạo lịch với Claude
          </h2>
          <ol className="m-0 flex list-none flex-col gap-4 p-0">
            <Step n={1}>
              <Button variant="secondary" size="md" onClick={copyPrompt} data-testid="health-copy-prompt">
                {copied === 'prompt' ? 'Đã chép' : 'Chép lời nhắc'}
              </Button>
            </Step>
            <Step n={2}>
              <span className="text-[15px] leading-5">Dán vào Claude và trả lời các câu hỏi</span>
              <span className="text-[13px] leading-[18px] text-chu-phu">Nội dung bạn trả lời sẽ gửi cho Claude</span>
            </Step>
            <Step n={3}>
              <Button onClick={startImport} data-testid="health-open-import">
                Nhập lịch Claude gửi
              </Button>
            </Step>
          </ol>
        </section>
        {note}
        {sheet}
      </TabScroll>
    );
  }

  const plan: Plan = stored.plan;
  const progress = cycleProgress(plan, health.history, health.scope);
  const finished = progress.remaining === 0;
  const logAtTop = logFirst(progress);
  const done = sessions.filter((s) => s.status === 'xong').length;
  const others = health.plans.filter((p) => p.id !== stored.id);
  const oldCount = others.length;
  const successor = others.length ? others.reduce((a, b) => (b.importedAt > a.importedAt ? b : a)).plan.title : null;
  const openLog = () => setLogOpen(true);
  const progressText = finished ? `Xong ${progress.total}/${progress.total} buổi` : `Buổi ${progress.total - progress.remaining + 1}/${progress.total}`;

  const doDelete = () =>
    remove.run(async () => {
      await healthStore.deletePlan(stored.id);
      setDeleting(false);
    });

  return (
    <>
      <TabScroll
        testId="health-kehoach-scroll"
        tone={HEALTH_TONE}
        paperClassName="pt-3"
        band={
          <>
            {header}
            <h1 className="ten-man m-0 mt-1 [overflow-wrap:anywhere]" data-testid="health-plan-title">
              {plan.title}
            </h1>
          </>
        }
      >
        <StorageNotice error={health.storageError} />
        {logAtTop && (
          <section className="mb-4 flex flex-col items-start gap-2 rounded-[20px] bg-cuc-quang-nhat p-4" data-testid="health-log-card">
            <p className="m-0 text-[15px] leading-5 font-semibold">{finished ? 'Hết chu kỳ' : 'Sắp hết chu kỳ'}: gửi nhật ký để Claude soạn chu kỳ sau</p>
            <p className="m-0 text-[13px] leading-[18px] text-chu-phu">{LOG_SUB}</p>
            <Button onClick={openLog} data-testid="health-copy-log">
              Chép nhật ký cho Claude
            </Button>
          </section>
        )}

        <section aria-label="Tóm tắt lịch" data-testid="health-plan-summary">
          <SummaryRow label="Thời gian" value={spanLine(plan)} testId="health-plan-span" />
          <SummaryRow label="Lịch" value={weekdaysLine(plan.schedule.weekdays)} />
          <SummaryRow label="Tiến độ" value={progressText} testId="health-plan-progress" />
          <SummaryRow label="Tuần nhẹ" value={deloadLine(plan)} />
        </section>
        <Button variant="secondary" size="md" className="mt-3" onClick={() => setReviseOpen(true)} data-testid="health-revise-open">
          <Icon name="chat" size={18} />
          Nhờ Claude sửa lịch
        </Button>
        {plan.notes && <p className="m-0 mt-2 text-[13px] leading-5 text-chu-phu [overflow-wrap:anywhere]">{plan.notes}</p>}

        <SectionTitle>Các buổi tập</SectionTitle>
        <div className="flex flex-col gap-3">
          {plan.days.map((d) => (
            <DayCard key={d.id} plan={plan} day={d} onClick={() => setOpenDay(d)} />
          ))}
        </div>

        <SectionTitle>Lịch và nhật ký</SectionTitle>
        <div className="flex flex-col">
          {!logAtTop && <ActionRow label="Chép nhật ký cho Claude" sub={LOG_SUB} icon="copy" onClick={openLog} testId="health-copy-log" />}
          <ActionRow label="Nhập lịch mới" icon="plus" onClick={startImport} testId="health-import-new" />
          <ActionRow label="Chép lời nhắc tạo lịch" sub="Để Claude soạn lịch mới" icon="copy" value={copied === 'prompt' ? 'Đã chép' : undefined} onClick={copyPrompt} testId="health-copy-prompt" />
          {oldCount > 0 && <ActionRow label="Lịch cũ" icon="forward" value={String(oldCount)} onClick={() => setOldOpen(true)} testId="health-old-plans" />}
          <ActionRow label="Xóa lịch này" icon="trash" danger onClick={() => setDeleting(true)} testId="health-delete-plan" />
        </div>
        {note}
      </TabScroll>
      {sheet}
      <ExportLogSheet open={logOpen} onClose={() => setLogOpen(false)} onImport={startImport} />
      <ReviseSheet open={reviseOpen} onClose={() => setReviseOpen(false)} onImport={startImport} />
      {openDay && <DaySheet plan={plan} day={openDay} onClose={() => setOpenDay(null)} />}
      {oldOpen && <OldPlansSheet plans={health.plans} current={health.current} history={health.history} onClose={() => setOldOpen(false)} />}
      {deleting && (
        <ConfirmSheet title="Xóa lịch này?" confirmLabel="Xóa lịch" danger busy={remove.busy} testId="health-delete-confirm" onConfirm={() => void doDelete()} onClose={() => setDeleting(false)}>
          <p className="m-0 font-semibold [overflow-wrap:anywhere]">{plan.title}</p>
          <p className="m-0">{deleteQuestion({ sessions: done, inProgress: activeSession !== null, successor })}</p>
        </ConfirmSheet>
      )}
    </>
  );
}

/** Một bước của thẻ "Tạo lịch với Claude": số thứ tự trong vòng nhạt Cực quang, rồi nội dung. */
function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex items-start gap-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cuc-quang-nhat text-[13px] font-semibold text-thu tabular" aria-hidden="true">
        {n}
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1 pt-0.5">
        {children}
      </div>
    </li>
  );
}
