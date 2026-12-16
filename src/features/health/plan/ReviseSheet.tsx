/**
 * Bảng "Nhờ Claude sửa lịch" (v0.17.2): chọn lý do (`REVISE_REASONS`, chọn sẵn theo `reason`), ghi thêm nếu muốn, rồi chép
 * lời nhờ: `reviseRequest`, hoặc `injuryRequest` khi lý do là chấn thương và đang có cảnh báo đau lặp lại (`painAlertOf`).
 * Ba chạm: mở, lý do, chép. Chép xong nút chính thành "Nhập lịch Claude gửi" (hiện trong chỗ giữ sẵn phía trên, bảng không
 * nhảy); đổi lý do hay lời ghi thì chép lại.
 * `onImport` thay cách mở trang Nhập lịch (Kế hoạch cần biết để về Hôm nay sau khi nhập).
 */
import { useMemo, useState } from 'react';
import { useUI } from '../../../app/ui';
import { formatDM } from '../../../domain/dates';
import { painAlertOf } from '../../../domain/health/engine';
import { injuryRequest, REVISE_REASONS, type ReviseReason, reviseRequest } from '../../../domain/health/texts';
import { Button, Chip, TextField } from '../../../ui/controls';
import { Sheet } from '../../../ui/Sheet';
import { openImport } from '../nav';
import { useHealth } from '../store';
import { useCopy } from './useCopy';

const TITLE = 'Nhờ Claude sửa lịch';

const LABEL: Record<ReviseReason, string> = { 'mục tiêu': 'Mục tiêu', 'chấn thương': 'Chấn thương', 'lịch bận': 'Lịch bận', khác: 'Khác' };

const HINT: Record<ReviseReason, string> = {
  'mục tiêu': 'Ví dụ: muốn tăng cơ tay',
  'chấn thương': 'Ví dụ: đau gối trái khi đạp đùi',
  'lịch bận': 'Ví dụ: chỉ rảnh 2 buổi, mỗi buổi 40 phút',
  khác: 'Điều bạn muốn Claude đổi',
};

export function ReviseSheet({ open, onClose, reason, onImport }: { open: boolean; onClose: () => void; reason?: ReviseReason; onImport?: () => void }) {
  if (!open) return null;
  return <ReviseBody initial={reason} onClose={onClose} onImport={onImport} />;
}

function ReviseBody({ initial, onClose, onImport }: { initial?: ReviseReason; onClose: () => void; onImport?: () => void }) {
  const ui = useUI();
  const { plan: stored, sessions, history, scope, setups } = useHealth();
  const { copy, sheet } = useCopy();
  const [reason, setReason] = useState<ReviseReason | null>(initial ?? null);
  const [note, setNote] = useState('');
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  const plan = stored?.plan ?? null;
  const alert = useMemo(() => painAlertOf(history, scope), [history, scope]);
  const injury = reason === 'chấn thương' && alert !== null;
  const text = useMemo(() => {
    if (!plan || !reason) return '';
    // `setups`: bài kho ngoài lịch giữ đơn vị đã chọn (kg hay nấc) trong lời nhờ sửa lịch.
    const ctx = { today: ui.today, setups };
    const said = note.trim() || undefined;
    return injury && alert ? injuryRequest(plan, sessions, alert, said, ctx) : reviseRequest(plan, sessions, reason, said, ctx);
  }, [plan, reason, note, injury, alert, sessions, ui.today, setups]);
  const copied = text !== '' && copiedText === text;

  const doCopy = () =>
    copy('revise', text, TITLE, () => {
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
        <p className="m-0 text-[15px] leading-5 text-chu-phu">Chưa có lịch tập để sửa.</p>
      </Sheet>
    );
  }

  return (
    <>
      <Sheet
        title={TITLE}
        onClose={onClose}
        footer={
          <div className="flex flex-col gap-2" data-testid="health-revise-footer">
            {/* Chỗ của "Nhập lịch Claude gửi" giữ sẵn từ lúc mở (cao bằng một nút): chép xong nút hiện ra trong khoảng trống
                trên dòng lời báo, bảng không cao thêm, nút vừa chạm không bị đẩy đi. */}
            <div className="h-12" data-testid="health-revise-import-slot">
              {sent && (
                <Button block variant={copied ? 'primary' : 'secondary'} onClick={goImport} data-testid="health-revise-import">
                  Nhập lịch Claude gửi
                </Button>
              )}
            </div>
            <p className="m-0 text-center text-[13px] leading-[18px] text-chu-phu">Nội dung này gửi cho Claude khi bạn dán.</p>
            <p className="sr-only" role="status">
              {copied ? 'Đã chép yêu cầu' : ''}
            </p>
            <Button block variant={copied ? 'secondary' : 'primary'} disabled={!reason} onClick={doCopy} data-testid="health-revise-copy">
              {copied ? 'Đã chép' : 'Chép yêu cầu'}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4" data-testid="health-revise-sheet">
          <div className="flex flex-col gap-2" role="group" aria-labelledby="health-revise-why">
            <span id="health-revise-why" className="text-[13px] leading-[18px] font-semibold">
              Vì sao cần sửa?
            </span>
            {/* Hai cột đều nhau: bốn lý do không vừa một hàng ở 375 px, để "Khác" lẻ một mình trông như lỗi. */}
            <div className="grid grid-cols-2 gap-2">
              {REVISE_REASONS.map((r) => (
                <Chip key={r} selected={reason === r} onClick={() => setReason(r)} className={`w-full ${reason === r ? '' : 'bg-giay!'}`} data-testid={`health-revise-reason-${r}`}>
                  {LABEL[r]}
                </Chip>
              ))}
            </div>
            {injury && alert && (
              <p className="m-0 text-[13px] leading-[18px] text-chu-phu" data-testid="health-revise-alert">
                Kèm: đau {alert.region} {alert.sessions} buổi liền ({alert.dates.map(formatDM).join(', ')})
              </p>
            )}
          </div>
          <TextField label="Ghi thêm" placeholder={HINT[reason ?? 'khác']} value={note} onChange={setNote} />
        </div>
      </Sheet>
      {sheet}
    </>
  );
}
