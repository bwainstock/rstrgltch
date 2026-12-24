import { describe, expect, it } from "vitest";
import {
  bitmapToRgba,
  createBitmap,
  cropBitmap,
  isBlack,
  rotateClockwise,
  setBlack,
  type Bitmap,
} from "./bitmap";
import { createDither, DITHER_MODES, type DitherMode } from "./dither";
import { DEFAULT_EDIT, restoreSettings } from "./edit";
import { buildLabelPdf } from "./pdf";
import { buildToneCurve } from "./tone";
import { buildTsplJob } from "./tspl";

function draw(rows: readonly string[]): Bitmap {
  const bitmap = createBitmap(rows[0].length, rows.length);
  rows.forEach((row, y) =>
    [...row].forEach((cell, x) => {
      if (cell === "#") setBlack(bitmap, x, y);
    }),
  );
  return bitmap;
}

function show(bitmap: Bitmap): string[] {
  return Array.from({ length: bitmap.height }, (_, y) =>
    Array.from({ length: bitmap.width }, (_, x) => (isBlack(bitmap, x, y) ? "#" : ".")).join(
      "",
    ),
  );
}

describe("printer bitmaps", () => {
  it("prints black where bits are cleared and pads rows with white", () => {
    const bitmap = draw(["#........#"]);
    expect([...bitmap.data]).toEqual([0b01111111, 0b10111111]);
  });

  it("cuts a tile, leaving white past the edge", () => {
    expect(show(cropBitmap(draw(["#.#", ".##"]), 1, 0, 3, 2))).toEqual([".#.", "##."]);
  });

  it("turns tiles clockwise into the feed direction", () => {
    expect(show(rotateClockwise(draw(["##.", "..."])))).toEqual([".#", ".#", ".."]);
  });

  it("averages dots instead of skipping them when it shrinks", () => {
    const pixels = bitmapToRgba(draw(["#.#.", ".#.#"]), 2, 1);
    expect(pixels[0]).toBeCloseTo(128, -1);
    expect(pixels[4]).toBeCloseTo(128, -1);
  });
});

describe("dithering", () => {
  function inkCoverage(mode: DitherMode, gray: number): number {
    const size = 128;
    const bitmap = createBitmap(size, size);
    const dither = createDither(bitmap, mode);
    const row = new Uint8Array(size).fill(gray);
    for (let y = 0; y < size; y += 1) dither.writeRow(row, y);
    return show(bitmap).join("").replaceAll(".", "").length / size ** 2;
  }

  it.each(DITHER_MODES.map(({ id }) => id))("%s keeps white white and black black", (mode) => {
    expect(inkCoverage(mode, 255)).toBe(0);
    expect(inkCoverage(mode, 0)).toBe(1);
  });

  it.each(["smooth", "grid", "halftone"] as const)("%s reproduces midtones", (mode) => {
    for (const gray of [64, 128, 192]) {
      expect(inkCoverage(mode, gray)).toBeCloseTo(1 - gray / 255, 1);
    }
  });

  it("darkens dithered prints when brightness goes down", () => {
    const curve = (brightness: number) =>
      buildToneCurve({ brightness, contrast: 0, invert: false }, null)[128];
    expect(inkCoverage("smooth", curve(-40))).toBeGreaterThan(
      inkCoverage("smooth", curve(0)) + 0.1,
    );
  });
});

describe("tone curve", () => {
  it("leaves tones alone at the defaults", () => {
    const curve = buildToneCurve({ brightness: 0, contrast: 0, invert: false }, null);
    expect([curve[0], curve[90], curve[255]]).toEqual([0, 90, 255]);
  });

  it("stretches auto levels to the full range", () => {
    const curve = buildToneCurve(
      { brightness: 0, contrast: 0, invert: false },
      { blackPoint: 50, whitePoint: 200 },
    );
    expect([curve[50], curve[125], curve[200]]).toEqual([0, 128, 255]);
  });

  it("inverts last, after every other change", () => {
    const curve = buildToneCurve({ brightness: 100, contrast: 0, invert: true }, null);
    expect(curve[255]).toBe(0);
    expect(curve[128]).toBeLessThan(20);
  });
});

describe("TSPL job", () => {
  it("matches the exact bytes the PL70e-BT is known to print", () => {
    const job = buildTsplJob(draw(["#.......", ".#......"]), {
      widthMm: 101.6,
      heightMm: 76.2,
      copies: 1,
      density: 8,
    });
    const setup =
      "SIZE 101.6 mm,76.2 mm\r\nGAP 2 mm,0 mm\r\nDENSITY 8\r\nSPEED 4\r\n" +
      "DIRECTION 0,0\r\nCLS\r\nBITMAP 0,0,1,2,0,";
    expect(job).toEqual(
      new Uint8Array([
        ...new TextEncoder().encode(setup),
        0x7f,
        0xbf,
        ...new TextEncoder().encode("\r\nPRINT 1,1\r\n"),
      ]),
    );
  });
});

describe("label PDF", () => {
  it("gives every label its own page and points to each object correctly", () => {
    const pdf = buildLabelPdf([draw(["#."]), draw([".#"])], 101.6, 76.2);
    const text = new TextDecoder("latin1").decode(pdf);
    expect(text.match(/\/Type \/Page /g)).toHaveLength(2);
    expect(text).toContain("/MediaBox [0 0 288.00 216.00]");
    const start = Number(/startxref\n(\d+)/.exec(text)?.[1]);
    expect(text.slice(start, start + 4)).toBe("xref");
    const offsets = [...text.slice(start).matchAll(/^(\d{10}) 00000 n/gm)];
    offsets.forEach((match, index) => {
      expect(text.slice(Number(match[1])).startsWith(`${index + 1} 0 obj`)).toBe(true);
    });
  });
});

describe("saved settings", () => {
  it("falls back to defaults when nothing useful was saved", () => {
    const defaults = { tone: DEFAULT_EDIT.tone, sheet: DEFAULT_EDIT.sheet };
    expect(restoreSettings(null)).toEqual(defaults);
    expect(restoreSettings({ sheet: { columns: "9", labelId: "nope" } })).toEqual(defaults);
    // A size that older versions offered.
    expect(restoreSettings({ sheet: { labelId: "4x2" } })).toEqual(defaults);
  });

  it("pulls out-of-range numbers back into range", () => {
    const { sheet, tone } = restoreSettings({
      sheet: { columns: 99, rows: 0, overlapMm: 50 },
      tone: { brightness: -900 },
    });
    expect(sheet).toMatchObject({ columns: 5, rows: 1, overlapMm: 6 });
    expect(tone.brightness).toBe(-100);
  });
});
