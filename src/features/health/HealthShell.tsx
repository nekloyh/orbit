/**
 * Tracker Sức khỏe (D-120, SPEC-v0.14 §6.2): 4 tab Hôm nay · Lịch · Tiến bộ · Kế hoạch, nút + ở giữa mở Ghi nhanh (cân nặng).
 * Tải sau trong gói riêng (src/app/App.tsx, Main); vỏ app không nhập tĩnh gì của thư mục này (trần 160 kB gzip).
 *
 * ── Cho người làm các màn còn lại ──────────────────────────────────────────────────────────────────────────────────
 * KHO (./store.ts). Đọc bằng hook, ghi bằng `healthStore` (mọi lệnh ghi trả Promise; lỗi bộ nhớ là HealthWriteError, dữ liệu
 * sai là HealthDataError; nút Lưu dùng useOnce của src/app/once.ts để giữ màn và báo "Chưa lưu được").
 *   useHealth(): { ready, plan: StoredPlan | null, sessions: Session[], activeSession: Session | null,
 *                  metrics: BodyMetric[] (mới nhất trước), setups: MachineSetup[], storageError }
 *     StoredPlan = { id, plan: Plan, importedAt, active }. `sessions` là mọi buổi của lịch đang dùng, kể cả buổi đang tập.
 *     HealthShell gọi useHealth một lần và truyền xuống mỗi tab qua props `health` (HealthTabProps ở ./nav.ts).
 *   healthStore: activePlan() · plans() · savePlan(plan, { activate }) · activatePlan(id) · deletePlan(id)
 *     · sessions(planId) · currentSession() · startSession(planId, next, readiness, today) · updateSession(session)
 *     · finishSession(id, note?) · discardSession(id) · deleteSession(id) · metrics() · addMetric({ date, kg }) · deleteMetric(id)
 *     · setups() · saveSetup(exercise, values) · exportAll() · importAll(json) · clearAll()
 *   Luật thuần (src/domain/health): nextSession, swapTarget, cycleProgress, formatTarget, formatLoad (engine.ts); parsePlan,
 *   resolveImages, comparePlans (plan.ts); buildPrompt, fixRequest, exportLog (texts.ts); chữ và phép tính nhỏ cho giao
 *   diện ở view.ts (sessionSummary, painChipLabel, setupText, parseKg, formatKg, exerciseSvg…).
 * MÀU (src/index.css). Tracker này không dùng Trăng, Nắng (vàng). Khối đầu tab: <TabScroll tone={HEALTH_TONE}> (./tone.ts: lớp hero-suc-khoe,
 *   band-top-cuc-quang, nen-cuc-quang-tren), hàng tên: <TrackerHeader name="Sức khỏe" tone="cuc-quang" />. Token:
 *   cuc-quang #7ED3B2 (nút +, hình tô: bg-cuc-quang), cuc-quang-nhat #DDF2E8 (nền nhấn nhẹ), cuc-quang-nen #E3F4EC (mép trên
 *   khối đầu, HEALTH_TOP ở ./tone.ts), chữ và thanh tiến độ màu thu #0F7553 (text-thu, ProgressBar tone="good").
 *   Chữ Đêm, nền đất, đỏ Sao Hỏa (lỗi, xóa) như cả app. Thang chữ PRODUCT.md §8 (src/ui/typeScale.test.ts chặn cỡ lạ).
 * MỞ TRANG, BẢNG (./nav.ts): openSession(ui, sessionId) · openImport(ui) · openQuickLog(ui); `ui` là useUI(). Trang đăng ký ở
 *   src/app/ui.tsx (PageRoute 'health-session', 'health-import'; SheetRoute 'health-quick-log') và src/app/Overlays.tsx.
 *   Bảng chỉ dùng trong một màn (như RegionSheet) thì vẽ tại chỗ bằng <Sheet>, không cần route. Hình bài: <ExerciseThumb>.
 * CHỖ GIỮ CHỖ, cần thay phần thân (giữ tên export và props):
 *   LichScreen.tsx     tab Lịch: buổi đã tập và buổi sắp tới theo tuần (schedule.weekdays), chạm xem nhật ký một buổi.
 *   TienBoScreen.tsx   tab Tiến bộ: mức tạ từng bài qua các buổi, cân nặng, cycleProgress.
 *   KeHoachScreen.tsx  tab Kế hoạch: lịch đang dùng, lời nhắc mẫu cho Claude, Nhập lịch (openImport), chép nhật ký (exportLog).
 *   SessionPage.tsx    màn Đang tập: mỗi bài một màn, tích hiệp (updateSession), nghỉ, đổi bài (swapTarget), xong buổi.
 *   ImportPage.tsx     Nhập lịch tập: dán chữ / chọn file → parsePlan → lỗi theo tên buổi, bài → savePlan.
 * Đã làm đủ: HomNayScreen, QuickLogSheet, RegionSheet, ExerciseThumb, StorageNotice. Dữ liệu mẫu: mở app với
 *   `?suckhoe-demo=1` khi đang ở tracker Sức khỏe và kho còn trống (./devSeed.ts). e2e: e2e/suc-khoe.spec.ts.
 * ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 */
import { useEffect, useState } from 'react';
import { useThemeColor } from '../../app/hooks';
import { useBackClose } from '../../app/backStack';
import { useUI } from '../../app/ui';
import type { Readiness } from '../../domain/health/types';
import { BottomNav, type NavTab } from '../../ui/BottomNav';
import { PAPER } from '../../ui/theme';
import { HomNayScreen } from './HomNayScreen';
import { KeHoachScreen } from './KeHoachScreen';
import { LichScreen } from './LichScreen';
import { type HealthTab, openQuickLog } from './nav';
import { useHealth } from './store';
import { TienBoScreen } from './TienBoScreen';
import { HEALTH_FAB, HEALTH_TOP } from './tone';

const TABS: NavTab<HealthTab>[] = [
  { id: 'homnay', label: 'Hôm nay', icon: 'today' },
  { id: 'lich', label: 'Lịch', icon: 'calendar' },
  { id: 'tienbo', label: 'Tiến bộ', icon: 'stats' },
  // Tờ lịch có dòng chữ: lịch tập Claude soạn.
  { id: 'kehoach', label: 'Kế hoạch', icon: 'ledger' },
];

/** `?suckhoe-demo=1`: gieo dữ liệu mẫu (kho trống mới gieo), rồi bỏ tham số khỏi địa chỉ để tải lại không gieo nữa. */
function useDemoSeed(today: string) {
  useEffect(() => {
    const url = new URL(location.href);
    if (url.searchParams.get('suckhoe-demo') !== '1') return;
    url.searchParams.delete('suckhoe-demo');
    history.replaceState(history.state, '', url);
    void import('./devSeed').then((m) => m.seedDemo(today)).catch((e: unknown) => console.error('Orbit: không gieo được dữ liệu mẫu', e));
  }, [today]);
}

export function HealthShell() {
  const ui = useUI();
  const [tab, setTab] = useState<HealthTab>('homnay');
  // Câu trả lời "Hôm nay thấy thế nào?" sống ở đây để đổi tab rồi quay lại không mất.
  const [readiness, setReadiness] = useState<Readiness>({ kind: 'khỏe' });
  const health = useHealth();
  // Tab nào cũng mở đầu bằng khối Cực quang; chỉ trang chồng (nền trắng) đổi thanh trạng thái sang trắng.
  useThemeColor(ui.pages.length === 0 ? HEALTH_TOP : PAPER);
  // D-75: Quay lại của Android ở tab khác thì về Hôm nay; ở Hôm nay mới thoát app.
  useBackClose(() => setTab('homnay'), tab !== 'homnay');
  useDemoSeed(ui.today);
  // Thông báo và tên tab khi giữ ngón tay đổi màu Cực quang khi đang ở tracker này (src/index.css, không dùng vàng).
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.tracker = 'health';
    return () => {
      delete root.dataset.tracker;
    };
  }, []);
  // Tải sẵn Đang tập, Nhập lịch, Ghi nhanh khi tracker đã vẽ xong: chạm Bắt đầu buổi lần đầu không phải chờ tải gói.
  useEffect(() => {
    const id = window.setTimeout(() => void import('./overlays').then((m) => m.prefetchHealthPages()).catch(() => undefined), 1500);
    return () => window.clearTimeout(id);
  }, []);

  const props = { health, goTab: setTab };
  return (
    <>
      <div className="relative min-h-0 flex-1" data-testid="health-shell">
        {tab === 'homnay' && <HomNayScreen {...props} readiness={readiness} onReadiness={setReadiness} />}
        {tab === 'lich' && <LichScreen {...props} />}
        {tab === 'tienbo' && <TienBoScreen {...props} />}
        {tab === 'kehoach' && <KeHoachScreen {...props} />}
      </div>
      <BottomNav tabs={TABS} active={tab} onTab={setTab} fab={{ label: 'Ghi nhanh', onClick: () => openQuickLog(ui), testId: 'fab-health', toneClass: HEALTH_FAB }} />
    </>
  );
}
