import { renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';
import { msToLocalDate } from '../../lib/domain/csv';
import { CUSTOM_RANGE_DAYS } from '../../lib/domain/ranges';
import { normalizeGistPayload } from '../../lib/gist/validate';
import type { UseRangePickerResult } from '../../hooks/useRangePicker';
import { useBpSeries } from './BpChart/useBpSeries';
import { useWeightSeries, type WeightChartControls } from './WeightChart/useWeightSeries';

const DAY = 86400000;
const todayMs = new Date().setHours(12, 0, 0, 0);
const daysAgo = (n: number) => msToLocalDate(todayMs - n * DAY);
const noon = (date: string) => new Date(`${date}T12:00:00`).getTime();

// Newest entry is three days old — nothing for today.
const gist = normalizeGistPayload({
  entries: [10, 5, 3].map((n) => ({ date: daysAgo(n), ms: noon(daysAgo(n)), wKg: 68 + n / 10 })),
  bloodPressure: [10, 5, 3].map((n) => ({ date: daysAgo(n), ms: noon(daysAgo(n)), systolic: 120, diastolic: 80 })),
});
const controls: WeightChartControls = { aggregate: 'daily', trendDays: 21, trendModes: [] };
const range = (days: number, customStart = '', customEnd = '') => ({ days, customStart, customEnd }) as UseRangePickerResult;

it('extends the weight and blood pressure views to today without an entry for it', () => {
  const all = range(0);
  expect(renderHook(() => useWeightSeries(gist, all, controls)).result.current.viewEndMs).toBe(todayMs);
  expect(renderHook(() => useBpSeries(gist, all)).result.current.viewEndMs).toBe(todayMs);
});

it('leaves a custom range that ended in the past at its last reading', () => {
  const past = range(CUSTOM_RANGE_DAYS, daysAgo(12), daysAgo(4));
  expect(renderHook(() => useWeightSeries(gist, past, controls)).result.current.viewEndMs).toBe(noon(daysAgo(5)));
  expect(renderHook(() => useBpSeries(gist, past)).result.current.viewEndMs).toBe(noon(daysAgo(5)));
});

it('runs a custom range that ends in the future out to that date', () => {
  const future = range(CUSTOM_RANGE_DAYS, daysAgo(12), msToLocalDate(todayMs + 9 * DAY));
  const end = new Date(`${msToLocalDate(todayMs + 9 * DAY)}T23:59:59`).getTime();
  expect(renderHook(() => useWeightSeries(gist, future, controls)).result.current.viewEndMs).toBe(end);
  expect(renderHook(() => useBpSeries(gist, future)).result.current.viewEndMs).toBe(end);
});
