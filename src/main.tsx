import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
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
