import React from 'react';
import { createRoot } from 'react-dom/client';
import '@pixospritz/ui/styles.css';
import './index.css';
import App from './App';
import { installTauriDesktopBridge } from '../../player-desktop/src/tauriBridge.js';

installTauriDesktopBridge();

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

if (
  import.meta.env.PROD &&
  typeof window !== 'undefined' &&
  !window.pixosDesktop?.isDesktop &&
  'serviceWorker' in navigator
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Offline caching is a progressive enhancement; ignore registration errors in restricted frames.
    });
  });
}
