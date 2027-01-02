// CC-806: Elder's home. What's next, her day ring and I'm OK, on the website's own rules and words.
import { useEffect, useState, type ReactNode } from "react";
import { AppState, Linking, Pressable, View } from "react-native";
import { useRouter } from "expo-router";
import { useStore } from "@shared/data/store";
import { ELDER } from "@shared/data/demo";
import { checkinButtonShows, checkinToday, clock } from "@shared/data/selectors";
import { statusWord, undoable, undoLeft } from "@shared/data/saferDoses";
import { elderDay } from "@shared/pages/elder/homeStack";
import { markedWords, nextWords } from "@shared/pages/elder/nextWords";
import { fmtTime, greeting } from "@shared/lib/time";
import { askForReminders, reminderPermission, syncReminders, type Permission } from "../phone/reminders";
import { Button, Card, Icon, IconTile, Row, Stack, T, useLargeText, useToast } from "../ui/parts";
import { PillArt } from "../ui/pill";
import { DayRing } from "../ui/ring";
import { Screen } from "../ui/screen";
import { useTheme } from "../ui/tokens";

export function ElderToday() {
  const { state, actions } = useStore();
  const now = clock(state);
  const name = state.members.find((m) => m.role === "elder")?.preferredName || "Elder";
  useEffect(() => { actions.logView("her home screen"); }, [actions]);
  return (
    <Screen testID="elder-home" title={`${greeting(now)}, ${name}`} onRefresh={actions.catchUp}>
      <UndoCard />
      <NextCard />
      <MyDay />
      <RemindersCard />
      {/* AC8: nothing on this phone can raise the alarm yet, so the app never looks as if it could. */}
      <Row gap={10} style={{ justifyContent: "center", paddingHorizontal: 8 }}>
        <Icon name="phone" size={17} color="muted" />
        <T kind="small" color="muted" style={{ flexShrink: 1 }} testID="sos-line">SOS and Call my person aren't in this version. Use your phone to call for help.</T>
      </Row>
    </Screen>
  );
}

/** A large Undo for 10 minutes after she answers a dose (CC-244). */
function UndoCard() {
  const { state, actions } = useStore();
  const toast = useToast();
  const d = undoable(state, ELDER);
  if (!d) return null;
  const med = state.meds.find((m) => m.id === d.medId);
  const left = undoLeft(state, d);
  return (
    <Card testID="undo-card">
      <Stack>
        <T kind="strong">You marked {med?.name ?? "your medicine"} as {statusWord[d.status].toLowerCase()}.</T>
        <T color="muted">Was that a mistake? You can undo it for {left} more {left === 1 ? "minute" : "minutes"}.</T>
        <Button big look="fill" tone="elder" icon="arrow.uturn.backward" title="Undo" onPress={() => { actions.undoDose(d.id); toast("Undone. It's not marked any more."); }} testID="undo" />
      </Stack>
    </Card>
  );
}

/** The first card on her home: the time, the name, the amount and the drawing of the pill. It opens the whole dose. */
function NextCard() {
  const { state, actions } = useStore();
  const { c } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const large = useLargeText();
  const { next, late, lastNight, label, title, sub } = nextWords(state);
  if (next.kind === "none") {
    return (
      <Card testID="next-card">
        <Row gap={16}><IconTile name="checkmark.circle" tint={c.green} size={60} /><View style={{ flex: 1, gap: 4 }}><T kind="heading" accessibilityRole="header">You're all done for today</T><T color="muted">{sub}</T></View></Row>
      </Card>
    );
  }
  const dose = next.kind === "dose" ? next.slot : null;
  const open = () => router.push(dose ? { pathname: "/dose", params: { med: dose.med.id, date: dose.date, time: dose.time } } : "/dose");
  return (
    <Card testID="next-card" style={{ borderColor: late ? c.elder : c.line, borderWidth: late ? 1.5 : undefined }}>
      <Stack gap={18}>
        <Pressable accessibilityRole="button" accessibilityLabel={`${label}. ${title}. ${sub}`} accessibilityHint={dose ? "Opens this medicine" : "Opens this task"} onPress={open} testID="open-next" style={({ pressed }) => pressed && { opacity: 0.7 }}>
          <View style={{ flexDirection: large ? "column" : "row", alignItems: large ? "flex-start" : "center", gap: 16 }}>
            {dose ? <PillArt med={dose.med} size={72} /> : <IconTile name="checklist" tint={c.care} size={64} />}
            <View style={{ flex: large ? undefined : 1, gap: 3 }}>
              <T kind="small" color={late ? "elder" : "muted"} style={{ fontWeight: "600" }}>{label}</T>
              <T kind="title">{title}</T>
              <T color="ink-2">{sub}</T>
            </View>
          </View>
        </Pressable>
        {dose && late ? (
          <Stack gap={8}>
            <Button big tone="green" icon="checkmark" title="I took it" label={lastNight ? `I took it, ${title} last night` : `I took it, ${title}`} testID="took-it" onPress={() => { actions.recordDose(dose.med.id, dose.time, "taken", undefined, dose.date); toast(markedWords.taken); }} />
            <Button look="plain" tone="elder" title="Skip, or something else" onPress={open} />
          </Stack>
        ) : <Button look="soft" title={dose ? "See this medicine" : "See this"} onPress={open} />}
      </Stack>
    </Card>
  );
}

/** Her day ring, and I'm OK until she has checked in. */
function MyDay() {
  const { state, actions } = useStore();
  const toast = useToast();
  const day = elderDay(state);
  const asks = checkinButtonShows(state);
  const checked = checkinToday(state);
  const hour = clock(state).getHours();
  return (
    <Stack gap={16} style={{ alignItems: "center" }}>
      <DayRing size={208} stroke={17} total={Math.max(1, day.total)} done={day.done} label={day.label}>
        {/* The sentence under the ring says the same in full, so this stays one size inside it. */}
        <T kind="title" center maxFontSizeMultiplier={1.3}>{day.total ? `${day.done} of ${day.total}` : "Nothing"}</T>
        <T kind="small" color="muted" center maxFontSizeMultiplier={1.3}>{day.total ? "done today" : "planned"}</T>
      </DayRing>
      {asks ? (
        <Stack gap={10} style={{ alignSelf: "stretch" }}>
          <T kind="lead" center>{hour >= 5 && hour < 12 ? "How are you this morning?" : "How are you doing?"}</T>
          <Button big tone="elder" icon="heart" title="I'm OK" hint="Tells Guardian you're fine" testID="im-ok" onPress={() => { actions.elderCheckin(); toast("Guardian will see you're OK"); }} />
        </Stack>
      ) : checked ? (
        <Row gap={8} testID="checked-in"><Icon name="checkmark.circle" size={19} color="green" /><T kind="strong" color="green" style={{ flexShrink: 1 }}>You checked in at {fmtTime(checked.at)}</T></Row>
      ) : null}
    </Stack>
  );
}

const Note = ({ title, body, children, testID }: { title: string; body: string; children?: ReactNode; testID: string }) => (
  <Card radius={22} testID={testID}><Stack><T kind="strong">{title}</T><T kind="small" color="ink-2">{body}</T>{children}</Stack></Card>
);

/** CC-101: asks once before the iPhone does, and stays as one calm card while reminders are off. */
function RemindersCard() {
  const { state } = useStore();
  const [allowed, setAllowed] = useState<Permission | null>(null);
  useEffect(() => {
    const look = () => { reminderPermission().then(setAllowed).catch(() => {}); };
    look();
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") look(); });
    return () => sub.remove();
  }, []);
  const turnOn = async () => {
    const now = await askForReminders().catch((): Permission => "off");
    setAllowed(now);
    if (now === "on") await syncReminders(state).catch(() => {});
  };
  if (allowed === "ask") {
    return <Note testID="reminders-ask" title="Reminders on this phone" body="A reminder at each medicine time, even when the app is closed. It shows the time only, never a medicine's name."><Button look="soft" icon="bell" title="Turn on reminders" onPress={turnOn} testID="reminders-on" /></Note>;
  }
  if (allowed === "off") {
    return <Note testID="reminders-off" title="Reminders are off" body="To turn them on, open Settings, tap Notifications, then Circle Care, and allow them."><Button look="soft" title="Open Settings" onPress={() => { Linking.openSettings().catch(() => {}); }} /></Note>;
  }
  return null;
}
