/*!
 * Foliora Flipbook — Personal 3D Library & Flipbook Reader
 * Copyright (c) 2026 Mansurul Hakim Shakib <mansurulhakim@gmail.com>
 * All rights reserved.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { FOLIORA_COPYRIGHT } from './constants/copyright';
import './index.css';
import App from './App.tsx';

// Hard-embed immutable author & copyright metadata into the runtime bundle
if (typeof window !== 'undefined') {
  Object.defineProperty(window, '__FOLIORA_COPYRIGHT__', {
    value: FOLIORA_COPYRIGHT,
    writable: false,
    configurable: false,
    enumerable: true,
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// Register offline PWA Service Worker in production builds
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // Non-fatal if SW is blocked in private browsing
    });
  });
}
