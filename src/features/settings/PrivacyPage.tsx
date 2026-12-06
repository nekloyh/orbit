/**
 * Chính sách quyền riêng tư trong vỏ native (M-15, bộ thử v0.17): trang tĩnh public/privacy.html nằm trong khung của một
 * trang chồng, để nút Quay lại đóng trang như mọi trang khác. Rời app sang privacy.html thì JS của app không còn chạy,
 * nút Quay lại của Android không làm gì (kiểm trên máy ảo). Bản web mở trang đó ở thẻ mới.
 */
import { Page } from '../../ui/Page';

export function PrivacyPage({ onBack }: { onBack: () => void }) {
  return (
    <Page title="Quyền riêng tư" onBack={onBack}>
      <iframe title="Chính sách quyền riêng tư" src={`${import.meta.env.BASE_URL}privacy.html`} className="h-[calc(100dvh-140px)] w-full border-0" />
    </Page>
  );
}
