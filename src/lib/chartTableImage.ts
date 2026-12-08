// Draws a table onto a canvas for the PNG export, in place of a chart SVG.
// Ported from V1's per-chart share code (e.g. index.html:2394-2420), which
// each hand-drew their own table: same layout here, one implementation.

export interface TableImageCell {
  text: string;
  color?: string;
}

export interface TableImage {
  /** Column headers with the x position (logical px) each column starts at. */
  columns: { label: string; x: number }[];
  rows: TableImageCell[][];
}

export const TABLE_ROW_H = 16;
const HEADER_ROW_H = 16;
const RIGHT_MARGIN = 14;
const DEFAULT_COLOR = '#3c3c43';

/** Height of the table body (header row + rows + a little bottom padding). */
export const tableImageHeight = (table: TableImage) => HEADER_ROW_H + table.rows.length * TABLE_ROW_H + 8;

/** Shortens `text` with an ellipsis until it fits `maxWidth` in the context's current font. */
function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let end = text.length;
  while (end > 1 && ctx.measureText(`${text.slice(0, end)}…`).width > maxWidth) end--;
  return `${text.slice(0, end)}…`;
}

/** Draws the table with its top edge at `top`, inside a canvas already scaled to logical px. */
export function drawTable(ctx: CanvasRenderingContext2D, table: TableImage, top: number, width: number, font: string) {
  const colWidth = (i: number) => (table.columns[i + 1]?.x ?? width - RIGHT_MARGIN + 6) - table.columns[i].x - 6;

  let y = top + HEADER_ROW_H;
  ctx.font = `700 8px ${font}`;
  ctx.fillStyle = '#8e8e93';
  table.columns.forEach((c) => ctx.fillText(c.label, c.x, y));

  ctx.font = `600 9px ${font}`;
  table.rows.forEach((row, i) => {
    y = top + HEADER_ROW_H + (i + 1) * TABLE_ROW_H;
    if (i % 2 === 1) {
      ctx.fillStyle = '#f7f7f9';
      ctx.fillRect(10, y - 11, width - 20, TABLE_ROW_H);
    }
    row.forEach((cell, c) => {
      ctx.fillStyle = cell.color ?? DEFAULT_COLOR;
      ctx.fillText(fit(ctx, cell.text, colWidth(c)), table.columns[c].x, y);
    });
  });
}
