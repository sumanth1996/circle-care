// Sprint 46, CC-375: the store's context on its own, so the website can ask "is there a store?" without downloading
// the whole data layer (store.tsx and every data module). The store itself loads with the /app screens.
import { createContext, useContext } from "react";
import type { Store } from "./store";

export const StoreCtx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(StoreCtx);
  if (!s) throw new Error("useStore must be used inside StoreProvider");
  return s;
}

/** The store when the page is inside it (/app), or null on the website, where it isn't loaded. */
export function useOptionalStore(): Store | null {
  return useContext(StoreCtx);
}
