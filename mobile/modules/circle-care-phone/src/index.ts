import { requireNativeModule } from "expo";

type Native = { askPasscode(reason: string): Promise<string | null> };
let native: Native | null = null;

/** Asks for the phone's passcode alone. Null when it was right, otherwise why not. The app never sees the passcode. */
export const askPasscode = (reason: string) => (native ??= requireNativeModule<Native>("CircleCarePhone")).askPasscode(reason);
