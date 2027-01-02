// CC-801 AC2: which version this is, and the day it stops opening.
import { useState } from "react";
import { fmtDay } from "@shared/lib/time";
import { appVersion, opensUntil } from "../phone/version";
import { Card, Stack, T } from "../ui/parts";
import { Screen } from "../ui/screen";

const Line = ({ name, value, testID }: { name: string; value: string; testID?: string }) => (
  <Stack gap={2} accessible accessibilityLabel={`${name}: ${value}`} testID={testID}><T kind="small" color="muted">{name}</T><T kind="strong">{value}</T></Stack>
);

export function About() {
  const [until] = useState(opensUntil);
  return (
    <Screen testID="about" title="About">
      <Card>
        <Stack gap={18}>
          <Line name="Version" value={appVersion()} />
          <Line name="Opens until" value={until ? fmtDay(until) : "No end day on this copy"} testID="opens-until" />
          {until && <T kind="small" color="ink-2">Apps installed with a free Apple account open for 7 days. To keep going, install it again from your Mac with the same steps. What you marked stays on this phone.</T>}
        </Stack>
      </Card>
      <Card>
        <Stack gap={10}>
          <T kind="strong">A demo with made-up people</T>
          <T color="ink-2">Everything you mark stays on this phone, encrypted, and opens only with your face or passcode. The app doesn't connect to any server.</T>
        </Stack>
      </Card>
    </Screen>
  );
}
