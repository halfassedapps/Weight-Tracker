// The BP table's rows, shared by the on-screen table and its PNG export so the
// shared image always matches what's showing.
import { BP_DIA_COLOR, BP_SYS_COLOR } from '../../../lib/domain/bloodPressure';
import type { TableImage } from '../../../lib/chartTableImage';
import type { BpSeries } from './useBpSeries';

export function fmtDateParts(dateStr: string) {
  const d = new Date(`${dateStr}T12:00:00`);
  return { wd: d.toLocaleDateString('en-US', { weekday: 'short' }), md: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) };
}

export function fmtTime(ms: number) {
  return new Date(ms).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

/** One row per reading, newest first. */
export function bpFlatRows(series: BpSeries) {
  return [...series.points]
    .flatMap((day) => day.readings.map((r) => ({ date: day.date, ms: r.ms, systolic: r.systolic, diastolic: r.diastolic, note: r.note })))
    .sort((a, b) => b.ms - a.ms);
}

export function bpTableImage(series: BpSeries): TableImage {
  const num = (v: number | null | undefined) => (v != null ? String(Math.round(v)) : '—');
  return {
    columns: [
      { label: 'DATE', x: 14 },
      { label: 'TIME', x: 92 },
      { label: 'SYS', x: 150 },
      { label: 'DIA', x: 190 },
      { label: 'NOTE', x: 230 },
    ],
    rows: bpFlatRows(series).map((r) => {
      const { wd, md } = fmtDateParts(r.date);
      return [
        { text: `${wd} ${md}` },
        { text: fmtTime(r.ms), color: '#8e8e93' },
        { text: num(r.systolic), color: BP_SYS_COLOR },
        { text: num(r.diastolic), color: BP_DIA_COLOR },
        { text: r.note ?? '', color: '#6b6b70' },
      ];
    }),
  };
}
