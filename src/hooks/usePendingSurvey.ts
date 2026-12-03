// A symptom survey saved from InjectionDayBanner before today's dose has
// actually been logged yet. getRecommendation folds it in as a synthetic
// same-day entry (see dosing.ts), AddInjectionCard pre-fills from it, and
// logging that day's dose clears it — same as V1's pendingSurvey state lifted
// to App. localStorage is the store, so every component using this hook sees
// a save or clear made by any other one.
import { useMemo, useSyncExternalStore } from 'react';
import type { PendingSurvey } from '../lib/domain/dosing';
import { safeRemoveItem, safeSetJSON } from '../lib/storage';

const LS_PENDING_SURVEY_KEY = 'weight-tracker-v2:pendingSurvey';

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The raw string, not the parsed object: useSyncExternalStore needs a snapshot
// that compares equal while nothing has changed.
function readRaw(): string | null {
  try {
    return localStorage.getItem(LS_PENDING_SURVEY_KEY);
  } catch {
    return null;
  }
}

function parse(raw: string | null): PendingSurvey | null {
  try {
    return raw ? (JSON.parse(raw) as PendingSurvey) : null;
  } catch {
    return null;
  }
}

function savePendingSurvey(date: string, vals: { nausea: number; hunger: number; foodNoise: number }) {
  const next: PendingSurvey = { date, ...vals };
  safeSetJSON(LS_PENDING_SURVEY_KEY, next);
  listeners.forEach((l) => l());
}

function clearPendingSurvey() {
  safeRemoveItem(LS_PENDING_SURVEY_KEY);
  listeners.forEach((l) => l());
}

export function usePendingSurvey() {
  const raw = useSyncExternalStore(subscribe, readRaw);
  const pendingSurvey = useMemo(() => parse(raw), [raw]);
  return { pendingSurvey, savePendingSurvey, clearPendingSurvey };
}
