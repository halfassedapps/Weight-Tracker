// Counts page views with GoatCounter (cookie-free, no IPs stored). The app is
// a single-page app, so GoatCounter's own on-load count only ever sees the
// landing page; each route change is counted by hand through this module.
// The script is only loaded once something is actually counted, which means
// it never loads for the owner (see usePageviewTracking).
import { GOATCOUNTER_URL } from './config';

interface GoatCounterWindow {
  goatcounter?: { count?: (vars: { path: string; referrer?: string }) => void };
}

let scriptReady: Promise<void> | null = null;
let counted = false;

function loadScript(): Promise<void> {
  scriptReady ??= new Promise((resolve) => {
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://gc.zgo.at/count.js';
    s.dataset.goatcounter = `${GOATCOUNTER_URL}/count`;
    s.dataset.goatcounterSettings = JSON.stringify({ no_onload: true });
    // An ad blocker blocking this is the visitor's choice: resolve, count nothing.
    s.onload = () => resolve();
    s.onerror = () => resolve();
    document.head.append(s);
  });
  return scriptReady;
}

/** `path` is the route (e.g. "/bp"), without the deploy base path. */
export async function countPageview(path: string): Promise<void> {
  // Dev servers and local previews aren't visitors.
  if (!import.meta.env.PROD) return;
  await loadScript();
  // Only the landing view has a real referrer; every later in-app navigation
  // would otherwise repeat the original one (count.js defaults to
  // document.referrer), so those pass an explicit empty referrer.
  (window as GoatCounterWindow).goatcounter?.count?.(counted ? { path, referrer: '' } : { path });
  counted = true;
}
