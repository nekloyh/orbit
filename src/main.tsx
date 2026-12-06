import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './app/App';
import { initBackButton } from './app/backStack';
import { initDebug } from './app/debug';

function start() {
  initDebug();
  initBackButton();
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

// Bộ thử v0.17 (C7b, C7c): bản native cài đầu đo trước khi app mở IndexedDB. Bản web bỏ hẳn nhánh này lúc build (MODE là
// hằng), nên không có chunk nào của bộ thử dính vào gói khởi đầu. Nạp động (không nhập tĩnh) vì nhập tĩnh làm bộ gói kéo
// các module dùng chung của màn Phép thử máy vào gói khởi đầu dù nhánh đã bị bỏ.
if (import.meta.env.MODE === 'native') {
  import('./app/labProbe').then(
    (m) => {
      m.installColdStartProbe();
      m.installSaveProbe();
      start();
    },
    () => start(),
  );
} else {
  start();
}
