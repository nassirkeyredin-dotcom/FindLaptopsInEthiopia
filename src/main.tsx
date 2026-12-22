import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { applyTheme } from './lib/theme';

applyTheme();
import App from './App';
import { StoreProvider } from './lib/store';
import { LoginGate } from './components/LoginGate';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <LoginGate>
      <StoreProvider>
        <App />
      </StoreProvider>
    </LoginGate>
  </StrictMode>,
);

// Installable app support (only on a real https host; skipped inside sandboxed previews).
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.self === window.top) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
