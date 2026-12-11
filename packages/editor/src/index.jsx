/*
 * Entry point for the PixoSpritz editor.  This file mounts
 * the App component on the document body and applies global
 * styles.
 */
import React from 'react';
import ReactDOM from 'react-dom/client';

// Design tokens: single source of truth (Forge theme, achromatic primary).
import './design-system/design-system.css';
import '@pixospritz/ui/styles.css';

import './index.css';
import './shared/editor-styles.css';
import App from './app.jsx';
import { ToastProvider } from './shared/components/Toast.jsx';

// Create root container if it doesn't exist
let rootElement = document.getElementById('root');
if (!rootElement) {
  rootElement = document.createElement('div');
  rootElement.id = 'root';
  document.body.appendChild(rootElement);
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ToastProvider>
      <App />
    </ToastProvider>
  </React.StrictMode>
);

// Best-effort offline service worker registration (ignores disallowed/incognito contexts).
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      // Service workers may be disabled by browser policy or embedded contexts; ignore.
    });
  });
}
