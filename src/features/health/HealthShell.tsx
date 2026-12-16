/**
 * Tracker Sức khỏe (D-120, SPEC-v0.14 §6.2): 4 tab Hôm nay · Lịch · Tiến bộ · Kế hoạch, nút + ở giữa mở Ghi nhanh (cân nặng).
 * Tải sau trong gói riêng (src/app/App.tsx, Main); vỏ app không nhập tĩnh gì của thư mục này (trần 160 kB gzip).
 *
 * ── Bản đồ cho người sửa ───────────────────────────────────────────────────────────────────────────────────────────
 * KHO (./store.ts). Đọc bằng hook, ghi bằng `healthStore` (mọi lệnh ghi trả Promise và xếp hàng nối tiếp; lỗi bộ nhớ là
 * HealthWriteError, dữ liệu sai là HealthDataError; nút Lưu dùng useOnce của src/app/once.ts để giữ màn và báo "Chưa lưu được").
 *   useHealth(): { ready, plan, plans, sessions, history, scope, current, activeSession, metrics, setups, storageError }
 *     `sessions`: buổi của lịch đang dùng, kể cả buổi đang tập. `history` + `scope`: buổi đã xong của MỌI lịch, đưa cho luật
 *     (nextSession, swapTarget, cycleProgress tự lọc theo scope.planId). HealthShell gọi useHealth một lần và truyền xuống mỗi
 *     tab qua props `health` (HealthTabProps ở ./nav.ts); màn không đọc kho lúc vẽ (healthStore.plans()…), chỉ đọc `health`.
 *   healthStore: savePlan · activatePlan · deletePlan · startSession · updateCurrent(id, fn) (màn Đang tập sửa buổi qua lệnh
 *     này) · finishSession · discardSession · deleteSession · addMetric · deleteMetric · saveSetup · exportAll · importAll · clearAll.
 *   Luật thuần ở src/domain/health: engine.ts (đề bài, năm luật), plan.ts (bộ đọc lịch), sessionView.ts (màn Đang tập),
 *   progress.ts (Lịch, Tiến bộ), planView.ts (Kế hoạch, Nhập lịch), texts.ts (lời nhắc, nhật ký cho Claude), view.ts.
 * MÀU (src/index.css). Tracker này không dùng Trăng, Nắng (vàng). Khối đầu tab: <TabScroll tone={HEALTH_TONE}> (./tone.ts),
 *   hàng đầu: <TrackerHeader /> (ba vòng nhỏ, D-129). Token: cuc-quang #7ED3B2, cuc-quang-nhat #DDF2E8 (nền nhấn
 *   nhẹ), cuc-quang-nen #E3F4EC (HEALTH_TOP), chữ và thanh tiến độ màu thu #0F7553. Chữ Đêm, nền đất, đỏ Sao Hỏa (lỗi, xóa)
 *   như cả app. Thang chữ PRODUCT.md §8 (src/ui/typeScale.test.ts chặn cỡ lạ).
 * CÁC MÀN. HomNayScreen (đề bài hôm nay, sẵn sàng, Bắt đầu / Tiếp tục buổi) · LichScreen (vòng chu kỳ, buổi theo tuần, nhật ký
 *   một buổi: history/) · CycleEndScreen (Hết vòng chu kỳ, D-131: hiện một lần mỗi chu kỳ, cờ UI_KEYS.cycleEnd) · TienBoScreen (tượng cơ thể và % hồi phục: figure/, mức tạ từng bài, kỷ lục, cân nặng) · KeHoachScreen (lịch đang dùng, lời nhắc cho Claude, chép
 *   nhật ký, lịch cũ: plan/) · SessionPage (Đang tập, mỗi bài một màn: session/) · ImportPage (Nhập lịch: dán chữ hoặc chọn
 *   file) · QuickLogSheet (cân nặng, nút +) · HealthBackup (mục Sức khỏe của trang Sao lưu: số đếm, nhập file Sức khỏe cũ).
 * MỞ TRANG, BẢNG (./nav.ts): openSession(ui, sessionId) · openImport(ui) · openQuickLog(ui); trang đăng ký ở src/app/ui.tsx và
 *   src/app/Overlays.tsx. Bảng chỉ dùng trong một màn thì vẽ tại chỗ bằng <Sheet>, không cần route.
 * Dữ liệu mẫu: mở app với `?suckhoe-demo=1` khi đang ở tracker Sức khỏe và kho còn trống (./devSeed.ts). e2e: e2e/suc-khoe*.spec.ts.
 * ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
 */
import { useEffect, useMemo, useState } from 'react';
import { useThemeColor } from '../../app/hooks';
import { useBackClose } from '../../app/backStack';
import { useTrackerStatusWriter } from '../../app/trackerStatus';
import { useUI } from '../../app/ui';
import { UI_KEYS } from '../../db/healthKeys';
import { cycleHero } from '../../domain/health/progress';
import { healthLine } from '../../domain/health/todayStatus';
import type { Muscle, Readiness } from '../../domain/health/types';
import { BottomNav, type NavTab } from '../../ui/BottomNav';
import { GROUND } from '../../ui/theme';
import { CycleEndScreen } from './CycleEndScreen';
import { HomNayScreen } from './HomNayScreen';
import { KeHoachScreen } from './KeHoachScreen';
import { LichScreen } from './LichScreen';
import { type HealthTab, openQuickLog } from './nav';
import { ExportLogSheet } from './plan/ExportLogSheet';
import { useHealth } from './store';
import { TienBoScreen } from './TienBoScreen';
import { HEALTH_FAB, HEALTH_TOP } from './tone';

const TABS: NavTab<HealthTab>[] = [
  { id: 'homnay', label: 'Hôm nay', icon: 'today' },
  { id: 'lich', label: 'Lịch', icon: 'calendar' },
  { id: 'tienbo', label: 'Tiến bộ', icon: 'stats' },
  // Bìa kẹp có dấu tích: lịch tập Claude soạn (D-129: không dùng lại tờ sổ của Giao dịch).
  { id: 'kehoach', label: 'Kế hoạch', icon: 'plan' },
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

/** "Tập sớm" đã lưu trên máy (HomNayScreen ghi), hoặc null. */
function readEarly(): string | null {
  try {
    return localStorage.getItem(UI_KEYS.early);
  } catch {
    return null;
  }
}

/** Mã lịch đã xem "Hết vòng chu kỳ" (D-131), hoặc null. */
function readCycleEnd(): string | null {
  try {
    return localStorage.getItem(UI_KEYS.cycleEnd);
  } catch {
    return null;
  }
}

export function HealthShell() {
  const ui = useUI();
  const [tab, setTab] = useState<HealthTab>('homnay');
  // Nhóm cơ mở sẵn ở Tiến bộ khi tới từ dòng hồi phục của Hôm nay (D-130); đổi tab cách khác thì bỏ.
  const [focus, setFocus] = useState<Muscle | null>(null);
  const goTab = (t: HealthTab) => {
    setFocus(null);
    setTab(t);
  };
  // Câu trả lời "Hôm nay thấy thế nào?" sống ở đây để đổi tab rồi quay lại không mất.
  const [readiness, setReadiness] = useState<Readiness>({ kind: 'khỏe' });
  const health = useHealth();
  // Tab nào cũng mở đầu bằng khối Cực quang; trang chồng (Nền đất, D-133) đổi thanh trạng thái sang Nền đất.
  useThemeColor(ui.pages.length === 0 ? HEALTH_TOP : GROUND);
  // D-75: Quay lại của Android ở tab khác thì về Hôm nay; ở Hôm nay mới thoát app.
  useBackClose(() => goTab('homnay'), tab !== 'homnay');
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

  // Vòng nhỏ của Sức khỏe ở hàng đầu (D-129): buổi đã tập của chu kỳ, và hôm nay có buổi chưa tập, như trạng thái của Hôm nay.
  // Cùng hàm với lượt tính lúc rảnh của vỏ app (healthLine), nên hai nơi ghi cùng một số.
  // "Tập sớm" nằm ngoài kho (localStorage, HomNayScreen ghi): Hôm nay báo lên khi vừa chạm để tính lại ngay.
  const [early, setEarly] = useState(readEarly);
  const today = ui.today;
  const status = useMemo(() => (health.ready ? healthLine(health.plan, health.sessions, today, early) : null), [health, today, early]);
  useTrackerStatusWriter('health', status);

  // Hết vòng chu kỳ (D-131): đủ buổi của lịch đang dùng thì hiện một lần, khi không có trang chồng nào (vừa lưu buổi cuối, trang
  // Đang tập đóng lại thì hiện). Đã xem thì ghi mã lịch; chạm vòng ở tab Lịch mở lại. "Gửi nhật ký cho Claude" mở bảng Chép nhật ký.
  const [seenEnd, setSeenEnd] = useState(readCycleEnd);
  const [reopen, setReopen] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const stored = health.plan;
  const finished = useMemo(() => (health.ready && stored ? cycleHero(stored.plan, health.sessions).finished : false), [health.ready, stored, health.sessions]);
  const showEnd = finished && stored !== null && ui.pages.length === 0 && (reopen || seenEnd !== stored.id);
  const closeEnd = () => {
    if (!stored) return;
    try {
      localStorage.setItem(UI_KEYS.cycleEnd, stored.id);
    } catch {
      // Bộ nhớ đầy hay bị chặn: lần mở sau hiện lại, không sao.
    }
    setSeenEnd(stored.id);
    setReopen(false);
  };

  const props = { health, goTab };
  return (
    <>
      <div className="relative min-h-0 flex-1" data-testid="health-shell">
        {tab === 'homnay' && (
          <HomNayScreen
            {...props}
            readiness={readiness}
            onReadiness={setReadiness}
            onEarly={setEarly}
            onRecovery={(m) => {
              setFocus(m);
              setTab('tienbo');
            }}
          />
        )}
        {tab === 'lich' && <LichScreen {...props} onCycleEnd={() => setReopen(true)} />}
        {tab === 'tienbo' && <TienBoScreen {...props} focus={focus} early={early} />}
        {tab === 'kehoach' && <KeHoachScreen {...props} />}
      </div>
      <BottomNav tabs={TABS} active={tab} onTab={goTab} fab={{ label: 'Ghi nhanh', onClick: () => openQuickLog(ui), testId: 'fab-health', toneClass: HEALTH_FAB }} />
      {showEnd && stored && (
        <CycleEndScreen
          plan={health.livePlan ?? stored.plan}
          sessions={health.sessions}
          onClose={closeEnd}
          onSend={() => {
            closeEnd();
            setLogOpen(true);
          }}
        />
      )}
      <ExportLogSheet open={logOpen} onClose={() => setLogOpen(false)} />
    </>
  );
}
