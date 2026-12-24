// ZOZOFit 3D-scan measurement screenshots — same grid/modal pattern as
// ProgressVideosCard's morph-video thumbnails, just a static image instead
// of a looping video preview.
import { useState } from 'react';
import { Card } from './Card';
import { useBodyScanImages, type BodyScanImage } from '../hooks/useBodyScans';

const THUMB_W = 176;

function fmtShort(dateStr: string) {
  return new Date(`${dateStr}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function ScanThumb({ scan, onOpen }: { scan: BodyScanImage; onOpen: (s: BodyScanImage) => void }) {
  return (
    <div
      onClick={() => onOpen(scan)}
      className="cursor-pointer rounded-xl overflow-hidden relative bg-black shrink-0"
      style={{ width: THUMB_W, aspectRatio: '3 / 4' }}
    >
      <img src={scan.url} alt={`Body scan measurements, ${fmtShort(scan.date)}`} className="w-full h-full object-cover pointer-events-none" />
      <div
        className="absolute left-0 right-0 bottom-0 px-2 pb-2 pt-2.5 flex items-end"
        style={{ height: '30%', background: 'linear-gradient(to top, rgba(0,0,0,.95) 65%, transparent)' }}
      >
        <div className="text-white text-[11px] font-bold">{fmtShort(scan.date)}</div>
      </div>
    </div>
  );
}

function ScanModal({ scan, onClose }: { scan: BodyScanImage; onClose: () => void }) {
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

export function MeasurementScansCard() {
  const { data: scans, isLoading } = useBodyScanImages();
  const [viewing, setViewing] = useState<BodyScanImage | null>(null);

  if (isLoading || !scans || scans.length === 0) return null;

  return (
    <Card title="Measurements">
      <div className="p-3 flex flex-wrap gap-2.5">
        {scans.map((s) => (
          <ScanThumb key={s.date} scan={s} onOpen={setViewing} />
        ))}
      </div>
      {viewing && <ScanModal scan={viewing} onClose={() => setViewing(null)} />}
    </Card>
  );
}
