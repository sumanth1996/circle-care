// CC-807: Guardian's home. Elder's day as one ring and one sentence, then what needs Guardian, on the website's own rules.
import { useEffect } from "react";
import { Alert, View } from "react-native";
import { useRouter } from "expo-router";
import { useStore } from "@shared/data/store";
import { can } from "@shared/data/policy";
import { checkinMissed, checkinMissedLastNight, checkinStreak, checkinToday, clock, tasksFor } from "@shared/data/selectors";
import { asksTitle, guardianAsks, guardianDay, type Ask } from "@shared/pages/guardian/homeRing";
import { fmtTime, greeting } from "@shared/lib/time";
import { Button, Card, Heading, Icon, IconTile, Row, Stack, T, useLargeText } from "../ui/parts";
import { DayRing } from "../ui/ring";
import { Screen } from "../ui/screen";
import { fromCss, useTheme } from "../ui/tokens";
import { TodaysMedicines } from "./Medicines";

/** What this phone can help with now: a medicine, a check-in or an SOS. The rest waits on the website for now. */
const isHere = (a: Ask) => a.key === "sos" || a.key === "ci" || a.key === "ci-last-night" || a.key.includes("@");

export function GuardianToday() {
  const { state, actions } = useStore();
  const router = useRouter();
  const now = clock(state);
  const day = guardianDay(state);
  const asks = guardianAsks(state);
  const here = asks.filter(isHere);
  const elsewhere = asks.filter((a) => !isHere(a));
  useEffect(() => { actions.logView("the dashboard"); }, [actions]);

  const act = (a: Ask) => {
    if (a.key.includes("@")) return router.push("/medicines");
    // No calls from the app yet, so it says plainly what to do instead.
    Alert.alert(a.title, `${a.sub}. Use your phone to call Elder: calling isn't in this version.`, [{ text: "OK" }]);
  };

  return (
    <Screen testID="guardian-home" kicker={`${greeting(now)}, Guardian`} title="Elder's day" onRefresh={actions.catchUp}>
      {state.settings.sharingPaused && (
        <Card radius={18} pad={16} testID="sharing-paused">
          <Row style={{ alignItems: "flex-start" }}><Icon name="pause.circle" color="elder" size={20} /><T kind="small" style={{ flex: 1 }}>Elder has paused sharing. You still have access as her legal guardian; other members only receive emergency alerts.</T></Row>
        </Card>
      )}
      <Stack gap={14} style={{ alignItems: "center" }}>
        <DayRing size={208} stroke={17} total={Math.max(1, day.total)} done={day.done} label={day.label}>
          <T kind="title" center maxFontSizeMultiplier={1.3}>{day.total ? `${day.done} of ${day.total}` : "Quiet"}</T>
          <T kind="small" color="muted" center maxFontSizeMultiplier={1.3}>{day.total ? "moments closed" : "nothing planned"}</T>
        </DayRing>
        <T kind="strong" center testID="day-sentence">{day.sentence}</T>
      </Stack>

      <Stack gap={10}>
        <Heading>{asksTitle(asks.length)}</Heading>
        {here.map((a) => <AskCard key={a.key} ask={a} onPress={() => act(a)} />)}
        {elsewhere.length > 0 && (
          <Card pad={18} testID="asks-website">
            <Stack gap={12}>
              {elsewhere.map((a) => <AskLine key={a.key} ask={a} />)}
              <T kind="small" color="muted">{elsewhere.length === 1 ? "This one is" : "These are"} on the website for now.</T>
            </Stack>
          </Card>
        )}
        {asks.length === 0 && <T color="muted">When something does, it shows here first.</T>}
      </Stack>

      <TodaysMedicines onOpen={() => router.push("/medicines")} />
      <Tiles />
    </Screen>
  );
}

function AskLine({ ask }: { ask: Ask }) {
  const { c } = useTheme();
  const sf = (ask.icon as unknown as { sf: Parameters<typeof IconTile>[0]["name"] }).sf;
  return (
    <Row accessible accessibilityLabel={`${ask.title}. ${ask.sub}`}>
      <IconTile name={sf} tint={fromCss(c, ask.color)} />
      <View style={{ flex: 1, gap: 2 }}><T kind="strong">{ask.title}</T><T kind="small" color="muted">{ask.sub}</T></View>
    </Row>
  );
}

const AskCard = ({ ask, onPress }: { ask: Ask; onPress: () => void }) => (
  <Card pad={18} testID={`ask-${ask.key}`}>
    <Stack gap={14}>
      <AskLine ask={ask} />
      <Button look="soft" title={ask.action} label={`${ask.action}: ${ask.title}`} onPress={onPress} />
    </Stack>
  </Card>
);

/** The website's check-in and tasks tiles. */
function Tiles() {
  const { state, me } = useStore();
  const large = useLargeText();
  const ci = checkinToday(state);
  const lastNight = checkinMissedLastNight(state);
  const { start, end } = state.settings.checkinWindow;
  const tasks = can(state, me, "read", "tasks") ? tasksFor(state) : null;
  const done = tasks?.filter((t) => t.done).length ?? 0;
  const tile = (name: string, value: string, sub: string, icon: Parameters<typeof Icon>[0]["name"]) => (
    <Card pad={18} radius={22} testID={`tile-${name.toLowerCase()}`} accessible accessibilityLabel={`${name}. ${value}. ${sub}`} style={{ flex: large ? undefined : 1 }}>
      <Stack gap={6}><Row gap={7}><Icon name={icon} size={16} color="muted" /><T kind="small" color="muted" style={{ fontWeight: "600", flexShrink: 1 }}>{name}</T></Row><T kind="heading">{value}</T><T kind="small" color="muted">{sub}</T></Stack>
    </Card>
  );
  return (
    <View style={{ flexDirection: large ? "column" : "row", gap: 12, alignItems: "stretch" }}>
      {tile("Check-in", ci ? "I'm OK" : checkinMissed(state) || lastNight ? "Missed" : "Not yet", ci ? `at ${fmtTime(ci.at)}, ${checkinStreak(state)}-day streak` : `${lastNight ? "Last night's window" : "Window"} ${fmtTime(start)} to ${fmtTime(end)}`, "sun.max")}
      {tasks && tile("Tasks", `${done} of ${tasks.length} done`, tasks.filter((t) => !t.done).slice(0, 2).map((t) => t.task.title).join(", ") || "All done", "checklist")}
    </View>
  );
}
