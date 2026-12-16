/**
 * Trang Nhập lịch tập (D-120): dán câu trả lời của Claude (đường chính) hoặc chọn file (đường phụ), bộ đọc chạy lại sau mỗi lần
 * đổi chữ (250 ms). Lỗi: thẻ cảnh báo nói theo tên buổi, tên bài, nút chép lời nhờ Claude sửa; chữ bị cắt giữa chừng thì nút
 * Dán thành "Dán nối thêm". Đọc được: xem trước, rồi "Dùng lịch này" → savePlan({ activate: true }). Lịch ghi ngày bắt đầu đã
 * qua thì có thẻ "Bắt đầu từ hôm nay" (một chạm, hoàn tác được; lưu `withStart`, lịch đọc được không bị sửa, D-120). Có lịch
 * đang dùng thì "So với chu kỳ trước": bài thêm, bỏ, giữ, và mức buổi đầu của bài giữ (`keptLoads`, đúng như luật sẽ cho).
 * savePlan bỏ buổi đang tập dở và cho lịch cũ nằm lại ở "Lịch cũ"; đổi lịch giữa chu kỳ hoặc khi có buổi dở thì hỏi lại.
 * v0.17.4: lời lưu ý sức khỏe Claude viết quanh khối lịch (bộ đọc trả `lead`) hiện trong "Claude lưu ý" cùng ghi chú, và được ghép
 * vào ghi chú của bản sao sẽ lưu (`withLead`).
 * Thoát khi còn chữ chưa lưu thì hỏi "Bỏ lịch đang nhập?".
 */
import { type ChangeEvent, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { onceGuard, SAVE_FAILED_TEXT } from '../../app/once';
import { useUI } from '../../app/ui';
import { cycleProgress } from '../../domain/health/engine';
import { parsePlan, type PlanReadResult, resolveImages, withLead, withStart } from '../../domain/health/plan';
import {
  appendPasted,
  CAUTION_LINE,
  deloadLine,
  fileProblem,
  issueMessage,
  keptLoads,
  namesLine,
  problemTitle,
  scheduledDiff,
  spanLine,
  staleStartLine,
  startTodayLine,
  switchQuestion,
  weekdaysLine,
} from '../../domain/health/planView';
import { fixRequest } from '../../domain/health/texts';
import type { Issue, Plan, Session } from '../../domain/health/types';
import { Button, SectionTitle, TextAction } from '../../ui/controls';
import { GROUP } from '../../ui/Group';
import { Icon } from '../../ui/Icon';
import { Page } from '../../ui/Page';
import { useAskClose } from '../../ui/Sheet';
import { ConfirmSheet } from './plan/ConfirmSheet';
import { DayCard } from './plan/DayCard';
import { SummaryRow } from './plan/rows';
import { useCopy } from './plan/useCopy';
import { HealthWriteError, healthStore, type StoredPlan, useHealth } from './store';

const DEBOUNCE_MS = 250;
const WRITE_FAILED = 'Chưa lưu được: bộ nhớ của trình duyệt đầy hoặc bị chặn';
/** Số dòng mức (và số tên mỗi dòng Thêm, Bỏ) hiện sẵn ở "So với chu kỳ trước"; còn lại sau "Xem thêm". */
const SHOWN = 5;

export function ImportPage({ onBack }: { onBack: () => void }) {
  const health = useHealth();
  const { today } = useUI();
  const { copied, copy, sheet } = useCopy();
  const [startToday, setStartToday] = useState(false);
  const [text, setTextState] = useState('');
  const [parsed, setParsed] = useState<{ source: string; result: PlanReadResult } | null>(null);
  const [fileNote, setFileNote] = useState('');
  const [saveError, setSaveError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const instant = useRef(false);
  const resultTop = useRef<HTMLDivElement>(null);
  const [guard] = useState(() =>
    onceGuard(setSaving, (e) => {
      console.error('Orbit: không lưu được lịch tập', e);
      setConfirming(false);
      setSaveError(e instanceof HealthWriteError ? WRITE_FAILED : SAVE_FAILED_TEXT);
    }),
  );

  /** Đổi chữ; dán và chọn file đọc ngay, gõ tay thì chờ 250 ms. */
  const setText = (value: string, now = false) => {
    instant.current = now;
    setTextState(value);
    setSaveError('');
    setStartToday(false);
  };

  useEffect(() => {
    if (!text.trim()) return;
    const id = window.setTimeout(() => setParsed({ source: text, result: parsePlan(text) }), instant.current ? 0 : DEBOUNCE_MS);
    return () => window.clearTimeout(id);
  }, [text]);

  // Ô cao theo chữ, tối đa 40% màn hình; dài hơn thì cuộn trong ô.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, Math.round(window.innerHeight * 0.4))}px`;
  }, [text]);

  const shown = text.trim() ? parsed : null;
  const result = shown?.result ?? null;
  const hasResult = result !== null;
  const fresh = shown?.source === text;
  const truncated = result !== null && !result.ok && result.truncated;
  const readPlan = result?.ok ? result.plan : null;
  const stale = readPlan ? staleStartLine(readPlan, today) : null;
  const lead = result?.ok ? result.lead : undefined;
  // Lịch sẽ lưu: bản sao đổi ngày bắt đầu khi đã chọn "Bắt đầu từ hôm nay", có lời lưu ý Claude viết quanh khối lịch ghép vào ghi
  // chú (withLead); lịch đọc được giữ nguyên (D-120). Xem trước hiện đúng bản này, nên "Claude lưu ý" là đúng chữ sẽ lưu.
  const plan = useMemo(() => {
    if (!readPlan) return null;
    return withLead(stale && startToday ? withStart(readPlan, today) : readPlan, lead);
  }, [readPlan, stale, startToday, today, lead]);

  // Dán hoặc chọn file xong thì kết quả hiện ngay đầu màn, không bắt người dùng cuộn qua ô chữ dài.
  useEffect(() => {
    if (hasResult && instant.current) resultTop.current?.scrollIntoView({ block: 'start' });
  }, [parsed, hasResult]);

  const dirty = text.trim() !== '';
  const [back, ask] = useAskClose(dirty, onBack, 'Bỏ lịch đang nhập?');

  const paste = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip.trim()) {
        setText(truncated ? appendPasted(text, clip) : clip, true);
        setFileNote('');
        return;
      }
    } catch {
      /* bị từ chối: để người dùng giữ vào ô mà dán */
    }
    area.current?.focus();
  };

  const pickFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = fileProblem(file.size);
    if (problem) {
      setFileNote(problem);
      return;
    }
    try {
      setText(await file.text(), true);
      setFileNote('');
    } catch {
      setFileNote('Không đọc được file này.');
    }
  };

  const activePlan = health.plan;
  const progress = activePlan ? cycleProgress(activePlan.plan, health.history, health.scope) : null;
  const switchText = progress ? switchQuestion(progress.done, progress.total) : null;
  const inProgress = health.current !== null;

  const save = (plan: Plan) =>
    guard(async () => {
      await healthStore.savePlan(resolveImages(plan, activePlan?.plan ?? null), { activate: true });
      onBack();
    });
  const applyPlan = (plan: Plan) => {
    if (switchText || inProgress) setConfirming(true);
    else void save(plan);
  };

  return (
    <>
      <Page
        title="Nhập lịch tập"
        onBack={back}
        // D-133: "Dùng lịch này" đứng yên ở chân trang, ngoài vùng cuộn: cuộn hết cỡ thì dòng cuối của xem trước nằm trên nút.
        footer={
          result && (
            <div className="flex flex-col gap-2" data-testid="health-import-bar">
              {saveError && (
                <p role="alert" className="m-0 text-[13px] leading-[18px] font-semibold text-vuot" data-testid="health-import-save-error">
                  {saveError}
                </p>
              )}
              <Button block disabled={!plan || !fresh || saving} onClick={() => plan && applyPlan(plan)} data-testid="health-import-use">
                {result.ok ? 'Dùng lịch này' : 'Chưa nhập được'}
              </Button>
            </div>
          )
        }
      >
        <p className="m-0 text-[13px] leading-[18px] text-chu-phu">Dán nguyên câu trả lời của Claude. Chữ thừa quanh lịch được bỏ qua.</p>
        <textarea
          ref={area}
          value={text}
          rows={8}
          onChange={(e) => setText(e.target.value)}
          placeholder="Dán câu trả lời của Claude vào đây"
          aria-label="Lịch Claude gửi"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          data-testid="health-import-text"
          className="well mt-3 block w-full resize-none overflow-y-auto rounded-2xl border border-chu-phu/70 p-3 font-mono text-[16px] leading-5 text-muc outline-none placeholder:text-chu-phu focus:border-muc"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <Button variant="secondary" size="md" onClick={() => void paste()} data-testid="health-import-paste">
            {truncated ? 'Dán nối thêm' : 'Dán'}
          </Button>
          <TextAction onClick={() => picker.current?.click()} data-testid="health-import-pick">
            Chọn file
          </TextAction>
          {/* Không đặt accept: iOS làm xám các đuôi file lạ. Bộ đọc tự bỏ chữ thừa quanh lịch. */}
          <input ref={picker} type="file" className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => void pickFile(e)} data-testid="health-import-file" />
        </div>
        {fileNote && (
          <p role="status" className="m-0 mt-2 text-[13px] leading-[18px] font-semibold text-vuot" data-testid="health-import-file-note">
            {fileNote}
          </p>
        )}

        <div ref={resultTop} className="scroll-mt-2" />
        {result && !result.ok && (
          <ProblemCard
            truncated={result.truncated}
            errors={result.errors}
            copied={copied === 'fix'}
            onCopy={() => copy('fix', fixRequest(result.errors, result.warnings), 'Chép lỗi cho Claude')}
          />
        )}
        {readPlan && stale && <StaleStart line={stale} fixed={startToday} today={today} onFix={setStartToday} />}
        {plan && result?.ok && <Preview plan={plan} warnings={result.warnings} compareTo={activePlan} history={health.history} plans={health.plans} />}
      </Page>
      {ask}
      {sheet}
      {confirming && plan && (
        <ConfirmSheet title="Đổi lịch tập?" confirmLabel="Dùng lịch mới" cancelLabel="Giữ lịch cũ" busy={saving} testId="health-import-confirm" onConfirm={() => void save(plan)} onClose={() => setConfirming(false)}>
          {switchText && <p className="m-0">{switchText}</p>}
          {inProgress && <p className="m-0">Buổi đang tập dở sẽ bị bỏ.</p>}
        </ConfirmSheet>
      )}
    </>
  );
}

/** Thẻ lỗi: mỗi chỗ cần sửa một dòng (tên buổi, tên bài đậm), hoặc lời "bị cắt giữa chừng"; nút chép lời nhờ Claude sửa. */
function ProblemCard({ truncated, errors, copied, onCopy }: { truncated: boolean; errors: Issue[]; copied: boolean; onCopy: () => void }) {
  return (
    <section role="alert" className="mt-4 flex flex-col items-start gap-2 rounded-[20px] bg-warn-soft p-4" data-testid="health-import-problem">
      {truncated ? (
        <>
          <h2 className="m-0 text-[15px] leading-5 font-semibold">Lịch bị cắt giữa chừng</h2>
          <p className="m-0 text-[15px] leading-5">Nhắn Claude chữ “tiếp”, rồi dán phần sau vào cuối ô trên</p>
        </>
      ) : (
        <>
          <h2 className="m-0 text-[15px] leading-5 font-semibold">{problemTitle(errors.length)}</h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {errors.map((it, i) => (
              <li key={i} className="text-[15px] leading-5 [overflow-wrap:anywhere]" data-testid="health-import-issue">
                <span className="font-semibold">{it.where}</span> {issueMessage(it)}
              </li>
            ))}
          </ul>
          <Button variant="secondary" size="md" onClick={onCopy} data-testid="health-import-copy-fix">
            {copied ? 'Đã chép' : 'Chép lỗi cho Claude'}
          </Button>
        </>
      )}
    </section>
  );
}

/**
 * Ngày bắt đầu đã qua: thẻ một nút "Bắt đầu từ hôm nay"; chọn rồi thì gập còn một dòng có "Hoàn tác". Nút vừa chạm biến mất nên
 * tiêu điểm chuyển sang nút của dạng mới (Hoàn tác, hay Bắt đầu từ hôm nay), chỉ khi người dùng vừa chạm, không phải lúc mở trang.
 */
function StaleStart({ line, fixed, today, onFix }: { line: string; fixed: boolean; today: string; onFix: (v: boolean) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    box.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [fixed]);
  const choose = (v: boolean) => {
    moved.current = true;
    onFix(v);
  };
  return <div ref={box}>{fixed ? <StartFixed today={today} onUndo={() => choose(false)} /> : <StaleCard line={line} onFix={() => choose(true)} />}</div>;
}

function StartFixed({ today, onUndo }: { today: string; onUndo: () => void }) {
  return (
    <div className="card mt-4 flex min-h-12 items-center gap-2 rounded-[20px] pr-2 pl-4" data-testid="health-import-start-fixed">
      <Icon name="check" size={18} stroke={2.4} className="shrink-0 text-thu" />
      <span className="min-w-0 flex-1 text-[15px] leading-5">{startTodayLine(today)}</span>
      <TextAction onClick={onUndo} data-testid="health-import-start-undo">
        Hoàn tác
      </TextAction>
    </div>
  );
}

function StaleCard({ line, onFix }: { line: string; onFix: () => void }) {
  return (
    <section className="card mt-4 flex flex-col items-start gap-1 rounded-[20px] p-4" aria-label="Ngày bắt đầu" data-testid="health-import-stale">
      <p className="m-0 text-[15px] leading-5 font-semibold">{line}</p>
      <p className="m-0 text-[13px] leading-[18px] text-chu-phu">Tuần nhẹ và các tuần ở tab Lịch sẽ lệch theo.</p>
      <Button variant="secondary" size="md" className="mt-2" onClick={onFix} data-testid="health-import-start-today">
        Bắt đầu từ hôm nay
      </Button>
    </section>
  );
}

/** Một dòng của "So với chu kỳ trước": nhãn ("Thêm 3", "Bỏ 2", "Giữ 6") ở cột trái cùng bề rộng, chữ ở cột phải. */
function DiffRow({ label, accent, muted, testId, children }: { label: string; accent?: boolean; muted?: boolean; testId: string; children: ReactNode }) {
  return (
    <li className="col-span-2 grid grid-cols-subgrid items-start py-2" data-testid={testId}>
      <span className={`mt-0.5 flex h-6 items-center justify-center rounded-full px-2.5 text-[13px] leading-none font-semibold whitespace-nowrap tabular ${accent ? 'bg-cuc-quang-nhat text-thu' : 'bg-nen-phim text-muc'}`}>
        {label}
      </span>
      <span className={`min-w-0 text-[15px] leading-[22px] [overflow-wrap:anywhere] ${muted ? 'text-chu-phu' : ''}`}>{children}</span>
    </li>
  );
}

/**
 * So lịch mới với lịch đang dùng theo bài có trong buổi tập (`scheduledDiff`): dòng Thêm, Bỏ (kèm tên bài), Giữ; rồi mức buổi
 * đầu của từng bài giữ. Mỗi dòng tên và danh sách mức hiện tối đa `SHOWN` mục, còn lại sau một nút "Xem thêm".
 */
function PlanCompare({ plan, previous, history, plans }: { plan: Plan; previous: Plan; history: Session[]; plans: StoredPlan[] }) {
  const [more, setMore] = useState(false);
  const diff = useMemo(() => scheduledDiff(previous, plan), [previous, plan]);
  const loads = useMemo(() => keptLoads(plan, diff.kept, history, plans), [plan, diff, history, plans]);
  const carried = loads.some((l) => l.from === 'chu kỳ trước');
  const cap = more ? Infinity : SHOWN;
  const shown = loads.slice(0, cap);
  const cut = loads.length > SHOWN || diff.added.length > SHOWN || diff.dropped.length > SHOWN;
  return (
    <section className="mt-3" aria-labelledby="health-import-compare-title" data-testid="health-import-compare">
      <div className="px-4">
        <SectionTitle>
          <span id="health-import-compare-title">So với chu kỳ trước</span>
        </SectionTitle>
      </div>
      <div className="card rounded-[20px] px-4 py-2">
        <ul className="m-0 grid list-none grid-cols-[auto_minmax(0,1fr)] gap-x-3 p-0">
          {diff.added.length > 0 && (
            <DiffRow label={`Thêm ${diff.added.length}`} accent testId="health-import-added">
              {namesLine(diff.added, cap)}
            </DiffRow>
          )}
          {diff.dropped.length > 0 && (
            <DiffRow label={`Bỏ ${diff.dropped.length}`} testId="health-import-dropped">
              {namesLine(diff.dropped, cap)}
            </DiffRow>
          )}
          {diff.kept.length > 0 && (
            <DiffRow label={`Giữ ${diff.kept.length}`} muted testId="health-import-kept">
              {carried ? 'mức tạ từ chu kỳ trước' : loads.some((l) => l.from === 'lịch mới') ? 'mức theo lịch mới' : 'chưa có mức tạ'}
            </DiffRow>
          )}
        </ul>
        {loads.length > 0 && (
          <ul className="m-0 mt-1 flex list-none flex-col p-0" data-testid="health-import-kept-loads">
            {shown.map((l) => (
              <li key={l.id} className="flex min-h-11 items-center gap-3 py-2" data-testid="health-import-kept-load">
                <span className="min-w-0 flex-1 text-[15px] leading-5 [overflow-wrap:anywhere]">{l.name}</span>
                <span className={`shrink-0 text-right text-[15px] leading-5 tabular ${l.from ? 'font-semibold text-muc' : 'text-chu-phu'}`}>
                  {l.load}
                  {l.from === 'lịch mới' && carried && <span className="text-[13px] font-normal text-chu-phu"> · lịch mới</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
        {cut && (
          <button
            type="button"
            onClick={() => setMore((m) => !m)}
            aria-expanded={more}
            className="press flex h-11 w-full items-center justify-between text-[15px] font-semibold"
            data-testid="health-import-kept-more"
          >
            <span>{more ? 'Thu gọn' : 'Xem thêm'}</span>
            <Icon name="down" size={16} stroke={2.4} className={more ? 'rotate-180' : ''} />
          </button>
        )}
      </div>
    </section>
  );
}

/** Xem trước một lịch đọc được: tên, ba dòng tóm tắt, so với chu kỳ trước, mỗi buổi một thẻ, lưu ý của bộ đọc (gập), lời nhắc, ghi chú của Claude. */
function Preview({ plan, warnings, compareTo, history, plans }: { plan: Plan; warnings: Issue[]; compareTo: StoredPlan | null; history: Session[]; plans: StoredPlan[] }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="mt-4 flex flex-col" aria-label="Xem trước lịch" data-testid="health-import-preview">
      {/* D-133: tên lịch và ba dòng tóm tắt chung một thẻ nhóm; các buổi là thẻ; lời nhắc và ghi chú thẳng hàng chữ trong thẻ. */}
      <div className={GROUP}>
        <h2 className="m-0 px-4 pt-3 pb-1 text-[15px] leading-[22px] font-semibold text-balance [overflow-wrap:anywhere]" data-testid="health-import-title">
          {plan.title}
        </h2>
        <SummaryRow label="Thời gian" value={spanLine(plan)} />
        <SummaryRow label="Lịch" value={weekdaysLine(plan.schedule.weekdays)} />
        <SummaryRow label="Tuần nhẹ" value={deloadLine(plan)} />
      </div>
      {compareTo && <PlanCompare plan={plan} previous={compareTo.plan} history={history} plans={plans} />}
      <div className="mt-3 flex flex-col gap-3">
        {plan.days.map((d) => (
          <DayCard key={d.id} plan={plan} day={d} />
        ))}
      </div>
      {warnings.length > 0 && (
        <div className="mt-2 px-4">
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="press flex h-11 w-full items-center justify-between text-[15px] font-semibold" data-testid="health-import-warnings">
            <span>{warnings.length} lưu ý</span>
            <Icon name="down" size={16} stroke={2.4} className={open ? 'rotate-180' : ''} />
          </button>
          {open && (
            <ul className="m-0 flex list-none flex-col gap-2 p-0 pb-2" data-testid="health-import-warning-list">
              {warnings.map((w, i) => (
                <li key={i} className="text-[13px] leading-[18px] text-chu-phu [overflow-wrap:anywhere]">
                  <span className="font-semibold text-muc">{w.where}</span> {issueMessage(w)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="m-0 mt-3 px-4 text-[13px] leading-[18px] text-chu-phu" data-testid="health-import-caution">
        {CAUTION_LINE}
      </p>
      {/* Ghi chú của lịch, đã gồm lời lưu ý Claude viết quanh khối lịch (withLead, bỏ câu lặp): đúng chữ sẽ lưu và hiện ở Hôm nay. */}
      {plan.notes && (
        <div className="mt-3 flex flex-col gap-0.5 px-4" data-testid="health-import-notes">
          <span className="text-[13px] leading-[18px] font-semibold">Claude lưu ý</span>
          <p className="m-0 text-[13px] leading-5 text-chu-phu [overflow-wrap:anywhere]">{plan.notes}</p>
        </div>
      )}
    </section>
  );
}
