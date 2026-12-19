// Derived-data layer for WeightChart — kept separate from rendering so it's
// unit-testable without mounting React, same principle the project plan
// calls out for this component specifically (V1's 1,834-line WeightChart
// mixed this with SVG rendering throughout).
//
// Deliberately smaller than V1's WeightChart for this first pass: no
// annotations (vacation/sick pills) and no horizontal-scroll mode for
// multi-year/goal-projected ranges (the chart stays fit-to-container-width
// regardless of how far a projection pushes the x-domain out). Trend-line
// regression/projection (Trend period + Trend Lines) and the Show-as
// aggregation are ported — see trendLine.ts.
import { useMemo } from 'react';
import { CUSTOM_RANGE_DAYS, customDateRangeMs } from '../../../lib/domain/ranges';
import { buildWeeklyDoseCycles, doseActiveAt, getDoseSchedule } from '../../../lib/domain/dosing';
import { deriveGoalPeriods, wasGoalReachedByMs, type GoalPeriod } from '../../../lib/domain/goalHistory';
import { deriveMaintenanceState, visibleMaintMarkers, type MaintenanceMarker } from '../../../lib/domain/maintenance';
import { buildDoseColorMap } from '../../../lib/theme';
import { AGGREGATE_OPTIONS, binPtsByUnit, buildTrendLines, fitTrendLine, type AggregateId, type TrendLineSeries } from '../../../lib/domain/trendLine';
import { computeLogbook, toLbs } from '../../../lib/domain/weightSeries';
import type { GistPayload } from '../../../lib/gist/types';
import type { UseRangePickerResult } from '../../../hooks/useRangePicker';

export interface WeightPoint {
  ms: number;
  lbs: number;
  date: string;
  /** 7-day trailing moving average, lbs — same smoothing computeLogbook
   * already does for the chart's trend math; used for the period-loss
   * stat's historical anchor so a short-lived anomaly (e.g. a sick-day
   * water-weight dip) doesn't swing the whole "N days ago" comparison. */
  movAvg: number;
}

export interface DisplayPoint {
  ms: number;
  lbs: number;
  /** >1 for an aggregated (weekly/monthly) bucket — number of raw readings it averages. */
  n: number;
}

export interface WeightSeriesStats {
  startLbs: number;
  currentLbs: number;
  totalLost: number;
  pctBodyLost: number;
  pctToGoal: number;
  /** Change over the selected Trend period window (negative = loss), for the "Weight loss" stat. */
  periodLoss: number | null;
  periodLabel: string;
  /** Average of every reading in the selected Data range (not lifetime) — distinct from `currentLbs`. */
  periodAvgLbs: number;
}

export interface WeightChartControls {
  aggregate: AggregateId;
  trendDays: number;
  trendModes: string[];
}

export interface DoseChange {
  ms: number;
  doseMg: number;
}

/** One per goal-history transition — the chart's vertical marker + popover. */
export interface GoalChangeMarker {
  ms: number;
  fromGoalLbs: number;
  toGoalLbs: number;
  /** Was `fromGoalLbs` actually reached (trailing-average sense, same as
   * computeGoalStatus) before the goal changed again? */
  reached: boolean;
}

export interface WeightSeries {
  /** oldest-first, filtered to the selected Data range — always the real
   * daily readings, regardless of `aggregate` (use `displayPts` for what's drawn). */
  points: WeightPoint[];
  /** One entry per weekly-dose change (not every injection) — feeds the
   * floating dose-callout pills above the line. */
  doseChanges: DoseChange[];
  /** What the chart line/table actually plots — raw `points` when aggregate
   * is 'daily', or weekly/monthly bucket averages otherwise. */
  displayPts: DisplayPoint[];
  trendLines: TrendLineSeries[];
  /** Weekly/Monthly only appear once the Data range is long enough for them to mean anything. */
  availableAggregates: typeof AGGREGATE_OPTIONS;
  /** which weekly dose (mg) was active at a given ms, or null before any logged dose */
  doseAt: (ms: number) => number | null;
  /** true if `ms` falls inside a maintenance period (current or historical) */
  modeAtMs: (ms: number) => 'maintenance' | 'weightloss';
  maintMarkers: MaintenanceMarker[];
  /** Goal/maintenance-range periods over the chart's full view — more than
   * one once the goal has ever changed; always exactly one (today's values)
   * for a Gist that's never used goalHistory. */
  goalPeriods: GoalPeriod[];
  goalChangeMarkers: GoalChangeMarker[];
  stats: WeightSeriesStats | null;
  viewStartMs: number;
  viewEndMs: number;
  /** One color per distinct weekly dose, assigned in first-seen order — shared
   * by the graph (per-dose line segments) and the table (DOSE column). */
  colorForDose: (dose: number | null) => string;
}

const TREND_PERIOD_PHRASE: Record<number, string> = {
  14: 'last 2 weeks',
  21: 'last 3 weeks',
  30: 'last month',
  42: 'last 6 weeks',
  90: 'last 3 months',
  0: 'all time',
};

/** Linearly interpolates whatever `value` extracts (raw lbs, or a smoothed
 * field like movAvg) between the two points straddling `ms`. `pts` must be
 * sorted ascending by `ms`. */
function interpolateAtMs<T extends { ms: number }>(pts: T[], ms: number, value: (p: T) => number): number {
  if (ms <= pts[0].ms) return value(pts[0]);
  if (ms >= pts[pts.length - 1].ms) return value(pts[pts.length - 1]);
  for (let i = 0; i < pts.length - 1; i++) {
    if (ms >= pts[i].ms && ms <= pts[i + 1].ms) {
      const f = (ms - pts[i].ms) / (pts[i + 1].ms - pts[i].ms);
      return value(pts[i]) + (value(pts[i + 1]) - value(pts[i])) * f;
    }
  }
  return value(pts[pts.length - 1]);
}

export function useWeightSeries(gist: GistPayload | undefined, range: UseRangePickerResult, controls: WeightChartControls): WeightSeries {
  return useMemo(() => {
    const todayMs = new Date().setHours(12, 0, 0, 0);

    if (!gist || gist.entries.length < 2) {
      return {
        points: [],
        doseChanges: [],
        displayPts: [],
        trendLines: [],
        availableAggregates: AGGREGATE_OPTIONS,
        doseAt: () => null,
        modeAtMs: () => 'weightloss',
        maintMarkers: [],
        goalPeriods: [],
        goalChangeMarkers: [],
        stats: null,
        viewStartMs: todayMs,
        viewEndMs: todayMs,
        colorForDose: () => '#4a90d9',
      };
    }

    const logbook = computeLogbook(gist.entries); // newest-first
    const allPoints: WeightPoint[] = [...logbook].reverse().map((r) => ({
      ms: new Date(`${r.date}T12:00:00`).getTime(),
      lbs: r.lbs,
      date: r.date,
      movAvg: r.movAvg,
    }));
    // Lifetime first point — the regression's origin and the Starting-weight
    // stat both anchor here regardless of the Data range selector, same as
    // V1: zooming the view never changes what "Starting" or the trend line
    // mean, only how much of the chart is currently drawn.
    const startMs = allPoints[0].ms;

    const customRange = range.days === CUSTOM_RANGE_DAYS ? customDateRangeMs(range.customStart, range.customEnd) : null;
    const rangeCutoffMs = customRange ? customRange.start : range.days > 0 ? todayMs - range.days * 86400000 : 0;
    const rangeUpperMs = customRange ? customRange.end : Infinity;
    const filtered = range.days > 0 || customRange ? allPoints.filter((p) => p.ms >= rangeCutoffMs && p.ms <= rangeUpperMs) : allPoints;
    const points = filtered.length ? filtered : allPoints.slice(-1);

    const rawViewStartMs = points[0].ms;
    const rawViewEndMs = Math.min(todayMs, points[points.length - 1].ms);

    // Show-as aggregation gating: Weekly/Monthly only once the selected
    // range is long enough to make them meaningful (a 2-week Monthly view
    // would average almost everything into one point).
    const effectiveRangeDays = customRange ? Math.round((customRange.end - customRange.start) / 86400000) : range.days;
    const availableAggregates = AGGREGATE_OPTIONS.filter((o) => effectiveRangeDays === 0 || effectiveRangeDays >= o.minDays);
    const aggregate = availableAggregates.some((o) => o.id === controls.aggregate) ? controls.aggregate : 'daily';
    const displayPts: DisplayPoint[] =
      aggregate === 'daily' ? points.map((p) => ({ ms: p.ms, lbs: p.lbs, n: 1 })) : binPtsByUnit(points, aggregate === 'weekly' ? 'week' : 'month', rawViewStartMs);

    // Trend period + Trend Lines — regression fit over the full lifetime
    // series (never just the Data-range-filtered view), per V1.
    const fit = fitTrendLine(allPoints, startMs, controls.trendDays, todayMs);
    const trendLines = buildTrendLines(controls.trendModes, fit, startMs, todayMs, gist.goalLbs);
    const latestGoalMs = trendLines.map((l) => l.goalMs).filter((g): g is number => g != null);
    const maxFutureMs = Math.max(todayMs - startMs, 90 * 86400000);
    const projectedEndMs = latestGoalMs.length ? Math.min(Math.max(...latestGoalMs) + 14 * 86400000, todayMs + maxFutureMs) : null;
    const viewStartMs = rawViewStartMs;
    // The view reaches today even without an entry for it. Only a custom range
    // that ended in the past stops at its last reading.
    // A custom range that ends in the future is honored (the chart runs out to
    // that date); one that ended in the past stops at its last reading.
    const viewEndMs = customRange ? (customRange.end < todayMs ? rawViewEndMs : Math.max(todayMs, customRange.end)) : Math.max(todayMs, projectedEndMs ?? 0);

    const ds = getDoseSchedule(gist.injections, gist.injSchedule, false);
    const doseCycles = buildWeeklyDoseCycles(gist.injections, ds);
    const doseAt = (ms: number) => doseActiveAt(doseCycles, ms);
    const doseChanges: DoseChange[] = doseCycles.map((c) => ({ ms: c.startMs, doseMg: c.doseMg }));

    const { maintenancePeriods } = deriveMaintenanceState(gist.maintenanceHistory, todayMs);
    const chartPeriods = maintenancePeriods.map((p) => (p.ongoing ? { ...p, endMs: viewEndMs } : p));
    const modeAtMs = (ms: number): 'maintenance' | 'weightloss' =>
      chartPeriods.some((p) => ms >= p.startMs && ms <= p.endMs) ? 'maintenance' : 'weightloss';

    const maintMarkers = visibleMaintMarkers(gist.maintenanceHistory, viewStartMs, viewEndMs);

    const goalPeriods = deriveGoalPeriods(gist.goalHistory, gist.goalLbs, gist.maintenanceDriftLbs, viewEndMs);
    const goalChangeMarkers: GoalChangeMarker[] = goalPeriods
      .slice(1)
      .map((period, i) => {
        const prev = goalPeriods[i];
        return {
          ms: period.startMs,
          fromGoalLbs: prev.goalLbs,
          toGoalLbs: period.goalLbs,
          reached: wasGoalReachedByMs(allPoints, prev.goalLbs, period.startMs),
        };
      })
      .filter((m) => m.ms >= viewStartMs && m.ms <= viewEndMs);

    // Built from the full dose-cycle history, not the range-filtered `points`
    // — otherwise a dose's color would shift whenever the selected date range
    // changed which doses happen to appear first within it.
    const doseColorMap = buildDoseColorMap(doseCycles.map((c) => c.doseMg));
    const colorForDose = (dose: number | null) => (dose == null ? '#8e8e93' : (doseColorMap.get(dose) ?? '#4a90d9'));

    // Stats are lifetime-based (allPoints), not scoped by the Data range
    // selector — "Starting" always means when tracking began, not the start
    // of whatever window happens to be visible.
    const startLbs = allPoints[0].lbs;
    const currentLbs = allPoints[allPoints.length - 1].lbs;
    const totalLost = startLbs - currentLbs;
    const pctBodyLost = (totalLost / startLbs) * 100;
    const pctToGoal = Math.min((totalLost / (startLbs - gist.goalLbs)) * 100, 100);
    const periodCutoffMs = controls.trendDays > 0 ? todayMs - controls.trendDays * 86400000 : 0;
    // Both anchors use the 7-day trailing movAvg (same smoothing
    // computeLogbook already does for the chart's own trend math), not a
    // single reading on either side — a short-lived anomaly (a sick-day
    // water-weight dip, a bad scale read) right at "today" or right at the
    // N-days-ago cutoff would otherwise swing this stat on its own. A
    // 5-day centered average was tried first but a dip wide enough (several
    // days, as a real illness can be) still skewed it; the 7-day trailing
    // average already used elsewhere in the app handles that case too.
    const periodLoss = interpolateAtMs(allPoints, periodCutoffMs, (p) => p.movAvg) - allPoints[allPoints.length - 1].movAvg;
    // Scoped to the Data range selector (`points`), not the lifetime series —
    // this is "what's my average weight over what I'm currently looking at,"
    // distinct from `currentLbs` (the single latest reading).
    const periodAvgLbs = points.reduce((s, p) => s + p.lbs, 0) / points.length;

    return {
      points,
      doseChanges,
      displayPts,
      trendLines,
      availableAggregates,
      doseAt,
      modeAtMs,
      maintMarkers,
      goalPeriods,
      goalChangeMarkers,
      stats: {
        startLbs,
        currentLbs,
        totalLost,
        pctBodyLost,
        pctToGoal,
        periodLoss,
        periodLabel: TREND_PERIOD_PHRASE[controls.trendDays] ?? '',
        periodAvgLbs,
      },
      viewStartMs,
      viewEndMs,
      colorForDose,
    };
  }, [gist, range.days, range.customStart, range.customEnd, controls.aggregate, controls.trendDays, controls.trendModes]);
}

export { toLbs };
