// The orange "today" line (V1 index.html:6724-6727). Drawn whether or not
// today has an entry: an empty slot under it is the cue to upload health data.
const COLOR = '#ff6b35';
const HALF_LABEL_W = 8;

interface TodayMarkerProps {
  x: number;
  top: number;
  bottom: number;
  /** viewBox width — keeps the label from clipping when today is the right edge. */
  chartWidth: number;
}

export function TodayMarker({ x, top, bottom, chartWidth }: TodayMarkerProps) {
  return (
    <g style={{ pointerEvents: 'none' }}>
      <line x1={x} y1={top} x2={x} y2={bottom} stroke={COLOR} strokeWidth={1} opacity={0.6} />
      <text x={Math.min(x, chartWidth - HALF_LABEL_W)} y={top - 2.5} textAnchor="middle" fontSize={5} fontWeight={600} fill={COLOR}>
        today
      </text>
    </g>
  );
}
