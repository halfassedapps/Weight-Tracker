import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { VisitorsPage } from './VisitorsPage';

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
});

function renderPage(admin: boolean) {
  const client = new QueryClient();
  client.setQueryData(['auth', 'pat'], admin ? 'pat' : null);
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <VisitorsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it('shows nothing to a visitor who is not logged in', () => {
  renderPage(false);
  expect(screen.getByText('Log in as admin to see visitor stats.')).toBeTruthy();
});

it('asks the admin for a token, then lists countries and referrers', async () => {
  renderPage(true);
  expect(screen.getByPlaceholderText('API token')).toBeTruthy();

  localStorage.setItem('weight-tracker-v2:goatcounterToken', JSON.stringify('tok'));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const p = new URL(url).pathname;
      return new Response(
        JSON.stringify(
          p.endsWith('/total')
            ? { total: 5 }
            : p.endsWith('/locations')
              ? { stats: [{ name: 'Canada', count: 3 }] }
              : p.endsWith('/toprefs')
                ? { stats: [{ name: '', count: 2 }] }
                : { hits: [{ path: '/share', count: 4 }] },
        ),
      );
    }),
  );
  renderPage(true);
  await waitFor(() => expect(screen.getByText('Canada')).toBeTruthy(), { timeout: 5000 });
  expect(screen.getByText('Direct / none')).toBeTruthy();
  expect(screen.getByText('/share')).toBeTruthy();
});
