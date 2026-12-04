// Ported from V1's DosePanel (index.html:3841-4337) — the trend-based dose
// recommendation box, its Maintenance Mode counterpart, the persistent-GI-
// intolerance warning, the calorie-suggestion alternative, and the vial/
// syringe draw-up calculator (SyringeDrawUpSection/DoseCalculatorModal).
// Scope note: the TDEE-calculator popover (TdeeCalculatorModal/BMR profile
// editor) is still deferred — a secondary convenience layered on top of
// this core guidance, not the guidance itself. Manually overriding a
// calorie target (if "Accept" isn't the number you want) is already
// possible from the Nutrition tab's own Edit controls.
import { useEffect, useState } from 'react';
import { Card } from './Card';
import { InfoDot } from './InfoDot';
import { MeasuredTdeeInfo } from './MeasuredTdeeInfo';
import { SyringeDrawUpSection } from './SyringeDrawUpSection';
import { useAuth } from '../hooks/useAuth';
import { useGistData } from '../hooks/useGistData';
import { useGistWrite } from '../hooks/useGistWrite';
import {
  DOSE_HOLD_EXPIRE_DAYS,
  DOSE_INCREASE_HOLD_DAYS,
  DOSE_MAINTENANCE_HOLD_DAYS,
  DOSE_STEP_MG,
  MAINTENANCE_DOSE_STEP_MG,
  daysSinceLastDoseChange,
  getDoseSchedule,
  getRecommendation,
  maintenanceTdeeBreakdown,
  keepCurrentCalorieTarget,
  maintenanceDoseGuidance,
} from '../lib/domain/dosing';
import { deriveMaintenanceState } from '../lib/domain/maintenance';
import { GI_NAUSEA_BAD, GI_TOLERANCE_WINDOW_DAYS, targetActiveAt, upsertDatedTarget } from '../lib/domain/tdee';
import { computeLogbook } from '../lib/domain/weightSeries';
import { msToLocalDate } from '../lib/domain/csv';
import { safeGetJSON, safeSetItem, safeSetJSON } from '../lib/storage';
import { usePendingSurvey } from '../hooks/usePendingSurvey';

const SCHED_DAYS_LNG = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const LOSS_PHASE_CAL_STEP = 100;

const LS_DOSE_HOLD_KEY = 'weight-tracker-v2:doseHold';
interface DoseHold {
  doseMg: number;
  at: number;
}

interface DoseRecommendationCardProps {
  /** Weight tab usage: render nothing unless Maintenance Mode is active, so
   * the loss-phase "Next Dose Recommendation" card doesn't duplicate onto
   * the Weight tab for anyone not yet in Maintenance Mode. */
  onlyWhenMaintenance?: boolean;
  /** Makes the card's body collapsible behind its own header, remembering
   * open/closed per `storageKey` — the Weight and Dosing tabs each render
   * this same component, so each needs its own remembered state and its
   * own default (closed on Weight, open on Dosing). */
  collapsible?: { storageKey: string; defaultOpen: boolean };
}

export function DoseRecommendationCard({ onlyWhenMaintenance = false, collapsible }: DoseRecommendationCardProps = {}) {
  const { data: gist, isLoading, error } = useGistData();
  const { isAdmin } = useAuth();
  const gistWrite = useGistWrite();

  const { pendingSurvey } = usePendingSurvey();
  const [open, setOpen] = useState(() => {
    if (!collapsible) return true;
    const saved = localStorage.getItem(collapsible.storageKey);
    return saved != null ? saved === 'true' : collapsible.defaultOpen;
  });
  const toggleOpen = () => {
    if (!collapsible) return;
    setOpen((v) => {
      const next = !v;
      safeSetItem(collapsible.storageKey, String(next));
      return next;
    });
  };
  const [doseHold, setDoseHold] = useState<DoseHold | null>(() => safeGetJSON(LS_DOSE_HOLD_KEY));
  const [calEditing, setCalEditing] = useState(false);
  const [calDraft, setCalDraft] = useState('');
  const [calSaving, setCalSaving] = useState(false);
  const [calErr, setCalErr] = useState('');

  const holdAtDose = (doseMg: number) => {
    const next = { doseMg, at: new Date().setHours(0, 0, 0, 0) };
    setDoseHold(next);
    safeSetJSON(LS_DOSE_HOLD_KEY, next);
  };
  const clearDoseHold = () => {
    setDoseHold(null);
    safeSetJSON(LS_DOSE_HOLD_KEY, null);
  };

  // Proactively clear an expired hold so a later visit starts clean.
  useEffect(() => {
    if (doseHold && new Date().setHours(0, 0, 0, 0) - doseHold.at >= DOSE_HOLD_EXPIRE_DAYS * 86400000) clearDoseHold();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doseHold]);

  const todayMs = new Date().setHours(0, 0, 0, 0);
  const tdeeBreakdown = gist ? maintenanceTdeeBreakdown(gist.calories, gist.intervalsActivities?.calMap, todayMs) : null;

  if (isLoading) return <p className="p-6 text-center text-sm text-slate-400">Loading…</p>;
  if (error) return <p className="p-6 text-center text-sm text-red-600">Failed to load: {(error as Error).message}</p>;
  if (!gist || !gist.injections.length) return null;

  const ds = getDoseSchedule(gist.injections, gist.injSchedule, false);
  if (!ds) return null;
  const rows = computeLogbook(gist.entries);
  const recent = rows.find((r) => r.twoWeekLoss != null);
  if (!recent) return null;

  const rec = getRecommendation(rows, ds, gist.calories, gist.calorieTargets, gist.intervalsActivities?.calMap, todayMs, pendingSurvey);
  if (!rec) return null;

  const { g, dose, recWeekly, perInjMg, gi, crossCheck } = rec;
  const { lastInj, intervalActive, injPerWeek, weeklyDose, nextInjMs } = ds;
  const lossSign = recent.twoWeekLoss! >= 0 ? '↓' : '↑';
  const nextInjDate = new Date(nextInjMs);
  const nextInjLabel = `${SCHED_DAYS_LNG[nextInjDate.getDay()]} ${nextInjDate.getHours() < 12 ? 'AM' : 'PM'}`;

  const subtext = g.recentlyIncreased
    ? `Your dose was increased recently — the 2-week trend hasn't had time to reflect it yet, so this holds (reassessing ${DOSE_INCREASE_HOLD_DAYS} days after the increase).`
    : g.giOverride
      ? gi && gi.avgNausea >= GI_NAUSEA_BAD
        ? `You're averaging ${gi.avgNausea.toFixed(1)}/10 nausea over the last ${GI_TOLERANCE_WINDOW_DAYS} days — GI tolerability appears to be the limiting factor, so this holds rather than increasing. Confirm with your prescriber.`
        : `Today's nausea (${gi?.latestNausea}/10) is severe enough on its own to hold this week, even though your recent average is milder. Confirm with your prescriber.`
      : g.overridden
        ? `You're averaging ${Math.round(Math.abs(rec.appetite!.avgDeviation))} cal/day under your exercise-adjusted target over the last ${rec.appetite!.days} days — appetite appears well-suppressed at the current dose, so this holds rather than increasing. Confirm with your prescriber.`
        : g.crossCheckBypassed
          ? `You're averaging ${Math.round(Math.abs(rec.appetite!.avgDeviation))} cal/day under target, but still reporting real hunger/food noise — that deficit may be coming from effort rather than suppressed appetite, so this increases rather than holding.`
          : g.action === 'increase'
            ? recent.twoWeekLoss! < 0
              ? `Weight trending up — increase by ${DOSE_STEP_MG} mg`
              : `Progress below 3 lbs/2wk — increase by ${DOSE_STEP_MG} mg`
            : g.action === 'stay'
              ? 'Weight loss on track — hold current dose'
              : g.action === 'monitor'
                ? 'Strong loss — stay put; drop down if >5 lbs next 2 wks too'
                : 'Unusually rapid loss — consult your prescriber';

  // Only an "increase" can be held. Keyed to ds.lastDose, not just "is there
  // a hold at all", so a hold declared at one dose doesn't keep silently
  // applying after a real injection changes it.
  const doseHoldAgeDays = doseHold ? Math.floor((todayMs - doseHold.at) / 86400000) : null;
  const doseHoldExpired = doseHoldAgeDays != null && doseHoldAgeDays >= DOSE_HOLD_EXPIRE_DAYS;
  const doseHoldActive = g.action === 'increase' && !!doseHold && !doseHoldExpired && doseHold.doseMg === ds.lastDose;
  const doseHoldDaysLeft = doseHoldActive ? DOSE_HOLD_EXPIRE_DAYS - doseHoldAgeDays! : null;

  const maint = deriveMaintenanceState(gist.maintenanceHistory, todayMs);
  if (onlyWhenMaintenance && !maint.maintenanceMode) return null;
  const maintDaysSinceChange = maint.maintenanceMode ? daysSinceLastDoseChange(gist.injections, todayMs) : null;
  const maintDoseChangeHold = maintDaysSinceChange != null && maintDaysSinceChange < DOSE_MAINTENANCE_HOLD_DAYS;
  const maintDaysSinceStart = maint.maintenanceMode && maint.maintenanceSince ? Math.floor((todayMs - new Date(`${maint.maintenanceSince}T12:00:00`).getTime()) / 86400000) : null;
  const maintGuidance = maint.maintenanceMode
    ? maintenanceDoseGuidance(recent.twoWeekLoss, weeklyDose, maintDoseChangeHold, maintDaysSinceChange, maintDaysSinceStart, gist.maintenanceDriftLbs)
    : null;

  const todayStr = msToLocalDate(Date.now());
  const maintCurrentCalTarget = maint.maintenanceMode ? targetActiveAt(gist.calorieTargets, todayStr) : null;
  const maintSuggestedCalTarget = maint.maintenanceMode ? (tdeeBreakdown?.value ?? null) : null;

  const keepCalTarget = keepCurrentCalorieTarget(maintSuggestedCalTarget, maintCurrentCalTarget, recent.twoWeekLoss!);
  const shownCalTarget = keepCalTarget ? maintCurrentCalTarget : maintSuggestedCalTarget;

  const lossCalDirection = g.action === 'increase' ? -1 : g.action === 'monitor' ? 1 : null;
  const lossCurrentCalTarget = targetActiveAt(gist.calorieTargets, todayStr);
  const lossSuggestedCalTarget =
    !maint.maintenanceMode && lossCalDirection != null && lossCurrentCalTarget != null ? lossCurrentCalTarget + lossCalDirection * LOSS_PHASE_CAL_STEP : null;

  const displayG = maint.maintenanceMode ? maintGuidance! : doseHoldActive ? { action: 'stay' as const, label: 'Holding at your dose', color: '#34c759', bg: '#f0fdf4', note: '' } : g;
  const displayRecWeekly = maint.maintenanceMode ? (maintGuidance!.suggestedDoseMg ?? weeklyDose) : doseHoldActive ? weeklyDose : recWeekly;
  const displayPerInjMg = maint.maintenanceMode ? displayRecWeekly / injPerWeek : doseHoldActive ? weeklyDose / injPerWeek : perInjMg;
  const displaySubtext = maint.maintenanceMode
    ? maintGuidance!.note
    : doseHoldActive
      ? `You chose to hold at ${Math.round(weeklyDose * 10) / 10} mg/wk on ${new Date(doseHold!.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} instead of increasing. This hold auto-expires in ${doseHoldDaysLeft} day${doseHoldDaysLeft === 1 ? '' : 's'}.`
      : subtext;

  // Maintenance mode steps in MAINTENANCE_DOSE_STEP_MG (0.25mg), not the
  // loss-phase DOSE_STEP_MG (0.5mg) — see maintenanceDoseGuidance — and its
  // "stay" band is the user's own configured maintenanceDriftLbs rather
  // than a fixed 3–5 lb window, so this list has to mirror that function's
  // actual thresholds rather than reusing the loss-phase rules unchanged.
  const driftLbs = gist.maintenanceDriftLbs;
  const DOSING_RULES = maint.maintenanceMode
    ? [
        { range: '> 8 lbs regained / 2 wks', action: 'Contact prescriber', color: '#ff3b30' },
        { range: '5–8 lbs regained / 2 wks', action: 'Hold — monitor closely', color: '#ff9500' },
        { range: `Within ± ${driftLbs} lbs / 2 wks`, action: 'Stay at current dose', color: '#34c759' },
        { range: `> ${driftLbs} lbs lost / 2 wks`, action: `Decrease by ${MAINTENANCE_DOSE_STEP_MG} mg`, color: '#4a90d9' },
        { range: `> ${driftLbs} lbs regained / 2 wks`, action: `Increase by ${MAINTENANCE_DOSE_STEP_MG} mg`, color: '#4a90d9' },
      ]
    : [
        { range: '> 8 lbs / 2 wks', action: 'Contact prescriber', color: '#ff3b30' },
        { range: '> 5–8 lbs / 2 wks', action: `Stay — monitor closely; decrease dose by ${DOSE_STEP_MG} mg if it repeats next 2 wks`, color: '#ff9500' },
        { range: '3–5 lbs / 2 wks', action: 'Stay at current dose', color: '#34c759' },
        { range: '< 3 lbs / 2 wks', action: `Increase by ${DOSE_STEP_MG} mg (incl. weight gain)`, color: '#ff9500' },
      ];

  const saveCalorieTarget = async (n: number) => {
    setCalSaving(true);
    setCalErr('');
    try {
      await gistWrite.mutateAsync((current) => ({
        ...current,
        calorieTargets: upsertDatedTarget(current.calorieTargets, todayStr, n),
      }));
      setCalSaving(false);
      setCalEditing(false);
    } catch {
      setCalSaving(false);
      setCalErr("Couldn't save — try again.");
    }
  };

  const stopMaintenance = () => {
    const stopDoseMg = weeklyDose;
    const stopDateStr = msToLocalDate(Date.now());
    gistWrite.mutate((current) => ({
      ...current,
      maintenanceHistory: [...current.maintenanceHistory, { date: stopDateStr, action: 'stop' as const, doseMg: stopDoseMg }],
    }));
  };

  return (
    // !overflow-visible (Tailwind's important modifier, needed to reliably
    // beat Card's own base overflow-hidden) — the "Dosing increment rules"
    // popover below is absolutely positioned inside this card, and with the
    // card now collapsible it can be shrunk to just its header's height,
    // leaving no room for the popover before Card's own clipping cuts it
    // off. The popover already carries its own z-index to float above
    // whatever sits below once it's no longer clipped.
    <Card className="px-3.5 py-3 !overflow-visible">
      <div
        className={`flex items-center gap-1.5 mb-1.5 relative -mx-3.5 -mt-3 px-3.5 py-3 ${collapsible ? 'cursor-pointer select-none' : ''}`}
        onClick={collapsible ? toggleOpen : undefined}
        role={collapsible ? 'button' : undefined}
        aria-expanded={collapsible ? open : undefined}
      >
        {collapsible && (
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
            className={`shrink-0 text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`}
          >
            <path d="M9 18l6-6-6-6" />
          </svg>
        )}
        <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">
          {maint.maintenanceMode ? 'Maintenance Dose Guidance' : 'Next Dose Recommendation'}
        </div>
        <span onClick={(e) => e.stopPropagation()}>
          <InfoDot>
            <div className="text-xs font-bold mb-1.5">Dosing increment rules</div>
            <div className="flex flex-col gap-1.5">
              {DOSING_RULES.map((r) => (
                <div key={r.range} className="flex items-baseline gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full shrink-0 mt-0.5" style={{ background: r.color }} />
                  <span className="text-[11.5px] leading-tight">
                    <span className="font-semibold">{r.range}</span>
                    <span className="opacity-70"> — {r.action}</span>
                  </span>
                </div>
              ))}
            </div>
          </InfoDot>
        </span>
        {maint.maintenanceMode && isAdmin && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              stopMaintenance();
            }}
            disabled={gistWrite.isPending}
            className="ml-auto text-[11px] font-semibold text-slate-500 underline disabled:opacity-50"
          >
            Stop Maintenance Mode
          </button>
        )}
      </div>

      {open && (
      <div className="p-3 rounded-[10px]" style={{ background: displayG.bg, border: `1px solid ${displayG.color}33` }}>
        <div className="flex items-center gap-3.5">
          <div className="text-center min-w-[72px]">
            <div className="text-[11px] font-semibold uppercase tracking-wide mb-0.5" style={{ color: displayG.color }}>
              {displayG.action === 'increase' ? 'Increase to' : displayG.action === 'decrease' ? 'Decrease to' : displayG.action === 'contact' ? 'Hold at' : 'Stay at'}
            </div>
            <div className="text-[22px] font-extrabold leading-none tabular-nums" style={{ color: displayG.color }}>
              {maint.maintenanceMode ? Math.round(displayRecWeekly * 100) / 100 : Math.round(displayRecWeekly * 10) / 10} mg
            </div>
            <div className="text-[11px] mt-0.5 opacity-75" style={{ color: displayG.color }}>
              {intervalActive
                ? `${Math.round(displayPerInjMg * 100) / 100} mg every ${(gist.injSchedule as { everyNDays: number }).everyNDays}d`
                : injPerWeek > 1
                  ? `${Math.round(displayPerInjMg * 100) / 100} mg × ${injPerWeek}/wk`
                  : 'per week'}
            </div>
            {!maint.maintenanceMode && displayG.action === 'increase' && dose == null && <div className="text-[11px] text-slate-400 mt-0.5">max reached</div>}
          </div>
          <div className="w-px self-stretch" style={{ background: `${displayG.color}33` }} />
          <div className="flex-1">
            <div className="text-sm font-semibold text-slate-900 mb-1">{displayG.label}</div>
            <div className="text-[13px] text-slate-700 leading-snug">{displaySubtext}</div>
            <div className="text-xs text-slate-400 mt-1.5">
              2-wk loss: {lossSign}
              {Math.abs(recent.twoWeekLoss!).toFixed(1)} lbs &nbsp;·&nbsp; current: ≈{Math.round(weeklyDose * 10) / 10} mg/wk
              {intervalActive ? ` (${lastInj.doseMg} mg every ${(gist.injSchedule as { everyNDays: number }).everyNDays}d)` : injPerWeek > 1 ? ` (${lastInj.doseMg} mg × ${injPerWeek})` : ''}
            </div>
            <div className="text-xs text-slate-400 mt-1">Your next injection is planned for {nextInjLabel}.</div>
            {!maint.maintenanceMode && !doseHoldActive && (g.overridden || g.crossCheckBypassed) && crossCheck && (
              <div className="text-[11.5px] text-slate-400 mt-1.5 italic">
                {crossCheck.type === 'corroborated' ? '✓ ' : '⚠ '}
                {crossCheck.note}
              </div>
            )}
            {!maint.maintenanceMode && isAdmin && g.action === 'increase' && !doseHoldActive && (
              <button type="button" onClick={() => holdAtDose(ds.lastDose)} className="text-[11px] font-semibold text-blue-600 underline mt-1.5 block">
                Stay at {Math.round(weeklyDose * 10) / 10} mg instead →
              </button>
            )}
            {!maint.maintenanceMode && isAdmin && doseHoldActive && (
              <button type="button" onClick={clearDoseHold} className="text-[11px] font-semibold text-blue-600 underline mt-1.5 block">
                Reconsider — show increase guidance →
              </button>
            )}
          </div>
        </div>

        {maint.maintenanceMode && (
          <CalorieSuggestionRow
            label={displayG.action === 'decrease' || displayG.action === 'increase' ? 'Or adjust daily base calories, less exercise credit' : 'Daily base calorie target, less exercise credit'}
            suggested={shownCalTarget}
            keepNote={
              keepCalTarget
                ? `Your weight is flat or falling, so no cut is suggested. The measured base is ${maintSuggestedCalTarget}.`
                : undefined
            }
            exercise={tdeeBreakdown ? { avg: tdeeBreakdown.avgExercise, totalBurn: tdeeBreakdown.avgBasal + tdeeBreakdown.avgActive } : undefined}
            info={<MeasuredTdeeInfo breakdown={tdeeBreakdown} />}
            alreadySet={displayG.action !== 'decrease' && displayG.action !== 'increase' && maintCurrentCalTarget != null && maintCurrentCalTarget === maintSuggestedCalTarget}
            description="Use this as your MyFitnessPal calorie goal. Exercise calories are credited on top of it."
            isAdmin={isAdmin}
            calEditing={calEditing}
            calDraft={calDraft}
            calSaving={calSaving}
            calErr={calErr}
            setCalDraft={setCalDraft}
            setCalEditing={setCalEditing}
            setCalErr={setCalErr}
            onAccept={() => maintSuggestedCalTarget != null && saveCalorieTarget(maintSuggestedCalTarget)}
            onSave={() => saveCalorieTarget(parseFloat(calDraft))}
            borderColor={displayG.color}
          />
        )}

        {lossSuggestedCalTarget != null && (
          <CalorieSuggestionRow
            label="Or adjust calories instead"
            suggested={lossSuggestedCalTarget}
            alreadySet={false}
            description={`${LOSS_PHASE_CAL_STEP} cal/day ${lossCalDirection! < 0 ? 'less' : 'more'} than your current target — ${
              lossCalDirection! < 0 ? 'an alternative to increasing dose.' : 'an alternative to waiting out the next 2 weeks at this dose.'
            }`}
            isAdmin={isAdmin}
            calEditing={calEditing}
            calDraft={calDraft}
            calSaving={calSaving}
            calErr={calErr}
            setCalDraft={setCalDraft}
            setCalEditing={setCalEditing}
            setCalErr={setCalErr}
            onAccept={() => saveCalorieTarget(lossSuggestedCalTarget)}
            onSave={() => saveCalorieTarget(parseFloat(calDraft))}
            borderColor={displayG.color}
          />
        )}

        {gi?.persistent && (
          <div className="mt-2.5 p-2.5 rounded-[10px] bg-[#fff8ee] border border-[#ff950055]">
            <div className="text-[12.5px] font-semibold text-[#b8720a]">
              ⚠ Nausea ≥{GI_NAUSEA_BAD}/10 at your last two injections at {gi.persistentDoseMg} mg
            </div>
            <div className="text-[11.5px] text-slate-400 mt-0.5">Consider discussing stepping back down to your prior dose with your prescriber.</div>
          </div>
        )}
      </div>
      )}

      {open && <SyringeDrawUpSection doseMg={displayPerInjMg} injPerWeek={injPerWeek} color={displayG.color} sortedInjections={ds.sortedInj} />}
    </Card>
  );
}

interface CalorieSuggestionRowProps {
  label: string;
  /** extra control beside the label, e.g. an info popup for the suggested number */
  info?: React.ReactNode;
  suggested: number | null;
  /** set when `suggested` is the current target being held rather than a new one */
  keepNote?: string;
  /** average exercise credit and total burn, to put the base number in context */
  exercise?: { avg: number; totalBurn: number };
  alreadySet: boolean;
  description: string;
  isAdmin: boolean;
  calEditing: boolean;
  calDraft: string;
  calSaving: boolean;
  calErr: string;
  setCalDraft: (v: string) => void;
  setCalEditing: (v: boolean) => void;
  setCalErr: (v: string) => void;
  onAccept: () => void;
  onSave: () => void;
  borderColor: string;
}

function CalorieSuggestionRow({
  label,
  info,
  suggested,
  keepNote,
  exercise,
  alreadySet,
  description,
  isAdmin,
  calEditing,
  calDraft,
  calSaving,
  calErr,
  setCalDraft,
  setCalEditing,
  setCalErr,
  onAccept,
  onSave,
  borderColor,
}: CalorieSuggestionRowProps) {
  return (
    <div className="mt-2.5 pt-2.5" style={{ borderTop: `1px solid ${borderColor}33` }}>
      <div className="relative text-[10.5px] font-bold text-slate-400 uppercase tracking-wide mb-1.5">
        {label}
        {info}
      </div>
      <div className="flex items-center gap-3 p-2.5 rounded-[10px] bg-white border border-[rgba(74,144,217,.3)]">
        <div className="text-center min-w-[60px] shrink-0">
          <div className="text-lg font-extrabold leading-none text-blue-600 tabular-nums">{suggested ?? '—'}</div>
          <div className="text-[9.5px] text-blue-600 opacity-75">cal/day</div>
        </div>
        <div className="flex-1 min-w-0">
          {keepNote ? (
            <>
              <div className="text-[12.5px] font-semibold text-slate-900 leading-snug">Keep your current target.</div>
              <div className="text-[11px] text-slate-400">{keepNote}</div>
            </>
          ) : alreadySet ? (
            <div className="text-[12.5px] font-semibold text-slate-900 leading-snug">Automatically set to this.</div>
          ) : (
            <div className="text-[11px] text-slate-400">{description}</div>
          )}
          {exercise && suggested != null && (
            <div className="text-[11px] text-slate-500 mt-1">
              About {Math.round(suggested + exercise.avg).toLocaleString('en-US')} on an average day with exercise credit. Measured total burn: about{' '}
              {Math.round(exercise.totalBurn).toLocaleString('en-US')}.
            </div>
          )}
          {keepNote ? null : suggested != null && alreadySet ? (
            <div className="text-[11px] font-semibold text-green-600 mt-1.5">✓ Already set to this</div>
          ) : (
            isAdmin &&
            suggested != null &&
            !calEditing && (
              <button type="button" onClick={onAccept} className="text-[11px] font-semibold text-blue-600 underline mt-1.5 block">
                Accept — set target to {suggested} →
              </button>
            )
          )}
          {isAdmin && calEditing && (
            <div className="flex items-center gap-1.5 mt-1.5">
              <input
                type="number"
                value={calDraft}
                onChange={(e) => setCalDraft(e.target.value)}
                className="w-[70px] text-xs px-1.5 py-1 rounded-md border border-slate-300"
              />
              <button type="button" onClick={onSave} disabled={calSaving} className="text-[11px] font-semibold text-blue-600">
                {calSaving ? 'Saving…' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setCalEditing(false);
                  setCalErr('');
                }}
                className="text-[11px] text-slate-400"
              >
                Cancel
              </button>
            </div>
          )}
          {calErr && <div className="text-[11px] text-red-500 mt-1">{calErr}</div>}
        </div>
      </div>
    </div>
  );
}
