/**
 * N-05 hướng dẫn cài khi mở bằng tab Safari; N-07 onboarding 4 bước (thêm bước tiền đang có ở các ví, D-41).
 * v0.8 (D-72): màn chào chỉ hiện bước đang làm; vòng là bốn bước, một viên Đêm cho việc của bước, "Để sau" sang bước kế.
 */
import { type ReactNode, useState } from 'react';
import { monthOf } from '../domain/dates';
import { updateSettings } from '../db/repo';
import { StepOrbit } from '../ui/BigOrbit';
import { Button, TextAction } from '../ui/controls';
import { Icon } from '../ui/Icon';
import { GROUND, SURFACE_TOP } from '../ui/theme';

import { usePlan, useSettings, useThemeColor } from './hooks';
import { useUI } from './ui';

function ShareGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="inline -translate-y-0.5" aria-label="biểu tượng Chia sẻ">
      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13" />
    </svg>
  );
}

/** Khối Trăng của trang hướng dẫn cài (tab Safari). */
function Hero({ title, text }: { title: string; text: string }) {
  return (
    <section className="hero relative z-[1] shrink-0 px-4 pb-6">
      <div className="flex h-11 items-center text-[15px] font-semibold">Orbit</div>
      <h1 className="m-0 mt-1 ten-man">{title}</h1>
      <p className="m-0 mt-3 text-[15px] leading-5">{text}</p>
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

/** Các bước của màn chào (D-72); bước 1 (cài vào màn hình chính) luôn coi là xong. */
const STEP_TEXT = [
  '',
  '',
  'Nhập số tiền đang có ở từng ví. Làm sau được ở Ngân sách → Ví.',
  'Thu nhập, khoản cố định, tiết kiệm: Orbit tính ra tiền để tiêu mỗi ngày. Làm sau được ở tab Ngân sách.',
  'Ghi khoản đầu tiên bằng nút + màu vàng. Gõ 35 là 35.000 ₫.',
];

export function Onboarding() {
  const ui = useUI();
  const month = monthOf(ui.today);
  const monthNo = Number(month.slice(5, 7));
  const plan = usePlan(month);
  const settings = useSettings();
  const walletsSet = Object.keys(settings?.walletOpening ?? {}).length > 0;
  // "Để sau": bỏ qua bước này trong lần mở màn chào; bước vẫn chưa xong (điểm kem trên vòng).
  const [later, setLater] = useState<number[]>([]);
  useThemeColor(ui.add !== null || ui.pages.length === 0 ? SURFACE_TOP : GROUND); // màn Thêm (Chuyển tiền giữa ví) có đầu Vàng
  // Kế hoạch tháng còn đang đọc từ kho: chưa biết bước nào, không vẽ bước 3 rồi nhảy sang bước 4.
  const loading = plan === undefined || settings === undefined;
  const done = [true, walletsSet, !!plan, false] as const;
  const step = !walletsSet && !later.includes(2) ? 2 : !plan && !later.includes(3) ? 3 : 4;
  const finish = async () => {
    ui.setTab('overview');
    await updateSettings({ onboardingDone: true });
  };
  const action =
    step === 2
      ? { label: 'Tiền đang có', testId: 'onboarding-wallets', run: () => ui.push({ name: 'wallets' }) }
      : step === 3
        ? { label: `Kế hoạch tháng ${monthNo}`, testId: 'onboarding-plan', run: () => ui.push({ name: 'plan', month }) }
        : { label: 'Bắt đầu', testId: 'onboarding-start', run: () => void finish() };
  return (
    <div className="band-top-vang nen-vang-tren pb-safe flex h-full flex-col overflow-y-auto overscroll-none" data-testid="onboarding-scroll">
      <section className="hero relative z-[1] shrink-0 px-4 pb-8">
        <h1 className="m-0 mt-12 ten-man">Chào mừng đến Orbit</h1>
        {/* Vòng là bốn bước (D-72): chỉ hiện bước đang làm, các bước khác là điểm trên vòng. */}
        <div className="-mx-4 mt-5">{loading ? <div className="aspect-[375/220]" aria-busy="true" /> : <StepOrbit step={step} done={done} />}</div>
      </section>
      <div className={`-mt-9 flex flex-1 flex-col bg-nen px-4 pt-[60px] ${loading ? 'invisible' : ''}`}>
        <button
          type="button"
          onClick={action.run}
          className="ink press flex h-16 items-center justify-between rounded-full px-6 text-[15px] font-semibold"
          data-testid={action.testId}
        >
          {action.label}
          <Icon name="forward" size={22} stroke={2.2} />
        </button>
        <p className="m-0 mt-3 px-4 text-center text-[13px] leading-[18px] text-chu-phu" data-testid="onboarding-step">
          Bước {step} trên 4. {STEP_TEXT[step]}
        </p>
        {step < 4 && (
          <button
            type="button"
            onClick={() => setLater((l) => [...l, step])}
            // D-133: nút chữ 13/600 không gạch chân (thôi kiểu đường link web).
            className="press mx-auto mt-1 h-11 px-3 text-[13px] font-semibold text-muc"
            data-testid="onboarding-later"
          >
            Để sau
          </button>
        )}
        {/* Cài lại app (máy mới, xóa app cũ) thì kho dữ liệu trống: khôi phục ngay từ đây, không phải đi hết các bước (D-68). */}
        <div className="mt-auto flex justify-center pt-8 pb-4">
          <TextAction onClick={() => ui.push({ name: 'backup' })} data-testid="onboarding-restore">
            Khôi phục từ file sao lưu
          </TextAction>
        </div>
      </div>
    </div>
  );
}
