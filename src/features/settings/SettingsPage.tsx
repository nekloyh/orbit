import { useState } from 'react';
import { debugEnabled, setDebug } from '../../app/debug';
import { APP_VERSION } from '../../app/env';
import { shareOrDownload } from '../../app/files';
import { useSettings } from '../../app/hooks';
import { usePwa } from '../../app/pwa';
import { useUI } from '../../app/ui';
import { dailyReminderICS } from '../../domain/exportFormats';
import { ensureSeed, wipeAllData } from '../../db/repo';
import { Button, Card, Row, SectionTitle, Toggle } from '../../ui/controls';
import { Icon } from '../../ui/Icon';
import { Page } from '../../ui/Page';
import { Sheet } from '../../ui/Sheet';

function appUrl(): string {
  return new URL(import.meta.env.BASE_URL, location.origin).href;
}

export function SettingsPage({ onBack }: { onBack: () => void }) {
  const ui = useUI();
  const settings = useSettings();
  const pwa = usePwa();
  const [debug, setDebugState] = useState(debugEnabled());
  const [wipe, setWipe] = useState(false);
  const [confirmText, setConfirmText] = useState('');

  const link = (label: string, onClick: () => void, sub?: string) => (
    <Row onClick={onClick}>
      <span className="flex-1 text-[15px]">{label}</span>
      {sub && <span className="text-[13px] text-muted">{sub}</span>}
      <Icon name="forward" size={18} className="text-muted" />
    </Row>
  );

  const calendarReminder = async () => {
    const ics = dailyReminderICS({ startDate: ui.today, url: appUrl(), now: new Date() });
    const file = new File([ics], 'orbit-nhac-ghi-chi-tieu.ics', { type: 'text/calendar' });
    await shareOrDownload([file], 'Nhắc ghi chi tiêu');
  };

  return (
    <Page title="Cài đặt" onBack={onBack}>
      <div className="space-y-4">
        {pwa.needRefresh && (
          <Card className="flex items-center justify-between gap-3">
            <span className="text-[14px]">Có bản mới. Nên sao lưu trước khi cập nhật.</span>
            <Button onClick={pwa.applyUpdate}>Cập nhật</Button>
          </Card>
        )}

        <Card className="!py-1">
          {link('Sao lưu và khôi phục', () => ui.push({ name: 'backup' }), settings?.lastBackupAt ? undefined : 'chưa sao lưu')}
        </Card>

        <div>
          <SectionTitle>Dữ liệu</SectionTitle>
          <Card className="!py-1">
            {link('Danh mục', () => ui.push({ name: 'categories' }))}
            {link('Nút ghi nhanh', () => ui.push({ name: 'quickadds' }))}
            {link('Giao dịch định kỳ', () => ui.push({ name: 'recurrings' }))}
            {link('Vay nợ', () => ui.push({ name: 'debts' }))}
          </Card>
        </div>

        <div>
          <SectionTitle>Nhắc và cảnh báo</SectionTitle>
          <Card className="!py-1">
            {link('Cảnh báo và gợi ý', () => ui.push({ name: 'rules' }), `${settings?.mutedRules.length ?? 0} đã tắt`)}
            <Row onClick={calendarReminder}>
              <span className="flex-1">
                <span className="block text-[15px]">Nhắc ghi lúc 21:00 bằng Lịch</span>
                <span className="block text-[13px] text-muted">Tải file .ics rồi chọn "Thêm vào Lịch"</span>
              </span>
              <Icon name="calendar" size={20} className="text-primary" />
            </Row>
          </Card>
        </div>

        <div>
          <SectionTitle>Thiết bị</SectionTitle>
          <Card className="!py-1">
            {link('Kiểm tra thiết bị', () => ui.push({ name: 'diagnostics' }))}
            <Row>
              <span className="flex-1 text-[15px]">Lưu trữ bền (persist)</span>
              <span className={`text-[14px] ${settings?.persisted ? 'text-good' : 'text-warn'}`}>{settings?.persisted ? 'Đã bật' : 'Chưa được cấp'}</span>
            </Row>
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
          </Card>
        </div>

        <div>
          <SectionTitle>Ứng dụng</SectionTitle>
          <Card className="!py-1">
            <Row>
              <span className="flex-1 text-[15px]">Phiên bản</span>
              <span className="text-[14px] text-muted">{APP_VERSION}</span>
            </Row>
            <Row onClick={() => setWipe(true)}>
              <span className="flex-1 text-[15px] text-bad">Xóa toàn bộ dữ liệu</span>
            </Row>
          </Card>
        </div>
      </div>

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
          <p className="text-[15px]">Mọi giao dịch, kế hoạch, quỹ, khoản vay trên máy này sẽ bị xóa và không lấy lại được nếu chưa sao lưu.</p>
          <label className="mt-3 block">
            <span className="mb-1 block text-[13px] text-muted">Gõ DELETE để xác nhận</span>
            <input
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              autoCapitalize="characters"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              placeholder="DELETE"
              aria-label="Gõ DELETE để xác nhận"
              className="h-11 w-full rounded-xl border border-line bg-surface px-3 outline-none focus:border-primary"
            />
          </label>
        </Sheet>
      )}
    </Page>
  );
}
