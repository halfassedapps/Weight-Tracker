import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchVisitorStats } from '../lib/goatcounter/stats';
import { safeGetJSON, safeRemoveItem, safeSetJSON } from '../lib/storage';

const LS_TOKEN_KEY = 'weight-tracker-v2:goatcounterToken';

/** The read-only GoatCounter API token, kept in this browser only. */
export function useGoatCounterToken() {
  const [token, setTokenState] = useState<string | null>(() => safeGetJSON<string>(LS_TOKEN_KEY));
  const setToken = (next: string | null) => {
    setTokenState(next);
    if (next) safeSetJSON(LS_TOKEN_KEY, next);
    else safeRemoveItem(LS_TOKEN_KEY);
  };
  return { token, setToken };
}

export function useVisitorStats(token: string | null, days: number) {
  return useQuery({
    queryKey: ['goatcounter', 'stats', days, token],
    queryFn: () => fetchVisitorStats(token!, days),
    enabled: !!token,
    staleTime: 60_000,
    retry: false,
  });
}
