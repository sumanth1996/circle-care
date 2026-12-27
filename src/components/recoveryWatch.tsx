// Sprint 69, CC-699: whether to look for a used recovery sheet. Only someone signed in to an account downloads the notice,
// so the website's first page stays as small as it was.
import { lazy, Suspense } from "react";
import { useAccount } from "../data/account";

const RecoveryNotice = lazy(() => import("../pages/account/recoverySheet").then((m) => ({ default: m.RecoveryNotice })));

export function RecoveryWatch() {
  const { me } = useAccount();
  if (!me) return null;
  return <Suspense fallback={null}><RecoveryNotice key={me.id} /></Suspense>;
}
