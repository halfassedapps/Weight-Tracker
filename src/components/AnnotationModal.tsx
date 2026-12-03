// Ported from V1's AnnotationModal (index.html:8890-9045) — add/edit a
// weight-chart date-range annotation (e.g. "Vacation", "Sick").
import { useState } from 'react';
import { msToLocalDate } from '../lib/domain/csv';
import type { WeightAnnotation } from '../lib/gist/types';

interface AnnotationModalProps {
  initial: WeightAnnotation | null;
  onSave: (a: WeightAnnotation) => Promise<boolean>;
  onDelete?: () => Promise<boolean>;
  onClose: () => void;
}

export function AnnotationModal({ initial, onSave, onDelete, onClose }: AnnotationModalProps) {
  const today = () => msToLocalDate(Date.now());
  const [startDate, setStartDate] = useState(initial?.startDate ?? today());
  const [endDate, setEndDate] = useState(initial?.endDate ?? today());
  const [label, setLabel] = useState(initial?.label ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [bgColor, setBgColor] = useState(initial?.bgColor ?? '#4a90d9');
  const [textColor, setTextColor] = useState(initial?.textColor ?? '#ffffff');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [saveError, setSaveError] = useState('');

  const valid = label.trim().length > 0 && !!startDate && !!endDate && endDate >= startDate;
  const busy = saving || deleting;

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      const annotation: WeightAnnotation = {
        id: initial?.id ?? crypto.randomUUID(),
        startDate,
        endDate,
        label: label.trim(),
        description: description.trim(),
        bgColor,
        textColor,
      };
      const ok = await onSave(annotation);
      if (ok) {
        onClose();
        return;
      }
      setSaveError("Couldn't save — check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!onDelete) return;
    setDeleting(true);
    setSaveError('');
    try {
      const ok = await onDelete();
      if (ok) {
        onClose();
        return;
      }
      setSaveError("Couldn't delete — check your connection and try again.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/45 z-[1000] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-[22px] px-5 pt-[22px] pb-6 w-full max-w-[380px] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-5">
          <div className="text-lg font-bold text-slate-900">{initial ? 'Edit Note' : 'Add Note'}</div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center text-lg"
          >
            ✕
          </button>
        </div>

        <div className="flex gap-2.5 mb-3.5">
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Start date</div>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full text-sm px-2.5 py-2 rounded-lg border border-slate-300 bg-slate-50"
            />
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">End date</div>
            <input
              type="date"
              value={endDate}
              min={startDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full text-sm px-2.5 py-2 rounded-lg border border-slate-300 bg-slate-50"
            />
          </div>
        </div>

        <div className="mb-3.5">
          <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Label</div>
          <input
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Vacation"
            maxLength={24}
            className="w-full text-sm px-2.5 py-2 rounded-lg border border-slate-300 bg-slate-50"
          />
        </div>

        <div className="mb-3.5">
          <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Description (optional)</div>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Any extra context…"
            rows={2}
            maxLength={140}
            className="w-full text-sm px-2.5 py-2 rounded-lg border border-slate-300 bg-slate-50 resize-y"
          />
        </div>

        <div className="flex gap-2.5 mb-4.5">
          <div className="flex-1">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Background</div>
            <div className="flex gap-1.5 items-center">
              <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} className="w-[34px] h-[34px] p-0 rounded-lg border border-slate-300 shrink-0" />
              <input
                type="text"
                value={bgColor}
                onChange={(e) => setBgColor(e.target.value)}
                className="w-full text-xs px-2 py-2 rounded-lg border border-slate-300 bg-slate-50"
              />
            </div>
          </div>
          <div className="flex-1">
            <div className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Text</div>
            <div className="flex gap-1.5 items-center">
              <input type="color" value={textColor} onChange={(e) => setTextColor(e.target.value)} className="w-[34px] h-[34px] p-0 rounded-lg border border-slate-300 shrink-0" />
              <input
                type="text"
                value={textColor}
                onChange={(e) => setTextColor(e.target.value)}
                className="w-full text-xs px-2 py-2 rounded-lg border border-slate-300 bg-slate-50"
              />
            </div>
          </div>
        </div>

        {/* Live preview, matching how the pill will actually render */}
        <div className="flex justify-center mb-4.5">
          <div className="px-3.5 py-1.5 rounded-[14px] text-xs font-bold" style={{ background: bgColor, color: textColor }}>
            {label.trim() || 'Label'}
          </div>
        </div>

        {saveError && <div className="text-[12.5px] text-red-500 mb-3">{saveError}</div>}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={!valid || busy}
            className="flex-1 text-[15px] font-semibold py-3 rounded-xl bg-blue-600 text-white disabled:bg-blue-300 disabled:cursor-default"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
          {initial && onDelete && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={busy}
              className="text-[15px] font-semibold px-4 py-3 rounded-xl bg-red-50 text-red-600 disabled:opacity-60"
            >
              {deleting ? '…' : 'Delete'}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="text-[15px] font-semibold px-4 py-3 rounded-xl bg-slate-100 text-slate-700 disabled:opacity-60"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
