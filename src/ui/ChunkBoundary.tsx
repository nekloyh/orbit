import { Component, type ReactNode } from 'react';
import { isChunkLoadError } from '../app/errors';
import { Button } from './controls';
import { Sheet } from './Sheet';

/**
 * Gói trang tải lỗi (mất mạng khi app chưa có bộ nhớ offline): báo trong một bảng, không làm trắng app. Lỗi khác (lỗi mã,
 * dữ liệu hỏng) không phải chuyện mạng: ném tiếp lên lớp bắt lỗi ở gốc, màn "Orbit gặp lỗi" có Tải lại và Sao lưu dữ liệu.
 */
export class ChunkBoundary extends Component<{ onClose: () => void; children: ReactNode }, { error: unknown; failed: boolean }> {
  state = { error: null as unknown, failed: false };
  static getDerivedStateFromError(error: unknown) {
    return { error, failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    if (!isChunkLoadError(this.state.error)) throw this.state.error;
    return (
      <Sheet
        title="Chưa mở được trang"
        onClose={this.props.onClose}
        footer={
          <Button block onClick={() => location.reload()}>
            Tải lại app
          </Button>
        }
      >
        <p className="chu m-0">Phần này chưa có trong bộ nhớ của máy và không tải được. Kiểm tra mạng rồi tải lại app; dữ liệu không mất.</p>
      </Sheet>
    );
  }
}
