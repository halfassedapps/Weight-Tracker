import { MeasurementScansCard } from '../components/MeasurementScansCard';
import { ProgressVideosCard } from '../components/ProgressVideosCard';

export function VideosPage() {
  return (
    <div className="px-3 py-4 flex flex-col gap-2.5">
      <ProgressVideosCard />
      <MeasurementScansCard />
    </div>
  );
}
