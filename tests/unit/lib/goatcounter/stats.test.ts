import { afterEach, expect, it, vi } from 'vitest';
import { GoatCounterError, fetchVisitorStats } from '../../../../src/lib/goatcounter/stats';

afterEach(() => vi.unstubAllGlobals());

const NOW = Date.UTC(2026, 11, 7, 14, 30);

it('reads the four stats with the token, over an hour-rounded window, and maps them to rows', async () => {
  const fetchMock = vi.fn(async (url: string) => {
    const path = new URL(url).pathname;
    const body = path.endsWith('/stats/total')
      ? { total: 42 }
      : path.endsWith('/stats/locations')
        ? { stats: [{ id: 'US', name: 'United States', count: 30 }] }
        : path.endsWith('/stats/toprefs')
          ? { stats: [{ id: '', name: '', count: 12 }] }
          : { hits: [{ path_id: 1, path: '/bp', title: '', count: 9 }] };
    return new Response(JSON.stringify(body));
  });
  vi.stubGlobal('fetch', fetchMock);

  const stats = await fetchVisitorStats('tok', 7, NOW, 0);

  expect(stats).toEqual({
    total: 42,
    countries: [{ name: 'United States', count: 30 }],
    referrers: [{ name: '', count: 12 }],
    pages: [{ name: '/bp', count: 9 }],
  });
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
  const q = new URL(url).searchParams;
  expect(url).toContain('https://halfassedapps.goatcounter.com/api/v0/stats/total');
  expect(q.get('start')).toBe('2026-11-30T14:00:00Z');
  expect(q.get('end')).toBe('2026-12-07T15:00:00Z');
  expect((init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
});

it('reports a rejected token distinctly', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ error: 'email not verified' }), { status: 403 })));
  await expect(fetchVisitorStats('bad', 30, NOW, 0)).rejects.toMatchObject({ status: 403, message: 'GoatCounter rejected that token (403): email not verified' });
  vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>nope</html>', { status: 401 })));
  await expect(fetchVisitorStats('bad', 30, NOW, 0)).rejects.toMatchObject({ status: 401, message: 'GoatCounter rejected that token (401).' });
  await expect(fetchVisitorStats('bad', 30, NOW, 0)).rejects.toBeInstanceOf(GoatCounterError);
});

it('waits out a rate-limit reply and retries instead of failing', async () => {
  let calls = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      calls++;
      return calls === 2
        ? new Response('rate limited exceeded; try again in 5.5ms', { status: 429 })
        : new Response(JSON.stringify({ total: 1, stats: [], hits: [] }));
    }),
  );
  await expect(fetchVisitorStats('tok', 7, NOW, 0)).resolves.toMatchObject({ total: 1 });
  expect(calls).toBe(5); // 4 requests plus the one retry
});

it('retries a network-level failure (e.g. a rate-limited pre-check) and explains a persistent one', async () => {
  let calls = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      if (++calls === 1) throw new TypeError('Failed to fetch');
      return new Response(JSON.stringify({ total: 1, stats: [], hits: [] }));
    }),
  );
  await expect(fetchVisitorStats('tok', 7, NOW, 0)).resolves.toMatchObject({ total: 1 });

  vi.useFakeTimers();
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
  const result = expect(fetchVisitorStats('tok', 7, NOW, 0)).rejects.toThrow(/ad or content blocker/);
  await vi.runAllTimersAsync();
  await result;
  vi.useRealTimers();
});
