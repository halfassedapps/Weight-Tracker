// Reads visit stats back from GoatCounter's API (CORS allows browser calls).
// A read-only API token is the only credential; GoatCounter rate-limits to a
// few requests a second, so the calls run one after another.
import { GOATCOUNTER_URL } from './config';

export interface StatRow {
  name: string;
  count: number;
}

export interface VisitorStats {
  total: number;
  countries: StatRow[];
  referrers: StatRow[];
  pages: StatRow[];
}

export class GoatCounterError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

// The API wants start/end rounded to the hour.
function hourIso(ms: number) {
  return new Date(Math.floor(ms / 3600000) * 3600000).toISOString().replace(/\.\d+Z$/, 'Z');
}

async function get<T>(token: string, path: string, params: Record<string, string>): Promise<T> {
  const res = await fetch(`${GOATCOUNTER_URL}/api/v0/${path}?${new URLSearchParams(params)}`, {
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    // GoatCounter explains a refusal in the body (e.g. unverified email, token
    // not allowed on this site), which is what actually tells the owner what to fix.
    const detail = await res
      .json()
      .then((b: { error?: string; errors?: Record<string, string[]> }) => b.error ?? Object.values(b.errors ?? {}).flat().join(' '))
      .catch(() => '');
    const what = res.status === 401 || res.status === 403 ? 'GoatCounter rejected that token' : 'GoatCounter returned an error';
    throw new GoatCounterError(`${what} (${res.status})${detail ? `: ${detail}` : '.'}`, res.status);
  }
  return (await res.json()) as T;
}

const rows = (r: { stats?: { name: string; count: number }[] }): StatRow[] => (r.stats ?? []).map(({ name, count }) => ({ name, count }));

export async function fetchVisitorStats(token: string, days: number, now = Date.now()): Promise<VisitorStats> {
  const range = { start: hourIso(now - days * 86400000), end: hourIso(now + 3600000) };
  const total = await get<{ total: number }>(token, 'stats/total', range);
  const countries = await get<{ stats?: { name: string; count: number }[] }>(token, 'stats/locations', { ...range, limit: '15' });
  const referrers = await get<{ stats?: { name: string; count: number }[] }>(token, 'stats/toprefs', { ...range, limit: '15' });
  const pages = await get<{ hits?: { path: string; count: number }[] }>(token, 'stats/hits', { ...range, limit: '15' });
  return {
    total: total.total,
    countries: rows(countries),
    referrers: rows(referrers),
    pages: (pages.hits ?? []).map((h) => ({ name: h.path, count: h.count })),
  };
}
