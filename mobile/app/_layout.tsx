import "../src/phone/start";
import { Stack, type ErrorBoundaryProps } from "expo-router";
import { View } from "react-native";
import { Root } from "../src/Root";
import { Button, Stack as Column, T } from "../src/ui/parts";
import { useTheme } from "../src/ui/tokens";

export default function Layout() {
  const { c } = useTheme();
  return (
    <Root>
      <Stack screenOptions={{ contentStyle: { backgroundColor: c.canvas }, headerShadowVisible: false, headerTitle: "", headerBackTitle: "Back", headerTintColor: c.blue, headerStyle: { backgroundColor: c.canvas } }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack>
    </Root>
  );
}

/** CC-804 AC6: if a screen breaks, this says so calmly, with nothing of the error or the circle in it. */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: c.canvas, justifyContent: "center", padding: 24 }}>
      <Column gap={16}><T kind="title" center accessibilityRole="header">Something went wrong</T><T color="muted" center>Nothing you marked was lost. Please try again.</T><Button big title="Try again" onPress={() => { retry(); }} /></Column>
    </View>
  );
}
