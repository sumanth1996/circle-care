// The drawing of a pill, as the website's PillArt: its own colour and shape on a soft tile. The name beside it says what
// it is, so VoiceOver skips the drawing.
import { View } from "react-native";
import type { Medication } from "@shared/data/types";
import { useTheme } from "./tokens";

export function PillArt({ med, size = 44 }: { med: Pick<Medication, "pill">; size?: number }) {
  const { c } = useTheme();
  const { color, shape } = med.pill;
  const round = shape === "round";
  const w = size * (round ? 0.62 : 0.86);
  const h = size * (round ? 0.62 : 0.44);
  return (
    <View accessible={false} accessibilityElementsHidden style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: c.mist, alignItems: "center", justifyContent: "center" }}>
      <View style={{ width: w, height: h, borderRadius: h / 2, backgroundColor: color, overflow: "hidden", borderWidth: 1, borderColor: "rgba(0,0,0,0.14)" }}>
        {shape === "capsule" && <View style={{ position: "absolute", left: "50%", right: 0, top: 0, bottom: 0, backgroundColor: "#ffffff" }} />}
      </View>
    </View>
  );
}
