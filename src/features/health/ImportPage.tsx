/**
 * Trang Nhập lịch tập (D-120): dán câu trả lời của Claude (đường chính) hoặc chọn file (đường phụ), bộ đọc chạy lại sau mỗi lần
 * đổi chữ (250 ms). Lỗi: thẻ cảnh báo nói theo tên buổi, tên bài, nút chép lời nhờ Claude sửa; chữ bị cắt giữa chừng thì nút
 * Dán thành "Dán nối thêm". Đọc được: xem trước (so với lịch đang dùng), rồi "Dùng lịch này" → savePlan({ activate: true }).
 * savePlan bỏ buổi đang tập dở và cho lịch cũ nằm lại ở "Lịch cũ"; đổi lịch giữa chu kỳ hoặc khi có buổi dở thì hỏi lại.
 * Thoát khi còn chữ chưa lưu thì hỏi "Bỏ lịch đang nhập?".
 */
import { type ChangeEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { onceGuard, SAVE_FAILED_TEXT } from '../../app/once';
import { cycleProgress } from '../../domain/health/engine';
import { comparePlans, parsePlan, resolveImages } from '../../domain/health/plan';
import {
  appendPasted,
  CAUTION_LINE,
  compareLine,
  deloadLine,
  fileProblem,
  issueMessage,
  problemTitle,
  spanLine,
  switchQuestion,
  weekdaysLine,
} from '../../domain/health/planView';
import { fixRequest } from '../../domain/health/texts';
import type { Issue, ParseResult, Plan } from '../../domain/health/types';
import { Button, TextAction } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Page } from '../../ui/Page';
import { useAskClose } from '../../ui/Sheet';
import { ConfirmSheet } from './plan/ConfirmSheet';
import { DayCard } from './plan/DayCard';
import { SummaryRow } from './plan/rows';
import { useCopy } from './plan/useCopy';
import { HealthWriteError, healthStore, useHealth } from './store';

const DEBOUNCE_MS = 250;
const WRITE_FAILED = 'Chưa lưu được: bộ nhớ của trình duyệt đầy hoặc bị chặn';

export function ImportPage({ onBack }: { onBack: () => void }) {
  const health = useHealth();
  const { copied, copy, sheet } = useCopy();
  const [text, setTextState] = useState('');
  const [parsed, setParsed] = useState<{ source: string; result: ParseResult } | null>(null);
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
  const progress = activePlan ? cycleProgress(activePlan.plan, health.sessions) : null;
  const switchText = progress ? switchQuestion(progress.done, progress.total) : null;
  const inProgress = healthStore.currentSession() !== null;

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
      <Page title="Nhập lịch tập" onBack={back}>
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
          className="mt-3 block w-full resize-none overflow-y-auto rounded-2xl border border-ke-nhat bg-nen-phim p-3 font-mono text-[16px] leading-5 text-muc outline-none placeholder:text-chu-phu focus:border-muc"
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
        {result?.ok && <Preview plan={result.plan} warnings={result.warnings} compareTo={activePlan?.plan ?? null} />}

        {result && (
          // Dính sát mép dưới màn (bù lề thanh Home của vùng cuộn), để chữ cuộn qua không lộ ra dưới nút.
          <div
            className="sticky -mx-4 mt-4 flex flex-col gap-2 border-t border-ke-nhat bg-giay px-4 pt-3"
            style={{ bottom: 'calc(-1 * var(--home))', paddingBottom: 'calc(var(--home) + 8px)' }}
            data-testid="health-import-bar"
          >
            {saveError && (
              <p role="alert" className="m-0 text-[13px] leading-[18px] font-semibold text-vuot" data-testid="health-import-save-error">
                {saveError}
              </p>
            )}
            <Button block disabled={!result.ok || !fresh || saving} onClick={() => result.ok && applyPlan(result.plan)} data-testid="health-import-use">
              {result.ok ? 'Dùng lịch này' : 'Chưa nhập được'}
            </Button>
          </div>
        )}
      </Page>
      {ask}
      {sheet}
      {confirming && result?.ok && (
        <ConfirmSheet title="Đổi lịch tập?" confirmLabel="Dùng lịch mới" cancelLabel="Giữ lịch cũ" busy={saving} testId="health-import-confirm" onConfirm={() => void save(result.plan)} onClose={() => setConfirming(false)}>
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

/** Xem trước một lịch đọc được: tên, bốn dòng tóm tắt, mỗi buổi một thẻ, lưu ý của bộ đọc (gập), lời nhắc, ghi chú của Claude. */
function Preview({ plan, warnings, compareTo }: { plan: Plan; warnings: Issue[]; compareTo: Plan | null }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="mt-4 flex flex-col" aria-label="Xem trước lịch" data-testid="health-import-preview">
      <h2 className="m-0 mb-1 text-[15px] leading-[22px] font-semibold [overflow-wrap:anywhere]" data-testid="health-import-title">
        {plan.title}
      </h2>
      <SummaryRow label="Thời gian" value={spanLine(plan)} />
      <SummaryRow label="Lịch" value={weekdaysLine(plan.schedule.weekdays)} />
      {compareTo && <SummaryRow label="So với lịch đang dùng" value={compareLine(comparePlans(plan, compareTo))} testId="health-import-compare" />}
      <SummaryRow label="Tuần nhẹ" value={deloadLine(plan)} />
      <div className="mt-3 flex flex-col gap-3">
        {plan.days.map((d) => (
          <DayCard key={d.id} plan={plan} day={d} />
        ))}
      </div>
      {warnings.length > 0 && (
        <div className="mt-2">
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
      <p className="m-0 mt-3 text-[13px] leading-[18px] text-chu-phu" data-testid="health-import-caution">
        {CAUTION_LINE}
      </p>
      {plan.notes && (
        <div className="mt-3 flex flex-col gap-0.5">
          <span className="text-[13px] leading-[18px] font-semibold">Claude lưu ý</span>
          <p className="m-0 text-[13px] leading-5 text-chu-phu [overflow-wrap:anywhere]">{plan.notes}</p>
        </div>
      )}
    </section>
  );
}
