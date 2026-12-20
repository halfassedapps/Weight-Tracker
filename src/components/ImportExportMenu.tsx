// Ported from V1's CSV import flow (index.html:9615-9638 applyResult,
// 9742-9780 onInput) — picks an Apple Health CSV export (e.g. from the
// HealthFit app), parses it, merges new rows into the live Gist by
// date/ms (see lib/domain/csv.ts's merge helpers), and writes the result in
// one shot. Not committed to the UI until the Gist write is confirmed,
// same as V1 — a parse that succeeds but fails to sync shouldn't leave this
// device looking "done" while everywhere else is out of step.
//
// Scope note: V1 also supports watching a local export folder (File System
// Access API) and auto-importing on a timer/poll. That's deliberately
// deferred here — this is a manual "pick a file" import only, which is the
// actual CSV-export path every device uses regardless.
//
// The "Export backup" button below isn't a port of V1's exportJSON (that
// downloaded a localStorage-sourced subset shaped for V1's own re-import
// path) — V2 has no separate local shadow state to back up, the Gist
// already *is* the source of truth, so this just downloads the whole
// current Gist payload as-is, which is a strictly more complete backup.
//
// Originally a standalone card at the top of the Weight tab; moved into a
// collapsed header menu (same toggle pattern as AdminLogin) since it's a
// once-in-a-while admin action, not something that needs permanent on-screen
// real estate on every visit.
import { useRef, useState } from 'react';
import { useGistData } from '../hooks/useGistData';
import { useGistWrite } from '../hooks/useGistWrite';
import { mergeBpByMs, mergeCaloriesByDate, mergeEntriesByDate, msToLocalDate, processCSVText } from '../lib/domain/csv';

export function ImportExportMenu() {
  const { data: gist } = useGistData();
  const gistWrite = useGistWrite();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'idle' | 'importing' | 'done' | 'error'>('idle');
  const [message, setMessage] = useState('');

  const exportBackup = () => {
    if (!gist) return;
    const payload = JSON.stringify(gist, null, 2);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
    a.download = `weight-data-backup-${msToLocalDate(Date.now())}.json`;
    a.click();
  };

  const onFile = async (file: File) => {
    setStatus('importing');
    setMessage('');
    try {
      const text = await file.text();
      const result = processCSVText(text);
      await gistWrite.mutateAsync((current) => ({
        ...current,
        entries: mergeEntriesByDate(current.entries, result.weightEntries),
        calories: result.calorieData.length ? mergeCaloriesByDate(current.calories, result.calorieData) : current.calories,
        bloodPressure: result.bpData.length ? mergeBpByMs(current.bloodPressure, result.bpData) : current.bloodPressure,
        meta: result.meta,
      }));
      setStatus('done');
      const parts = [`${result.weightEntries.length} weight entr${result.weightEntries.length === 1 ? 'y' : 'ies'}`];
      if (result.calorieData.length) parts.push(`${result.calorieData.length} calorie day${result.calorieData.length === 1 ? '' : 's'}`);
      if (result.bpData.length) parts.push(`${result.bpData.length} BP reading${result.bpData.length === 1 ? '' : 's'}`);
      setMessage(`Imported ${parts.join(', ')}.`);
    } catch (e) {
      setStatus('error');
      setMessage(e instanceof Error ? e.message : 'Import failed — parsed fine but failed to sync to the Gist. Try again.');
    }
  };

  // The dropdown is positioned absolute against the header (the nearest
  // `relative` ancestor — see App.tsx), not this trigger button, so it opens
  // flush below the *entire* header including the tab nav row underneath it.
  // Anchoring it to the button itself instead left it overlapping the nav
  // tabs, since the button sits in the header's top row well above where the
  // (dynamically-wrapping) nav row actually ends.
  return (
    <>
      <button type="button" onClick={() => setOpen((o) => !o)} className="text-xs font-medium text-slate-400 hover:text-slate-600">
        Import / Export
      </button>
      {open && (
        <div className="absolute right-4 top-full mt-2 z-20 w-72 rounded-xl border border-slate-200 bg-white p-3 text-left shadow-lg">
          <div className="text-[9px] uppercase tracking-wide text-slate-400">Import</div>
          <div className="text-[13px] font-semibold text-slate-900">Apple Health CSV export</div>
          <div className="mt-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={exportBackup}
              disabled={!gist}
              className="text-[11px] font-semibold text-slate-900 bg-slate-100 rounded-full px-3 py-1.5 disabled:opacity-60"
            >
              Export backup
            </button>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={status === 'importing'}
              className="text-[11px] font-semibold text-white bg-blue-600 rounded-full px-3 py-1.5 disabled:opacity-60"
            >
              {status === 'importing' ? 'Importing…' : 'Choose File'}
            </button>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.txt"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) onFile(file);
              }}
            />
          </div>
          {message && <div className={`mt-2 text-[11px] ${status === 'error' ? 'text-red-500' : 'text-green-600'}`}>{message}</div>}
        </div>
      )}
    </>
  );
}
