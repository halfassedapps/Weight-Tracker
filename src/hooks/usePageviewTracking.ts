import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { countPageview } from '../lib/goatcounter/tracker';
import { LS_GIST_PAT_KEY } from './useAuth';

// Read straight from localStorage rather than useAuth: that resolves through
// a query, so isAdmin is briefly false on the first render of every load and
// would count the owner's own visit.
function isOwnerBrowser() {
  try {
    return !!localStorage.getItem(LS_GIST_PAT_KEY);
  } catch {
    return false;
  }
}

/** Counts a page view on every route change, except for the logged-in owner. */
export function usePageviewTracking() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (isOwnerBrowser()) return;
    void countPageview(pathname);
  }, [pathname]);
}
