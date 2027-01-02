// CC-99 AC6: when the app was opened with the passcode, and unlocks that didn't work. The time and the way, nothing else.
import { StyleSheet, View } from "react-native";
import { useStore } from "@shared/data/store";
import { UNLOCK_LINE, unlockNotes } from "@shared/data/phoneApp";
import { fmtShortDay, fmtTime } from "@shared/lib/time";
import { Card, Icon, Row, T } from "../ui/parts";
import { Screen } from "../ui/screen";
import { useTheme } from "../ui/tokens";

export function Activity() {
  const { state } = useStore();
  const { c } = useTheme();
  const notes = unlockNotes(state).slice(0, 50);
  return (
    <Screen testID="activity" title="Who opened the app">
      <T color="ink-2">Opening it with Face ID is the usual way, so it isn't listed. Circle Care never sees your face or your passcode.</T>
      {notes.length ? (
        <Card style={{ paddingVertical: 4 }}>
          {notes.map((n, i) => (
            <Row key={n.id} accessible accessibilityLabel={`${UNLOCK_LINE[n.how]}, ${fmtShortDay(n.at)} at ${fmtTime(n.at)}`} style={{ paddingVertical: 14, borderColor: c.line, borderBottomWidth: i === notes.length - 1 ? 0 : StyleSheet.hairlineWidth }}>
              <Icon name={n.how === "failed" ? "lock.slash" : "circle.grid.3x3"} size={20} color={n.how === "failed" ? "elder" : "muted"} />
              <View style={{ flex: 1, gap: 2 }}><T>{UNLOCK_LINE[n.how]}</T><T kind="small" color="muted">{fmtShortDay(n.at)} at {fmtTime(n.at)}</T></View>
            </Row>
          ))}
        </Card>
      ) : <T color="muted">Nothing to show yet.</T>}
    </Screen>
  );
}
