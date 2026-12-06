/**
 * Lớp bắt lỗi ở gốc (v0.16.3): một lỗi khi vẽ giao diện không làm trắng app. Màn "Orbit gặp lỗi" có Tải lại và Sao lưu dữ
 * liệu, để người dùng giữ được dữ liệu dù giao diện hỏng. Không bao giờ khuyên cài lại app (xóa app trên iPhone là mất dữ liệu).
 * Phần sao lưu (src/ui/CrashBackup.tsx) tải riêng để gói chính còn chỗ; chưa tải xong hay không tải được thì nút sao lưu tắt.
 */
import { Component, type ErrorInfo, type ReactNode, Suspense, lazy } from 'react';
import { Button } from './controls';

const CrashBackup = lazy(() => import('./CrashBackup').then((m) => ({ default: m.CrashBackup })));

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error('Orbit gặp lỗi khi vẽ giao diện', error, info.componentStack);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="pt-safe pb-home fixed inset-0 z-[60] flex flex-col bg-giay px-4" role="alert" data-testid="crash-screen">
        <div className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-3">
          <h1 className="ten-man m-0">Orbit gặp lỗi</h1>
          <p className="m-0 text-[15px] leading-[22px]">Dữ liệu vẫn nằm trên máy. Tải lại để dùng tiếp. Nếu lỗi lặp lại, sao lưu dữ liệu trước.</p>
          <div className="mt-3 flex flex-col gap-2">
            <Button block onClick={() => location.reload()}>
              Tải lại
            </Button>
            <BackupSlot />
          </div>
        </div>
      </div>
    );
  }
}

const waiting = (
  <Button block variant="secondary" disabled>
    Sao lưu dữ liệu
  </Button>
);

/** Phần sao lưu tải không được thì giữ nút tắt, màn lỗi vẫn đứng. */
class BackupSlot extends Component<object, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) return waiting;
    return (
      <Suspense fallback={waiting}>
        <CrashBackup />
      </Suspense>
    );
  }
}
