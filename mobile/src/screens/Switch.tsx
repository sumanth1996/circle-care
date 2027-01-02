// CC-805 AC3: another person, in two taps from any screen with the tabs.
import { useRouter } from "expo-router";
import { useStore } from "@shared/data/store";
import { Screen } from "../ui/screen";
import { T } from "../ui/parts";
import { People } from "./Picker";

export function Switch() {
  const { state, actions } = useStore();
  const router = useRouter();
  return (
    <Screen testID="switch" title="Switch person">
      <T color="ink-2">One demo phone, two people. What Elder marks, Guardian sees here.</T>
      <People current={state.persona} onPick={(p) => { if (p !== state.persona) actions.setPersona(p); router.navigate("/"); }} />
    </Screen>
  );
}
