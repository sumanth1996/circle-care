import { NativeTabs } from "expo-router/native-tabs";
import { useStore } from "@shared/data/store";
import { ROLE, useTheme } from "../../src/ui/tokens";

/** Apple's own tab bar, which is glass on iOS 26 and later, in the colour of the person using the phone. */
export default function Tabs() {
  const { state } = useStore();
  const { c } = useTheme();
  return (
    <NativeTabs tintColor={c[ROLE[state.persona ?? "guardian"].fill]} minimizeBehavior="never">
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon sf={{ default: "sun.max", selected: "sun.max.fill" }} />
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="switch">
        <NativeTabs.Trigger.Icon sf={{ default: "person.2", selected: "person.2.fill" }} />
        <NativeTabs.Trigger.Label>Switch</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="more">
        <NativeTabs.Trigger.Icon sf={{ default: "ellipsis.circle", selected: "ellipsis.circle.fill" }} />
        <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
