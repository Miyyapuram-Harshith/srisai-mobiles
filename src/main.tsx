import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { AppProvider } from './context/AppContext.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'

// Use a local placeholder if a remote catalog image becomes unavailable.
document.addEventListener('error', ({ target }) => {
  if (!(target instanceof HTMLImageElement) || target.src === location.origin + '/logo.jpg') return;
  target.removeAttribute('srcset');
  target.src = '/logo.jpg';
}, true);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <AppProvider>
        <App />
      </AppProvider>
    </ErrorBoundary>
  </StrictMode>,
)
