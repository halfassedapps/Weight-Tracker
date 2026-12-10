import { describe, expect, it } from 'vitest';
import {
  GOAL_HISTORY_SENTINEL_DATE,
  deriveGoalPeriods,
  seedGoalHistoryIfEmpty,
  upsertGoalHistoryEntry,
  wasGoalReachedByMs,
} from '../../../../src/lib/domain/goalHistory';

describe('upsertGoalHistoryEntry', () => {
  it('appends a new date', () => {
    const next = upsertGoalHistoryEntry([{ date: '2026-01-01', goalLbs: 165, maintenanceDriftLbs: 2 }], '2026-02-01', 152, 2);
    expect(next).toHaveLength(2);
    expect(next[1]).toEqual({ date: '2026-02-01', goalLbs: 152, maintenanceDriftLbs: 2 });
  });

  it('replaces (not duplicates) a same-day re-edit', () => {
    const next = upsertGoalHistoryEntry([{ date: '2026-01-01', goalLbs: 165, maintenanceDriftLbs: 2 }], '2026-01-01', 160, 2);
    expect(next).toHaveLength(1);
    expect(next[0].goalLbs).toBe(160);
  });

  it('keeps entries sorted by date', () => {
    const next = upsertGoalHistoryEntry(
      [
        { date: '2026-03-01', goalLbs: 150, maintenanceDriftLbs: 2 },
        { date: '2026-01-01', goalLbs: 165, maintenanceDriftLbs: 2 },
      ],
      '2026-02-01',
      158,
      2,
    );
    expect(next.map((e) => e.date)).toEqual(['2026-01-01', '2026-02-01', '2026-03-01']);
  });
});

describe('seedGoalHistoryIfEmpty', () => {
  it('seeds a sentinel-dated entry from the current values when empty', () => {
    const seeded = seedGoalHistoryIfEmpty([], 165, 2);
    expect(seeded).toEqual([{ date: GOAL_HISTORY_SENTINEL_DATE, goalLbs: 165, maintenanceDriftLbs: 2 }]);
  });

  it('leaves non-empty history untouched', () => {
    const existing = [{ date: '2026-01-01', goalLbs: 165, maintenanceDriftLbs: 2 }];
    expect(seedGoalHistoryIfEmpty(existing, 999, 999)).toBe(existing);
  });
});

describe('deriveGoalPeriods', () => {
  const viewEndMs = new Date('2026-06-01T12:00:00').getTime();

  it('returns one current period spanning everything when history is empty', () => {
    const periods = deriveGoalPeriods([], 152, 2, viewEndMs);
    expect(periods).toHaveLength(1);
    expect(periods[0]).toMatchObject({ goalLbs: 152, maintenanceDriftLbs: 2, isCurrent: true, endMs: viewEndMs });
    expect(periods[0].startMs).toBe(-Infinity);
  });

  it('splits into periods at each change, using the live current values for the last one', () => {
    const jan1 = new Date('2026-01-01T12:00:00').getTime();
    const mar1 = new Date('2026-03-01T12:00:00').getTime();
    const periods = deriveGoalPeriods(
      [
        { date: '2026-01-01', goalLbs: 165, maintenanceDriftLbs: 2 },
        { date: '2026-03-01', goalLbs: 152, maintenanceDriftLbs: 3 },
      ],
      152, // current goalLbs agrees with the last entry here
      3,
      viewEndMs,
    );
    expect(periods).toHaveLength(2);
    expect(periods[0]).toMatchObject({ startMs: jan1, endMs: mar1, goalLbs: 165, maintenanceDriftLbs: 2, isCurrent: false });
    expect(periods[1]).toMatchObject({ startMs: mar1, endMs: viewEndMs, goalLbs: 152, maintenanceDriftLbs: 3, isCurrent: true });
  });

  it('self-heals the current period from live scalars if they ever disagree with the last history entry', () => {
    const periods = deriveGoalPeriods([{ date: '2026-01-01', goalLbs: 165, maintenanceDriftLbs: 2 }], 160, 2.5, viewEndMs);
    expect(periods[0]).toMatchObject({ goalLbs: 160, maintenanceDriftLbs: 2.5, isCurrent: true });
  });
});

describe('wasGoalReachedByMs', () => {
  const day = 86400000;
  const base = new Date('2026-01-01T12:00:00').getTime();
  const rows = Array.from({ length: 20 }, (_, i) => ({ ms: base + i * day, lbs: 170 - i })); // 170 down to 151

  it('is true once the trailing window average is at or below goal by the cutoff', () => {
    const cutoffMs = base + 19 * day; // last row, lbs=151, trailing 14-day avg well under 160
    expect(wasGoalReachedByMs(rows, 160, cutoffMs)).toBe(true);
  });

  it('is false before the goal was actually reached', () => {
    const cutoffMs = base + 2 * day; // lbs still ~168 around here
    expect(wasGoalReachedByMs(rows, 152, cutoffMs)).toBe(false);
  });

  it('is false with no data at or before the cutoff', () => {
    expect(wasGoalReachedByMs(rows, 999, base - day)).toBe(false);
  });
});
