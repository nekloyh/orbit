/**
 * Nút "Sao lưu dữ liệu" của màn "Orbit gặp lỗi" (src/ui/ErrorBoundary.tsx), dùng đường sao lưu sẵn có: exportBackup rồi
 * shareOrDownload. File chuẩn bị sẵn khi màn hiện, vì iOS chỉ mở bảng chia sẻ ngay trong lần chạm.
 */
import { useEffect, useState } from 'react';
import { shareOrDownload } from '../app/files';
import { backupFileName, exportBackup } from '../db/backup';
import { Button } from './controls';

export function CrashBackup() {
  const [file, setFile] = useState<File | { error: string } | null>(null);
  const [status, setStatus] = useState('');
  useEffect(() => {
    let live = true;
    const now = new Date();
    exportBackup(now.getTime()).then(
      (data) => live && setFile(new File([JSON.stringify(data)], backupFileName('json', now), { type: 'application/json' })),
      (e: unknown) => {
        console.error('Orbit: chưa tạo được file sao lưu', e);
        if (live) setFile({ error: e instanceof Error ? e.message : String(e) });
      },
    );
    return () => {
      live = false;
    };
  }, []);

  const save = async () => {
    if (!(file instanceof File)) return;
    const result = await shareOrDownload([file], 'Sao lưu Orbit');
    if (result !== 'cancelled') setStatus(result === 'shared' ? 'Đã gửi file sao lưu.' : 'Đã tải file sao lưu.');
  };

  return (
    <>
      <Button block variant="secondary" disabled={!(file instanceof File)} onClick={() => void save()} data-testid="crash-backup">
        Sao lưu dữ liệu
      </Button>
      <p className="m-0 min-h-5 text-[13px] leading-5 text-chu-phu" role="status">
        {file === null ? 'Đang chuẩn bị file sao lưu…' : file instanceof File ? status : `Chưa tạo được file sao lưu (${file.error}).`}
      </p>
    </>
  );
}
