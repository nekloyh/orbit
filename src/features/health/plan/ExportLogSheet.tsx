/**
 * Bảng "Chép nhật ký cho Claude" (v0.17.2): ba câu hỏi ngắn không bắt buộc (mục tiêu đổi, chỗ đau mới, bài thích và không
 * thích), dòng "Xem trước" gập sẵn (số buổi, số tuần, cân nặng), thẻ báo bài chưa ghi mức (`logIssues`), rồi một nút chép
 * `exportLog({..., answers})`. Chép xong nút đọc "Đã chép" và hiện "Nhập lịch Claude gửi" (chỗ giữ sẵn, bảng không nhảy).
 * Câu trả lời giữ lại khi đóng rồi mở lại bảng trên cùng màn. Hôm nay, Kế hoạch đều mở bảng này; `onImport` thay cách mở trang
 * Nhập lịch (Kế hoạch cần biết để về Hôm nay sau khi nhập).
 */
import { useMemo, useState } from 'react';
import { useUI } from '../../../app/ui';
import { logIssuesLine, logPreviewLine } from '../../../domain/health/planView';
import { exportLog, type LogAnswers, logIssues } from '../../../domain/health/texts';
import { Button, TextField } from '../../../ui/controls';
import { Icon } from '../../../ui/Icon';
import { Sheet } from '../../../ui/Sheet';
import { openImport } from '../nav';
import { useHealth } from '../store';
import { useCopy } from './useCopy';

const TITLE = 'Chép nhật ký cho Claude';

export function ExportLogSheet({ open, onClose, onImport }: { open: boolean; onClose: () => void; onImport?: () => void }) {
  // Câu trả lời nằm ở đây, ngoài phần thân: đóng bảng (vuốt nhầm) rồi mở lại vẫn còn.
  const [answers, setAnswers] = useState<LogAnswers>({});
  if (!open) return null;
  return <ExportLogBody answers={answers} setAnswers={setAnswers} onClose={onClose} onImport={onImport} />;
}

function ExportLogBody({
  answers,
  setAnswers,
  onClose,
  onImport,
}: {
  answers: LogAnswers;
  setAnswers: (a: LogAnswers) => void;
  onClose: () => void;
  onImport?: () => void;
}) {
  const ui = useUI();
  const { plan: stored, sessions, metrics, setups } = useHealth();
  const { copy, sheet } = useCopy();
  const [preview, setPreview] = useState(false);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const plan = stored?.plan ?? null;
  const text = useMemo(() => (plan ? exportLog({ plan, sessions, metrics, setups, answers }, { today: ui.today }) : ''), [plan, sessions, metrics, setups, answers, ui.today]);
  const issues = useMemo(() => (plan ? logIssuesLine(logIssues(plan, sessions)) : null), [plan, sessions]);
  const set = (k: keyof LogAnswers) => (v: string) => setAnswers({ ...answers, [k]: v });

  // Chép ngay trong cú chạm (iOS); chữ đã tính sẵn ở trên.
  const doCopy = () =>
    copy('log', text, TITLE, () => {
      setCopiedText(text);
      setSent(true);
    });
  const goImport = () => {
    onClose();
    if (onImport) onImport();
    else openImport(ui);
  };

  if (!plan) {
    return (
      <Sheet title={TITLE} onClose={onClose}>
        <p className="m-0 text-[15px] leading-5 text-chu-phu">Chưa có lịch tập để chép nhật ký.</p>
      </Sheet>
    );
  }

  return (
    <>
      <Sheet
        title={TITLE}
        onClose={onClose}
        footer={
          <div className="flex flex-col gap-2" data-testid="health-log-sheet-footer">
            {/* Chỗ của "Nhập lịch Claude gửi" giữ sẵn từ lúc mở, như bảng Nhờ Claude sửa lịch: chép xong bảng không cao thêm. */}
            <div className="h-12" data-testid="health-log-import-slot">
              {sent && (
                <Button variant="secondary" block onClick={goImport} data-testid="health-log-import">
                  Nhập lịch Claude gửi
                </Button>
              )}
            </div>
            <p className="m-0 text-center text-[13px] leading-[18px] text-chu-phu">Nội dung này gửi cho Claude khi bạn dán.</p>
            {/* Vùng đọc luôn có sẵn: chữ trên nút đổi thành "Đã chép" không được trình đọc màn hình báo chắc chắn. */}
            <p className="sr-only" role="status">
              {copiedText === text ? 'Đã chép nhật ký' : ''}
            </p>
            <Button block onClick={doCopy} data-testid="health-log-copy">
              {copiedText === text ? 'Đã chép' : 'Chép cho Claude'}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4" data-testid="health-log-sheet">
          <TextField label="Mục tiêu có đổi không?" placeholder="Bỏ trống nếu không đổi" value={answers.goalChanged ?? ''} onChange={set('goalChanged')} />
          <TextField label="Có chỗ nào mới bị đau?" placeholder="Bỏ trống nếu không" value={answers.newPain ?? ''} onChange={set('newPain')} />
          <div className="flex flex-col gap-0.5" role="group" aria-labelledby="health-log-likes">
            <span id="health-log-likes" className="text-[13px] leading-[18px] font-semibold">
              Thích và không thích bài nào?
            </span>
            <div className="grid grid-cols-2 gap-3">
              <LineInput label="Bài thích" placeholder="Thích" value={answers.likes ?? ''} onChange={set('likes')} />
              <LineInput label="Bài không thích" placeholder="Không thích" value={answers.dislikes ?? ''} onChange={set('dislikes')} />
            </div>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setPreview((o) => !o)}
              aria-expanded={preview}
              className="press flex h-11 w-full items-center justify-between text-[15px] font-semibold"
              data-testid="health-log-preview-toggle"
            >
              <span>Xem trước</span>
              <Icon name="down" size={16} stroke={2.4} className={preview ? 'rotate-180' : ''} />
            </button>
            {preview && (
              <p className="m-0 text-[15px] leading-5 text-chu-phu tabular" data-testid="health-log-preview">
                {logPreviewLine(sessions, metrics)}
              </p>
            )}
          </div>

          {issues && (
            <p className="m-0 flex items-start gap-2 rounded-2xl bg-nen-phim p-3 text-[13px] leading-[18px] text-muc [overflow-wrap:anywhere]" data-testid="health-log-issues">
              <Icon name="info" size={18} className="mt-px shrink-0 text-chu-phu" />
              <span>{issues}</span>
            </p>
          )}
        </div>
      </Sheet>
      {sheet}
    </>
  );
}

/** Ô một dòng không nhãn hiện (nhãn đọc cho trình đọc màn hình), cùng kiểu với TextField: kẻ dưới, cao 44. */
function LineInput({ label, placeholder, value, onChange }: { label: string; placeholder: string; value: string; onChange: (v: string) => void }) {
  return (
    <input
      type="text"
      aria-label={label}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-11 w-full min-w-0 appearance-none rounded-none border-0 border-b border-ke-nhat bg-transparent px-0 text-[16px] text-muc outline-none placeholder:text-chu-phu focus:border-b-2 focus:border-muc"
    />
  );
}
