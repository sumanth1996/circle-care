// CC-805: whose day to show. Caregiver and Family member are listed as coming next, as plain text rather than buttons.
import { Pressable, View } from "react-native";
import type { Persona } from "@shared/data/types";
import { Avatar, Card, Icon, Row, T, Stack } from "../ui/parts";
import { ROLE } from "../ui/tokens";

const PEOPLE: { id: Persona; name: string; line: string; ready: boolean }[] = [
  { id: "elder", name: "Elder", line: "Medicines, check-in and my day", ready: true },
  { id: "guardian", name: "Guardian", line: "How Elder's day is going", ready: true },
  { id: "caregiver", name: "Caregiver", line: "Coming next", ready: false },
  { id: "family", name: "Family member", line: "Coming next", ready: false },
];

export function People({ current, onPick }: { current?: Persona | null; onPick: (p: Persona) => void }) {
  return (
    <Stack gap={12}>
      {PEOPLE.map((p) => {
        const on = p.id === current;
        const role = ROLE[p.id];
        const inside = (
          <Row gap={14}>
            <Avatar letter={p.name[0]} fill={role.fill} />
            <View style={{ flex: 1, gap: 2 }}>
              <T kind="strong">{p.name}</T>
              <T kind="small" color="muted">{on ? "Using this phone now" : p.line}</T>
            </View>
            {p.ready && <Icon name={on ? "checkmark.circle.fill" : "chevron.right"} size={on ? 22 : 15} color={on ? role.fill : "faint"} />}
          </Row>
        );
        return p.ready ? (
          <Pressable key={p.id} testID={`pick-${p.id}`} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${p.name}. ${on ? "Using this phone now" : p.line}`} onPress={() => onPick(p.id)} style={({ pressed }) => pressed && { opacity: 0.7 }}>
            <Card radius={22} pad={16}>{inside}</Card>
          </Pressable>
        ) : (
          <View key={p.id} accessible accessibilityLabel={`${p.name}. ${p.line}`}><Card radius={22} pad={16} style={{ shadowOpacity: 0 }}>{inside}</Card></View>
        );
      })}
    </Stack>
  );
}
