// Full-size body-scan viewer — shared by MeasurementScansCard's grid and the
// weight chart's x-axis scan markers, so a tiny on-chart preview and a grid
// thumbnail both open to the same readable, full-size image.
import type { BodyScanImage } from '../hooks/useBodyScans';

function fmtShort(dateStr: string) {
  return new Date(`${dateStr}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function ScanModal({ scan, onClose }: { scan: BodyScanImage; onClose: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/[.72] z-[1000] flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-black rounded-2xl overflow-hidden w-full max-w-[400px] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#1c1c1e]">
          <div className="text-[13px] font-semibold text-white">Body Scan · {fmtShort(scan.date)}</div>
          <button type="button" onClick={onClose} className="text-slate-400 text-xl leading-none px-1">
            ✕
          </button>
        </div>
        <img src={scan.url} alt={`Body scan measurements, ${fmtShort(scan.date)}`} className="block mx-auto w-auto h-auto max-w-full" style={{ maxHeight: '75vh' }} />
      </div>
    </div>
  );
}
