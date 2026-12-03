/** N-05 hướng dẫn cài khi mở bằng tab Safari; N-07 onboarding 4 bước (thêm bước tiền đang có ở các ví, D-41). */
import type { ReactNode } from 'react';
import { monthOf } from '../domain/dates';
import { updateSettings } from '../db/repo';
import { BigOrbit } from '../ui/BigOrbit';
import { Button, TextAction } from '../ui/controls';
import { Paper } from '../ui/List';
import { Icon } from '../ui/Icon';
import { PAPER, SURFACE_TOP } from '../ui/theme';
import { isStandalone } from './env';
import { usePlan, useSettings, useThemeColor } from './hooks';
import { useUI } from './ui';

function ShareGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="inline -translate-y-0.5" aria-label="biểu tượng Chia sẻ">
      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13" />
    </svg>
  );
}

function Hero({ title, text, orbit }: { title: string; text: string; orbit?: boolean }) {
  return (
    <section className={`hero relative z-[1] shrink-0 px-4 ${orbit ? 'pb-10' : 'pb-6'}`}>
      <div className="flex h-11 items-center text-[15px] font-semibold">Orbit</div>
      <h1 className="m-0 mt-1 ten-man">{title}</h1>
      <p className="m-0 mt-3 text-[15px] leading-5">{text}</p>
      {/* Lần mở đầu (D-67): vòng trống được vẽ ra, chấm Nắng đứng ở vạch xuất phát. */}
      {orbit && <BigOrbit spent={0} className="mx-auto mt-2 max-w-[300px]" />}
    </section>
  );
}

function StepRow({ n, done, title, children, action }: { n: number; done?: boolean; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <li className="flex gap-3 border-b border-ke-nhat py-3.5 last:border-b-0">
      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[15px] font-semibold ${done ? 'bg-thu text-giay' : 'bg-muc text-vang-dam'}`}>
        {done ? <Icon name="check" size={16} stroke={2.5} /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="m-0 text-[15px] leading-[22px] font-semibold">{title}</h2>
        <div className="mt-0.5 text-[13px] leading-5 text-chu-phu">{children}</div>
        {action && <div className="mt-3">{action}</div>}
      </div>
    </li>
  );
}

export function InstallGuide({ ios, onTrial }: { ios: boolean; onTrial: () => void }) {
  useThemeColor(SURFACE_TOP);
  return (
    <div className="band-top-vang nen-vang-tren pb-safe flex h-full flex-col overflow-y-auto overscroll-none">
      <Hero title={ios ? 'Cài Orbit vào màn hình chính' : 'Dùng Orbit'} text="Chạy cả khi không có mạng. Dữ liệu chỉ nằm trên máy này." />
      {/* D-69: nền đất chạy lên sau khối Trăng 36 pt, để sau hai góc bo là nền đất. */}
      <div className="-mt-9 flex-1 bg-nen px-4 pt-13 pb-8">
        {ios ? (
          <ol className="m-0 list-none border-t border-ke-nhat p-0">
            <StepRow n={1} title="Mở nút Chia sẻ">
              Bấm <b className="text-muc">Chia sẻ</b> <ShareGlyph /> của Safari (iOS 26 trở lên: nằm trong menu <b className="text-muc">⋯</b>).
            </StepRow>
            <StepRow n={2} title="Thêm vào Màn hình chính">
              Giữ bật "Mở dưới dạng ứng dụng web" rồi bấm <b className="text-muc">Thêm</b>.
            </StepRow>
            <StepRow n={3} title="Mở Orbit từ màn hình chính">
              Từ đây mọi thứ chạy như một app.
            </StepRow>
          </ol>
        ) : (
          <div className="flex flex-col gap-3 border-t border-ke-nhat pt-3">
            {/* D-60: Android và máy tính dùng thẳng trong trình duyệt; cài như app qua menu của trình duyệt. */}
            <Button block onClick={onTrial}>
              Bắt đầu dùng
            </Button>
            <p className="m-0 text-[13px] leading-5 text-chu-phu">
              Muốn mở như app: menu trình duyệt → <b className="text-muc">Cài đặt ứng dụng</b> hoặc <b className="text-muc">Thêm vào màn hình chính</b>.
            </p>
            <p className="m-0 text-[13px] leading-[18px] text-chu-phu" data-testid="install-data-note">
              Nên cài trước khi ghi: vài trình duyệt (Safari trên Mac) cất dữ liệu của app đã cài riêng với tab. Chuyển máy: Cài đặt → Sao lưu.
            </p>
          </div>
        )}
        {ios && (
          <p className="m-0 mt-5 text-[13px] leading-[18px] text-chu-phu">Trên iPhone, tab Safari và app đã cài dùng hai kho dữ liệu riêng, nên cần cài trước.</p>
        )}
      </div>
    </div>
  );
}

export function Onboarding() {
  const ui = useUI();
  const month = monthOf(ui.today);
  const monthNo = Number(month.slice(5, 7));
  const plan = usePlan(month);
  const settings = useSettings();
  const walletsSet = Object.keys(settings?.walletOpening ?? {}).length > 0;
  useThemeColor(ui.add !== null || ui.pages.length === 0 ? SURFACE_TOP : PAPER); // màn Thêm (Chuyển tiền giữa ví) có đầu Vàng
  const finish = async () => {
    ui.setTab('overview');
    await updateSettings({ onboardingDone: true });
  };
  return (
    <div className="band-top-vang nen-vang-tren pb-safe flex h-full flex-col overflow-y-auto overscroll-none" data-testid="onboarding-scroll">
      <Hero title="Chào mừng đến Orbit" text="4 bước, khoảng 1 phút." orbit />
      <div className="-mt-9 flex flex-1 flex-col bg-nen pt-9">
      <Paper className="px-4 pt-4 pb-8">
        {/* Cài lại app (máy mới, xóa app cũ) thì kho dữ liệu trống: khôi phục ngay từ đây, không phải đi hết các bước. */}
        <div className="flex items-center justify-between gap-3 border-b border-ke-nhat pb-3">
          <span className="text-[13px] leading-5 text-chu-phu">Đã có file sao lưu Orbit?</span>
          <TextAction onClick={() => ui.push({ name: 'backup' })} data-testid="onboarding-restore">
            Khôi phục từ file
          </TextAction>
        </div>
        <ol className="m-0 list-none p-0">
          <StepRow n={1} done title="Cài vào màn hình chính">
            {isStandalone() ? 'Đã xong, Orbit đang chạy như một app.' : 'Đang dùng thử trên trình duyệt.'}
          </StepRow>
          <StepRow
            n={2}
            done={walletsSet}
            title="Tiền đang có"
            action={
              <Button variant={walletsSet ? 'secondary' : 'primary'} size="md" onClick={() => ui.push({ name: 'wallets' })} data-testid="onboarding-wallets">
                {walletsSet ? 'Xem lại số dư ví' : 'Nhập số dư ví'}
              </Button>
            }
          >
            Số tiền đang có ở Tiền mặt, Ngân hàng, Ví điện tử. Từ đây mỗi khoản thu, chi chọn ví để cộng hoặc trừ. Có thể làm sau ở tab Ngân sách → Ví.
          </StepRow>
          <StepRow
            n={3}
            done={!!plan}
            title={`Ngân sách tháng ${monthNo}`}
            action={
              <Button variant={plan ? 'secondary' : 'primary'} size="md" onClick={() => ui.push({ name: 'plan', month })} data-testid="onboarding-plan">
                {plan ? 'Xem lại ngân sách' : 'Lập ngân sách'}
              </Button>
            }
          >
            Thu nhập dự kiến (ngày nhận, vào ví nào), khoản cố định, mục tiêu tiết kiệm. Orbit tính ra tiền để tiêu và hạn mức mỗi ngày. Có thể làm sau ở tab
            Ngân sách.
          </StepRow>
          <StepRow
            n={4}
            title="Ghi khoản đầu tiên"
            action={
              <Button size="md" onClick={finish} data-testid="onboarding-start">
                Bắt đầu
              </Button>
            }
          >
            Chạm nút + màu vàng, gõ số tiền, chọn danh mục rồi Lưu. Gõ 35 nghĩa là 35.000 ₫; bấm 000 để gõ đúng số đồng.
          </StepRow>
        </ol>
      </Paper>
      </div>
    </div>
  );
}
