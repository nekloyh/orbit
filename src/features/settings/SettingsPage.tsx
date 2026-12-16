import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { debugEnabled, setDebug } from '../../app/debug';
import { APP_VERSION } from '../../app/env';
import { shareOrDownload } from '../../app/files';
import { useCategories, useSettings } from '../../app/hooks';
import { useOnce } from '../../app/once';
import { usePwa } from '../../app/pwa';
import { TRACKER_NAMES, leaveHealth, useActiveTracker } from '../../app/tracker';
import { clearTrackerStatuses } from '../../app/trackerStatus';
import { useUI } from '../../app/ui';
import { dailyReminderICS } from '../../domain/exportFormats';
import type { TrackerId } from '../../domain/types';
import { WIPE_PHRASE, isWipePhrase } from '../../domain/wipe';
import { ensureSeed, wipeAllData } from '../../db/repo';
import { db } from '../../db/schema';
import { Avatar, Button, FIELD, LinkRow, Row, Toggle } from '../../ui/controls';
import { Group } from '../../ui/Group';
import { Icon } from '../../ui/Icon';
import { Page } from '../../ui/Page';
import { Sheet } from '../../ui/Sheet';

/** Màu chữ cái của ảnh hồ sơ, trùng LOOK của src/features/common/TrackerHeader.tsx. */
const AVATAR_LETTER: Record<TrackerId, string | undefined> = { finance: undefined, habits: 'text-nhiet-3', health: 'text-cuc-quang' };

function appUrl(): string {
  return new URL(import.meta.env.BASE_URL, location.origin).href;
}

export function SettingsPage({ onBack }: { onBack: () => void }) {
  const ui = useUI();
  const settings = useSettings();
  const tracker = useActiveTracker();
  const trackerName = TRACKER_NAMES[tracker];
  const categories = useCategories();
  const aiKey = useLiveQuery(() => db.secrets.get('openai').then((s) => !!s), []);
  const pwa = usePwa();
  const [debug, setDebugState] = useState(debugEnabled());
  const [wipe, setWipe] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const wiping = useOnce();

  const calendarReminder = async () => {
    const ics = dailyReminderICS({ startDate: ui.today, url: appUrl(), now: new Date() });
    const file = new File([ics], 'orbit-nhac-ghi-chi-tieu.ics', { type: 'text/calendar' });
    await shareOrDownload([file], 'Nhắc ghi chi tiêu');
  };
  const catCount = categories.filter((c) => !c.archived).length;

  return (
    <Page title="Cài đặt" onBack={onBack}>
      {pwa.needRefresh && (
        <div className="card mb-3 flex items-center justify-between gap-3 rounded-[20px] px-4 py-3">
          <span className="text-[15px] leading-5 font-semibold">Có bản Orbit mới. Nên sao lưu trước khi cập nhật.</span>
          <Button size="md" onClick={pwa.applyUpdate}>
            Cập nhật
          </Button>
        </div>
      )}

      <button
        type="button"
        onClick={() => ui.openSheet({ name: 'profile' })}
        aria-label={`Sửa hồ sơ, ${settings?.name || 'Chưa đặt tên'}`}
        className="card press flex min-h-[72px] w-full items-center gap-3 rounded-[20px] px-3.5 text-left text-muc"
        data-testid="profile-row"
      >
        {/* Chữ cái theo tracker như ở đầu tab (TrackerHeader): Thói quen, Sức khỏe không dùng vàng. */}
        <Avatar name={settings?.name} letterClass={AVATAR_LETTER[tracker]} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] leading-[22px] font-semibold">{settings?.name || 'Chưa đặt tên'}</span>
        </span>
        <Icon name="forward" size={18} />
      </button>

      {/* D-133: mỗi nhóm một thẻ trắng bo 20, dòng tách bằng khoảng trống; tên nhóm thẳng hàng với chữ trong thẻ. */}
      <Group title="Chung" className="mt-2">
        {/* D-64: dải Tổng quan chỉ còn tên tháng và hồ sơ, nên đổi tracker nằm ở đây (Thói quen vẫn đổi được ở đầu màn Hôm nay). */}
        <Row onClick={() => ui.openSheet({ name: 'tracker' })} ariaLabel={`Đổi tracker, đang chọn ${trackerName}`}>
          <span className="flex-1 text-[15px]">Tracker</span>
          <span className="text-[13px] text-chu-phu">{trackerName}</span>
          <Icon name="forward" size={18} className="text-muc" />
        </Row>
        <LinkRow label="Nhắc ghi chép" value="thêm vào Lịch, 21:00" icon="share" onClick={calendarReminder} />
        <LinkRow label="Danh mục" value={`${catCount} danh mục`} onClick={() => ui.push({ name: 'categories' })} />
        <LinkRow label="Sao lưu và khôi phục" value={settings?.lastBackupAt ? undefined : 'chưa sao lưu'} onClick={() => ui.push({ name: 'backup' })} />
      </Group>

      <Group title="AI" className="mt-2">
        <LinkRow label="AI (OpenAI)" value={aiKey ? 'Đã có key' : 'Chưa có key'} onClick={() => ui.push({ name: 'ai' })} testId="ai-row" />
      </Group>

      <Group title="Ghi chép" className="mt-2">
        <LinkRow label="Nút ghi nhanh" onClick={() => ui.push({ name: 'quickadds' })} />
        <LinkRow label="Khoản định kỳ" onClick={() => ui.push({ name: 'recurrings' })} />
        <LinkRow label="Vay nợ" onClick={() => ui.push({ name: 'debts' })} />
        <LinkRow label="Cảnh báo và gợi ý" value={`${settings?.mutedRules.length ?? 0} đã tắt`} onClick={() => ui.push({ name: 'rules' })} />
      </Group>

      <Group title="Thiết bị" className="mt-2">
        <LinkRow label="Kiểm tra thiết bị" onClick={() => ui.push({ name: 'diagnostics' })} />
        <LinkRow label="Lưu trữ bền (persist)" value={settings?.persisted ? 'Đã bật' : 'Chưa được cấp'} />
        <Row>
          <span className="flex-1 text-[15px]">Console gỡ lỗi (eruda)</span>
          <Toggle
            label="Console gỡ lỗi"
            checked={debug}
            onChange={(v) => {
              setDebug(v);
              setDebugState(v);
              if (v) location.reload();
            }}
          />
        </Row>
        <LinkRow label="Phiên bản" value={APP_VERSION} />
      </Group>

      {/* Việc không lấy lại được: thẻ riêng, cách các nhóm trên một khoảng. */}
      <Group className="mt-6">
        <LinkRow label="Xóa toàn bộ dữ liệu" danger onClick={() => setWipe(true)} />
      </Group>

      {wipe && (
        <Sheet
          title="Xóa toàn bộ dữ liệu?"
          onClose={() => {
            setWipe(false);
            setConfirmText('');
          }}
          footer={
            <Button
              block
              variant="danger"
              disabled={!isWipePhrase(confirmText) || wiping.busy}
              data-testid="wipe-confirm"
              // Chạm hai lần không xóa hai lần và không đóng luôn trang nằm dưới Cài đặt (v0.16.3).
              onClick={() =>
                void wiping.run(async () => {
                  await wipeAllData();
                  // Kho Sức khỏe đang mở giữ bản chụp trong bộ nhớ: xóa qua kho để màn hình về rỗng; bỏ cờ tracker cũ.
                  await import('../health/store').then((m) => m.healthStore.clearAll());
                  leaveHealth();
                  clearTrackerStatuses(); // vòng nhỏ ở hàng đầu không giữ số của dữ liệu đã xóa (D-129)
                  await ensureSeed();
                  setWipe(false);
                  ui.setCard(null);
                  ui.showToast({ text: 'Đã xóa toàn bộ dữ liệu' });
                  onBack();
                })
              }
            >
              Xóa vĩnh viễn
            </Button>
          }
        >
          <p className="m-0 text-[15px] leading-[22px]">Mọi giao dịch, kế hoạch, quỹ, khoản vay trên máy này sẽ bị xóa và không lấy lại được nếu chưa sao lưu.</p>
          <label className="mt-4 flex flex-col gap-1">
            <span className="text-[13px] leading-[18px] font-semibold">Gõ “{WIPE_PHRASE}” để xác nhận</span>
            <input
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              autoCapitalize="none"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              placeholder={WIPE_PHRASE}
              aria-label={`Gõ “${WIPE_PHRASE}” để xác nhận`}
              className={FIELD}
            />
          </label>
        </Sheet>
      )}
    </Page>
  );
}
