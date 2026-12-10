// Goal/maintenance-range history — new in V2, no V1 equivalent to port from.
// goalLbs/maintenanceDriftLbs stay single current scalars at the top of
// GistPayload (every existing read site keeps working unchanged); this file
// turns the separate goalHistory append-only log into the periods a chart
// actually needs, the same "events → periods" shape deriveMaintenanceState
// already uses for maintenanceHistory.
import { avg } from './math';
import { GOAL_AVG_WINDOW_DAYS } from './goal';
import type { GoalHistoryEntry } from '../gist/types';

/** Before this feature ever recorded a real change, there's nothing to
 * backfill with — seed the implicit "always was this value" period at a
 * date guaranteed to sort before anything real. The exact value never
 * surfaces anywhere; periods before a chart's own viewStartMs are clipped
 * when rendering regardless. */
export const GOAL_HISTORY_SENTINEL_DATE = '2000-01-01';

/** Same-day re-edits replace rather than duplicate — mirrors
 * upsertDatedTarget (lib/domain/tdee.ts). */
export function upsertGoalHistoryEntry(history: GoalHistoryEntry[], dateStr: string, goalLbs: number, maintenanceDriftLbs: number): GoalHistoryEntry[] {
  return [...history.filter((h) => h.date !== dateStr), { date: dateStr, goalLbs, maintenanceDriftLbs }].sort((a, b) => a.date.localeCompare(b.date));
}

/** Call before the first real upsert of a session where `history` might
 * still be empty — returns it unchanged if it already has entries. */
export function seedGoalHistoryIfEmpty(history: GoalHistoryEntry[], currentGoalLbs: number, currentDriftLbs: number): GoalHistoryEntry[] {
  return history.length ? history : [{ date: GOAL_HISTORY_SENTINEL_DATE, goalLbs: currentGoalLbs, maintenanceDriftLbs: currentDriftLbs }];
}

export interface GoalPeriod {
  startMs: number;
  endMs: number;
  goalLbs: number;
  maintenanceDriftLbs: number;
  /** The latest/ongoing period — its goalLbs/maintenanceDriftLbs come from
   * the live top-level Gist scalars, not its own history entry, so it never
   * disagrees with "what's the goal right now" even if the two ever drift
   * (every write keeps them in sync, but this is the self-healing side). */
  isCurrent: boolean;
}

/** Empty `history` (every Gist until its first goal/drift edit after this
 * shipped) returns one period spanning everything — pixel-identical to the
 * single-constant-goal behavior this app had before goal history existed. */
export function deriveGoalPeriods(history: GoalHistoryEntry[], currentGoalLbs: number, currentDriftLbs: number, viewEndMs: number): GoalPeriod[] {
  if (!history.length) {
    return [{ startMs: -Infinity, endMs: viewEndMs, goalLbs: currentGoalLbs, maintenanceDriftLbs: currentDriftLbs, isCurrent: true }];
  }
  const sorted = [...history].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((entry, i) => {
    const next = sorted[i + 1];
    const isCurrent = !next;
    return {
      startMs: new Date(`${entry.date}T12:00:00`).getTime(),
      endMs: next ? new Date(`${next.date}T12:00:00`).getTime() : viewEndMs,
      goalLbs: isCurrent ? currentGoalLbs : entry.goalLbs,
      maintenanceDriftLbs: isCurrent ? currentDriftLbs : entry.maintenanceDriftLbs,
      isCurrent,
    };
  });
}

/** Was `goalLbs` ever actually reached by the end of this period — i.e. did
 * the trailing GOAL_AVG_WINDOW_DAYS-day average dip to/below it before the
 * goal changed again? Same windowed-average concept computeGoalStatus uses
 * for "is today's goal reached", just evaluated at a past cutoff instead of
 * now. `rows` must be ascending by `ms`. Powers the chart's goal-change
 * marker's "✓ Reached X lbs" line. */
export function wasGoalReachedByMs(rows: { ms: number; lbs: number }[], goalLbs: number, cutoffMs: number): boolean {
  const upToCutoff = rows.filter((r) => r.ms <= cutoffMs);
  if (!upToCutoff.length) return false;
  const windowRows = upToCutoff.slice(-GOAL_AVG_WINDOW_DAYS);
  return avg(windowRows.map((r) => r.lbs)) <= goalLbs;
}
