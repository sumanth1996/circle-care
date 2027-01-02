// The app from the outside in: the lock first, and only then the circle (CC-99).
import { useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import * as SystemUI from "expo-system-ui";
import type { ReactNode } from "react";
import { StoreProvider } from "@shared/data/store";
import { useGate } from "./phone/gate";
import { Inside } from "./screens/Inside";
import { LockScreen } from "./screens/Lock";
import { ToastProvider } from "./ui/parts";
import { useTheme } from "./ui/tokens";

export function Root({ children }: { children: ReactNode }) {
  const { gate, ask, readAgain, startFresh } = useGate();
  const { c } = useTheme();
  // Behind every screen, so nothing flashes white in dark mode.
  useEffect(() => { SystemUI.setBackgroundColorAsync(c.canvas).catch(() => {}); }, [c]);
  const starting = gate.at === "starting";
  useEffect(() => { if (!starting) SplashScreen.hideAsync().catch(() => {}); }, [starting]);
  if (starting) return null;
  return (
    <>
      <StatusBar style="auto" />
      {gate.at === "open" ? (
        <StoreProvider opened={gate.state}><ToastProvider><Inside pick={gate.pick}>{children}</Inside></ToastProvider></StoreProvider>
      ) : <LockScreen gate={gate} onSettled={ask} onUnlock={ask} onReadAgain={readAgain} onFresh={startFresh} />}
    </>
  );
}
