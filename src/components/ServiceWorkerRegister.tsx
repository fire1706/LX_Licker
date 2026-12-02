'use client';

import { useEffect } from 'react';

/** Registers /sw.js so browsers offer "Install app" / "Add to Home screen". */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
    navigator.serviceWorker.register('/sw.js').catch(err => console.warn('Service worker not registered', err));
  }, []);
  return null;
}
