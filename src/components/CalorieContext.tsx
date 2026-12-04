// What to read the calculated base target against. The big number on the card
// is always the calculation (the same one MeasuredTdeeInfo breaks down); the
// saved goal and actual intake are listed here, never swapped into its place.
const cal = (n: number) => Math.round(n).toLocaleString('en-US');

interface CalorieContextProps {
  suggested: number;
  savedTarget: number | null;
  avgExercise: number;
  avgIntake: number | null;
}

export function CalorieContext({ suggested, savedTarget, avgExercise, avgIntake }: CalorieContextProps) {
  const rows: [string, string][] = [
    ['With average exercise credit', `${cal(suggested + avgExercise)}/day`],
    ...(avgIntake != null ? [['You’ve been eating', `${cal(avgIntake)}/day`] as [string, string]] : []),
    ...(savedTarget != null && savedTarget !== suggested ? [['Your saved goal, before exercise', `${cal(savedTarget)}/day`] as [string, string]] : []),
  ];
  return (
    <>
      <dl className="mt-1.5 grid grid-cols-[1fr_auto] gap-x-3 text-[11px] text-slate-500 tabular-nums">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt>{label}</dt>
            <dd className="text-right font-semibold text-slate-700">{value}</dd>
          </div>
        ))}
      </dl>
      {savedTarget != null && suggested < savedTarget && avgIntake != null && avgIntake < suggested + avgExercise && (
        <div className="mt-1 text-[11px] font-semibold text-green-700">Lower than your saved goal, but with exercise it’s still more than you’ve been eating.</div>
      )}
    </>
  );
}
