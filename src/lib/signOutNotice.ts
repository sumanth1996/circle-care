// CC-313: why someone was just signed out, so the sign-in page can say so.
// The reason travels in the sign-in address (/app/login?everywhere=1) and is also kept in the
// account state: clearing the signed-in person makes My account and two-step setup redirect to
// sign-in straight away, and that redirect has to keep the reason or the message is lost.

export type SignOutReason = "expired" | "everywhere";

export const SIGN_OUT_MESSAGE: Record<SignOutReason, string> = {
  expired: "For your security we signed you out. Please sign in again.",
  everywhere: "You've been signed out on every device.",
};

/** The sign-in address, with the reason when there is one. */
export function signInPath(reason?: SignOutReason | null): string {
  return reason ? `/app/login?${reason}=1` : "/app/login";
}

/** The message the sign-in page opens with, read from its address. An expired session wins if both are there. */
export function signOutMessage(params: URLSearchParams): string | undefined {
  if (params.get("expired")) return SIGN_OUT_MESSAGE.expired;
  if (params.get("everywhere")) return SIGN_OUT_MESSAGE.everywhere;
  return undefined;
}
