// Markets > Trends (#/markets/trends). Step 6 replaces this file's content with the trends view.
import { Placeholder } from '../ui/Placeholder';
import { ScenarioBar } from '../scenario/ScenarioBar';

export default function TrendsPage() {
  return (
    <>
      <ScenarioBar />
      <Placeholder title="Trends" description="How prices and battery value moved from year to year at this place." />
    </>
  );
}
