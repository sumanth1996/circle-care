import { requireNativeModule } from "expo";

type Native = { askPasscode(reason: string): Promise<string | null>; uncover(): void };
let native: Native | null = null;

const phone = () => (native ??= requireNativeModule<Native>("CircleCarePhone"));

/** Takes the logo cover away after the app was in the background. Called once the right screen is under it: the circle,
 *  if the app is still open, or the lock screen. */
export const uncover = () => phone().uncover();

/** Asks for the phone's passcode alone. Null when it was right, otherwise why not. The app never sees the passcode. */
export const askPasscode = (reason: string) => phone().askPasscode(reason);
