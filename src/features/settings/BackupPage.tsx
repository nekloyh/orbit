/**
 * F-31 xuất JSON + CSV, N-04 sao lưu 1 chạm qua share sheet, F-32 khôi phục, F-33 trạng thái nhắc.
 * v0.16.3: bảng xác nhận so file với dữ liệu trên máy; khôi phục giữ bản chụp dữ liệu cũ trong bộ nhớ để Hoàn tác hoặc tải
 * về; lời hướng dẫn theo đường gửi file thật (chia sẻ hay tải về). Màn chào mở đúng trang này để khôi phục (D-68).
 * v0.17.1: mục Sức khỏe (xuất / nhập file riêng), tải sau bằng React.lazy để kho Sức khỏe không vào gói này.
 * v0.17.5 (M-32): file sao lưu có Sức khỏe. Lời "đủ dữ liệu" chỉ nói chưa có Sức khỏe khi dữ liệu Sức khỏe chưa chuyển được
 * sang IndexedDB (còn ở localStorage, nên chưa vào file). Bảng xác nhận nói rõ Sức khỏe bị thay hay giữ nguyên: file của bản
 * cũ (version 1–3) chưa có Sức khỏe nên khôi phục và Hoàn tác không đụng tới Sức khỏe.
 */
import { Component, type ReactNode, Suspense, lazy, useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { type ShareRoute, shareOrDownload, shareRoute } from '../../app/files';
import { useSettings } from '../../app/hooks';
import { clearTrackerStatuses } from '../../app/trackerStatus';
import { useUI } from '../../app/ui';
import { formatDMY, toISODate } from '../../domain/dates';
import { transactionsToCSV } from '../../domain/exportFormats';
import type { BackupData, BackupFile } from '../../domain/types';
import {
  BackupError,
  HEALTH_NOT_MOVED,
  type CheckedBackup,
  type HealthStats,
  type RestorePreview,
  backupFileName,
  backupProblem,
  exportBackup,
  hasOwnData,
  healthChangedSince,
  healthCountText,
  healthLostText,
  healthMoved,
  importBackup,
  previewRestore,
  readBackupFile,
  restoreErrorText,
  undoImport,
} from '../../db/backup';
import { ensureSeed, updateSettings } from '../../db/repo';
import { isIOS } from '../../app/env';
import { Button } from '../../ui/controls';
import { Group } from '../../ui/Group';
import { Page } from '../../ui/Page';
import { Sheet } from '../../ui/Sheet';

const HealthBackup = lazy(() => import('../health/HealthBackup').then((m) => ({ default: m.HealthBackup })));

/** Phần Sức khỏe không tải được (ngoại tuyến lần đầu) thì chỉ ẩn phần đó: trang sao lưu và khôi phục vẫn dùng được (D-68). */
class QuietBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

interface Prepared {
  json: File;
  csv: File;
  count: number;
  route: ShareRoute;
  /** Dòng lỗi trong file vừa xuất (chạy đúng phần kiểm của khôi phục), null là khôi phục được. */
  problem: string | null;
  /** Giờ của bản chụp trong file (`exportedAt`): để ghi nhận Sức khỏe đã vào một file sao lưu (D-134). */
  exportedAt: number;
}

async function prepareFiles(): Promise<Prepared> {
  const now = new Date();
  const backup = await exportBackup(now.getTime());
  const d = backup.data;
  const text = JSON.stringify(backup);
  const json = new File([text], backupFileName('json', now), { type: 'application/json' });
  const csv = new File([transactionsToCSV(d.transactions, d.categories, d.goals, d.debts)], backupFileName('csv', now), { type: 'text/csv' });
  return { json, csv, count: d.transactions.length, route: shareRoute([json, csv]), problem: backupProblem(text), exportedAt: backup.exportedAt };
}

// ---------- Bản chụp trước lần khôi phục gần nhất ----------

/**
 * Giữ trong bộ nhớ của phiên (không ghi vào kho, không đổi lược đồ) tới khi đóng app. Nằm ngoài component vì khôi phục
 * có thể đổi cả cây giao diện (file của màn chào làm app quay lại màn chào) và trang Sao lưu được dựng lại.
 */
interface LastRestore {
  before: BackupFile;
  at: number;
  /** File đã khôi phục không có Sức khỏe: Hoàn tác (và làm lại) không đụng tới Sức khỏe. */
  keepHealth: boolean;
  /** Dữ liệu vừa khôi phục: để biết buổi tập nào lưu hay đổi sau đó, Hoàn tác sẽ bỏ (hỏi lại trước). */
  restored: BackupData;
}
let lastRestore: LastRestore | null = null;
const restoreListeners = new Set<() => void>();
function setLastRestore(value: LastRestore | null): void {
  lastRestore = value;
  for (const listener of restoreListeners) listener();
}
function subscribeRestore(listener: () => void): () => void {
  restoreListeners.add(listener);
  return () => restoreListeners.delete(listener);
}
function useLastRestore(): LastRestore | null {
  return useSyncExternalStore(subscribeRestore, () => lastRestore);
}

function ago(ms: number): string {
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  const when = `${formatDMY(toISODate(new Date(ms)))} ${clock(ms)}`;
  return days <= 0 ? `hôm nay (${when})` : `${days} ngày trước (${when})`;
}

function clock(ms: number): string {
  return new Date(ms).toTimeString().slice(0, 5);
}

/**
 * Lời chỉ chỗ lưu theo máy (U-02, D-108) và theo đường gửi file thật (v0.16.3): Chrome Android không chia sẻ được .json nên
 * tải file về. iPhone (iOS 15 trở lên) luôn chia sẻ được file nên giữ câu cũ.
 */
function whereText(route: ShareRoute, healthOutside = false): string {
  // Chỉ khi dữ liệu Sức khỏe chưa chuyển được sang IndexedDB (còn ở localStorage): file sao lưu khi đó chưa có Sức khỏe.
  const parts = healthOutside
    ? 'Gồm file JSON (đủ dữ liệu Tài chính và Thói quen, chưa có Sức khỏe; dùng để khôi phục) và file CSV giao dịch'
    : 'Gồm file JSON (đủ mọi dữ liệu, dùng để khôi phục) và file CSV giao dịch';
  if (isIOS()) return `Chọn "Lưu vào Tệp" → iCloud Drive để file nằm ngoài iPhone. ${parts} (mở bằng Numbers/Excel).`;
  return route === 'download'
    ? `Hai file tải về thư mục Tải xuống của máy. Muốn giữ ở nơi khác thì tải lên Drive. ${parts} (mở bằng Google Trang tính/Excel).`
    : `Chọn Drive trong bảng chia sẻ để file nằm ngoài máy này. ${parts} (mở bằng Google Trang tính/Excel).`;
}

interface Pending {
  checked: CheckedBackup;
  preview: RestorePreview;
  /** Trên máy đã có dữ liệu: sau khi khôi phục giữ bản chụp để Hoàn tác (màn chào thì không cần). */
  undoable: boolean;
}

export function BackupPage({ onBack }: { onBack: () => void }) {
  const { showToast } = useUI();
  const settings = useSettings();
  const last = useLastRestore();
  const [files, setFiles] = useState<Prepared | null>(null);
  const [prepError, setPrepError] = useState(false);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [reading, setReading] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [undoing, setUndoing] = useState(false);
  /** Phần Sức khỏe lưu sau lúc khôi phục mà Hoàn tác sẽ bỏ ("2 buổi tập, 1 lần cân"): đang hỏi lại. */
  const [undoAsk, setUndoAsk] = useState<string | null>(null);
  const [error, setError] = useState('');
  const picker = useRef<HTMLInputElement>(null);
  /** Mục Sức khỏe đang hiện và dữ liệu Sức khỏe chưa vào file sao lưu (chưa chuyển được sang IndexedDB). */
  const [healthOutside, setHealthOutside] = useState(false);

  const refresh = useCallback(() => {
    setPrepError(false);
    // Bỏ bản đã dựng trước (dữ liệu vừa đổi): nút Sao lưu chờ bản mới, không gửi bản cũ.
    setFiles(null);
    prepareFiles().then(setFiles, (e: unknown) => {
      console.error('Không chuẩn bị được file sao lưu', e);
      setFiles(null);
      setPrepError(true);
    });
  }, []);
  useEffect(refresh, [refresh]);

  /** Gửi hoặc tải file; khóa nút trong lúc bảng chia sẻ đang mở (bấm hai lần thì lần sau lỗi và app tải file thay). */
  const send = async (list: File[], title: string, done?: (result: 'shared' | 'downloaded') => Promise<void> | void) => {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    try {
      const result = await shareOrDownload(list, title);
      if (result !== 'cancelled') await done?.(result);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const backupNow = () => {
    if (!files) return;
    void send([files.json, files.csv], 'Sao lưu Orbit', async (result) => {
      await updateSettings({ lastBackupAt: Date.now() });
      showToast({ text: result === 'shared' ? 'Đã gửi file sao lưu' : 'Đã tải file sao lưu vào thư mục Tải xuống' });
      // D-134: file này mang dữ liệu Sức khỏe đã chép, nên các khóa localStorage cũ (v0.17.0 – v0.17.4) xóa được. Lỗi thì thôi.
      void import('../../db/healthLegacy')
        .then((m) => m.afterBackupExported(files.exportedAt))
        .catch((e: unknown) => console.warn('Orbit: chưa dọn được dữ liệu Sức khỏe cũ', e));
    });
  };

  const onPick = async (file: File | undefined) => {
    setError('');
    if (!file) return;
    setReading(true);
    try {
      const checked = await readBackupFile(file);
      const current = await exportBackup();
      const moved = await healthMoved();
      // Dữ liệu Sức khỏe còn ở localStorage: file version 4 sẽ đè bảng Sức khỏe, nên từ chối ngay, không hỏi lại (importBackup
      // cũng kiểm lần nữa trước khi ghi).
      if (!checked.noHealth && !moved) throw new BackupError(HEALTH_NOT_MOVED);
      setPending({ checked, preview: previewRestore(checked.file, current, checked.noHealth, moved), undoable: hasOwnData(current.data) });
    } catch (e) {
      if (e instanceof BackupError) {
        if (e.detail) console.warn('File sao lưu bị từ chối', e.detail);
        setError(e.message);
      } else {
        console.error('Đọc file sao lưu lỗi', e);
        setError('Không đọc được file. Thử chọn lại.');
      }
    } finally {
      setReading(false);
      if (picker.current) picker.current.value = '';
    }
  };

  const restore = async () => {
    if (!pending || restoring) return;
    setRestoring(true);
    try {
      const before = await importBackup(pending.checked);
      await ensureSeed();
      // Vòng nhỏ ở hàng đầu (D-129): số cũ không còn đúng; tracker đang mở ghi lại ngay, hai tracker kia trống tới lần mở sau.
      clearTrackerStatuses();
      // Màn chào (chưa có dữ liệu) không cần Hoàn tác; bản chụp của lần khôi phục trước đó (nếu có) vẫn giữ.
      if (pending.undoable) setLastRestore({ before, at: Date.now(), keepHealth: pending.checked.noHealth, restored: pending.checked.file.data });
      setPending(null);
      showToast({ text: 'Đã khôi phục dữ liệu' });
      refresh();
    } catch (e) {
      console.error('Khôi phục lỗi', e);
      setPending(null);
      setError(restoreErrorText(e));
    } finally {
      setRestoring(false);
    }
  };

  /**
   * Chạm Hoàn tác: có buổi tập, lần cân, lịch hay số chỉnh máy lưu sau lúc khôi phục (Hoàn tác đặt lại Sức khỏe nên sẽ bỏ
   * chúng) thì hỏi lại kèm số; không có thì hoàn tác luôn như trước.
   */
  const askUndo = async () => {
    if (!last || undoing) return;
    setError('');
    if (!last.keepHealth) {
      try {
        const text = healthCountText(healthChangedSince(last.restored, (await exportBackup()).data));
        if (text) {
          setUndoAsk(text);
          return;
        }
      } catch (e) {
        console.error('Đọc dữ liệu trước khi hoàn tác lỗi', e);
        setError(restoreErrorText(e));
        return;
      }
    }
    await undoRestore();
  };

  /** Hoàn tác khôi phục: nhập lại bản chụp, nguyên tử như khôi phục; thông báo có Hoàn tác để về lại dữ liệu của file. */
  const undoRestore = async () => {
    if (!last || undoing) return;
    setUndoing(true);
    setError('');
    try {
      const { keepHealth } = last;
      const replaced = await undoImport(last.before, { keepHealth });
      await ensureSeed();
      clearTrackerStatuses();
      setLastRestore(null);
      showToast({
        text: 'Đã trở lại dữ liệu trước khi khôi phục',
        undo: async () => {
          const before = await undoImport(replaced, { keepHealth });
          await ensureSeed();
          clearTrackerStatuses();
          setLastRestore({ before, at: last.at, keepHealth, restored: replaced.data });
          refresh();
        },
      });
      refresh();
    } catch (e) {
      console.error('Hoàn tác khôi phục lỗi', e);
      setError(restoreErrorText(e));
    } finally {
      setUndoing(false);
      setUndoAsk(null);
    }
  };

  const saveBefore = () => {
    if (!last) return;
    const name = backupFileName('json', new Date(last.before.exportedAt), 'truoc-khoi-phuc');
    void send([new File([JSON.stringify(last.before)], name, { type: 'application/json' })], 'Dữ liệu trước khi khôi phục');
  };

  const closeSheet = () => {
    if (!restoring) setPending(null);
  };

  return (
    <Page title="Sao lưu" onBack={onBack}>
      {/* D-133: mỗi phần một thẻ trắng bo 20 trên Nền đất, tên phần đứng trên thẻ; nút Đêm duy nhất là "Sao lưu ngay". */}
      <div className="flex flex-col gap-2">
        {last && (
          <div role="status" className="card rounded-[20px] p-4" data-testid="restore-undo-card">
            <p className="m-0 text-[15px] leading-5 font-semibold">Đã khôi phục lúc {clock(last.at)}</p>
            <p className="m-0 mt-1 text-[13px] leading-[18px] text-chu-phu">Dữ liệu trước đó còn giữ tới khi đóng app.</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4">
              <Button variant="secondary" size="md" disabled={undoing} onClick={() => void askUndo()} data-testid="restore-undo">
                {undoing ? 'Đang hoàn tác…' : 'Hoàn tác'}
              </Button>
              <Button variant="ghost" disabled={sending} onClick={saveBefore} data-testid="restore-save-before">
                Tải bản trước khi khôi phục
              </Button>
            </div>
          </div>
        )}

        <Group title="Sao lưu" pad>
          <p className="text-[15px]">
            Lần gần nhất: <b>{settings?.lastBackupAt ? ago(settings.lastBackupAt) : 'chưa sao lưu lần nào'}</b>
          </p>
          <Button block className="mt-3" disabled={!files || sending} onClick={backupNow} data-testid="backup-now">
            Sao lưu ngay{files ? ` (${files.count} giao dịch)` : prepError ? '' : ' (… giao dịch)'}
          </Button>
          {prepError && (
            <p className="mt-2 text-[13px] text-bad" role="alert" data-testid="backup-prep-error">
              Chưa đọc được dữ liệu để sao lưu.{' '}
              <button type="button" className="hit font-semibold text-muc" onClick={refresh}>
                Thử lại
              </button>
            </p>
          )}
          {files?.problem && (
            <p className="mt-2 text-[13px] text-bad" role="alert" data-testid="backup-problem">
              {files.problem} File vẫn lưu được nhưng chưa khôi phục được: sửa hoặc xóa khoản đó rồi sao lưu lại.
            </p>
          )}
          <p className="mt-2 text-[13px] text-muted" data-testid="backup-where">
            {whereText(files?.route ?? 'download', healthOutside)}
          </p>
          <Button
            variant="ghost"
            className="-ml-1 self-start"
            disabled={!files || sending}
            onClick={() => files && void send([files.csv], 'Giao dịch Orbit')}
          >
            Chỉ xuất CSV giao dịch
          </Button>
        </Group>

        <QuietBoundary>
          <Suspense fallback={null}>
            <HealthBackup send={send} sending={sending} onOutside={setHealthOutside} onImported={refresh} />
          </Suspense>
        </QuietBoundary>

        <Group title="Khôi phục" pad>
          <p className="text-[13px] text-muted">Chọn file .json đã sao lưu. Toàn bộ dữ liệu hiện tại sẽ được thay bằng dữ liệu trong file.</p>
          <input
            ref={picker}
            type="file"
            accept=".json,application/json"
            className="hidden"
            data-testid="restore-input"
            onChange={(e) => void onPick(e.target.files?.[0])}
          />
          <Button variant="secondary" block className="mt-3" disabled={reading || restoring} onClick={() => picker.current?.click()}>
            {reading ? 'Đang đọc file…' : 'Chọn file sao lưu'}
          </Button>
          {error && (
            <p className="mt-2 text-[15px] text-bad" role="alert" data-testid="restore-error">
              {error}
            </p>
          )}
        </Group>
      </div>

      {pending && (
        <Sheet
          title="Khôi phục từ file?"
          onClose={closeSheet}
          footer={
            <Button block variant="danger" disabled={restoring} onClick={() => void restore()} data-testid="restore-confirm">
              {restoring ? 'Đang khôi phục…' : healthKept(pending) ? 'Thay dữ liệu Tài chính và Thói quen' : 'Thay toàn bộ dữ liệu hiện tại'}
            </Button>
          }
        >
          <RestoreSummary pending={pending} />
        </Sheet>
      )}

      {undoAsk !== null && (
        <Sheet
          title="Hoàn tác khôi phục?"
          onClose={() => {
            if (!undoing) setUndoAsk(null);
          }}
          footer={
            <Button block variant="danger" disabled={undoing} onClick={() => void undoRestore()} data-testid="restore-undo-confirm">
              {undoing ? 'Đang hoàn tác…' : 'Hoàn tác'}
            </Button>
          }
        >
          <p className="m-0 text-[15px] leading-5 font-semibold text-bad" data-testid="restore-undo-loss">
            Hoàn tác sẽ bỏ {undoAsk} đã lưu sau lúc khôi phục.
          </p>
          <p className="m-0 mt-2 text-[13px] leading-[18px] text-chu-phu">Dữ liệu về lại như trước lúc khôi phục.</p>
        </Sheet>
      )}
    </Page>
  );
}

/**
 * File không có Sức khỏe mà trên máy có (hay có thể có: dữ liệu còn ở localStorage, chưa đếm được): khôi phục chỉ thay Tài
 * chính và Thói quen.
 */
const healthKept = (p: Pending) => p.preview.health.file === null && (p.preview.health.currentHas || !p.preview.health.moved);

/** Cùng cách viết với mục Sức khỏe của trang Sao lưu (HealthBackup). */
function healthLine(s: HealthStats): string {
  return `${s.plans} lịch · ${s.workouts} buổi đã tập · ${s.metrics} lần cân${s.current ? ' · 1 buổi đang tập dở' : ''}`;
}

function Side({ title, stats, health, children }: { title: string; stats: RestorePreview['file']; health?: { text: string; testId: string }; children?: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="m-0 text-[13px] leading-[18px] text-chu-phu">{title}</p>
      <p className="m-0 mt-0.5 text-[15px] leading-5">
        <b>{stats.transactions}</b> giao dịch
      </p>
      <p className="m-0 text-[13px] leading-[18px]">{stats.to ? `mới nhất ${formatDMY(stats.to)}` : 'chưa có giao dịch'}</p>
      {children}
      {health && (
        <p className="m-0 mt-1 text-[13px] leading-[18px]" data-testid={health.testId}>
          Sức khỏe: {health.text}
        </p>
      )}
    </div>
  );
}

function RestoreSummary({ pending }: { pending: Pending }) {
  const { checked, preview, undoable } = pending;
  const d = checked.file.data;
  const h = preview.health;
  // Phần Sức khỏe chỉ hiện khi một trong hai bên có dữ liệu Sức khỏe: người không dùng Sức khỏe không phải đọc thêm. Dữ
  // liệu Sức khỏe chưa ở IndexedDB (h.current null) thì không so: số trên máy không đếm được, không hiện số 0.
  const fileHas = h.file !== null && (h.file.plans + h.file.workouts + h.file.metrics > 0 || h.file.current);
  const showHealth = h.current !== null && (h.currentHas || fileHas);
  const lostText = healthLostText(h.lost);
  return (
    <div className="space-y-3" data-testid="restore-summary">
      {/* D-133: hai bên để so nằm chung một thẻ trắng trên nền bảng. */}
      <div className="card grid grid-cols-2 gap-3 rounded-[20px] p-4">
        <Side
          title="Trong file"
          stats={preview.file}
          health={showHealth ? { text: h.file ? healthLine(h.file) : 'chưa có', testId: 'restore-health-file' } : undefined}
        >
          <p className="m-0 text-[13px] leading-[18px] text-chu-phu">Xuất {ago(checked.file.exportedAt)}</p>
        </Side>
        <Side
          title="Đang có trên máy"
          stats={preview.current}
          health={showHealth && h.current ? { text: healthLine(h.current), testId: 'restore-health-current' } : undefined}
        />
      </div>
      {preview.older && (
        <p className="m-0 text-[15px] leading-5 font-semibold text-bad" data-testid="restore-older">
          File cũ hơn dữ liệu trên máy
          {preview.newer > 0 ? `: ${preview.newer} khoản ghi hoặc sửa sau lúc xuất file sẽ mất.` : '. Khoản ghi sau lúc xuất file sẽ mất.'}
        </p>
      )}
      {lostText && (
        <p className="m-0 text-[15px] leading-5 font-semibold text-bad" data-testid="restore-health-lost">
          {lostText}
        </p>
      )}
      {healthKept(pending) && (
        <p className="m-0 text-[15px] leading-5 font-semibold" data-testid="restore-health-kept">
          File chưa có Sức khỏe; dữ liệu Sức khỏe giữ nguyên.
        </p>
      )}
      <p className="m-0 text-[13px] leading-[18px]">
        Trong file: {d.monthPlans.length} kế hoạch tháng · {d.goals.length} quỹ · {d.debts.length} khoản vay
      </p>
      {checked.rounded > 0 && (
        <p className="m-0 text-[13px] leading-[18px]" data-testid="restore-rounded">
          Có {checked.rounded} số tiền lẻ, đã làm tròn về đồng.
        </p>
      )}
      {checked.unknown.length > 0 && (
        <p className="m-0 text-[13px] leading-[18px] text-bad" data-testid="restore-unknown">
          File có dữ liệu bản này chưa biết ({checked.unknown.slice(0, 3).join(', ')}
          {checked.unknown.length > 3 ? '…' : ''}), sẽ bị bỏ. Cập nhật Orbit rồi khôi phục để giữ đủ.
        </p>
      )}
      {checked.invalid.length > 0 && (
        <p className="m-0 text-[13px] leading-[18px] text-bad" data-testid="restore-invalid">
          File có giá trị không hợp lệ ({checked.invalid.slice(0, 3).join(', ')}
          {checked.invalid.length > 3 ? '…' : ''}), sẽ bị bỏ hoặc cắt bớt khi khôi phục.
        </p>
      )}
      {undoable && <p className="m-0 text-[13px] leading-[18px] text-chu-phu">Khôi phục xong vẫn hoàn tác được cho tới khi đóng app.</p>}
    </div>
  );
}
