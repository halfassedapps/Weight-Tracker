import { useMemo, useRef, useState, type RefObject } from 'react';
import { lbsAtMs } from '../../../lib/domain/weightSeries';
import { wrapText } from '../../../lib/domain/format';
import { maintToggleLabel } from '../../../lib/domain/maintenance';
import { buildGoalSegments, goalPeriodAt } from '../../../lib/domain/goalHistory';
import { TodayMarker } from '../shared/TodayMarker';
import { ScanModal } from '../../ScanModal';
import type { BodyScanImage } from '../../../hooks/useBodyScans';
import type { WeightAnnotation } from '../../../lib/gist/types';
import type { GoalChangeMarker, WeightSeries } from './useWeightSeries';

const VW = 360;
const VH = 200;
// Annotation pills sit in their own row below the x-axis month labels (not
// above the plotted line, where they used to collide with those labels).
// Sized down from the original V1-ported dimensions (pillH 9, fontSize 4.8)
// since full-size pills crowded the axis once there could be several in
// view; ANNO_ROW_H reserves room for however many rows the current view's
// annotations actually stack into (computed below, before PAD/CH), not a
// fixed worst case.
const ANNO_SCALE = 0.65;
const ANNO_PILL_H = 9 * ANNO_SCALE;
const ANNO_FONT_SIZE = 4.8 * ANNO_SCALE;
const ANNO_ROW_GAP = 1.5;
const ANNO_COL_GAP = 2;
const ANNO_TOP_GAP = 7;
const ANNO_BOTTOM_MARGIN = 2;
const PAD_LR = { l: 38, r: 14 };
// Dose-callout pills (below) live in a dedicated band above the plotted
// line, clear of the data entirely — only reserved while they're actually
// drawn (hideInjections off), otherwise it's just dead space at the top.
const PILL_H = 6;
const PILL_GAP = 2;
const PILL_ROW_Y = [2, 2 + PILL_H + 2]; // row 0 top, row 1 top

interface ChartProps {
  svgRef: RefObject<SVGSVGElement | null>;
  series: WeightSeries;
  /** Current goal — legacy periods get their own value from series.goalPeriods instead. */
  goalLbs: number;
  /** Share view only — flattens the per-dose line coloring so a public link never implies dosing history. */
  hideInjections?: boolean;
  annotations: WeightAnnotation[];
  /** ZOZOFit 3D-scan dates — rendered as small icons on the x-axis with a hover popover showing the scan image. */
  scanImages?: BodyScanImage[];
  /** Admin-only controls (add/edit/delete) — pills themselves always render, same as V1's share view. */
  isAdmin?: boolean;
  onAddAnnotation?: () => void;
  onEditAnnotation?: (a: WeightAnnotation) => void;
}

interface TipState {
  x: number;
  ms: number;
  lbs: number;
  maint: 'start' | 'stop' | null;
  goalChange: GoalChangeMarker | null;
}

function fmtShort(dateStr: string) {
  return new Date(`${dateStr}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function Chart({
  svgRef,
  series,
  goalLbs,
  hideInjections = false,
  annotations,
  scanImages = [],
  isAdmin = false,
  onAddAnnotation,
  onEditAnnotation,
}: ChartProps) {
  const [tip, setTip] = useState<TipState | null>(null);
  const [annoTip, setAnnoTip] = useState<string | null>(null);
  const [addBtnTip, setAddBtnTip] = useState(false);
  const [scanTip, setScanTip] = useState<string | null>(null);
  const [viewingScan, setViewingScan] = useState<BodyScanImage | null>(null);
  const annoHideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const { displayPts, trendLines, doseAt, doseChanges, modeAtMs, maintMarkers, goalPeriods, goalChangeMarkers, viewStartMs, viewEndMs } = series;
  const points = displayPts;
  const todayMs = new Date().setHours(12, 0, 0, 0);

  const PAD_T = hideInjections ? 14 : 32;
  const CW = VW - PAD_LR.l - PAD_LR.r;
  const xOf = (ms: number) => PAD_LR.l + ((ms - viewStartMs) / (viewEndMs - viewStartMs || 1)) * CW;

  // Annotation pill placement — date-ordered; a pill that would overlap the
  // previous one already placed in a row drops to the next row down, so
  // close-together annotations stack instead of colliding (e.g. "Sick" and
  // a same-week note). Computed before PAD/CH below, since the row count
  // determines how much vertical room the chart needs to reserve.
  const annoPlacements = useMemo(() => {
    const sorted = [...annotations].sort((a, b) => a.startDate.localeCompare(b.startDate));
    const rowRight: number[] = [];
    return sorted.map((a) => {
      const aStartMs = new Date(`${a.startDate}T12:00:00`).getTime();
      const aEndMs = new Date(`${a.endDate}T12:00:00`).getTime();
      const sameDay = a.startDate === a.endDate;
      const gx1 = Math.max(PAD_LR.l, Math.min(xOf(aStartMs), PAD_LR.l + CW));
      const gx2 = Math.max(PAD_LR.l, Math.min(xOf(aEndMs), PAD_LR.l + CW));
      const pillCx = sameDay ? gx1 : (gx1 + gx2) / 2;
      const maxPillW = sameDay ? 56 * ANNO_SCALE : Math.max(36 * ANNO_SCALE, Math.min(72 * ANNO_SCALE, gx2 - gx1));
      const maxChars = Math.max(1, Math.floor((maxPillW - 8 * ANNO_SCALE) / (3.4 * ANNO_SCALE)));
      const shortLabel = a.label.length > maxChars ? `${a.label.slice(0, Math.max(1, maxChars - 1))}…` : a.label;
      const pillW = sameDay
        ? Math.max(20 * ANNO_SCALE, Math.min(56 * ANNO_SCALE, 8 * ANNO_SCALE + shortLabel.length * 3.4 * ANNO_SCALE))
        : maxPillW;
      let row = 0;
      while (rowRight[row] !== undefined && rowRight[row] + ANNO_COL_GAP > pillCx - pillW / 2) row++;
      rowRight[row] = pillCx + pillW / 2;
      return { a, gx1, gx2, sameDay, pillCx, pillW, shortLabel, row };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [annotations, viewStartMs, viewEndMs, CW]);

  const annoRows = annoPlacements.length ? Math.max(...annoPlacements.map((p) => p.row)) + 1 : 1;
  const ANNO_ROW_H = ANNO_TOP_GAP + annoRows * ANNO_PILL_H + (annoRows - 1) * ANNO_ROW_GAP + ANNO_BOTTOM_MARGIN;
  const PAD = { ...PAD_LR, t: PAD_T, b: 30 + ANNO_ROW_H };
  const CH = VH - PAD.t - PAD.b;
  // Below the x-axis month-label text (which sits at PAD.t+CH+12), not
  // overlapping it like the pills used to.
  const ANNO_ROW_Y = PAD.t + CH + 12 + ANNO_TOP_GAP;

  const showAnno = (id: string) => {
    clearTimeout(annoHideTimer.current);
    setAnnoTip(id);
  };
  const scheduleHideAnno = () => {
    annoHideTimer.current = setTimeout(() => setAnnoTip(null), 150);
  };

  const maxLbs = Math.max(...points.map((p) => p.lbs)) + 5;
  const minLbs = goalLbs - 8;
  const yOf = (lbs: number) => PAD.t + (1 - (lbs - minLbs) / (maxLbs - minLbs)) * CH;
  const goalY = yOf(goalLbs);

  const colorForDose = (dose: number | null) => (hideInjections ? '#4a90d9' : series.colorForDose(dose));

  // Split the weight line into runs sharing the same active dose, each
  // overlapping its neighbor by one point so segments connect with no gap.
  const doseSegments = useMemo(() => {
    if (!points.length) return [];
    const segs: { dose: number | null; pts: typeof points }[] = [];
    let curDose = doseAt(points[0].ms);
    let curRun = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const d = doseAt(points[i].ms);
      if (d !== curDose) {
        curRun.push(points[i]);
        segs.push({ dose: curDose, pts: curRun });
        curRun = [points[i]];
        curDose = d;
      } else {
        curRun.push(points[i]);
      }
    }
    segs.push({ dose: curDose, pts: curRun });
    return segs;
  }, [points, doseAt]);

  // Dose-change callout pills — ported from V1 (index.html:5862-5897).
  // Placed left-to-right at each dose change's x position; a pill nudges
  // right of its ideal (dot-centered) position whenever it would overlap
  // the previous one in the same row, and drops to a second row once that
  // would push it too far right, so dense titration periods don't collide.
  const pillPlacements = useMemo(() => {
    if (hideInjections || !doseChanges.length) return [];
    const priorChanges = doseChanges.filter((c) => c.ms < viewStartMs);
    const visibleDoseChanges = [
      ...(priorChanges.length ? [{ ...priorChanges[priorChanges.length - 1], ms: viewStartMs }] : []),
      ...doseChanges.filter((c) => c.ms >= viewStartMs && c.ms <= viewEndMs),
    ];
    const prevRight = [-Infinity, -Infinity];
    return visibleDoseChanges.map((c) => {
      const dotX = xOf(c.ms);
      const dotY = yOf(lbsAtMs(points, c.ms) ?? goalLbs);
      const color = series.colorForDose(c.doseMg);
      const dosePart = `${c.doseMg}mg`;
      const pillW = 7 + dosePart.length * 2.2 + 8;
      let bestRow = 0;
      let bestCx = Infinity;
      for (let row = 0; row < 2; row++) {
        const minCx = prevRight[row] + PILL_GAP + pillW / 2;
        const cx = Math.min(Math.max(Math.max(dotX, minCx), PAD.l + pillW / 2), PAD.l + CW - pillW / 2);
        if (cx < bestCx) {
          bestCx = cx;
          bestRow = row;
        }
      }
      prevRight[bestRow] = bestCx + pillW / 2;
      return { dotX, dotY, color, dosePart, pillW, cx: bestCx, rowY: PILL_ROW_Y[bestRow] };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hideInjections, doseChanges, points, viewStartMs, viewEndMs]);

  // Goal-line segmentation: a plain dashed line while in weight-loss mode, a
  // shaded ± band with a dashed centerline while in maintenance mode — now
  // also re-segmented at every goal-history change, so a legacy period
  // renders at its own goal/drift values instead of today's. See
  // lib/domain/goalHistory.ts for why this is two pure, unit-tested
  // functions rather than inline logic — both hid a one-day-off-by-one bug.
  const goalSegs = useMemo(
    () => buildGoalSegments(viewStartMs, viewEndMs, modeAtMs, goalPeriods),
    [viewStartMs, viewEndMs, modeAtMs, goalPeriods],
  );

  const yTicks = useMemo(() => {
    const ticks: number[] = [];
    for (let v = Math.ceil(minLbs / 10) * 10; v <= maxLbs; v += 10) ticks.push(v);
    return ticks;
  }, [minLbs, maxLbs]);

  const xTicks = useMemo(() => {
    const ticks: number[] = [];
    const d = new Date(viewStartMs);
    d.setDate(1);
    d.setMonth(d.getMonth() + 1);
    while (d.getTime() <= viewEndMs) {
      ticks.push(d.getTime());
      d.setMonth(d.getMonth() + 1);
    }
    return ticks;
  }, [viewStartMs, viewEndMs]);

  const scanMarkers = useMemo(
    () =>
      scanImages
        .map((s) => ({ ...s, ms: new Date(`${s.date}T12:00:00`).getTime() }))
        .filter((s) => s.ms >= viewStartMs && s.ms <= viewEndMs),
    [scanImages, viewStartMs, viewEndMs],
  );

  const onMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * VW;
    if (x < PAD.l || x > PAD.l + CW || !points.length) {
      setTip(null);
      return;
    }
    const targetMs = viewStartMs + ((x - PAD.l) / CW) * (viewEndMs - viewStartMs);
    let best = points[0];
    let minD = Infinity;
    for (const p of points) {
      const d = Math.abs(p.ms - targetMs);
      if (d < minD) {
        minD = d;
        best = p;
      }
    }
    const nearMarker = maintMarkers.find((m) => Math.abs(xOf(m.ms) - x) < 3);
    const nearGoalChange = goalChangeMarkers.find((m) => Math.abs(xOf(m.ms) - x) < 3);
    setTip({ x: xOf(best.ms), ms: best.ms, lbs: best.lbs, maint: nearMarker ? nearMarker.action : null, goalChange: nearGoalChange ?? null });
  };

  if (!points.length) {
    return <p className="p-6 text-center text-sm text-slate-400">No weight data in this range.</p>;
  }

  return (
    <>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${VW} ${VH}`}
        className="block w-full h-auto"
        onMouseMove={onMouseMove}
        onMouseLeave={() => setTip(null)}
      >
      {/* Maintenance band — each segment at its own period's goal ± drift,
          not necessarily today's. */}
      {goalSegs
        .filter((s) => s.band)
        .map((s, i) => {
          const segBandTopY = yOf(s.goalLbs + s.driftLbs);
          const segBandBotY = yOf(s.goalLbs - s.driftLbs);
          return (
            <rect
              key={`band-${i}`}
              x={xOf(s.start)}
              y={segBandTopY}
              width={Math.max(0, xOf(s.end) - xOf(s.start))}
              height={Math.max(0, segBandBotY - segBandTopY)}
              fill="rgba(74,144,217,.12)"
            />
          );
        })}

      {/* Goal line (dashed, both modes), with an always-visible "weight loss
          goal: X" / "maintenance goal: X" label centered on each long-enough
          segment — ported from V1 (index.html:6588-6617), now always carrying
          its numeric value (previously the current segment omitted it,
          relying on the Y-axis tick instead — confusing once a second,
          differently-labeled segment could be on screen at the same time). A
          sliver segment near the view's edge skips the label rather than
          clipping it. Dash size only ever shrinks below the normal fixed
          pattern, never grows past it — a short segment (e.g. a brief "today
          onward" sliver right after a mode toggle) gets finer dashes so a
          handful of cycles still fit, but any normal-length segment renders
          at the same size it always has (capping it the other way, scaling
          dashes UP for a long segment, made long stretches look like chunky
          blocks instead of a fine dashed line — regression caught in review). */}
      {goalSegs.map((s, i) => {
        const x1 = xOf(s.start);
        const x2 = xOf(s.end);
        const segGoalY = yOf(s.goalLbs);
        const labelStr = `${s.band ? 'maintenance goal' : 'weight loss goal'}: ${s.goalLbs}`;
        const labelFontSize = 4.5;
        const labelLetterSpacing = 0.2;
        const labelW = labelStr.length * labelFontSize * 0.62 + (labelStr.length - 1) * labelLetterSpacing;
        const MIN_LABEL_SEG_W = 70;
        const showLabel = x2 - x1 >= MIN_LABEL_SEG_W;
        // Same tight "1.2,1.2" cycle for both modes now — weight-loss used to
        // run a looser "3,2" pattern, which looked visibly chunkier next to
        // the maintenance band's dotted centerline (user feedback: match the
        // band's spacing). Below ~6 cycles' worth of segment width, shrink
        // the unit so several still fit; at or above that, dashUnit clamps
        // to 1 — the normal fixed pattern.
        const baseCycle = 2.4;
        const dashUnit = Math.min(1, Math.max(0.3, (x2 - x1) / (baseCycle * 6)));
        const dashArray = `${1.2 * dashUnit},${1.2 * dashUnit}`;
        return (
          <g key={`goal-${i}`}>
            <line
              x1={x1}
              y1={segGoalY}
              x2={x2}
              y2={segGoalY}
              stroke={s.band ? '#4a90d9' : '#34c759'}
              strokeWidth={s.band ? 1 : 1.5}
              strokeDasharray={dashArray}
              opacity={s.band ? 0.5 : 0.55}
            />
            {showLabel && (
              <g style={{ pointerEvents: 'none' }}>
                <rect
                  x={(x1 + x2) / 2 - labelW / 2 - 4}
                  y={segGoalY - labelFontSize / 2 - 2.5}
                  width={labelW + 8}
                  height={labelFontSize + 5}
                  rx={2}
                  fill={s.band ? '#e9f2fa' : '#fff'}
                />
                <text
                  x={(x1 + x2) / 2}
                  y={segGoalY}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fontSize={labelFontSize}
                  fontWeight={700}
                  letterSpacing={labelLetterSpacing}
                  fill={s.band ? '#2c5682' : '#34c759'}
                >
                  {labelStr}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Goal-change markers — one per goalHistory transition, same visual
          language as the maintenance-toggle markers just below (vertical
          dashed line), but system-generated from goalHistory rather than a
          user-editable annotation. Popover shows the before/after values
          and, if the earlier goal had actually been reached, says so — the
          concrete "a previous goal was met" indication. */}
      {goalChangeMarkers.map((m) => (
        <line key={`goalchange-${m.ms}`} x1={xOf(m.ms)} y1={PAD.t} x2={xOf(m.ms)} y2={PAD.t + CH} stroke="#8e5fd0" strokeWidth={1.3} strokeDasharray="2,2" opacity={0.6} />
      ))}

      {/* Maintenance toggle markers */}
      {maintMarkers.map((m) => (
        <line
          key={m.ms}
          x1={xOf(m.ms)}
          y1={PAD.t}
          x2={xOf(m.ms)}
          y2={PAD.t + CH}
          stroke="#8e8e93"
          strokeWidth={1.3}
          strokeDasharray="2,2"
          opacity={0.6}
        />
      ))}

      {/* Annotation pills (vacation/sick/etc. date ranges) — ported from V1
          (index.html:6737-6806), adapted to sit below the x-axis month
          labels and stack into extra rows (ANNO_ROW_GAP apart) rather than
          overlap when annotations fall close together. A dashed guide line
          still runs the full chart height, so the pill marks exactly which
          date(s) it covers without overlapping the data itself. */}
      {annoPlacements.map(({ a, gx1, gx2, sameDay, pillCx, pillW, shortLabel, row }) => {
        const pillY = ANNO_ROW_Y + row * (ANNO_PILL_H + ANNO_ROW_GAP);
        return (
          <g key={a.id}>
            {!sameDay && <rect x={gx1} y={PAD.t} width={gx2 - gx1} height={CH} fill={a.bgColor} opacity={0.1} />}
            <line x1={gx1} y1={PAD.t} x2={gx1} y2={PAD.t + CH} stroke={a.bgColor} strokeOpacity={0.35} strokeWidth={0.75} strokeDasharray="2,2" />
            {!sameDay && <line x1={gx2} y1={PAD.t} x2={gx2} y2={PAD.t + CH} stroke={a.bgColor} strokeOpacity={0.35} strokeWidth={0.75} strokeDasharray="2,2" />}
            <g
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => showAnno(a.id)}
              onMouseLeave={scheduleHideAnno}
              onClick={() => setAnnoTip((t) => (t === a.id ? null : a.id))}
            >
              <rect x={pillCx - pillW / 2 - 2} y={pillY - 2} width={pillW + 4} height={ANNO_PILL_H + 4} fill="transparent" />
              <rect x={pillCx - pillW / 2} y={pillY} width={pillW} height={ANNO_PILL_H} rx={1.3} fill={a.bgColor} />
              <text x={pillCx} y={pillY + ANNO_PILL_H / 2 + ANNO_FONT_SIZE * 0.35} textAnchor="middle" fontSize={ANNO_FONT_SIZE} fontWeight={700} fill={a.textColor}>
                {shortLabel}
              </text>
            </g>
          </g>
        );
      })}

      {/* + Note button — same row as the first line of annotation pills, left margin. */}
      {isAdmin && onAddAnnotation && (
        <g
          style={{ cursor: 'pointer' }}
          onClick={onAddAnnotation}
          onMouseEnter={() => setAddBtnTip(true)}
          onMouseLeave={() => setAddBtnTip(false)}
        >
          <circle cx={PAD.l / 2} cy={ANNO_ROW_Y + ANNO_PILL_H / 2} r={4} fill="transparent" />
          <circle cx={PAD.l / 2} cy={ANNO_ROW_Y + ANNO_PILL_H / 2} r={2.3} fill="#f0f6ff" stroke="#4a90d9" strokeWidth={0.5} />
          <line
            x1={PAD.l / 2 - 1.3}
            y1={ANNO_ROW_Y + ANNO_PILL_H / 2}
            x2={PAD.l / 2 + 1.3}
            y2={ANNO_ROW_Y + ANNO_PILL_H / 2}
            stroke="#4a90d9"
            strokeWidth={0.8}
            strokeLinecap="round"
          />
          <line
            x1={PAD.l / 2}
            y1={ANNO_ROW_Y + ANNO_PILL_H / 2 - 1.3}
            x2={PAD.l / 2}
            y2={ANNO_ROW_Y + ANNO_PILL_H / 2 + 1.3}
            stroke="#4a90d9"
            strokeWidth={0.8}
            strokeLinecap="round"
          />
        </g>
      )}

      {/* Y grid + axis */}
      <line x1={PAD.l} y1={PAD.t} x2={PAD.l} y2={PAD.t + CH} stroke="rgba(0,0,0,.1)" strokeWidth={0.5} />
      <line x1={PAD.l} y1={PAD.t + CH} x2={PAD.l + CW} y2={PAD.t + CH} stroke="rgba(0,0,0,.1)" strokeWidth={0.5} />
      {yTicks.map((v) => (
        <g key={v}>
          <line x1={PAD.l} y1={yOf(v)} x2={PAD.l + CW} y2={yOf(v)} stroke="rgba(0,0,0,.05)" strokeWidth={0.5} />
          <text x={PAD.l - 5} y={yOf(v) + 3} textAnchor="end" fontSize={4.5} fill="#aeaeb2">
            {v}
          </text>
        </g>
      ))}
      <text x={PAD.l - 5} y={goalY + 3} textAnchor="end" fontSize={4.5} fill="#34c759" fontWeight={600}>
        {goalLbs}
      </text>

      {/* X axis month ticks */}
      {xTicks.map((ms) => (
        <g key={ms}>
          <line x1={xOf(ms)} y1={PAD.t + CH} x2={xOf(ms)} y2={PAD.t + CH + 3} stroke="#d1d1d6" strokeWidth={1} />
          <text x={xOf(ms)} y={PAD.t + CH + 12} textAnchor="middle" fontSize={5} fill="#aeaeb2">
            {new Date(ms).toLocaleDateString('en-US', { month: 'short' })}
          </text>
        </g>
      ))}

      {todayMs >= viewStartMs && todayMs <= viewEndMs && <TodayMarker x={xOf(todayMs)} top={PAD.t} bottom={PAD.t + CH} chartWidth={VW} />}

      {/* Body-scan markers — a small camera-icon on the x-axis at each
          ZOZOFit scan date. Hovering shows a quick preview (the chart's own
          360x200 viewBox is too small to make a "full size" preview actually
          more readable than the grid on the Progress Videos tab); clicking
          opens the same full-size modal that tab's own thumbnails use. */}
      {scanMarkers.map((m) => {
        const mx = xOf(m.ms);
        const my = PAD.t + CH;
        return (
          <g
            key={m.date}
            style={{ cursor: 'pointer' }}
            onMouseEnter={() => setScanTip(m.date)}
            onMouseLeave={() => setScanTip((t) => (t === m.date ? null : t))}
            onClick={() => setViewingScan(m)}
          >
            <rect x={mx - 4.5} y={my - 4.5} width={9} height={9} fill="transparent" />
            <rect x={mx - 3} y={my - 2.1} width={6} height={4.4} rx={0.7} fill="#fff" stroke="#8e5fd0" strokeWidth={0.6} />
            <rect x={mx - 1.2} y={my - 3} width={2.4} height={1} rx={0.3} fill="#8e5fd0" />
            <circle cx={mx} cy={my + 0.3} r={1.2} fill="none" stroke="#8e5fd0" strokeWidth={0.55} />
          </g>
        );
      })}

      {/* Weight line, colored per active dose */}
      {doseSegments.map((seg, i) => (
        <path
          key={i}
          d={seg.pts.map((p, j) => `${j === 0 ? 'M' : 'L'} ${xOf(p.ms).toFixed(2)} ${yOf(p.lbs).toFixed(2)}`).join(' ')}
          fill="none"
          stroke={colorForDose(seg.dose)}
          strokeWidth={1.5}
        />
      ))}

      {/* Dose-change callout pills: dot on the line, pill in the dedicated
          top band, linked by a thin leader line. */}
      {pillPlacements.map((p, i) => (
        <g key={i}>
          <line x1={p.cx} y1={p.rowY + PILL_H} x2={p.dotX} y2={p.dotY} stroke={p.color} strokeWidth={0.6} opacity={0.5} />
          <circle cx={p.dotX} cy={p.dotY} r={2} fill={p.color} stroke="#fff" strokeWidth={0.8} />
          <g style={{ filter: 'drop-shadow(0 1px 1px rgba(0,0,0,.2))' }}>
            <rect x={p.cx - p.pillW / 2} y={p.rowY} width={p.pillW} height={PILL_H} rx={PILL_H / 2} fill={p.color} />
            <text x={p.cx} y={p.rowY + PILL_H / 2 + 1.2} textAnchor="middle" fontSize={3.2} fontWeight={700} fill="#fff">
              {p.dosePart}
              <tspan fontSize={2.5} fontWeight={600}> /wk</tspan>
            </text>
          </g>
        </g>
      ))}

      {/* Trend lines — the regression fit ("current") and any checked
          hypothetical fixed-rate projections, each a dashed line from its
          own anchor to its own projected goal date (or fallback horizon). */}
      {trendLines.map((t) => {
        const line = { x1: xOf(t.points[0].ms), y1: yOf(t.points[0].lbs), x2: xOf(t.points[1].ms), y2: yOf(t.points[1].lbs) };
        return (
          <g key={t.id}>
            {/* White halo so the line stays legible over the maintenance band. */}
            <line {...line} stroke="#fff" strokeWidth={2.6} strokeOpacity={0.85} />
            <line {...line} stroke={t.color} strokeWidth={1.25} strokeDasharray="3,2" />
          </g>
        );
      })}

      {/* Hover tooltip — suppressed while an annotation popover is open, same as V1 (and now while a scan-marker popover is open, same reason: no point stacking two popovers over each other). */}
      {tip &&
        !annoTip &&
        !scanTip &&
        (() => {
          const maintLabel = maintToggleLabel(tip.maint);
          // The period active at the hovered date, not the global current
          // goal — so scrubbing back into a legacy period reports that
          // period's own goal, same as modeAtMs already does for band/line.
          const hoveredPeriod = goalPeriodAt(goalPeriods, tip.ms);
          const modeLabel =
            modeAtMs(tip.ms) === 'maintenance'
              ? `maintenance goal: ${hoveredPeriod.goalLbs - hoveredPeriod.maintenanceDriftLbs}–${hoveredPeriod.goalLbs + hoveredPeriod.maintenanceDriftLbs} lbs`
              : `weight loss goal: ${hoveredPeriod.goalLbs} lbs`;
          const goalChangeLines = tip.goalChange
            ? [
                `Goal changed: ${tip.goalChange.fromGoalLbs} → ${tip.goalChange.toGoalLbs} lbs`,
                ...(tip.goalChange.reached ? [`✓ Reached ${tip.goalChange.fromGoalLbs} lbs`] : []),
              ]
            : [];
          const TW = maintLabel || goalChangeLines.length ? 128 : 100;
          // +7 bottom padding below whichever line ends up last — without
          // it, the last line sits flush against the box edge.
          const TH = 29 + (maintLabel ? 10 : 0) + goalChangeLines.length * 10 + 7;
          const wy = yOf(tip.lbs);
          const tx = Math.max(PAD.l, Math.min(tip.x - TW / 2, PAD.l + CW - TW));
          const ty = Math.max(PAD.t + 2, wy - TH - 6);
          let row = ty + 29;
          return (
            <g style={{ pointerEvents: 'none' }}>
              <line x1={tip.x} y1={PAD.t} x2={tip.x} y2={PAD.t + CH} stroke="rgba(28,28,30,.25)" strokeWidth={1} />
              <circle cx={tip.x} cy={wy} r={1.5} fill="#1c1c1e" />
              <rect x={tx} y={ty} width={TW} height={TH} rx={4} fill="rgba(28,28,30,.92)" />
              <text x={tx + TW / 2} y={ty + 8} textAnchor="middle" fontSize={4.5} fill="rgba(255,255,255,.55)">
                {new Date(tip.ms).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
              </text>
              <text x={tx + TW / 2} y={ty + 19} textAnchor="middle" fontSize={6.5} fontWeight={600} fill="#34c759">
                {tip.lbs.toFixed(1)} lbs
              </text>
              <text x={tx + TW / 2} y={row} textAnchor="middle" fontSize={4} fontWeight={600} fill="#7fb2e8">
                {modeLabel}
              </text>
              {maintLabel && (
                <text x={tx + TW / 2} y={(row += 10)} textAnchor="middle" fontSize={4.5} fontWeight={600} fill="#c7c7cc">
                  {maintLabel}
                </text>
              )}
              {goalChangeLines.map((line) => (
                <text key={line} x={tx + TW / 2} y={(row += 10)} textAnchor="middle" fontSize={4.5} fontWeight={600} fill="#c9b6ea">
                  {line}
                </text>
              ))}
            </g>
          );
        })()}

      {/* Scan-marker popover — rendered after the weight line/trend lines
          (not back where the x-axis icons themselves sit) so the image
          isn't drawn underneath the plotted data, which is the whole
          point of showing it. */}
      {scanTip &&
        (() => {
          const m = scanMarkers.find((s) => s.date === scanTip);
          if (!m) return null;
          const mx = xOf(m.ms);
          const PW = 60;
          const PH = 96;
          const px = Math.max(PAD.l, Math.min(mx - PW / 2, PAD.l + CW - PW));
          const py = Math.max(PAD.t, PAD.t + CH - PH - 9);
          return (
            <g style={{ pointerEvents: 'none' }}>
              <rect x={px} y={py} width={PW} height={PH} rx={3} fill="#fff" stroke="rgba(0,0,0,.15)" strokeWidth={0.6} />
              {/* "meet" (not "slice") — the scan is a tall portrait shot, and
                  slice/cover would crop its head and feet off just to fill a
                  box of this aspect ratio. Click opens the uncropped,
                  full-size image for anything this peek is still too small
                  to read. */}
              <image href={m.url} x={px + 2} y={py + 2} width={PW - 4} height={PH - 16} preserveAspectRatio="xMidYMid meet" />
              <text x={px + PW / 2} y={py + PH - 5} textAnchor="middle" fontSize={4.3} fontWeight={700} fill="#1c1c1e">
                {fmtShort(m.date)}
              </text>
            </g>
          );
        })()}

      {/* Annotation popover — rendered last so it always wins z-order,
          styled in the annotation's own colors. Ported from V1
          (index.html:6976-7030); the delete/edit affordances are plain
          text buttons here instead of V1's emoji + foreignObject trick. */}
      {annoTip &&
        (() => {
          const placement = annoPlacements.find((p) => p.a.id === annoTip);
          if (!placement) return null;
          const { a, pillCx, row } = placement;
          const dateStr = a.startDate === a.endDate ? fmtShort(a.startDate) : `${fmtShort(a.startDate)} – ${fmtShort(a.endDate)}`;
          const TW = 110;
          const descLines = a.description ? wrapText(a.description, 32) : [];
          const descLineH = 6.5;
          const TH = 20 + (descLines.length ? descLines.length * descLineH + 3 : 0) + (isAdmin ? 9 : 0);
          const tx = Math.max(2, Math.min(pillCx - TW / 2, VW - TW - 2));
          // Above this pill's own row — a pill stacked in row 1+ sits lower
          // than ANNO_ROW_Y, so anchoring to row 0 for every pill would
          // leave a gap under the popover for anything past the first row.
          const ty = Math.max(PAD.t, ANNO_ROW_Y + row * (ANNO_PILL_H + ANNO_ROW_GAP) - TH - 4);
          return (
            <g style={{ pointerEvents: 'auto' }} onMouseEnter={() => showAnno(a.id)} onMouseLeave={scheduleHideAnno}>
              <rect x={tx} y={ty} width={TW} height={TH} rx={5} fill={a.bgColor} />
              <text x={tx + 8} y={ty + 10} fontSize={6.5} fontWeight={700} fill={a.textColor}>
                {a.label}
              </text>
              {descLines.map((line, i) => (
                <text key={i} x={tx + 8} y={ty + 19 + i * descLineH} fontSize={4.8} fill={a.textColor} opacity={0.9}>
                  {line}
                </text>
              ))}
              <text x={tx + 8} y={ty + TH - 5} fontSize={4.3} fill={a.textColor} opacity={0.65}>
                {dateStr}
              </text>
              {isAdmin && onEditAnnotation && (
                <text
                  x={tx + TW - 10}
                  y={ty + TH - 5}
                  fontSize={5.5}
                  fontWeight={700}
                  fill={a.textColor}
                  textAnchor="end"
                  style={{ cursor: 'pointer' }}
                  opacity={0.85}
                  onClick={() => {
                    onEditAnnotation(a);
                    setAnnoTip(null);
                  }}
                >
                  Edit
                </text>
              )}
            </g>
          );
        })()}

      {/* + Note button tooltip */}
      {isAdmin &&
        addBtnTip &&
        (() => {
          const TW = 118;
          const TH = 26;
          const tx = Math.max(2, Math.min(PAD.l / 2 - 10, VW - TW - 2));
          const ty = Math.max(PAD.t + 2, ANNO_ROW_Y - TH - 6);
          return (
            <g style={{ pointerEvents: 'none' }}>
              <rect x={tx} y={ty} width={TW} height={TH} rx={4} fill="rgba(28,28,30,.92)" />
              <text x={tx + 8} y={ty + 11} fontSize={5.5} fontWeight={700} fill="#fff">
                Add Note
              </text>
              <text x={tx + 8} y={ty + 20} fontSize={4.3} fill="rgba(255,255,255,.6)">
                Mark a date range, e.g. vacation
              </text>
            </g>
          );
        })()}
      </svg>
      {viewingScan && <ScanModal scan={viewingScan} onClose={() => setViewingScan(null)} />}
    </>
  );
}
