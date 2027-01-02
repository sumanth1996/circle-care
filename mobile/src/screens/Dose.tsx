// CC-806: one medicine (or task), and Elder's answer to it. Mirrors the website's ElderNext page.
import { useState } from "react";
import { TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useStore } from "@shared/data/store";
import type { DoseStatus } from "@shared/data/types";
import { dosesFor, isOpen, nameOf, nextUp, todayOf, yesterdayOf, type DoseSlot } from "@shared/data/selectors";
import { statusWord } from "@shared/data/saferDoses";
import { doseForReminder } from "@shared/data/phoneReminders";
import { markedWords } from "@shared/pages/elder/nextWords";
import { fmtTime } from "@shared/lib/time";
import { Badge, Button, Card, IconTile, Stack, T, useLargeText, useToast } from "../ui/parts";
import { PillArt } from "../ui/pill";
import { Screen } from "../ui/screen";
import { useTheme } from "../ui/tokens";

export function Dose() {
  const { state } = useStore();
  const p = useLocalSearchParams<{ med?: string; date?: string; time?: string }>();
  const next = nextUp(state);
  // From a card: that medicine. From a reminder: the first one at that time still to answer. On its own: what's next.
  const found = p.date && p.time ? (p.med ? dosesFor(state, p.date).find((d) => d.med.id === p.med && d.time === p.time) : doseForReminder(state, p.date, p.time)) : next.kind === "dose" ? next.slot : undefined;
  // Only today's and last night's doses can be answered (logDose), so an old reminder never looks as if it could.
  const slot = found && (found.date === todayOf(state) || found.date === yesterdayOf(state)) ? found : undefined;
  if (slot) return <Medicine key={slot.date + slot.key} d={slot} />;
  if (!p.date && next.kind === "task") return <Task />;
  return <Gone />;
}

function useBack() {
  const router = useRouter();
  return () => (router.canGoBack() ? router.back() : router.replace("/"));
}

function Gone() {
  const back = useBack();
  return (
    <Screen testID="dose" title="Nothing to answer">
      <T kind="lead">That medicine isn't on today's list any more.</T>
      <Button big title="Go to my day" onPress={back} />
    </Screen>
  );
}

function Medicine({ d }: { d: DoseSlot }) {
  const { state, actions } = useStore();
  const { c } = useTheme();
  const toast = useToast();
  const back = useBack();
  const large = useLargeText();
  const [refusing, setRefusing] = useState(false);
  const [reason, setReason] = useState("");
  const due = isOpen(d);
  const lastNight = d.date !== todayOf(state);
  const record = (status: DoseStatus, why?: string) => {
    // The day the dose was due, so a dose from last night settles its own reminders and alerts (CC-199).
    actions.recordDose(d.med.id, d.time, status, why, d.date);
    toast(markedWords[status]);
    back();
  };
  return (
    <Screen testID="dose" title={d.med.name}>
      <Card>
        <Stack gap={18}>
          <Badge icon="clock" tone={due && !d.log ? "elder" : "blue"} soft={due && !d.log ? "elder-soft" : "blue-soft"}>{d.log ? `Due at ${fmtTime(d.time)}` : `${lastNight ? "From last night" : due ? "Time to take it" : "Coming up"} · ${fmtTime(d.time)}`}</Badge>
          <View style={{ flexDirection: large ? "column" : "row", alignItems: large ? "flex-start" : "center", gap: 18 }}>
            <PillArt med={d.med} size={92} />
            <View style={{ flex: large ? undefined : 1, gap: 4 }}><T kind="heading">{d.med.strength}</T><T kind="lead">{d.med.dose}</T></View>
          </View>
          {lastNight && !d.log && <T kind="strong">Let us know if you took it last night.</T>}
          <T kind="lead">{d.med.instructions}</T>
          <T color="muted">For your {d.med.purpose.toLowerCase()}. Prescribed by {d.med.prescriber}.</T>
        </Stack>
      </Card>

      {d.log ? (
        <Stack>
          <T kind="lead" testID="already">{statusWord[d.log.status]} at {fmtTime(d.log.at)}, marked by {nameOf(state, d.log.by)}. There's nothing more to do.</T>
          <Button big title="Go to my day" onPress={back} />
        </Stack>
      ) : refusing ? (
        <Stack gap={14}>
          <T kind="strong">That's your choice. Would you like to tell Guardian why? (optional)</T>
          <TextInput
            value={reason} onChangeText={setReason} multiline accessibilityLabel="Why, for Guardian. Optional" placeholder="For example: it upsets my stomach" placeholderTextColor={c.faint} testID="why"
            style={{ minHeight: 110, borderRadius: 18, borderWidth: 1, borderColor: c.line, backgroundColor: c.paper, color: c.ink, fontSize: 20, padding: 16, textAlignVertical: "top" }}
          />
          <Button big title="Send" onPress={() => record("refused", reason.trim() || undefined)} testID="send-why" />
          <Button look="soft" title="Go back" onPress={() => setRefusing(false)} />
        </Stack>
      ) : (
        <Stack gap={12}>
          <Button big tone="green" icon="checkmark" title="I took it" onPress={() => record("taken")} testID="dose-taken" />
          <Button big look="soft" icon="clock" title="Skip this time" onPress={() => record("skipped")} testID="dose-skip" />
          <Button look="plain" tone="muted" title="I don't want to take it" onPress={() => setRefusing(true)} testID="dose-refuse" />
        </Stack>
      )}
    </Screen>
  );
}

function Task() {
  const { state, actions } = useStore();
  const { c } = useTheme();
  const toast = useToast();
  const back = useBack();
  const n = nextUp(state);
  if (n.kind !== "task") return null;
  return (
    <Screen testID="task" title={n.task.title}>
      <Card><Stack gap={16}><Badge icon="clock">{fmtTime(n.task.time)}</Badge><IconTile name="checklist" tint={c.care} size={72} /></Stack></Card>
      <Button big tone="green" icon="checkmark" title="Done" onPress={() => { actions.completeTask(n.task.id); toast("Nice work!"); back(); }} testID="task-done" />
    </Screen>
  );
}
