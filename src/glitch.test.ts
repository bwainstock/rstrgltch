import { describe, expect, it } from "vitest";
import { applyGlitchEffect } from "./glitch";

function testPixels(width: number, height: number): Uint8ClampedArray {
  return new Uint8ClampedArray(
    Array.from({ length: width * height }, (_, index) => [
      (index * 31) % 256,
      (index * 67) % 256,
      (index * 113) % 256,
      255,
    ]).flat(),
  );
}

describe("printable glitch effects", () => {
  it("leaves the image unchanged when glitch mode is off", () => {
    const pixels = testPixels(4, 3);
    expect(
      applyGlitchEffect(pixels, 4, 3, {
        effect: "none",
        intensity: 1,
        seed: 1,
      }),
    ).toEqual(pixels);
  });

  it("produces deterministic data corruption for a seed", () => {
    const pixels = testPixels(16, 12);
    const settings = {
      effect: "data-blocks" as const,
      intensity: 0.9,
      seed: 0xc0ffee,
    };

    const first = applyGlitchEffect(pixels, 16, 12, settings);
    const second = applyGlitchEffect(pixels, 16, 12, settings);
    expect(first).toEqual(second);
    expect(first).not.toEqual(pixels);
  });

  it("changes the corruption pattern when the seed changes", () => {
    const pixels = testPixels(16, 12);
    const first = applyGlitchEffect(pixels, 16, 12, {
      effect: "scanline-shred",
      intensity: 1,
      seed: 10,
    });
    const second = applyGlitchEffect(pixels, 16, 12, {
      effect: "scanline-shred",
      intensity: 1,
      seed: 11,
    });
    expect(first).not.toEqual(second);
  });

  it("pixelates and reduces color levels in bit-crush mode", () => {
    const output = applyGlitchEffect(testPixels(8, 8), 8, 8, {
      effect: "bit-crush",
      intensity: 1,
      seed: 1,
    });

    expect(output[0]).toBe(output[4]);
    expect(output[1]).toBe(output[5]);
    expect(new Set(Array.from(output.filter((_, index) => index % 4 === 0))).size).toBeLessThan(8);
  });
});
