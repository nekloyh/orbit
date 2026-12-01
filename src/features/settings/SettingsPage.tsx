import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { debugEnabled, setDebug } from '../../app/debug';
import { APP_VERSION } from '../../app/env';
import { shareOrDownload } from '../../app/files';
import { useCategories, useSettings } from '../../app/hooks';
import { usePwa } from '../../app/pwa';
import { useUI } from '../../app/ui';
import { dailyReminderICS } from '../../domain/exportFormats';
import { ensureSeed, wipeAllData } from '../../db/repo';
import { db } from '../../db/schema';
import { Avatar, Button, LinkRow, Row, SectionTitle, StatusLabel, Toggle } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Page } from '../../ui/Page';
import { Sheet } from '../../ui/Sheet';
import { TRACKERS } from './ProfileSheets';

function appUrl(): string {
  return new URL(import.meta.env.BASE_URL, location.origin).href;
}

export function SettingsPage({ onBack }: { onBack: () => void }) {
  const ui = useUI();
  const settings = useSettings();
  const categories = useCategories();
  const aiKey = useLiveQuery(() => db.secrets.get('openai').then((s) => !!s), []);
  const pwa = usePwa();
  const [debug, setDebugState] = useState(debugEnabled());
  const [wipe, setWipe] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const calendarReminder = async () => {
    const ics = dailyReminderICS({ startDate: ui.today, url: appUrl(), now: new Date() });
    const file = new File([ics], 'orbit-nhac-ghi-chi-tieu.ics', { type: 'text/calendar' });
    await shareOrDownload([file], 'Nhắc ghi chi tiêu');
  };
  const catCount = categories.filter((c) => !c.archived).length;

  return (
    <Page title="Cài đặt" onBack={onBack}>
      {pwa.needRefresh && (
        <div className="mb-4 flex items-center justify-between gap-3 bg-vang px-4 py-3">
          <span className="text-[14px] leading-5 font-semibold">Có bản Orbit mới. Nên sao lưu trước khi cập nhật.</span>
          <Button size="md" onClick={pwa.applyUpdate}>
            Cập nhật
          </Button>
        </div>
      )}

      <button
        type="button"
        onClick={() => ui.openSheet({ name: 'profile' })}
        className="flex h-[68px] w-full items-center gap-3 border-y-2 border-muc text-left"
        data-testid="profile-row"
      >
        <Avatar name={settings?.name} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] leading-[22px] font-bold">{settings?.name || 'Chưa đặt tên'}</span>
          <span className="block text-[13px] leading-[18px] text-chu-phu">Sửa hồ sơ</span>
        </span>
        <Icon name="forward" size={20} />
      </button>

      <section className="mt-6">
        <SectionTitle>Tracker</SectionTitle>
        {TRACKERS.map((t) => {
          const active = t.id === (settings?.activeTracker ?? 'finance');
          return (
            <div key={t.id} className="flex min-h-[52px] items-center justify-between gap-3 border-b border-ke-nhat py-1.5 last:border-b-0" data-testid={`tracker-${t.id}`}>
              <div className={t.ready ? '' : 'text-chu-phu'}>
                <div className={`text-[15px] leading-[22px] ${t.ready ? 'font-bold' : 'font-semibold'}`}>{t.name}</div>
                <div className="text-[12px] leading-4">{t.sub}</div>
              </div>
              <StatusLabel tone={active ? 'active' : t.ready ? 'ok' : 'soon'}>{active ? 'Đang dùng' : t.ready ? 'Đang dùng được' : 'Sắp có'}</StatusLabel>
            </div>
          );
        })}
      </section>

      <section className="mt-6">
        <SectionTitle>Chung</SectionTitle>
        <LinkRow label="Đơn vị tiền tệ" value="VND (₫)" />
        <LinkRow label="Nhắc ghi chép" value="21:00 mỗi ngày" onClick={calendarReminder} />
        <LinkRow label="Danh mục" value={`${catCount} danh mục`} onClick={() => ui.push({ name: 'categories' })} />
        <LinkRow label="Sao lưu và khôi phục" value={settings?.lastBackupAt ? undefined : 'chưa sao lưu'} onClick={() => ui.push({ name: 'backup' })} />
        <LinkRow label="Xuất dữ liệu" value="CSV" onClick={() => ui.push({ name: 'backup' })} />
      </section>

      <section className="mt-6">
        <SectionTitle>AI</SectionTitle>
        <LinkRow label="AI (OpenAI)" value={aiKey ? 'Đã có key' : 'Chưa có key'} onClick={() => ui.push({ name: 'ai' })} testId="ai-row" />
      </section>

      <section className="mt-6">
        <SectionTitle>Ghi chép</SectionTitle>
        <LinkRow label="Nút ghi nhanh" onClick={() => ui.push({ name: 'quickadds' })} />
        <LinkRow label="Giao dịch định kỳ" onClick={() => ui.push({ name: 'recurrings' })} />
        <LinkRow label="Vay nợ" onClick={() => ui.push({ name: 'debts' })} />
        <LinkRow label="Cảnh báo và gợi ý" value={`${settings?.mutedRules.length ?? 0} đã tắt`} onClick={() => ui.push({ name: 'rules' })} />
      </section>

      <section className="mt-6">
        <SectionTitle>Thiết bị</SectionTitle>
        <LinkRow label="Kiểm tra thiết bị" onClick={() => ui.push({ name: 'diagnostics' })} />
        <LinkRow label="Lưu trữ bền (persist)" value={settings?.persisted ? 'Đã bật' : 'Chưa được cấp'} />
        <Row>
          <span className="flex-1 text-[15px] font-medium">Console gỡ lỗi (eruda)</span>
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
        <LinkRow label="Xóa toàn bộ dữ liệu" danger onClick={() => setWipe(true)} />
      </section>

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
              disabled={confirmText.trim().toUpperCase() !== 'DELETE'}
              data-testid="wipe-confirm"
              onClick={async () => {
                await wipeAllData();
                await ensureSeed();
                setWipe(false);
                ui.setCard(null);
                ui.showToast({ text: 'Đã xóa toàn bộ dữ liệu' });
                onBack();
              }}
            >
              Xóa vĩnh viễn
            </Button>
          }
        >
          <p className="m-0 text-[15px] leading-[22px]">Mọi giao dịch, kế hoạch, quỹ, khoản vay trên máy này sẽ bị xóa và không lấy lại được nếu chưa sao lưu.</p>
          <label className="mt-4 flex flex-col gap-0.5">
            <span className="text-[13px] leading-[18px] font-semibold">Gõ DELETE để xác nhận</span>
            <input
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              autoCapitalize="characters"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              placeholder="DELETE"
              aria-label="Gõ DELETE để xác nhận"
              className="h-11 w-full rounded-none border-0 border-b border-muc bg-transparent px-0 text-[16px] outline-none focus:border-b-2"
            />
          </label>
        </Sheet>
      )}
    </Page>
  );
}
