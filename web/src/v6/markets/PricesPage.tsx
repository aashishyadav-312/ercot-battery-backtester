// Markets > Prices (#/markets). Step 6 replaces this file's content with the price explorer.
import { Placeholder } from '../ui/Placeholder';
import { ScenarioBar } from '../scenario/ScenarioBar';

export default function PricesPage() {
  return (
    <>
      <ScenarioBar />
      <Placeholder title="Prices" description="Explore the prices themselves: by hour and month, the price duration curve, the daily spread, negative hours and the gap to a hub." />
    </>
  );
}
