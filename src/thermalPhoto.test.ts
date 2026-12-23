import { describe, expect, it } from "vitest";
import {
  applyLuminanceLevels,
  calculateAutoLevels,
} from "./thermalPhoto";

function grayscalePixels(values: number[]): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(values.length * 4);
  values.forEach((value, index) => {
    const offset = index * 4;
    pixels[offset] = value;
    pixels[offset + 1] = value;
    pixels[offset + 2] = value;
    pixels[offset + 3] = 255;
  });
  return pixels;
}

describe("thermal photo auto levels", () => {
  it("clips sparse highlights and shadows before stretching useful tones", () => {
    const pixels = grayscalePixels([
      ...Array(2).fill(0),
      ...Array(48).fill(50),
      ...Array(48).fill(200),
      ...Array(2).fill(255),
    ]);

    expect(calculateAutoLevels(pixels)).toEqual({
      blackPoint: 50,
      whitePoint: 200,
    });
  });

  it("leaves nearly flat photos unchanged instead of amplifying noise", () => {
    expect(calculateAutoLevels(grayscalePixels([120, 125, 128, 130]))).toEqual({
      blackPoint: 0,
      whitePoint: 255,
    });
  });

  it("maps analyzed tones to the full monochrome range", () => {
    const pixels = grayscalePixels([50, 125, 200]);
    applyLuminanceLevels(pixels, { blackPoint: 50, whitePoint: 200 });

    expect(Array.from(pixels.filter((_, index) => index % 4 === 0))).toEqual([
      0, 128, 255,
    ]);
  });
});
