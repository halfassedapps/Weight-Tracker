// Ported from V1's ProteinChart (index.html:2083-2260). Colored by
// proteinTier — a floor, not a two-sided target, so anything at/above the
// floor is just "good" with no extra credit for going further over.
import { useState } from 'react';
import { ChartLegendSwatch } from '../shared/ChartLegendSwatch';
import { Stat } from '../shared/Stat';
import { TodayMarker } from '../shared/TodayMarker';
import { deriveMaintenanceState, maintToggleLabel, visibleMaintMarkers } from '../../../lib/domain/maintenance';
import { avg } from '../../../lib/domain/math';
import { roundedBarPath } from '../../../lib/domain/format';
import { msToLocalDate } from '../../../lib/domain/csv';
import { NET_TIER_COLOR, proteinTier, targetActiveAt, type NetTier } from '../../../lib/domain/tdee';
import { lbsAtMs, type WeighInPoint } from '../../../lib/domain/weightSeries';
import type { DatedTarget, MaintenanceHistoryEntry } from '../../../lib/gist/types';
import type { CalorieDayPoint } from './useNutritionWindow';

const LBS_PER_KG = 2.20462;

// Both numbers are the user's own, from a prior conversation about their
// protein needs: ~1.8 g/kg ("target") while actively losing weight, ~1.6
// g/kg ("floor") at maintenance — not a wider floor/target/ceiling range,
// since this feature only ever shows one suggested value. Purely a
// "suggested" starting point the user can override — never applied
// automatically.
const PROTEIN_G_PER_KG = { weightloss: 1.8, maintenance: 1.6 } as const;

const VW = 360;
const VH = 110;
const PAD = { t: 10, r: 8, b: 26, l: 28 };
const CW = VW - PAD.l - PAD.r;
const CH = VH - PAD.t - PAD.b;

interface ProteinChartProps {
  periodDaily: CalorieDayPoint[];
  visStartMs: number;
  visEndMs: number;
  todayMs: number;
  proteinTargets: DatedTarget[];
  isAdmin: boolean;
  onSaveProteinTarget: (n: number, dateStr: string) => Promise<boolean>;
  onDeleteProteinTarget: (dateStr: string) => Promise<boolean>;
  maintenanceHistory: MaintenanceHistoryEntry[];
  /** 7-day trailing average per date, ascending by ms — drives the per-bar
   * suggested-floor markers and the edit-box hint. */
  weightPts: WeighInPoint[];
}

interface Pt extends CalorieDayPoint {
  target: number | null;
  tier: NetTier | null;
  /** Weight/mode-based suggested floor for this specific date — distinct
   * from `target`, which is whatever floor the user actually had recorded
   * then. Null when there's no weight data to base it on. */
  suggested: number | null;
  /** Which ratio `suggested` used — null alongside a null `suggested`. */
  suggestedMode: 'maintenance' | 'weightloss' | null;
}

interface TipState extends Pt {
  maint: 'start' | 'stop' | null;
}

export function ProteinChart({
  periodDaily,
  visStartMs,
  visEndMs,
  todayMs,
  proteinTargets,
  isAdmin,
  onSaveProteinTarget,
  onDeleteProteinTarget,
  maintenanceHistory,
  weightPts,
}: ProteinChartProps) {
  const [tip, setTip] = useState<TipState | null>(null);
  const [editing, setEditing] = useState(false);
  const [draftTarget, setDraftTarget] = useState('');
  const [draftDate, setDraftDate] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  const [deletingDate, setDeletingDate] = useState<string | null>(null);

  const { maintenanceMode, maintenancePeriods } = deriveMaintenanceState(maintenanceHistory, todayMs);
  // Weight/mode-based suggested floor at an arbitrary date — mode is looked
  // up historically (was this date inside a maintenance period?), not just
  // today's mode, so past days get the ratio that was actually active then.
  const suggestedAt = (ms: number): { value: number; mode: 'maintenance' | 'weightloss' } | null => {
    const w = lbsAtMs(weightPts, ms);
    if (w == null) return null;
    const inMaintenance = maintenancePeriods.some((p) => ms >= p.startMs && ms <= p.endMs);
    const mode = inMaintenance ? 'maintenance' : 'weightloss';
    return { value: Math.round((w / LBS_PER_KG) * PROTEIN_G_PER_KG[mode]), mode };
  };

  const pts: Pt[] = periodDaily.map((d) => {
    const target = targetActiveAt(proteinTargets, d.date);
    const value = d.Protein || 0;
    const sug = suggestedAt(d.ms);
    return { ...d, target, tier: proteinTier(value, target), suggested: sug?.value ?? null, suggestedMode: sug?.mode ?? null };
  });

  const maxVal = Math.max(...pts.map((p) => Math.max(p.Protein || 0, p.target || 0, p.suggested || 0)), 20) * 1.15;
  const xOf = (ms: number) => PAD.l + ((ms - visStartMs) / (visEndMs - visStartMs)) * CW;
  const yOf = (v: number) => PAD.t + CH - (v / maxVal) * CH;
  const yBaseline = PAD.t + CH;
  const barW = Math.max(0.5, Math.min(10, (CW / pts.length) * 0.55));
  const maintMarkers = visibleMaintMarkers(maintenanceHistory, visStartMs, visEndMs);

  const avgProtein = avg(pts.map((p) => p.Protein || 0));
  const withTarget = pts.filter((p) => p.target != null);
  const pctAtFloor = withTarget.length ? Math.round((withTarget.filter((p) => (p.Protein || 0) >= p.target!).length / withTarget.length) * 100) : null;

  const todayStr = msToLocalDate(Date.now());
  const currentTarget = targetActiveAt(proteinTargets, todayStr);
  const todaySuggestion = suggestedAt(todayMs);
  const currentWeightLbs = lbsAtMs(weightPts, todayMs);

  const startEdit = () => {
    setDraftTarget(String(currentTarget ?? 171));
    setDraftDate(todayStr);
    setEditing(true);
    setSaveErr('');
  };
  const saveTarget = async () => {
    const n = parseFloat(draftTarget);
    if (isNaN(n) || n <= 0) {
      setSaveErr('Enter a valid number');
      return;
    }
    if (!draftDate) {
      setSaveErr('Pick a date');
      return;
    }
    setSaving(true);
    setSaveErr('');
    const ok = await onSaveProteinTarget(n, draftDate);
    setSaving(false);
    if (ok) setEditing(false);
    else setSaveErr("Couldn't save — try again.");
  };

  // A stray dated entry (e.g. a retried edit that landed on the wrong date)
  // otherwise has no way to go away — set-only via saveTarget above — and
  // silently wins over any later entry with the same value, since
  // targetActiveAt always picks whichever dated entry is most recent as of a
  // given day. History is sorted newest-first so recent mistakes are the
  // easiest to spot and remove.
  const history = [...proteinTargets].sort((a, b) => b.date.localeCompare(a.date));
  const deleteEntry = async (dateStr: string) => {
    setDeletingDate(dateStr);
    setSaveErr('');
    const ok = await onDeleteProteinTarget(dateStr);
    setDeletingDate(null);
    if (!ok) setSaveErr("Couldn't delete — try again.");
  };

  const onMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * VW;
    if (x < PAD.l || x > PAD.l + CW) {
      setTip(null);
      return;
    }
    const targetMs = visStartMs + ((x - PAD.l) / CW) * (visEndMs - visStartMs);
    let idx = 0;
    let minDist = Infinity;
    pts.forEach((p, i) => {
      const d = Math.abs(p.ms - targetMs);
      if (d < minDist) {
        minDist = d;
        idx = i;
      }
    });
    const nearMarker = maintMarkers.find((m) => Math.abs(xOf(m.ms) - x) < 3);
    setTip({ ...pts[idx], maint: nearMarker ? nearMarker.action : null });
  };

  return (
    <div>
      <svg viewBox={`0 0 ${VW} ${VH}`} className="block w-full h-auto" onMouseMove={onMouseMove} onMouseLeave={() => setTip(null)}>
        {pts.map((p) => {
          const x = xOf(p.ms) - barW / 2;
          const rx = Math.min(3, barW * 0.3);
          const fill = p.tier ? NET_TIER_COLOR[p.tier] : '#2a78d6';
          return <path key={p.date} d={roundedBarPath(x, barW, yBaseline, yOf(p.Protein || 0), rx)} fill={fill} opacity={0.9} />;
        })}
        <line x1={PAD.l} y1={yBaseline} x2={PAD.l + CW} y2={yBaseline} stroke="rgba(0,0,0,.12)" strokeWidth={0.5} />

        {todayMs >= visStartMs && todayMs < visEndMs && <TodayMarker x={xOf(todayMs)} top={PAD.t} bottom={yBaseline} chartWidth={VW} />}

        {maintMarkers.map((m) => (
          <line key={m.ms} x1={xOf(m.ms)} y1={PAD.t} x2={xOf(m.ms)} y2={yBaseline} stroke="#8e8e93" strokeWidth={1.3} strokeDasharray="2,2" opacity={0.7} />
        ))}

        {/* The suggested line jumps at a maintenance toggle (the mode switch
            changes which g/kg ratio applies, which usually outweighs a few
            weeks of weight change) — label the new ratio right at the
            transition so that jump reads as explained, not as a glitch. */}
        {maintMarkers.map((m) => {
          const newRatio = m.action === 'start' ? PROTEIN_G_PER_KG.maintenance : PROTEIN_G_PER_KG.weightloss;
          const mx = Math.max(PAD.l + 10, Math.min(xOf(m.ms), PAD.l + CW - 10));
          return (
            <text key={`mr-${m.ms}`} x={mx} y={PAD.t - 2.5} textAnchor="middle" fontSize={4.5} fontWeight={600} fill="#2a78d6">
              {newRatio} g/kg
            </text>
          );
        })}

        {pts.map(
          (p) =>
            p.target != null && (
              <line
                key={`t-${p.date}`}
                x1={xOf(p.ms) - barW * 0.7}
                x2={xOf(p.ms) + barW * 0.7}
                y1={yOf(p.target)}
                y2={yOf(p.target)}
                stroke="#1c1c1e"
                strokeWidth={1}
                strokeLinecap="round"
                opacity={0.7}
              />
            ),
        )}

        {/* Weight/mode-based suggested floor for that date — a lighter
            dashed tick distinct from the solid black "actually recorded"
            floor tick above, so the two can be compared per day. */}
        {pts.map(
          (p) =>
            p.suggested != null && (
              <line
                key={`s-${p.date}`}
                x1={xOf(p.ms) - barW * 0.7}
                x2={xOf(p.ms) + barW * 0.7}
                y1={yOf(p.suggested)}
                y2={yOf(p.suggested)}
                stroke="#2a78d6"
                strokeWidth={1}
                strokeDasharray="1.5,1"
                strokeLinecap="round"
                opacity={0.65}
              />
            ),
        )}

        {pts
          .filter((_, i) => i % Math.max(1, Math.floor(pts.length / 4)) === 0)
          .map((p) => (
            <text key={p.date} x={xOf(p.ms)} y={yBaseline + 10} textAnchor="middle" fontSize={7} fill="#aeaeb2">
              {p.date.slice(5)}
            </text>
          ))}

        {tip &&
          (() => {
            const maintLabel = maintToggleLabel(tip.maint);
            const TW = maintLabel ? 102 : tip.suggested != null ? 78 : 58;
            const TH = 30 + (maintLabel ? 9 : 0);
            const tx = Math.max(PAD.l, Math.min(xOf(tip.ms) - TW / 2, PAD.l + CW - TW));
            const ty = PAD.t + 2;
            return (
              <g style={{ pointerEvents: 'none' }}>
                <line x1={xOf(tip.ms)} y1={PAD.t} x2={xOf(tip.ms)} y2={yBaseline} stroke="rgba(28,28,30,.2)" strokeWidth={1} />
                <rect x={tx} y={ty} width={TW} height={TH} rx={3} fill="#1c1c1e" opacity={0.92} />
                <text x={tx + TW / 2} y={ty + 7} textAnchor="middle" fontSize={4.5} fill="#aeaeb2">
                  {tip.date.slice(5)}
                </text>
                <text x={tx + TW / 2} y={ty + 16} textAnchor="middle" fontSize={7} fontWeight={700} fill={tip.tier ? NET_TIER_COLOR[tip.tier] : '#6ba9e8'}>
                  {Math.round(tip.Protein || 0)}g
                </text>
                {tip.target != null && (
                  <text x={tx + TW / 2} y={ty + 22} textAnchor="middle" fontSize={4} fill="#aeaeb2">
                    of {tip.target}g floor
                  </text>
                )}
                {tip.suggested != null && (
                  <text x={tx + TW / 2} y={ty + 28} textAnchor="middle" fontSize={4} fill="#6ba9e8">
                    suggested {tip.suggestedMode === 'maintenance' ? 'maintenance' : 'weight loss'}: {tip.suggested}g
                  </text>
                )}
                {maintLabel && (
                  <text x={tx + TW / 2} y={ty + TH - 5} textAnchor="middle" fontSize={4.5} fontWeight={600} fill="#c7c7cc">
                    {maintLabel}
                  </text>
                )}
              </g>
            );
          })()}
      </svg>

      <div className="flex gap-3 px-3.5 pt-2 text-xs flex-wrap">
        <Stat label="Avg Protein" value={`${Math.round(avgProtein)} g/day`} color="#2a78d6" />
        <Stat label="Days at Floor" value={pctAtFloor != null ? `${pctAtFloor}%` : '—'} note="of days" color="#3c3c43" />
      </div>

      <div className="px-3.5 py-1.5 text-[11px] font-semibold text-slate-600 flex gap-3.5 flex-wrap">
        <ChartLegendSwatch color={NET_TIER_COLOR.good} label="At floor" thick />
        <ChartLegendSwatch color={NET_TIER_COLOR.ok} label="Close (85–99%)" thick />
        <ChartLegendSwatch color={NET_TIER_COLOR.bad} label="Short (<85%)" thick />
        <ChartLegendSwatch color="#2a78d6" label="Suggested (weight/mode)" dashed thick />
        {maintMarkers.length > 0 && <ChartLegendSwatch color="#8e8e93" label="Maintenance toggle" dashed thick />}
      </div>

      <div className="px-3.5 pb-3 flex items-center gap-2 flex-wrap">
        {!editing ? (
          <>
            <span className="text-[11px] text-slate-400">Floor: {currentTarget != null ? `${currentTarget}g` : 'not set'}</span>
            {isAdmin && (
              <button type="button" onClick={startEdit} className="text-[11px] font-semibold text-blue-600">
                Edit
              </button>
            )}
          </>
        ) : (
          <>
            <input
              type="number"
              step={1}
              value={draftTarget}
              onChange={(e) => setDraftTarget(e.target.value)}
              className="w-[68px] text-xs px-1.5 py-1 rounded-md border border-slate-300"
            />
            <span className="text-[11px] text-slate-400">effective</span>
            <input
              type="date"
              value={draftDate}
              onChange={(e) => setDraftDate(e.target.value)}
              className="text-xs px-1.5 py-1 rounded-md border border-slate-300"
            />
            <button
              type="button"
              onClick={saveTarget}
              disabled={saving}
              className="text-[11px] font-semibold text-white bg-blue-600 rounded-md px-2.5 py-1 disabled:opacity-50"
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setSaveErr('');
              }}
              disabled={saving}
              className="text-[11px] text-slate-400"
            >
              Cancel
            </button>
            {saveErr && <span className="text-[11px] text-red-500">{saveErr}</span>}
            {todaySuggestion != null && (
              <div className="basis-full text-[10.5px] text-slate-400">
                Suggested {maintenanceMode ? 'maintenance' : 'weight loss'}: {todaySuggestion.value}g ({(currentWeightLbs! / LBS_PER_KG).toFixed(1)} kg ×{' '}
                {PROTEIN_G_PER_KG[todaySuggestion.mode]} g/kg){' '}
                <button type="button" onClick={() => setDraftTarget(String(todaySuggestion.value))} className="font-semibold text-blue-600">
                  Use
                </button>
              </div>
            )}
            {history.length > 0 && (
              <div className="basis-full flex items-center gap-2.5 flex-wrap text-[10.5px] text-slate-500">
                <span className="text-slate-400">History:</span>
                {history.map((h) => (
                  <span key={h.date} className="inline-flex items-center gap-1">
                    {h.date.slice(5)}: {h.target}g
                    <button
                      type="button"
                      onClick={() => deleteEntry(h.date)}
                      disabled={deletingDate === h.date}
                      aria-label={`Delete ${h.date} entry`}
                      className="text-red-500 disabled:opacity-50"
                    >
                      {deletingDate === h.date ? '…' : '×'}
                    </button>
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
