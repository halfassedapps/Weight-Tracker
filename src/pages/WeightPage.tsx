import { WeightChart } from '../components/charts/WeightChart';
import { DailyWeightChart } from '../components/charts/DailyWeightChart';
import { DoseWeightLossChart } from '../components/charts/DoseWeightLossChart';
import { DoseRecommendationCard } from '../components/DoseRecommendationCard';
import { GoalMilestoneBanner } from '../components/GoalMilestoneBanner';
import { MaintenanceHistoryCard } from '../components/MaintenanceHistoryCard';
import { WeightLogbookCard } from '../components/WeightLogbookCard';

export function WeightPage() {
  return (
    <div className="px-3 py-4 flex flex-col gap-2.5">
      <DoseRecommendationCard onlyWhenMaintenance collapsible={{ storageKey: 'weight-tracker-v2:doseCard:open:weight', defaultOpen: false }} />
      <GoalMilestoneBanner />
      <WeightChart />
      <MaintenanceHistoryCard />
      <DoseWeightLossChart />
      <DailyWeightChart />
      <WeightLogbookCard />
    </div>
  );
}
