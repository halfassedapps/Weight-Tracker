// "Where this number comes from" for the maintenance calorie suggestion.
// Explanation ported from V1's MeasuredTdeeInfoDot (index.html:8618); the
// averages and per-day table are V2 additions.
import { InfoDot } from './InfoDot';
import type { TdeeBreakdown } from '../lib/domain/dosing';

const fmtDay = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const cal = (n: number) => Math.round(n).toLocaleString('en-US');

interface MeasuredTdeeInfoProps {
  breakdown: TdeeBreakdown | null;
  /** the number on the card, which can lag `breakdown.value` (see stickyMeasuredTdee) */
  shown: number | null;
}

export function MeasuredTdeeInfo({ breakdown, shown }: MeasuredTdeeInfoProps) {
  return (
    <InfoDot fullWidth>
      <div className="text-xs font-bold mb-1">Where this number comes from</div>
      {!breakdown ? (
        <div>Not enough data: no Basal or Active energy logged in the last 14 complete days.</div>
      ) : (
        <>
          <div className="opacity-75">
            {breakdown.days.length} days with energy data, {fmtDay(breakdown.days[0].date)} – {fmtDay(breakdown.days[breakdown.days.length - 1].date)}. Today is left out
            until it is complete.
          </div>
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 tabular-nums">
            <dt>Avg basal energy</dt>
            <dd className="text-right">{cal(breakdown.avgBasal)}</dd>
            <dt>+ Avg active energy</dt>
            <dd className="text-right">{cal(breakdown.avgActive)}</dd>
            <dt>− Avg exercise</dt>
            <dd className="text-right">{cal(breakdown.avgExercise)}</dd>
            <dt className="font-bold border-t border-white/25 mt-1 pt-1">Base burn (latest)</dt>
            <dd className="text-right font-bold border-t border-white/25 mt-1 pt-1">{cal(breakdown.value)} cal/day</dd>
            <dt className="opacity-75">Total with exercise (TDEE)</dt>
            <dd className="text-right opacity-75">{cal(breakdown.avgBasal + breakdown.avgActive)} cal/day</dd>
          </dl>
          {shown != null && shown !== breakdown.value && (
            <div className="mt-1.5 text-[#ffd60a]">The card shows {cal(shown)}: it only updates once the result moves by 75 calories or more.</div>
          )}
          <table className="mt-2 w-full tabular-nums text-right">
            <thead className="opacity-60">
              <tr>
                <th className="text-left font-semibold">Day</th>
                <th className="font-semibold">Basal</th>
                <th className="font-semibold">Active</th>
                <th className="font-semibold">Exercise</th>
                <th className="font-semibold">Base</th>
              </tr>
            </thead>
            <tbody>
              {breakdown.days.map((d) => (
                <tr key={d.date}>
                  <td className="text-left">{fmtDay(d.date)}</td>
                  <td>{cal(d.basal)}</td>
                  <td>{cal(d.active)}</td>
                  <td>
                    {d.exercise ? `−${cal(d.exercise)}` : '—'}
                    {d.capped && '*'}
                  </td>
                  <td className="font-semibold">{cal(d.base)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-1.5 opacity-60">
            Exercise is intervals.icu ride calories, or all Active Energy on a logged workout day without them. It never exceeds that day's Active Energy.
            {breakdown.days.some((d) => d.capped) && ' * Rides reported more than Active Energy, so all of it was subtracted.'}
          </div>
        </>
      )}
    </InfoDot>
  );
}
