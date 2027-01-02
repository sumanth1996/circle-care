import { linkTarget, setTarget } from "../src/phone/target";

/** CC-99 AC7: a link never opens a screen by itself. Where it was going waits until the person has unlocked. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  const t = linkTarget(path);
  if (t) setTarget(t);
  return "/";
}
