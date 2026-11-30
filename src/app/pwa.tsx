import { type ReactNode, createContext, useCallback, useContext, useMemo, useRef } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

interface PwaState {
  /** Có bản mới đã tải về, chờ người dùng bấm "Cập nhật" (không tự tải lại giữa lúc đang nhập). */
  needRefresh: boolean;
  offlineReady: boolean;
  applyUpdate: () => void;
  checkForUpdate: () => void;
}

const PwaContext = createContext<PwaState>({
  needRefresh: false,
  offlineReady: false,
  applyUpdate: () => {},
  checkForUpdate: () => {},
});

export function PwaProvider({ children }: { children: ReactNode }) {
  const registration = useRef<ServiceWorkerRegistration | undefined>(undefined);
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
  });
  const checkForUpdate = useCallback(() => {
    registration.current?.update().catch(() => undefined);
  }, []);
  const applyUpdate = useCallback(() => void updateServiceWorker(true), [updateServiceWorker]);
  const value = useMemo(
    () => ({ needRefresh, offlineReady, applyUpdate, checkForUpdate }),
    [needRefresh, offlineReady, applyUpdate, checkForUpdate],
  );
  return <PwaContext.Provider value={value}>{children}</PwaContext.Provider>;
}

export function usePwa(): PwaState {
  return useContext(PwaContext);
}
