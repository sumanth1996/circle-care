import { useStore } from "@shared/data/store";
import { ElderToday } from "../../src/screens/ElderToday";
import { GuardianToday } from "../../src/screens/GuardianToday";

export default function Today() {
  const { state } = useStore();
  return state.persona === "elder" ? <ElderToday /> : <GuardianToday />;
}
