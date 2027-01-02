// The phone's version of what the shared store needs from a device (CC-802). The browser's version is in
// src/data/device.ts. Nothing here uses the network.
import { AppState } from "react-native";
import { setDevice, type Device } from "@shared/data/device";
import * as vault from "./vault";
import { clearNotes } from "./notes";
import { clearReminders } from "./reminders";
import { reportSave } from "./saveStatus";

export const phoneDevice: Device = {
  warmUp() {},
  encode: (state) => vault.encrypt(state),
  store: (encoded) => vault.write(encoded),
  // The app opens the circle itself after the unlock (gate.ts) and hands it to the store.
  read: async () => null,
  async wipe() {
    await vault.erase();
    await clearNotes();
    await clearReminders();
  },
  onLeaving(fn) {
    const sub = AppState.addEventListener("change", (s) => { if (s === "background") fn(); });
    return () => sub.remove();
  },
  // One copy of the app runs at a time, so nobody else saves.
  onSavedElsewhere: () => () => {},
  // Photos stay on the website for now.
  hasFiles: () => false,
  deleteFile: async () => {},
  // The public demo's nightly reset is the website's; the app never asks a server.
  demoResetAt: async () => undefined,
  saved: reportSave,
};

setDevice(phoneDevice);
