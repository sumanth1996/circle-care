// CC-805 AC6, CC-802 AC5, CC-804 AC5: what this phone can do for itself, and what is still on the website.
import { Alert, Linking, Pressable, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useStore } from "@shared/data/store";
import { askForReminders, reminderPermission, syncReminders, testReminder } from "../phone/reminders";
import { Card, Heading, Icon, LinkRow, Stack, T, useToast } from "../ui/parts";
import { Screen } from "../ui/screen";
import { useTheme } from "../ui/tokens";
import { WEB_ONLY, WEBSITE } from "../webOnly";

export function More() {
  const { state, actions } = useStore();
  const { c } = useTheme();
  const router = useRouter();
  const toast = useToast();

  const test = async () => {
    let on = await reminderPermission();
    if (on === "ask") {
      on = await askForReminders();
      if (on === "on") await syncReminders(state);
    }
    if (on !== "on") return toast("Reminders are off. Turn them on in Settings, Notifications, Circle Care.");
    await testReminder();
    toast("A test reminder comes in 1 minute. You can close the app.");
  };
  const startOver = () => Alert.alert("Start the demo over?", "The made-up circle goes back to its first day. What you marked on this phone goes.", [
    { text: "Cancel", style: "cancel" },
    { text: "Start over", style: "destructive", onPress: () => actions.resetDemo() },
  ]);
  const erase = () => Alert.alert("Erase from this phone?", "The circle, its key and its waiting reminders are removed from this phone. The demo then starts fresh.", [
    { text: "Cancel", style: "cancel" },
    { text: "Erase", style: "destructive", onPress: () => { actions.closeCircle().catch(() => toast("That didn't work. Please try again.")); } },
  ]);
  const website = () => { Linking.openURL(WEBSITE).catch(() => toast("The website couldn't be opened.")); };
  const list = state.persona === "elder" ? WEB_ONLY.elder : WEB_ONLY.guardian;

  return (
    <Screen testID="more" title="More">
      <Card style={{ paddingVertical: 6 }}>
        <LinkRow icon="bell" title="Test a reminder" sub="Comes in 1 minute, even with the app closed" onPress={() => { test().catch(() => toast("The test reminder couldn't be set.")); }} />
        <LinkRow icon="lock" title="Who opened the app" sub="Passcode unlocks and ones that didn't work" onPress={() => router.push("/activity")} />
        <LinkRow icon="info.circle" title="About Circle Care" sub="Version, and the day this copy stops opening" onPress={() => router.push("/about")} last />
      </Card>
      <Card style={{ paddingVertical: 6 }}>
        <LinkRow icon="arrow.counterclockwise" title="Start the demo over" onPress={startOver} />
        <LinkRow icon="trash" title="Erase from this phone" danger onPress={erase} last />
      </Card>
      <Stack gap={10}>
        <Heading>On the website for now</Heading>
        <T kind="small" color="muted">These open circlecare.sumanthbalijepalli.com in Safari. What you marked on this phone doesn't show there.</T>
        <Card pad={18} style={{ paddingVertical: 4 }}>
          {list.map((name, i) => (
            <Pressable key={name} accessibilityRole="link" accessibilityLabel={name} accessibilityHint="Opens the website in Safari" onPress={website} style={({ pressed }) => [{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 48, paddingVertical: 10, borderColor: c.line, borderBottomWidth: i === list.length - 1 ? 0 : StyleSheet.hairlineWidth }, pressed && { opacity: 0.6 }]}>
              <View style={{ flex: 1 }}><T>{name}</T></View>
              <Icon name="arrow.up.right" size={14} color="faint" />
            </Pressable>
          ))}
        </Card>
      </Stack>
    </Screen>
  );
}
