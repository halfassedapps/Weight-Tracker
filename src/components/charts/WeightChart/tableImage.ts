// The Weight table's rows, shared by the on-screen table and its PNG export.
import { computeLogbook } from '../../../lib/domain/weightSeries';
import type { TableImage } from '../../../lib/chartTableImage';
import type { WeightEntry } from '../../../lib/gist/types';

export function fmtDateParts(dateStr: string) {
  const d = new Date(`${dateStr}T12:00:00`);
  return { wd: d.toLocaleDateString('en-US', { weekday: 'short' }), md: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) };
}

export interface WeightTableSource {
  entries: WeightEntry[];
  viewStartMs: number;
  viewEndMs: number;
  doseAt: (ms: number) => number | null;
  colorForDose: (dose: number | null) => string;
  hideInjections: boolean;
}

/** One row per day in view, in the logbook's order. */
export function weightRows({ entries, viewStartMs, viewEndMs }: Pick<WeightTableSource, 'entries' | 'viewStartMs' | 'viewEndMs'>) {
  return computeLogbook(entries)
    .map((r) => ({ ...r, ms: new Date(`${r.date}T12:00:00`).getTime() }))
    .filter((r) => r.ms >= viewStartMs && r.ms <= viewEndMs);
}

export function weightTableImage(source: WeightTableSource): TableImage {
  const { doseAt, colorForDose, hideInjections } = source;
  return {
    columns: [
      { label: 'DATE', x: 14 },
      { label: 'WEIGHT', x: 110 },
      { label: '7-DAY AVG', x: 190 },
      ...(hideInjections ? [] : [{ label: 'DOSE', x: 280 }]),
    ],
    rows: weightRows(source).map((r) => {
      const { wd, md } = fmtDateParts(r.date);
      const dose = hideInjections ? null : doseAt(r.ms);
      return [
        { text: `${wd} ${md}` },
        { text: `${r.lbs.toFixed(1)} lbs` },
        { text: r.movAvg != null ? `${r.movAvg.toFixed(1)} lbs` : '—', color: '#8e8e93' },
        ...(hideInjections ? [] : [{ text: dose != null ? `${dose} mg/wk` : '—', color: dose != null ? colorForDose(dose) : '#c7c7cc' }]),
      ];
    }),
  };
}
