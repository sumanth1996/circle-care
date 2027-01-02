// The frame every screen shares: the title, the Demo data label, and room for the largest text. The bars at the top and
// bottom are Apple's own.
import type { ReactNode } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { useSaved } from "../phone/saveStatus";
import { Card, DemoLabel, Icon, Row, Stack, T, useLargeText } from "./parts";
import { useTheme } from "./tokens";

export function Screen({ title, kicker, children, onRefresh, testID }: { title: string; kicker?: string; children: ReactNode; onRefresh?: () => void; testID?: string }) {
  const { c } = useTheme();
  const large = useLargeText();
  const saved = useSaved();
  return (
    <ScrollView
      testID={testID} style={{ backgroundColor: c.canvas }} contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: 48, gap: 20 }}
      refreshControl={onRefresh ? <RefreshControl refreshing={false} onRefresh={onRefresh} tintColor={c.muted} /> : undefined}
    >
      <View style={{ flexDirection: large ? "column-reverse" : "row", gap: 12, alignItems: large ? "flex-start" : "center" }}>
        <View style={{ flex: large ? undefined : 1 }}>
          {kicker && <T kind="small" color="muted" style={{ fontWeight: "600" }}>{kicker}</T>}
          <T kind="hero" accessibilityRole="header">{title}</T>
        </View>
        <DemoLabel />
      </View>
      {!saved && (
        <Card radius={18} pad={16} testID="not-saved">
          <Row style={{ alignItems: "flex-start" }}><Icon name="exclamationmark.circle" color="elder" size={20} /><T kind="small" style={{ flex: 1 }}>Your last change wasn't saved on this phone. It may be out of space. Free some up, then make the change again.</T></Row>
        </Card>
      )}
      <Stack gap={20}>{children}</Stack>
    </ScrollView>
  );
}
