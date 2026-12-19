// Shared color values charts need in raw JS (SVG `stroke`/`fill`, which
// Tailwind utility classes can't reach). V1 had this exact palette
// copy-pasted in WeightChart, DoseWeightLossChart, and DoseChart
// independently — one canonical source here instead.
export const DOSE_PALETTE = [
  '#4a90d9',
  '#34c759',
  '#ff9500',
  '#ff3b30',
  '#b06dff',
  '#00c7be',
  '#ff2d55',
  '#5856d6',
  '#ffcc00',
  '#8e8e93',
] as const;

/**
 * One color per distinct dose value, assigned in lifetime first-appearance
 * order. Must always be built from the *full* injection history, never a
 * date-range-filtered slice of it — a dose's color would otherwise shift
 * whenever the visible range selection changed which doses happen to appear
 * first. Pass doses in chronological order; callers (WeightChart, DoseChart,
 * DoseWeightLossChart's pie) share this so the same mg always renders in the
 * same color everywhere.
 */
export function buildDoseColorMap(doseMgsInChronologicalOrder: number[]): Map<number, string> {
  const map = new Map<number, string>();
  for (const mg of doseMgsInChronologicalOrder) {
    if (!map.has(mg)) map.set(mg, DOSE_PALETTE[map.size % DOSE_PALETTE.length]);
  }
  return map;
}
