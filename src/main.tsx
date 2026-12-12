import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { appContainer } from '@/application/container';
import App from '@/presentation/App';
import { ErrorBoundary } from '@/presentation/components/common/ErrorBoundary';
import { ThemeProvider } from '@/presentation/context/ThemeContext';
import { WorkspaceProvider } from '@/presentation/context/WorkspaceContext';
import './index.css';

// Cleanly release dedicated Web Worker resources on page teardown
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => {
    appContainer.computeEngine.dispose();
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <ErrorBoundary>
        <WorkspaceProvider>
          <App />
        </WorkspaceProvider>
      </ErrorBoundary>
    </ThemeProvider>
  </StrictMode>
);
