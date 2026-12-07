import type { StatRow } from '../lib/goatcounter/stats';

interface StatListProps {
  title: string;
  rows: StatRow[];
  /** shown in place of an empty name, e.g. a visit with no referrer */
  emptyName?: string;
}

/** A titled ranked list with a proportional bar behind each row. */
export function StatList({ title, rows, emptyName = 'Unknown' }: StatListProps) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="px-3.5 py-3">
      <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wide mb-1.5">{title}</div>
      {rows.length === 0 ? (
        <div className="text-[13px] text-slate-400">No data yet</div>
      ) : (
        <ul className="flex flex-col gap-1">
          {rows.map((r) => (
            <li key={r.name} className="relative flex justify-between gap-3 rounded px-2 py-1 text-[13px] text-slate-900">
              <span className="absolute inset-y-0 left-0 rounded bg-blue-100" style={{ width: `${(r.count / max) * 100}%` }} />
              <span className="relative min-w-0 truncate">{r.name || emptyName}</span>
              <span className="relative font-semibold tabular-nums">{r.count.toLocaleString('en-US')}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
