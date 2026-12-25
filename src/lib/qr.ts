// Sprint 65, CC-613: a QR code for the two-step sign-in key, drawn on this device. The key is a secret, so no outside
// service ever draws it, and no package is added. ISO/IEC 18004, byte mode, error correction level M, versions 1 to 20:
// up to 666 bytes, far more than a setup link needs. qrMatrix gives rows of true (dark) and false (light).

/** Level M, by version: error-correction bytes in each block, and [blocks, data bytes in each] for one or two groups. */
const M: [ec: number, blocks: [n: number, data: number][]][] = [
  [10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]],
  [16, [[4, 27]]], [18, [[4, 31]]], [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]],
  [30, [[1, 50], [4, 51]]], [22, [[6, 36], [2, 37]]], [22, [[8, 37], [1, 38]]], [24, [[4, 40], [5, 41]]], [24, [[5, 41], [5, 42]]],
  [28, [[7, 45], [3, 46]]], [28, [[10, 46], [1, 47]]], [26, [[9, 43], [4, 44]]], [26, [[3, 44], [11, 45]]], [26, [[3, 41], [13, 42]]],
];
/** Centres of the small alignment squares, by version. */
const ALIGN: number[][] = [
  [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
  [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90],
];

/* ---------------- Error correction: Reed-Solomon over GF(256) ---------------- */

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = x & 128 ? ((x << 1) ^ 0x11d) & 255 : x << 1; }
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function errorBytes(data: number[], n: number): number[] {
  let gen = [1];
  for (let i = 0; i < n; i++) {
    const next: number[] = Array.from({ length: gen.length + 1 }, () => 0);
    gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); });
    gen = next;
  }
  const rem = [...data, ...Array.from({ length: n }, () => 0)];
  for (let i = 0; i < data.length; i++) { const f = rem[i]; if (f) gen.forEach((g, j) => { rem[i + j] ^= mul(g, f); }); }
  return rem.slice(data.length);
}

/* ---------------- The bytes ---------------- */

function codewords(bytes: Uint8Array): { version: number; all: number[] } | null {
  for (let version = 1; version <= M.length; version++) {
    const [ec, groups] = M[version - 1];
    const room = groups.reduce((n, [b, k]) => n + b * k, 0);
    const lengthBits = version < 10 ? 8 : 16;
    if (4 + lengthBits + bytes.length * 8 > room * 8) continue;
    const bits: number[] = [];
    const put = (v: number, n: number) => { for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); };
    put(4, 4); put(bytes.length, lengthBits); bytes.forEach((b) => put(b, 8));
    put(0, Math.min(4, room * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data: number[] = [];
    for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(""), 2));
    for (let pad = 0xec; data.length < room; pad ^= 0xec ^ 0x11) data.push(pad);
    const blocks: number[][] = [];
    let at = 0;
    for (const [n, k] of groups) for (let i = 0; i < n; i++) { blocks.push(data.slice(at, at + k)); at += k; }
    const checks = blocks.map((b) => errorBytes(b, ec));
    const all: number[] = [];
    for (let i = 0; i < Math.max(...blocks.map((b) => b.length)); i++) for (const b of blocks) if (i < b.length) all.push(b[i]);
    for (let i = 0; i < ec; i++) for (const c of checks) all.push(c[i]);
    return { version, all };
  }
  return null;
}

/* ---------------- The picture ---------------- */

const MASKS: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (_r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** The remainder of value over a generator: the check bits of the format and version strips. */
function check(value: number, gen: number, bits: number): number {
  let v = value << bits;
  const top = 31 - Math.clz32(gen);
  while (v && 31 - Math.clz32(v) >= top) v ^= gen << (31 - Math.clz32(v) - top);
  return v;
}

/** Lower is easier for a camera: long runs, 2 by 2 blocks, shapes like the corner squares, and uneven dark and light. */
function penalty(m: boolean[][]): number {
  const n = m.length;
  let p = 0;
  const line = (at: (i: number) => boolean) => {
    let run = 1;
    for (let i = 1; i <= n; i++) {
      if (i < n && at(i) === at(i - 1)) { run++; continue; }
      if (run >= 5) p += run - 2;
      run = 1;
    }
    for (let i = 0; i + 11 <= n; i++) {
      const s = Array.from({ length: 11 }, (_, k) => (at(i + k) ? "1" : "0")).join("");
      if (s === "10111010000" || s === "00001011101") p += 40;
    }
  };
  for (let i = 0; i < n; i++) { line((j) => m[i][j]); line((j) => m[j][i]); }
  let dark = 0;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (m[r][c]) dark++;
    if (r + 1 < n && c + 1 < n && m[r][c] === m[r][c + 1] && m[r][c] === m[r + 1][c] && m[r][c] === m[r + 1][c + 1]) p += 3;
  }
  return p + 10 * Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5);
}

/** The code for some text, or null when it is too long. `mask` is only for the tests, which check every pattern. */
export function qrMatrix(text: string, mask?: number): boolean[][] | null {
  const made = codewords(new TextEncoder().encode(text));
  if (!made) return null;
  const { version, all } = made;
  const n = 17 + 4 * version;
  const empty = () => Array.from({ length: n }, () => Array.from({ length: n }, () => false));
  const dark = empty(), fixed = empty();
  const set = (r: number, c: number, on: boolean) => { if (r >= 0 && c >= 0 && r < n && c < n) { dark[r][c] = on; fixed[r][c] = true; } };

  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) {
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      set(r0 + r, c0 + c, ring === 3 || ring <= 1);
    }
  }
  for (let i = 8; i < n - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  const centres = ALIGN[version - 1];
  const end = centres.length - 1;
  centres.forEach((r, i) => centres.forEach((c, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === end) || (i === end && j === 0)) return;
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(r + y, c + x, Math.max(Math.abs(y), Math.abs(x)) !== 1);
  }));
  /** The two copies of the format strip: level M is 00, so the value is the mask alone. */
  const format = (k: number) => {
    const bits = ((k << 10) | check(k, 0x537, 10)) ^ 0x5412;
    const bit = (i: number) => ((bits >> i) & 1) === 1;
    for (let i = 0; i < 15; i++) {
      set(i < 6 ? i : i < 8 ? i + 1 : n - 15 + i, 8, bit(i));
      set(8, i < 8 ? n - 1 - i : i === 8 ? 7 : 14 - i, bit(i));
    }
    set(n - 8, 8, true);
  };
  format(0);
  if (version >= 7) {
    const bits = (version << 12) | check(version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const on = ((bits >> i) & 1) === 1;
      set(Math.floor(i / 3), n - 11 + (i % 3), on);
      set(n - 11 + (i % 3), Math.floor(i / 3), on);
    }
  }

  // The data goes up and down in columns two wide from the right, stepping over the timing column.
  const cells: [number, number][] = [];
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let k = 0; k < n; k++) for (const c of [right, right - 1]) { const r = up ? n - 1 - k : k; if (!fixed[r][c]) cells.push([r, c]); }
  }
  cells.forEach(([r, c], i) => { dark[r][c] = i < all.length * 8 && ((all[i >> 3] >> (7 - (i & 7))) & 1) === 1; });

  let best: { m: boolean[][]; p: number } | null = null;
  for (let k = 0; k < 8; k++) {
    if (mask !== undefined && k !== mask) continue;
    format(k);
    const m = dark.map((row) => [...row]);
    for (const [r, c] of cells) if (MASKS[k](r, c)) m[r][c] = !m[r][c];
    const p = penalty(m);
    if (!best || p < best.p) best = { m, p };
  }
  return best!.m;
}

/** The dark squares as one SVG path, a rectangle for each run in a row. */
export function qrPath(m: boolean[][], quiet = 4): string {
  let d = "";
  m.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (!row[c]) continue;
      let w = 1;
      while (row[c + w]) w++;
      d += `M${c + quiet} ${r + quiet}h${w}v1h-${w}z`;
      c += w;
    }
  });
  return d;
}
