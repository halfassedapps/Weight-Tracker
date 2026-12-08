import { useState, type RefObject } from 'react';
import { drawTable, tableImageHeight, type TableImage } from '../lib/chartTableImage';

export interface ChartPngExportOptions {
  title: string;
  subtitleLines?: string[];
  filename: string;
  /** Logical SVG width/height (the viewBox size), not its on-screen pixel size. */
  width: number;
  height: number;
  scale?: number;
  /** Set while a table is showing: it's drawn in place of the chart SVG. */
  table?: TableImage;
}

// Browsers refuse canvases past roughly this many pixels (iOS Safari: ~16.7M),
// so a long table is exported at a lower scale instead of failing.
const MAX_CANVAS_PIXELS = 16_000_000;

const FONT = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Segoe UI', sans-serif";
const HEADER_H = 54;

/**
 * Replaces V1's 5x-duplicated `shareChart()` (BpChart, RidesChart, PkChart,
 * WeightChart, DoseChart each reimplemented the same canvas-rasterize-the-
 * SVG-and-draw-a-header routine independently). One implementation: clone
 * the SVG, rasterize it onto a canvas below a drawn title/subtitle header,
 * then either download it directly or hand it to the Web Share API.
 *
 * These are exposed as two separate actions (not "share, falling back to
 * download") because the OS share sheet a successful navigator.share()
 * call opens doesn't reliably offer a way to actually save the image
 * anywhere (e.g. macOS Safari's sheet lists AirDrop/Mail/Messages/Notes/…
 * but no "Save Image" or "Add to Photos") — someone who just wants the
 * file needs a real, independent download path, not a share dialog that
 * might not have one.
 */
export function useChartPngExport(svgRef: RefObject<SVGSVGElement | null>, opts: ChartPngExportOptions) {
  const [isSharing, setIsSharing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isCopying, setIsCopying] = useState(false);
  const { title, subtitleLines = [], filename, width, height, scale = 3, table } = opts;

  const rasterizeSvg = async (svg: SVGSVGElement): Promise<HTMLImageElement> => {
    const svgClone = svg.cloneNode(true) as SVGSVGElement;
    svgClone.setAttribute('width', String(width * scale));
    svgClone.setAttribute('height', String(height * scale));
    const styleEl = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    styleEl.textContent = `text { font-family: ${FONT}; }`;
    svgClone.insertBefore(styleEl, svgClone.firstChild);
    const svgString = new XMLSerializer().serializeToString(svgClone);
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to rasterize chart SVG'));
      img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgString)}`;
    });
    return img;
  };

  const renderBlob = async (): Promise<Blob> => {
    if (!table && !svgRef.current) throw new Error('Chart SVG not mounted');
    const img = table ? null : await rasterizeSvg(svgRef.current!);
    const contentH = table ? tableImageHeight(table) : height;
    const totalH = HEADER_H + contentH;
    const outScale = Math.min(scale, Math.sqrt(MAX_CANVAS_PIXELS / (width * totalH)));

    const canvas = document.createElement('canvas');
    canvas.width = Math.floor(width * outScale);
    canvas.height = Math.floor(totalH * outScale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(outScale, outScale);
    ctx.fillStyle = '#1c1c1e';
    ctx.font = `700 13px ${FONT}`;
    ctx.fillText(title, 14, 18);
    ctx.fillStyle = '#4a90d9';
    ctx.font = `600 10px ${FONT}`;
    subtitleLines.forEach((line, i) => ctx.fillText(line, 14, 32 + i * 12));
    if (table) drawTable(ctx, table, HEADER_H, width, FONT);
    else ctx.drawImage(img!, 0, HEADER_H, width, height);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('Failed to encode PNG');
    return blob;
  };

  const downloadChart = async () => {
    if (isDownloading) return;
    setIsDownloading(true);
    try {
      const blob = await renderBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.warn('[useChartPngExport] download failed:', err);
    } finally {
      setIsDownloading(false);
    }
  };

  const shareChart = async () => {
    if (isSharing) return;
    setIsSharing(true);
    try {
      const blob = await renderBlob();
      const file = new File([blob], filename, { type: 'image/png' });

      if (navigator.canShare?.({ files: [file] })) {
        // Files only: with a title/text too, iOS "Copy" pastes the image, the
        // caption and the image again. The stats are already drawn into the PNG.
        await navigator.share({ files: [file] });
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        console.warn('[useChartPngExport] share failed:', err);
      }
    } finally {
      setIsSharing(false);
    }
  };

  // Straight to the clipboard as one PNG — the share sheet's own "Copy" can
  // paste the image, a caption and the image again. The blob is handed over as
  // a promise because Safari only allows clipboard writes inside the click.
  const copyChart = async () => {
    if (isCopying) return;
    setIsCopying(true);
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': renderBlob() })]);
    } catch (err) {
      console.warn('[useChartPngExport] copy failed:', err);
    } finally {
      setIsCopying(false);
    }
  };

  return { shareChart, downloadChart, copyChart, isSharing, isDownloading, isCopying };
}
