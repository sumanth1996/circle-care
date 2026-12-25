// Sprint 65, CC-613: the setup code we draw ourselves. The expected picture came from an independent, widely used QR
// library (Python's qrcode), with the same text, level M and byte mode. Every version from 1 to 20 and every mask was
// compared with it square by square when this was written, and read back with OpenCV; this keeps one whole picture, and
// checks by hand the parts every reader relies on.
import { describe, it, expect } from "vitest";
import { qrMatrix, qrPath } from "../lib/qr";

const LINK = "otpauth://totp/Circle%20Care%3Aguardian%40example.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Circle%20Care&algorithm=SHA1&digits=6&period=30";
/** One row each, as hex: the 49 squares of version 8. */
const EXPECTED = [
  "1fd5532b7097f", "105539c054f41", "17405ef296b5d", "17589e18e7a5d", "1743cd7eaa85d", "104b3cc4e0441", "1fd555555557f",
  "001d71462db00", "16e11b7f08a4b", "179dfa3163ad8", "01d6a0927d2d2", "0286f25cb028d", "18ecac58cba6a", "1193da0539e21",
  "09617fa54f94e", "078fa391b0e32", "19daeac232db5", "0504e0c32e38d", "1ad5fa14ada2b", "1d1ab1b1a4ceb", "1bd77c234e88a",
  "0a3d42f972a63", "0df97a7c5e3f8", "0318e247f5314", "0159b9d4e7954", "0d1947c709717", "15ff367d23df2", "0a825ad5d85a3",
  "1eeebb9e324e2", "15927a43a4189", "1de7ae12bd9fb", "103929492556a", "0449675b4c542", "089c16be63b68", "1df7ea2cc65a2",
  "1f882e79176ee", "1cd697b06df5f", "00b4394a39d38", "08cd3582317a6", "0e0061f430c09", "1c56a47ef81fe", "001150449f115",
  "1fde55d64d55f", "1054454589518", "174046ff42bfd", "1757bf9d71b73", "175ee4085467f", "1045ed72bcd8c", "1fdef4142704f",
];
const hex = (row: boolean[]) => BigInt("0b" + row.map((x) => (x ? "1" : "0")).join("")).toString(16).padStart(13, "0");
const shape = (m: boolean[][], r: number, c: number, n: number) => m.slice(r, r + n).map((x) => x.slice(c, c + n).map((v) => (v ? "#" : ".")).join("")).join("\n");
const CORNER = "#######\n#.....#\n#.###.#\n#.###.#\n#.###.#\n#.....#\n#######";

describe("CC-613: the QR code for the setup key", () => {
  it("draws the same picture as an independent library", () => {
    expect(qrMatrix(LINK)!.map(hex)).toEqual(EXPECTED);
  });

  it("has the three corner squares, the timing lines and the dark square, at every size and mask", () => {
    for (const len of [2, 14, 62, 106, 152, 213, 331, 450, 666]) {
      for (let mask = 0; mask < 8; mask++) {
        const m = qrMatrix("k".repeat(len), mask)!;
        const n = m.length;
        expect((n - 17) % 4).toBe(0);
        for (const [r, c] of [[0, 0], [0, n - 7], [n - 7, 0]]) expect(shape(m, r, c, 7), `${len} ${mask}`).toBe(CORNER);
        for (let i = 8; i < n - 8; i++) { expect(m[6][i]).toBe(i % 2 === 0); expect(m[i][6]).toBe(i % 2 === 0); }
        expect(m[n - 8][8]).toBe(true);
      }
    }
  });

  it("grows with the text, and gives nothing rather than a broken code when it's too long", () => {
    expect(qrMatrix("k".repeat(14))!.length).toBe(21);
    expect(qrMatrix("k".repeat(15))!.length).toBe(25);
    expect(qrMatrix("k".repeat(666))!.length).toBe(97);
    expect(qrMatrix("k".repeat(667))).toBeNull();
    expect(qrMatrix("é".repeat(334))).toBeNull(); // two bytes each
  });

  it("draws every dark square once, inside the quiet edge", () => {
    const m = qrMatrix(LINK)!;
    const dark = m.flat().filter(Boolean).length;
    const runs = [...qrPath(m).matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)].map((x) => x.slice(1).map(Number));
    expect(runs.reduce((n, [, , w]) => n + w, 0)).toBe(dark);
    expect(Math.min(...runs.map(([x]) => x))).toBe(4);
    expect(Math.max(...runs.map(([x, , w]) => x + w))).toBe(m.length + 4);
  });
});
