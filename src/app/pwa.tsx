import { type ReactNode, createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

interface PwaState {
  /** Có bản mới đã tải về, chờ người dùng bấm "Cập nhật" (không tự tải lại giữa lúc đang nhập). */
  needRefresh: boolean;
  /**
   * Bản mới đã nắm quyền vì người dùng bấm "Cập nhật" ở cửa sổ khác. Cửa sổ này không tự tải lại (có thể đang nhập dở);
   * "Cập nhật" ở đây chỉ còn là tải lại.
   */
  reloadReady: boolean;
  offlineReady: boolean;
  applyUpdate: () => void;
  checkForUpdate: () => void;
}

const PwaContext = createContext<PwaState>({
  needRefresh: false,
  reloadReady: false,
  offlineReady: false,
  applyUpdate: () => {},
  checkForUpdate: () => {},
});

export function PwaProvider({ children }: { children: ReactNode }) {
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined);
  // Cửa sổ này đã bấm "Cập nhật": chỉ cửa sổ đó tự tải lại khi service worker mới nắm quyền.
  const clicked = useRef(false);
  const [reloadReady, setReloadReady] = useState(false);
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, r) {
      registration.current = r;
    },
    onRegisterError(error) {
      console.warn('Không đăng ký được service worker', error);
    },
    // Không có hàm này thì vite-plugin-pwa tải lại mọi cửa sổ đã hiện "Có bản mới" khi bản mới nắm quyền.
    onNeedReload() {
      if (clicked.current) location.reload();
      else setReloadReady(true);
    },
  });
  const checkForUpdate = useCallback(() => {
    registration.current?.update().catch(() => undefined);
  }, []);
  const applyUpdate = useCallback(() => {
    if (reloadReady) {
      location.reload();
      return;
    }
    clicked.current = true;
    void updateServiceWorker(true);
  }, [reloadReady, updateServiceWorker]);
  const value = useMemo(
    () => ({ needRefresh, reloadReady, offlineReady, applyUpdate, checkForUpdate }),
    [needRefresh, reloadReady, offlineReady, applyUpdate, checkForUpdate],
  );
  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>;
}

export function usePwa(): PwaState {
  return useContext(PwaContext);
}
