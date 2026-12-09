// Sprint 46, CC-375: which demo app a path is in, on its own, so the not-found page can ask without downloading the
// guided demo's model (and the data modules it reads).
import type { Persona } from "../../data/types";

export function routePersona(path: string): Persona | null {
  const m = /^\/app\/(elder|caregiver|guardian|family)(\/|$)/.exec(path);
  return m ? (m[1] as Persona) : null;
}
