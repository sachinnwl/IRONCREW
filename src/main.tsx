import { Capacitor } from '@capacitor/core';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import 'leaflet/dist/leaflet.css';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

if (import.meta.env.PROD) {
  if (Capacitor.isNativePlatform()) {
    // Native APKs ship all assets locally on-device. Any lingering SW from an
    // older APK would serve stale cached UI bundles after an update.
    if ('serviceWorker' in navigator) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      Promise.all([
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => Promise.all(regs.map((r) => r.unregister()))),
        'caches' in window
          ? caches
              .keys()
              .then((keys) =>
                Promise.all(
                  keys.filter((k) => k.startsWith('workbox-')).map((k) => caches.delete(k)),
                ),
              )
          : Promise.resolve([]),
      ])
        .then(([unregs]) => {
          const cleared = Array.isArray(unregs) && unregs.some(Boolean);
          if ((hadController || cleared) && !sessionStorage.getItem('ic_sw_cleared_v1')) {
            sessionStorage.setItem('ic_sw_cleared_v1', '1');
            window.location.reload();
          }
        })
        .catch(() => {});
    }
  } else {
    registerSW({ immediate: true });
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
