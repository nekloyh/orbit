/**
 * Mục "Sức khỏe" của trang Sao lưu. Từ v0.17.5 (M-32) dữ liệu Sức khỏe ở IndexedDB và nằm trong file sao lưu của app; mục này
 * nói rõ dữ liệu đã vào file sao lưu hay chưa, theo dấu chuyển dữ liệu (healthMeta 'migration'):
 * - có dấu (đã chép, không có gì để chép, hay bảng đã có dữ liệu): đã có trong file sao lưu ở trên;
 * - chưa có dấu (chép lỗi; dữ liệu còn nguyên ở localStorage, kho không đọc được nên không xuất riêng được): CHƯA có trong
 *   file sao lưu, nên nói thẳng, và trang Sao lưu đổi lời "đủ dữ liệu" (onOutside).
 * Xuất riêng file `orbit.health` (exportAll của kho) còn tới khi dấu là `done`, và chỉ khi kho đọc được và có dữ liệu
 * (canExportHealth). Nhập file `orbit.health` (v0.17.0 – v0.17.4
 * xuất ra) thì giữ mãi: đọc và kiểm cả file trước (importAll chặt, một mục hỏng là từ chối), hỏi lại kèm số lịch, buổi, cân
 * nặng, rồi mới thay; lỗi ở bước nào thì dữ liệu đang có giữ nguyên. Trang Sao lưu tải file này bằng React.lazy, nên kho Sức
 * khỏe không vào gói chính hay gói Sao lưu.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useHealthChosen } from '../../app/tracker';
import { clearTrackerStatuses } from '../../app/trackerStatus';
import { useUI } from '../../app/ui';
import type { HealthData } from '../../domain/health/storeCore';
import type { HealthMeta } from '../../domain/health/types';
import { db } from '../../db/schema';
import { Button } from '../../ui/controls';
import { Group } from '../../ui/Group';
import { Sheet } from '../../ui/Sheet';
import { HealthDataError, HealthWriteError, healthCounts, healthStore, readHealthExport, useHealthSnapshot } from './store';
import { canExportHealth, hasHealthData as hasData } from './storeApi';

export type SendFiles = (list: File[], title: string, done?: (result: 'shared' | 'downloaded') => Promise<void> | void) => Promise<void>;

/** Trần cỡ file nhập: lịch có hình SVG (≤ 8 kB mỗi hình, ≤ 60 bài) cộng nhật ký vài năm vẫn dưới mức này nhiều. */
const MAX_FILE_BYTES = 5_000_000;

function fileName(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `orbit-suc-khoe-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.json`;
}

function countsLine(d: HealthData): string {
  const c = healthCounts(d);
  return `${c.plans} lịch · ${c.sessions} buổi đã tập · ${c.metrics} lần cân${c.current ? ' · 1 buổi đang tập dở' : ''}`;
}

type Migration = Extract<HealthMeta, { key: 'migration' }>;

/** Dấu chuyển dữ liệu. undefined: đang đọc; null: chưa có dấu, hay không đọc được kho (coi như chưa vào file sao lưu). */
function useMigration(): Migration | null | undefined {
  return useLiveQuery(() =>
    db.healthMeta.get('migration').then(
      (m) => (m?.key === 'migration' ? m : null),
      () => null,
    ),
  );
}

/**
 * `onOutside(true)`: mục đang hiện mà dữ liệu Sức khỏe chưa vào file sao lưu của app (trang Sao lưu nói "chưa có Sức khỏe").
 * `onImported`: vừa nhập xong file Sức khỏe: trang Sao lưu dựng lại file sao lưu đã chuẩn bị sẵn (không thì "Sao lưu ngay"
 * gửi bản dựng trước lúc nhập, thiếu dữ liệu vừa nhập).
 */
export function HealthBackup({
  send,
  sending,
  onOutside,
  onImported,
}: {
  send: SendFiles;
  sending: boolean;
  onOutside: (outside: boolean) => void;
  onImported?: () => void;
}) {
  const { showToast } = useUI();
  const chosen = useHealthChosen();
  const snap = useHealthSnapshot();
  /** File đã đọc và kiểm xong: `text` để nhập (kiểm lại lần nữa trong kho), `data` để hiện số đếm. */
  const [pending, setPending] = useState<{ text: string; data: HealthData } | null>(null);
  const [reading, setReading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  const migration = useMigration();
  const shown = chosen || hasData(snap.data);
  const outside = shown && migration === null;
  // Kho không đọc được hay chưa có gì: không mời xuất (file sẽ rỗng mà trông như bản giữ được).
  const exportable = canExportHealth(snap);

  useEffect(() => onOutside(outside), [outside, onOutside]);

  // File dựng sẵn mỗi khi kho đổi: iOS chỉ mở bảng chia sẻ ngay trong cú chạm, không kịp dựng file sau khi chạm.
  const file = useMemo(() => {
    void snap;
    return new File([JSON.stringify(healthStore.exportAll())], fileName(new Date()), { type: 'application/json' });
  }, [snap]);

  if (!shown || migration === undefined) return null;

  const exportNow = () =>
    void send([file], 'Dữ liệu Sức khỏe Orbit', (result) => {
      showToast({ text: result === 'shared' ? 'Đã gửi file Sức khỏe' : 'Đã tải file Sức khỏe vào thư mục Tải xuống' });
    });

  const onPick = async (f: File | undefined) => {
    setError('');
    if (picker.current) picker.current.value = '';
    if (!f) return;
    if (f.size > MAX_FILE_BYTES) {
      setError('File quá lớn, không phải file dữ liệu Sức khỏe.');
      return;
    }
    setReading(true);
    try {
      const text = await f.text();
      setPending({ text, data: readHealthExport(text) });
    } catch (e) {
      if (e instanceof HealthDataError) setError(`Không nhập được: ${e.message.charAt(0).toLowerCase()}${e.message.slice(1)}. Dữ liệu trên máy giữ nguyên.`);
      else {
        console.error('Đọc file Sức khỏe lỗi', e);
        setError('Không đọc được file. Thử chọn lại.');
      }
    } finally {
      setReading(false);
    }
  };

  const confirmImport = async () => {
    if (!pending || importing) return;
    setImporting(true);
    try {
      await healthStore.importAll(pending.text);
      // Vòng nhỏ Sức khỏe ở hàng đầu (D-129): số cũ không còn đúng (đang ở tracker khác thì trống tới lần mở Sức khỏe sau).
      clearTrackerStatuses();
      setPending(null);
      showToast({ text: 'Đã nhập dữ liệu Sức khỏe' });
      onImported?.();
    } catch (e) {
      console.error('Nhập dữ liệu Sức khỏe lỗi', e);
      setPending(null);
      setError(
        e instanceof HealthWriteError ? 'Chưa nhập được: bộ nhớ của trình duyệt đầy hoặc bị chặn. Dữ liệu trên máy giữ nguyên.' : 'Chưa nhập được. Dữ liệu trên máy giữ nguyên.',
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <>
      <Group title="Sức khỏe" pad>
        <p className="m-0 text-[13px] leading-[18px] text-muted" data-testid="health-backup-note">
          {migration === null
            ? `Lịch tập, buổi tập và cân nặng chưa có trong file sao lưu ở trên: chưa chuyển được sang kho mới, app sẽ thử lại lần mở sau.${exportable ? ' Xuất file Sức khỏe riêng để giữ.' : ''}`
            : 'Lịch tập, buổi tập và cân nặng đã có trong file sao lưu ở trên.'}
        </p>
        <p className="m-0 mt-2 text-[15px] leading-5" data-testid="health-backup-counts">
          Trên máy: {countsLine(snap.data)}
        </p>
        {migration?.state !== 'done' && exportable && (
          <Button variant="secondary" block className="mt-3" disabled={sending} onClick={exportNow} data-testid="health-export">
            Xuất dữ liệu Sức khỏe
          </Button>
        )}
        <input
          ref={picker}
          type="file"
          accept=".json,application/json"
          className="hidden"
          data-testid="health-import-input"
          onChange={(e) => void onPick(e.target.files?.[0])}
        />
        <Button variant="ghost" className="mt-1 -ml-1 self-start" disabled={reading || importing} onClick={() => picker.current?.click()} data-testid="health-import-pick-file">
          {reading ? 'Đang đọc file…' : 'Nhập dữ liệu Sức khỏe'}
        </Button>
        {error && (
          <p className="m-0 mt-1 text-[15px] leading-5 text-bad" role="alert" data-testid="health-import-error">
            {error}
          </p>
        )}
      </Group>

      {pending && (
        <Sheet
          title="Nhập dữ liệu Sức khỏe?"
          onClose={() => !importing && setPending(null)}
          footer={
            <Button block variant="danger" disabled={importing} onClick={() => void confirmImport()} data-testid="health-import-confirm">
              {importing ? 'Đang nhập…' : 'Thay dữ liệu Sức khỏe hiện tại'}
            </Button>
          }
        >
          <div className="space-y-3" data-testid="health-import-summary">
            {/* D-133: hai bên để so nằm chung một thẻ trắng trên nền bảng. */}
            <div className="card flex flex-col gap-3 rounded-[20px] p-4">
              <div>
                <p className="m-0 text-[13px] leading-[18px] text-chu-phu">Trong file</p>
                <p className="m-0 mt-0.5 text-[15px] leading-5 font-semibold" data-testid="health-import-file-counts">
                  {countsLine(pending.data)}
                </p>
              </div>
              <div>
                <p className="m-0 text-[13px] leading-[18px] text-chu-phu">Đang có trên máy</p>
                <p className="m-0 mt-0.5 text-[15px] leading-5">{countsLine(snap.data)}</p>
              </div>
            </div>
            <p className="m-0 text-[13px] leading-[18px]">Toàn bộ dữ liệu Sức khỏe hiện tại sẽ được thay bằng dữ liệu trong file. Tài chính và Thói quen không đổi.</p>
          </div>
        </Sheet>
      )}
    </>
  );
}
