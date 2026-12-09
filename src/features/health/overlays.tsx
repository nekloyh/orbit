/**
 * Trang và bảng của tracker Sức khỏe cho src/app/Overlays.tsx (D-120). Vỏ app chỉ giữ một lệnh tải cho cả ba (gói chính
 * còn chỗ dưới trần 160 kB); mỗi màn vẫn là gói riêng, tải lúc mở hoặc tải sẵn khi HealthShell rảnh (`prefetchHealthPages`).
 */
import { lazy } from 'react';
import type { PageRoute, SheetRoute } from '../../app/ui';

const loadSession = () => import('./SessionPage');
const loadImport = () => import('./ImportPage');
const loadQuickLog = () => import('./QuickLogSheet');

const SessionPage = lazy(() => loadSession().then((m) => ({ default: m.SessionPage })));
const ImportPage = lazy(() => loadImport().then((m) => ({ default: m.ImportPage })));
const QuickLogSheet = lazy(() => loadQuickLog().then((m) => ({ default: m.QuickLogSheet })));

/** Tải sẵn ba màn để lần mở đầu (Bắt đầu buổi, Nhập lịch, nút +) không chờ; lỗi thì bỏ qua, mở màn sẽ tải lại. */
export function prefetchHealthPages(): void {
  for (const load of [loadSession, loadImport, loadQuickLog]) void load().catch(() => undefined);
}

export type HealthPageRoute = Extract<PageRoute, { name: 'health-session' | 'health-import' }>;
export type HealthSheetRoute = Extract<SheetRoute, { name: 'health-quick-log' }>;

export function HealthPage({ route, onBack }: { route: HealthPageRoute; onBack: () => void }) {
  return route.name === 'health-session' ? <SessionPage sessionId={route.sessionId} onBack={onBack} /> : <ImportPage onBack={onBack} />;
}

export function HealthSheet({ onClose }: { route: HealthSheetRoute; onClose: () => void }) {
  return <QuickLogSheet onClose={onClose} />;
}
