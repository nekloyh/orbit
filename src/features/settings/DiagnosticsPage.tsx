/** Gói 0 (PLAN §7): 7 điểm phải thử trên iPhone thật, chạy ngay trong app. v0.17.5: một dòng về lần chuyển dữ liệu Sức khỏe (M-32). */
import { useLiveQuery } from 'dexie-react-hooks';
import { type ReactNode, useEffect, useState } from 'react';
import { APP_VERSION, isIOS, isStandalone } from '../../app/env';
import { canShareFiles, shareOrDownload } from '../../app/files';
import { useSettings } from '../../app/hooks';
import { useUI } from '../../app/ui';
import { dailyReminderICS } from '../../domain/exportFormats';
import type { HealthMeta } from '../../domain/health/types';
import { formatNumber } from '../../domain/money';
import { updateSettings } from '../../db/repo';
import { db } from '../../db/schema';
import { Button, Card } from '../../ui/controls';
import { Page } from '../../ui/Page';

function Check({ n, title, ok, children }: { n: number; title: string; ok: boolean | null; children: ReactNode }) {
  return (
    <Card>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[15px] font-semibold">
          {n}. {title}
        </h3>
        <span className={`shrink-0 text-[13px] font-semibold ${ok === null ? 'text-muted' : ok ? 'text-good' : 'text-bad'}`}>
          {ok === null ? 'Cần thử' : ok ? 'Đạt' : 'Chưa đạt'}
        </span>
      </div>
      <div className="mt-1.5 space-y-2 text-[13px] text-muted">{children}</div>
    </Card>
  );
}

type Migration = Extract<HealthMeta, { key: 'migration' }>;

/** Dòng về lần chuyển dữ liệu Sức khỏe từ localStorage sang IndexedDB (dấu `migration` của healthMeta). */
function migrationText(m: Migration | null | undefined): string {
  if (m === undefined) return 'Dữ liệu Sức khỏe: đang đọc…';
  if (m === null) return 'Dữ liệu Sức khỏe: chưa chuyển sang IndexedDB, còn ở localStorage (chưa có trong file sao lưu).';
  const when = new Date(m.at).toLocaleString('vi-VN');
  if (m.state === 'none') return `Dữ liệu Sức khỏe: ở IndexedDB; không có dữ liệu cũ cần chuyển (${when}).`;
  if (m.state === 'skipped') return `Dữ liệu Sức khỏe: ở IndexedDB; không chép dữ liệu cũ vì kho mới đã có dữ liệu (${when}), dữ liệu cũ vẫn còn ở localStorage.`;
  const counts = Object.entries(m.counts ?? {})
    .map(([k, v]) => `${k} ${v}`)
    .join(', ');
  // D-134: khóa cũ chỉ bị xóa sau một lần sao lưu từ máy này sau lúc chép.
  const old = m.cleanedAt
    ? ` · đã xóa dữ liệu cũ ở localStorage lúc ${new Date(m.cleanedAt).toLocaleString('vi-VN')}`
    : m.backedUpAt
      ? ' · đã sao lưu, dữ liệu cũ ở localStorage sẽ được xóa'
      : ' · dữ liệu cũ còn ở localStorage tới lần sao lưu sau';
  return `Dữ liệu Sức khỏe: đã chuyển từ localStorage sang IndexedDB lúc ${when}${m.appVersion ? ` (bản ${m.appVersion})` : ''}${counts ? ` · ${counts}` : ''}${m.broken ? ` · giữ ${m.broken} phần hỏng` : ''}${old}.`;
}

function readInsets() {
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;top:0;left:0;visibility:hidden;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const v = { top: cs.paddingTop, right: cs.paddingRight, bottom: cs.paddingBottom, left: cs.paddingLeft };
  probe.remove();
  return v;
}

export function DiagnosticsPage({ onBack }: { onBack: () => void }) {
  const { today } = useUI();
  const settings = useSettings();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [estimate, setEstimate] = useState<{ usage: number; quota: number } | null>(null);
  const [shareResult, setShareResult] = useState<string>('');
  const [picked, setPicked] = useState<string>('');
  const [icsResult, setIcsResult] = useState<string>('');
  const [insets] = useState(readInsets);
  const testFile = new File([JSON.stringify({ app: 'orbit', test: true, at: new Date().toISOString() })], 'orbit-thu-chia-se.json', {
    type: 'application/json',
  });

  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted);
    void navigator.storage?.estimate?.().then((e) => setEstimate({ usage: e.usage ?? 0, quota: e.quota ?? 0 }));
  }, []);

  const marker = settings?.diagMarker;
  const migration = useLiveQuery(() =>
    db.healthMeta.get('migration').then(
      (m) => (m?.key === 'migration' ? m : null),
      () => null,
    ),
  );
  return (
    <Page title="Kiểm tra thiết bị" onBack={onBack}>
      <div className="space-y-3">
        <p className="px-4 text-[13px] text-muted">
          Orbit {APP_VERSION} · {isIOS() ? 'iOS' : 'không phải iOS'} · {navigator.userAgent}
        </p>
        <p className="px-4 text-[13px] text-muted" data-testid="diag-viewport">
          Khổ màn {window.innerWidth} × {window.innerHeight} điểm · tỷ lệ điểm ảnh {window.devicePixelRatio}
        </p>
        <p className="px-4 text-[13px] text-muted" data-testid="diag-health-migration">
          {migrationText(migration)}
        </p>

        <Check n={1} title="Chạy dạng app đã cài" ok={isStandalone()}>
          <p>display-mode standalone: {String(matchMedia('(display-mode: standalone)').matches)} · navigator.standalone: {String((navigator as { standalone?: boolean }).standalone)}</p>
        </Check>

        <Check n={2} title="Lưu trữ bền (persist)" ok={persisted}>
          <p>
            persisted(): {String(persisted)} · lần xin gần nhất: {String(settings?.persisted)}
            {estimate && ` · đang dùng ${formatNumber(estimate.usage / 1024)} KB / ${formatNumber(estimate.quota / 1024 / 1024)} MB`}
          </p>
          <Button
            variant="secondary"
            onClick={async () => {
              const ok = (await navigator.storage?.persist?.()) ?? false;
              setPersisted(ok);
              await updateSettings({ persisted: ok });
            }}
          >
            Xin lại quyền lưu bền
          </Button>
        </Check>

        <Check n={3} title="Dữ liệu còn sau khi tắt app và khởi động lại máy" ok={marker ? true : null}>
          <p>
            Dấu ghi thử: <b className="text-ink">{marker ? new Date(marker).toLocaleString('vi-VN') : 'chưa có'}</b>
          </p>
          <p>Cách thử: bấm "Ghi dấu", vuốt tắt hẳn app, khởi động lại {isIOS() ? 'iPhone' : 'máy'}, mở lại app — dấu phải còn đúng giờ cũ.</p>
          <Button variant="secondary" onClick={() => void updateSettings({ diagMarker: Date.now() })}>
            Ghi dấu
          </Button>
        </Check>

        <Check n={4} title={isIOS() ? 'Chia sẻ file vào Tệp/iCloud Drive' : 'Chia sẻ file vào Drive/Tệp'} ok={shareResult ? shareResult === 'shared' : null}>
          <p>canShare(files): {String(canShareFiles([testFile]))}{shareResult && ` · kết quả: ${shareResult}`}</p>
          <Button variant="secondary" onClick={async () => setShareResult(await shareOrDownload([testFile], 'Thử chia sẻ'))}>
            Thử chia sẻ file
          </Button>
        </Check>

        <Check n={5} title={isIOS() ? 'Chọn file từ Tệp để nhập' : 'Chọn file trong máy để nhập'} ok={picked ? true : null}>
          <label className="knob press inline-flex h-11 cursor-pointer items-center rounded-full px-[18px] text-[15px] font-semibold text-muc">
            Chọn một file bất kỳ
            <input
              type="file"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setPicked(`${f.name} · ${formatNumber(f.size)} byte · "${(await f.text()).slice(0, 40)}"`);
              }}
            />
          </label>
          {picked && <p className="break-all">{picked}</p>}
        </Check>

        <Check n={6} title="Thêm file .ics vào Lịch" ok={null}>
          <p>Bấm nút, chọn mở bằng Lịch / "Thêm tất cả". Đạt khi Lịch có sự kiện 21:00 lặp hằng ngày.{icsResult && ` (${icsResult})`}</p>
          <Button
            variant="secondary"
            onClick={async () => {
              const ics = dailyReminderICS({ startDate: today, url: new URL(import.meta.env.BASE_URL, location.origin).href, now: new Date() });
              setIcsResult(await shareOrDownload([new File([ics], 'orbit-nhac-ghi-chi-tieu.ics', { type: 'text/calendar' })], 'Nhắc ghi chi tiêu'));
            }}
          >
            Tải file nhắc .ics
          </Button>
        </Check>

        <Check n={7} title="Vùng an toàn và bàn phím trong app" ok={null}>
          <p>
            Vùng an toàn: trên {insets.top}, dưới {insets.bottom}, trái {insets.left}, phải {insets.right}.
          </p>
          <p>Đạt khi thanh tab không bị thanh Home che, đầu màn hình không bị tai thỏ che, bàn phím số ở màn Thêm giao dịch bấm thoải mái.</p>
        </Check>
      </div>
    </Page>
  );
}
