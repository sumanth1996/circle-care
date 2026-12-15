// Sprint 51, CC-382: the little CBOR a passkey sends (RFC 8949), read without a dependency. A passkey's
// attestation object and its public key (a COSE key) are CBOR maps of numbers, text and bytes; that is all this reads.
// Anything else (floats, tags, indefinite lengths) is refused, because a passkey never sends it.

export type Cbor = number | string | boolean | null | Uint8Array | Cbor[] | Map<Cbor, Cbor>;

const MAX_DEPTH = 8;
const MAX_ITEMS = 256;

export class CborError extends Error {}

/** Decodes one CBOR item. Returns it and the offset just after it (authenticator data carries a COSE key mid-buffer). */
export function decodeCbor(buf: Uint8Array, offset = 0): { value: Cbor; end: number } {
  let pos = offset;
  const byte = () => {
    if (pos >= buf.length) throw new CborError("CBOR ends early");
    return buf[pos++];
  };
  const take = (n: number) => {
    if (n < 0 || pos + n > buf.length) throw new CborError("CBOR ends early");
    const out = buf.subarray(pos, pos + n);
    pos += n;
    return out;
  };
  const length = (info: number): number => {
    if (info < 24) return info;
    if (info === 24) return byte();
    if (info === 25) { const b = take(2); return (b[0] << 8) | b[1]; }
    if (info === 26) { const b = take(4); return ((b[0] << 24) >>> 0) + ((b[1] << 16) | (b[2] << 8) | b[3]); }
    if (info === 27) {
      const b = take(8);
      const hi = ((b[0] << 24) >>> 0) + ((b[1] << 16) | (b[2] << 8) | b[3]);
      if (hi > 0x1fffff) throw new CborError("CBOR number too large");
      return hi * 2 ** 32 + ((b[4] << 24) >>> 0) + ((b[5] << 16) | (b[6] << 8) | b[7]);
    }
    throw new CborError("CBOR length not supported");
  };
  const item = (depth: number): Cbor => {
    if (depth > MAX_DEPTH) throw new CborError("CBOR nested too deeply");
    const first = byte();
    const major = first >> 5;
    const info = first & 0x1f;
    switch (major) {
      case 0: return length(info);
      case 1: return -1 - length(info);
      case 2: return Uint8Array.from(take(length(info)));
      case 3: return new TextDecoder("utf-8", { fatal: true }).decode(take(length(info)));
      case 4: {
        const n = length(info);
        if (n > MAX_ITEMS) throw new CborError("CBOR array too long");
        const out: Cbor[] = [];
        for (let i = 0; i < n; i++) out.push(item(depth + 1));
        return out;
      }
      case 5: {
        const n = length(info);
        if (n > MAX_ITEMS) throw new CborError("CBOR map too long");
        const out = new Map<Cbor, Cbor>();
        for (let i = 0; i < n; i++) {
          const k = item(depth + 1);
          if (typeof k !== "number" && typeof k !== "string") throw new CborError("CBOR map key not supported");
          out.set(k, item(depth + 1));
        }
        return out;
      }
      case 7:
        if (info === 20) return false;
        if (info === 21) return true;
        if (info === 22) return null;
        throw new CborError("CBOR value not supported");
      default:
        throw new CborError("CBOR value not supported");
    }
  };
  const value = item(0);
  return { value, end: pos };
}

/** Encodes the same small subset. Used by the tests to build a passkey's answers, and nowhere else. */
export function encodeCbor(v: Cbor): Uint8Array {
  const parts: number[] = [];
  const head = (major: number, n: number) => {
    if (n < 24) parts.push((major << 5) | n);
    else if (n < 256) parts.push((major << 5) | 24, n);
    else if (n < 65536) parts.push((major << 5) | 25, n >> 8, n & 255);
    else parts.push((major << 5) | 26, (n >>> 24) & 255, (n >> 16) & 255, (n >> 8) & 255, n & 255);
  };
  const put = (x: Cbor) => {
    if (typeof x === "number") { if (x >= 0) head(0, x); else head(1, -1 - x); }
    else if (typeof x === "string") { const b = new TextEncoder().encode(x); head(3, b.length); parts.push(...b); }
    else if (typeof x === "boolean") parts.push(x ? 0xf5 : 0xf4);
    else if (x === null) parts.push(0xf6);
    else if (x instanceof Uint8Array) { head(2, x.length); parts.push(...x); }
    else if (Array.isArray(x)) { head(4, x.length); x.forEach(put); }
    else { head(5, x.size); for (const [k, val] of x) { put(k); put(val); } }
  };
  put(v);
  return Uint8Array.from(parts);
}
