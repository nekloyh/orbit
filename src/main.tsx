import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './app/App';
import { initBackButton } from './app/backStack';
import { initDebug } from './app/debug';
import { installErrorHandlers } from './app/errors';
import { ErrorBoundary } from './ui/ErrorBoundary';

initDebug();
installErrorHandlers();
initBackButton();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
