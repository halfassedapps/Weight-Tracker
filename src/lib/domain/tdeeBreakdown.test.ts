import { expect, it } from 'vitest';
import { msToLocalDate } from './csv';
import { maintenanceCalorieSuggestion, maintenanceTdeeBreakdown } from './dosing';

const todayMs = new Date(2026, 11, 4).getTime();
const row = (daysAgo: number, active: number, HasWorkout = false) => ({
  date: msToLocalDate(todayMs - daysAgo * 86400000),
  Calories: 2000,
  BasalEnergy: 1600,
  ActiveEnergy: active,
  Protein: 0,
  Carbs: 0,
  Fat: 0,
  HasWorkout,
});

it('shows the working behind the maintenance calorie suggestion', () => {
  const calories = [row(0, 100), row(1, 800), row(2, 600, true), row(3, 400), row(30, 5000)];
  const rides = { [calories[1].date]: 1000 };
  const b = maintenanceTdeeBreakdown(calories, rides, todayMs)!;
  // today and the 30-day-old row are outside the window
  expect(b.days.map((d) => [d.exercise, d.source, d.capped, d.base])).toEqual([
    [0, null, false, 2000],
    [600, 'workout', false, 1600],
    [800, 'ride', true, 1600],
  ]);
  expect(b.value).toBe(1733);
  expect(b.avgIntake).toBe(2000);
  expect(maintenanceCalorieSuggestion(calories, rides, todayMs)).toBe(b.value);
});
