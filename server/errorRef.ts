// Sprint 50, CC-468: a short reference code for one unexpected error, kept apart so the error handler can use it
// without importing any router.
import { randomBytes } from "node:crypto";

/** Letters and digits that can't be mixed up when read aloud or copied by hand (no 0/O, 1/I/L). */
const REF_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const REF_PATTERN = /^E-[2-9A-HJKMNP-Z]{6}$/;

/** A short reference code for one error, such as "E-7K3QF2". */
export function errorRef(): string {
  const bytes = randomBytes(6);
  let out = "E-";
  for (const b of bytes) out += REF_ALPHABET[b % REF_ALPHABET.length];
  return out;
}

