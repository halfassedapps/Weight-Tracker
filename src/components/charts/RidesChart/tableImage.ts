// The Rides table's day rows, shared by the on-screen table and its PNG export.
import type { RideActivity } from '../../../lib/gist/types';
import type { TableImage } from '../../../lib/chartTableImage';
import type { RidePoint } from './useRidesSeries';

export function fmtDur(secs: number) {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function rideLabel(r: RideActivity) {
  return r.sport && r.sport !== 'Ride' && r.sport !== 'VirtualRide' ? `${r.sport} · ${r.name}` : r.name;
}

export function dayGroupLabel(p: RidePoint) {
  return p.rides.length > 1 ? `${p.rides.length} activities` : rideLabel(p.rides[0]);
}

/** Newest day first. */
export const rideDayRows = (points: RidePoint[]) => [...points].sort((a, b) => b.date.localeCompare(a.date));

export function ridesTableImage(points: RidePoint[]): TableImage {
  return {
    columns: [
      { label: 'DATE', x: 14 },
      { label: 'ACTIVITY', x: 70 },
      { label: 'TIME', x: 232 },
      { label: 'DIST', x: 275 },
      { label: 'CAL', x: 318 },
    ],
    rows: rideDayRows(points).map((p) => [
      { text: new Date(`${p.date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) },
      { text: dayGroupLabel(p) },
      { text: fmtDur(p.totalDurSecs), color: '#4a90d9' },
      { text: `${(p.totalDistM / 1609.34).toFixed(1)} mi`, color: '#ff9500' },
      { text: String(Math.round(p.totalCal)), color: '#8e73de' },
    ]),
  };
}
