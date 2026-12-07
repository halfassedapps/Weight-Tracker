// Admin-only view of GoatCounter's visit counts (countries, referrers, pages).
// The data is behind a read-only API token that only this browser holds, so
// the admin gate here is just a courtesy: without the token there's nothing
// to show anyway.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '../components/Card';
import { StatList } from '../components/StatList';
import { useAuth } from '../hooks/useAuth';
import { useGoatCounterToken, useVisitorStats } from '../hooks/useVisitorStats';
import { GOATCOUNTER_URL } from '../lib/goatcounter/config';

const RANGES = [7, 30, 90];

export function VisitorsPage() {
  const { isAdmin } = useAuth();
  const { token, setToken } = useGoatCounterToken();
  const [days, setDays] = useState(30);
  const [draft, setDraft] = useState('');
  const stats = useVisitorStats(token, days);

  if (!isAdmin) return <p className="p-6 text-center text-sm text-slate-400">Log in as admin to see visitor stats.</p>;

  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex items-center justify-between px-1">
        <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Visitors</div>
        <div className="flex items-center gap-3 text-[13px] font-semibold">
          <a href={GOATCOUNTER_URL} target="_blank" rel="noopener" className="text-blue-600">
            Full dashboard →
          </a>
          <Link to="/" className="text-blue-600">
            Back
          </Link>
        </div>
      </div>

      {!token ? (
        <Card className="px-3.5 py-3">
          <div className="text-[13px] text-slate-700 mb-2">
            Paste a read-only GoatCounter API token (GoatCounter → your username → API). It stays in this browser only.
          </div>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (draft.trim()) setToken(draft.trim());
              setDraft('');
            }}
          >
            <input
              type="password"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="API token"
              autoComplete="off"
              className="min-w-0 flex-1 text-base px-2.5 py-2 rounded-[10px] border border-slate-300"
            />
            <button type="submit" disabled={!draft.trim()} className="text-base font-semibold px-4 py-2 rounded-[10px] bg-blue-600 text-white disabled:bg-slate-200 disabled:text-slate-400">
              Save
            </button>
          </form>
        </Card>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <div className="flex gap-1.5">
              {RANGES.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`rounded-full px-3 py-1 text-[13px] font-medium ${days === d ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600'}`}
                >
                  {d} days
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setToken(null)} className="text-[12px] font-semibold text-slate-400 underline">
              Remove token
            </button>
          </div>

          {stats.isLoading && <p className="p-6 text-center text-sm text-slate-400">Loading…</p>}
          {stats.error && <p className="p-4 text-center text-sm text-red-600">{(stats.error as Error).message} Check the token, or remove it and paste a new one.</p>}
          {stats.data && (
            <Card>
              <div className="px-3.5 py-3 border-b border-black/[.06]">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Visits, last {days} days</div>
                <div className="text-2xl font-extrabold text-slate-900 tabular-nums">{stats.data.total.toLocaleString('en-US')}</div>
                <div className="text-[11px] text-slate-400">Your own visits aren’t counted while you’re logged in.</div>
              </div>
              <StatList title="Countries" rows={stats.data.countries} />
              <StatList title="Referrers" rows={stats.data.referrers} emptyName="Direct / none" />
              <StatList title="Pages" rows={stats.data.pages} />
            </Card>
          )}
        </>
      )}
    </div>
  );
}
