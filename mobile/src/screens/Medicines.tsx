// CC-807 AC5: Today's medicines, for Guardian. Each dose says how it stands in words as well as colour.
import { StyleSheet, View } from "react-native";
import { useStore } from "@shared/data/store";
import { can } from "@shared/data/policy";
import { dosesFor } from "@shared/data/selectors";
import { fmtTime } from "@shared/lib/time";
import { Badge, Card, Heading, Stack, T, useLargeText } from "../ui/parts";
import { PillArt } from "../ui/pill";
import { Screen } from "../ui/screen";
import { useTheme } from "../ui/tokens";
import { DOSE_WORD, doseLine } from "./medicineWords";

/** One row per dose. `full` adds the strength, the amount and what Elder said about it. */
export function MedicineRows({ full = false }: { full?: boolean }) {
  const { state, me } = useStore();
  const { c } = useTheme();
  const large = useLargeText();
  if (!can(state, me, "read", "doses")) return <T color="muted">Medicines aren't shared with you.</T>;
  const doses = dosesFor(state);
  if (!doses.length) return <T color="muted">No medicines are scheduled today.</T>;
  return (
    <View>
      {doses.map((d, i) => {
        const w = DOSE_WORD[d.state];
        const line = doseLine(state, d);
        const amount = `${d.med.strength}, ${d.med.dose}`;
        return (
          <View
            key={d.key} accessible testID={`dose-${d.key}`}
            accessibilityLabel={`${d.med.name}, ${fmtTime(d.time)}. ${w.word}. ${d.log ? `${line}. ` : ""}${full ? `${amount}. ${d.log?.reason ?? ""}` : ""}`}
            style={{ flexDirection: large ? "column" : "row", alignItems: large ? "flex-start" : "center", gap: 12, paddingVertical: 14, borderColor: c.line, borderBottomWidth: i === doses.length - 1 ? 0 : StyleSheet.hairlineWidth }}
          >
            <PillArt med={d.med} size={full ? 48 : 40} />
            <View style={{ flex: large ? undefined : 1, gap: 2 }}>
              <T kind="strong">{d.med.name}</T>
              {full && <T kind="small" color="ink-2">{amount}</T>}
              <T kind="small" color="muted">{d.log ? `${fmtTime(d.time)}. ${line}` : line}</T>
              {full && d.log?.reason ? <T kind="small" color="ink-2">“{d.log.reason}”</T> : null}
            </View>
            <Badge tone={w.tone} soft={w.soft}>{w.word}</Badge>
          </View>
        );
      })}
    </View>
  );
}

export function Medicines() {
  const { actions } = useStore();
  return (
    <Screen testID="medicines" title="Today's medicines" onRefresh={actions.catchUp}>
      <Card pad={18}><MedicineRows full /></Card>
      <T kind="small" color="muted">Each dose is recorded once. To correct one, use the website for now.</T>
    </Screen>
  );
}

export const TodaysMedicines = ({ onOpen }: { onOpen: () => void }) => (
  <Stack gap={10}>
    <Heading onPress={onOpen} accessibilityRole="button" accessibilityHint="Opens every medicine for today" testID="open-medicines">Today's medicines ›</Heading>
    <Card pad={18} style={{ paddingVertical: 4 }}><MedicineRows /></Card>
  </Stack>
);
