// CC-801 AC2: an app signed with a free Apple account opens for 7 days. The day it stops is in the signing file Apple
// puts inside the installed app, so About reads it from there. A simulator has no such file.
import Constants from "expo-constants";
import { File, Paths } from "expo-file-system";

export const appVersion = () => Constants.expoConfig?.version ?? "";

/** Reads the last day out of the signing file's text. */
export function expiryIn(text: string): Date | null {
  const m = /<key>ExpirationDate<\/key>\s*<date>([^<]+)<\/date>/.exec(text);
  const d = m ? new Date(m[1]) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

export function opensUntil(): Date | null {
  try {
    const f = new File(Paths.bundle, "embedded.mobileprovision");
    if (!f.exists) return null;
    // The file is a signed wrapper around plain text, so it is read byte by byte rather than as text.
    const bytes = f.bytesSync();
    let text = "";
    for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
    return expiryIn(text);
  } catch {
    return null;
  }
}
