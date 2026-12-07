// Studio > Day (#/studio/day). Step 5 replaces this file's content with the day replay.
import { Placeholder } from '../ui/Placeholder';
import { ScenarioBar } from '../scenario/ScenarioBar';

export default function DayPage() {
  return (
    <>
      <ScenarioBar />
      <Placeholder title="Day" description="Replay one day: the prices, when the battery charges and discharges, and its state of charge." />
    </>
  );
}
