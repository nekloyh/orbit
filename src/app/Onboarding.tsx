/** N-05 hướng dẫn cài khi mở bằng tab Safari; N-07 onboarding 3 bước. */
import type { ReactNode } from 'react';
import { formatMonthShort, monthOf } from '../domain/dates';
import { updateSettings } from '../db/repo';
import { Button } from '../ui/controls';
import { isStandalone } from './env';
import { usePlan } from './hooks';
import { useUI } from './ui';

const logo = `${import.meta.env.BASE_URL}icons/icon-192.png`;

function ShareGlyph() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="inline -translate-y-0.5" aria-label="biểu tượng Chia sẻ">
      <path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 6l-4-4-4 4M12 2v13" />
    </svg>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex gap-3 rounded-2xl bg-surface p-4">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-[14px] font-bold text-on-primary">{n}</span>
      <span className="text-[15px] leading-snug">{children}</span>
    </li>
  );
}

export function InstallGuide({ ios, onTrial }: { ios: boolean; onTrial: () => void }) {
  return (
    <div className="pt-safe pb-safe h-full overflow-y-auto">
      <div className="mx-auto flex max-w-md flex-col items-center px-6 py-10 text-center">
        <img src={logo} alt="" className="h-20 w-20 rounded-[22px] shadow-lg" />
        <h1 className="mt-5 text-[26px] leading-tight font-bold">Cài Orbit vào màn hình chính</h1>
        <p className="mt-2 text-[15px] text-muted">Orbit chạy như một app, kể cả khi không có mạng. Dữ liệu chỉ nằm trên máy này, không có tài khoản, không gửi đi đâu.</p>
        {ios ? (
          <ol className="mt-6 w-full space-y-2.5 text-left">
            <Step n={1}>
              Bấm nút <b>Chia sẻ</b> <ShareGlyph /> của Safari (iOS 26: nằm trong menu <b>⋯</b>).
            </Step>
            <Step n={2}>
              Chọn <b>Thêm vào Màn hình chính</b>, giữ bật "Mở dưới dạng ứng dụng web" rồi bấm <b>Thêm</b>.
            </Step>
            <Step n={3}>
              Mở <b>Orbit</b> từ màn hình chính và bắt đầu ghi.
            </Step>
          </ol>
        ) : (
          <div className="mt-6 w-full space-y-3">
            <p className="rounded-2xl bg-surface p-4 text-left text-[15px]">
              Orbit được làm cho iPhone. Mở địa chỉ này bằng <b>Safari trên iPhone</b> để cài. Trên máy tính có thể dùng thử; dữ liệu dùng thử nằm riêng trong trình duyệt này.
            </p>
            <Button block onClick={onTrial}>
              Dùng thử trên trình duyệt này
            </Button>
          </div>
        )}
        <p className="mt-6 text-[13px] text-muted">
          Vì sao phải cài? Trên iPhone, tab Safari và app đã cài dùng hai kho dữ liệu riêng: ghi trong tab Safari thì app đã cài không thấy.
        </p>
      </div>
    </div>
  );
}

function StepCard({ n, done, title, children, action }: { n: number; done: boolean; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <li className="rounded-2xl bg-surface p-4">
      <div className="flex items-center gap-3">
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[14px] font-bold ${done ? 'bg-good text-white' : 'bg-primary-soft text-primary'}`}
        >
          {done ? '✓' : n}
        </span>
        <h2 className="text-[16px] font-semibold">{title}</h2>
      </div>
      <p className="mt-1.5 pl-10 text-[14px] text-muted">{children}</p>
      {action && <div className="mt-3 pl-10">{action}</div>}
    </li>
  );
}

export function Onboarding() {
  const ui = useUI();
  const month = monthOf(ui.today);
  const plan = usePlan(month);
  const finish = async () => {
    ui.setTab('entry');
    await updateSettings({ onboardingDone: true });
  };
  return (
    <div className="pt-safe pb-safe h-full overflow-y-auto">
      <div className="mx-auto max-w-md px-5 py-8">
        <img src={logo} alt="" className="h-14 w-14 rounded-2xl" />
        <h1 className="mt-4 text-[28px] leading-tight font-bold">Chào mừng đến Orbit</h1>
        <p className="mt-1 text-[15px] text-muted">3 bước, khoảng 1 phút.</p>
        <ol className="mt-6 space-y-3">
          <StepCard n={1} done title="Cài vào màn hình chính">
            {isStandalone() ? 'Đã xong — Orbit đang chạy như một app.' : 'Đang dùng thử trên trình duyệt.'}
          </StepCard>
          <StepCard
            n={2}
            done={!!plan}
            title={`Kế hoạch ${formatMonthShort(month)} trong 1 phút`}
            action={
              <Button variant={plan ? 'secondary' : 'primary'} onClick={() => ui.push({ name: 'plan', month })} data-testid="onboarding-plan">
                {plan ? 'Xem lại kế hoạch' : 'Lập kế hoạch'}
              </Button>
            }
          >
            Thu nhập dự kiến, khoản cố định, mục tiêu tiết kiệm. Orbit tính ra tiền linh hoạt và hạn mức mỗi ngày.
          </StepCard>
          <StepCard
            n={3}
            done={false}
            title="Ghi khoản đầu tiên"
            action={
              <Button onClick={finish} data-testid="onboarding-start">
                Bắt đầu ghi
              </Button>
            }
          >
            Gõ số trên bàn phím của app rồi chạm danh mục là lưu. Gõ 35 nghĩa là 35.000đ.
          </StepCard>
        </ol>
        {!plan && (
          <p className="mt-4 text-center text-[13px] text-muted">Có thể lập kế hoạch sau ở tab Tổng quan.</p>
        )}
      </div>
    </div>
  );
}
