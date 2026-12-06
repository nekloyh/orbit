/** F-31 xuất JSON + CSV, N-04 sao lưu 1 chạm qua share sheet, F-32 khôi phục, F-33 trạng thái nhắc. */
import { useCallback, useEffect, useRef, useState } from 'react';
import { shareOrDownload } from '../../app/files';
import { useSettings } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { formatDMY, toISODate } from '../../domain/dates';
import { transactionsToCSV } from '../../domain/exportFormats';
import type { BackupFile } from '../../domain/types';
import { BackupError, backupFileName, backupStats, exportBackup, importBackup, parseBackupText } from '../../db/backup';
import { ensureSeed, updateSettings } from '../../db/repo';
import { isIOS } from '../../app/env';
import { Button, Card, SectionTitle } from '../../ui/controls';
import { Page } from '../../ui/Page';
import { Sheet } from '../../ui/Sheet';

interface Prepared {
  json: File;
  csv: File;
  count: number;
}

async function prepareFiles(): Promise<Prepared> {
  const now = new Date();
  const backup = await exportBackup(now.getTime());
  const d = backup.data;
  return {
    json: new File([JSON.stringify(backup)], backupFileName('json', now), { type: 'application/json' }),
    csv: new File([transactionsToCSV(d.transactions, d.categories, d.goals, d.debts)], backupFileName('csv', now), { type: 'text/csv' }),
    count: d.transactions.length,
  };
}

function ago(ms: number): string {
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  const when = `${formatDMY(toISODate(new Date(ms)))} ${new Date(ms).toTimeString().slice(0, 5)}`;
  return days <= 0 ? `hôm nay (${when})` : `${days} ngày trước (${when})`;
}

export function BackupPage({ onBack }: { onBack: () => void }) {
  const { showToast } = useUI();
  const settings = useSettings();
  const [files, setFiles] = useState<Prepared | null>(null);
  const [pending, setPending] = useState<BackupFile | null>(null);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => {
    void prepareFiles().then(setFiles);
  }, []);
  useEffect(refresh, [refresh]);

  const backupNow = async () => {
    if (!files) return;
    const result = await shareOrDownload([files.json, files.csv], 'Sao lưu Orbit');
    if (result === 'cancelled') return;
    await updateSettings({ lastBackupAt: Date.now() });
    showToast({ text: result === 'shared' ? 'Đã gửi file sao lưu' : 'Đã tải file sao lưu' });
  };

  const onPick = async (file: File | undefined) => {
    setError('');
    if (!file) return;
    try {
      setPending(parseBackupText(await file.text()));
    } catch (e) {
      setError(e instanceof BackupError ? e.message : 'Không đọc được file.');
    } finally {
      if (picker.current) picker.current.value = '';
    }
  };

  const restore = async () => {
    if (!pending) return;
    try {
      await importBackup(pending);
      await ensureSeed();
      setPending(null);
      showToast({ text: 'Đã khôi phục dữ liệu' });
      refresh();
    } catch (e) {
      setPending(null);
      setError(`Khôi phục lỗi, dữ liệu hiện tại giữ nguyên. (${e instanceof Error ? e.message : String(e)})`);
    }
  };

  const stats = pending ? backupStats(pending) : null;

  return (
    <Page title="Sao lưu" onBack={onBack}>
      <div className="space-y-3">
        <Card>
          <SectionTitle>Sao lưu</SectionTitle>
          <p className="text-[15px]">
            Lần gần nhất: <b>{settings?.lastBackupAt ? ago(settings.lastBackupAt) : 'chưa sao lưu lần nào'}</b>
          </p>
          <Button block className="mt-3" disabled={!files} onClick={backupNow} data-testid="backup-now">
            Sao lưu ngay ({files?.count ?? '…'} giao dịch)
          </Button>
          {/* U-02: lời chỉ chỗ lưu theo máy; iPhone giữ câu cũ. */}
          <p className="mt-2 text-[13px] text-muted" data-testid="backup-where">
            {isIOS()
              ? 'Chọn "Lưu vào Tệp" → iCloud Drive để file nằm ngoài iPhone. Gồm file JSON (đủ mọi dữ liệu, dùng để khôi phục) và file CSV giao dịch (mở bằng Numbers/Excel).'
              : 'Chọn Drive trong bảng chia sẻ để file nằm ngoài điện thoại (trên máy tính, file vào thư mục Tải xuống). Gồm file JSON (đủ mọi dữ liệu, dùng để khôi phục) và file CSV giao dịch (mở bằng Google Trang tính/Excel).'}
          </p>
          <Button variant="ghost" className="mt-1 px-0" disabled={!files} onClick={() => files && void shareOrDownload([files.csv], 'Giao dịch Orbit')}>
            Chỉ xuất CSV giao dịch
          </Button>
        </Card>

        <Card>
          <SectionTitle>Khôi phục</SectionTitle>
          <p className="text-[13px] text-muted">Chọn file .json đã sao lưu. Toàn bộ dữ liệu hiện tại sẽ được thay bằng dữ liệu trong file.</p>
          <input
            ref={picker}
            type="file"
            accept=".json,application/json"
            className="hidden"
            data-testid="restore-input"
            onChange={(e) => void onPick(e.target.files?.[0])}
          />
          <Button variant="secondary" block className="mt-3" onClick={() => picker.current?.click()}>
            Chọn file sao lưu
          </Button>
          {error && <p className="mt-2 text-[15px] text-bad">{error}</p>}
        </Card>
      </div>

      {pending && stats && (
        <Sheet
          title="Khôi phục từ file?"
          onClose={() => setPending(null)}
          footer={
            <Button block variant="danger" onClick={restore} data-testid="restore-confirm">
              Thay toàn bộ dữ liệu hiện tại
            </Button>
          }
        >
          <ul className="space-y-1 text-[15px]">
            <li>
              <b>{stats.transactions}</b> giao dịch{stats.from && stats.to ? ` (${formatDMY(stats.from)} – ${formatDMY(stats.to)})` : ''}
            </li>
            <li>
              {pending.data.monthPlans.length} kế hoạch tháng · {pending.data.goals.length} quỹ · {pending.data.debts.length} khoản vay
            </li>
            <li className="text-muted">Xuất lúc {ago(pending.exportedAt)}</li>
          </ul>
        </Sheet>
      )}
    </Page>
  );
}
