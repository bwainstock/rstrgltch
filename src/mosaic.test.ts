import { describe, expect, it } from "vitest";
import {
  calculateImagePlacement,
  createMosaicTiles,
  designDimensions,
  focusForImagePosition,
  printDimensions,
  scaleFromHandleDrag,
  tileOrientationForMosaic,
} from "./mosaic";

const fill = { mode: "fill" as const, focusX: 0.5, focusY: 0.5, scale: 1 };
const fit = { mode: "fit" as const, focusX: 0.5, focusY: 0.5, scale: 1 };

describe("mosaic framing", () => {
  it("fills the grid by cropping the image at the edges", () => {
    expect(calculateImagePlacement(400, 300, 300, 300, fill)).toEqual({
      x: -50,
      y: 0,
      width: 400,
      height: 300,
    });
  });

  it("fits the whole image inside the grid with centered margins", () => {
    expect(calculateImagePlacement(400, 300, 300, 300, fit)).toEqual({
      x: 0,
      y: 37.5,
      width: 300,
      height: 225,
    });
  });

  it("supports manual shrinking and positioning inside the grid", () => {
    expect(
      calculateImagePlacement(400, 300, 300, 300, {
        mode: "fit",
        focusX: 0.5,
        focusY: 0.5,
        scale: 0.5,
      }),
    ).toEqual({
      x: 75,
      y: 93.75,
      width: 150,
      height: 112.5,
    });
  });

  it("moves enlarged images toward the selected edge", () => {
    expect(
      calculateImagePlacement(400, 300, 300, 300, {
        mode: "fill",
        focusX: 1,
        focusY: 0,
        scale: 1,
      }),
    ).toEqual({
      x: -100,
      y: 0,
      width: 400,
      height: 300,
    });
  });

  it("creates default 3x3 row-major tile-relative placements", () => {
    const tiles = createMosaicTiles(900, 600, 300, 200, fill);

    expect(tiles).toHaveLength(9);
    expect(tiles[0]).toMatchObject({
      index: 0,
      row: 0,
      column: 0,
      destination: { x: 0, y: 0, width: 900, height: 600 },
    });
    expect(tiles[4]).toMatchObject({
      index: 4,
      row: 1,
      column: 1,
      destination: { x: -300, y: -200, width: 900, height: 600 },
    });
    expect(tiles[8]).toMatchObject({
      index: 8,
      row: 2,
      column: 2,
      destination: { x: -600, y: -400, width: 900, height: 600 },
    });
  });

  it("supports rectangular grids up to 5x5", () => {
    const tiles = createMosaicTiles(1000, 400, 200, 200, fill, 5, 2);

    expect(tiles).toHaveLength(10);
    expect(tiles[4]).toMatchObject({
      row: 0,
      column: 4,
      destination: { x: -800, y: 0, width: 1000, height: 400 },
    });
    expect(tiles[5]).toMatchObject({
      row: 1,
      column: 0,
      destination: { x: 0, y: -200, width: 1000, height: 400 },
    });
  });

  it("rejects grid dimensions above the configured maximum", () => {
    expect(() =>
      createMosaicTiles(900, 600, 300, 200, fill, 6, 3),
    ).toThrow("Grid columns must be an integer from 1 to 5.");
  });
});

describe("direct photo transforms", () => {
  it("converts dragged image positions back into normalized focus", () => {
    expect(focusForImagePosition(-50, 300, 400, 0.5)).toBe(0.5);
    expect(focusForImagePosition(50, 300, 200, 0.5)).toBe(0.5);
    expect(focusForImagePosition(-100, 300, 400, 0.5)).toBe(1);
  });

  it("scales outward and inward from any corner direction", () => {
    expect(scaleFromHandleDrag(1, 70, 70, 1, 1, 400, 300)).toBeGreaterThan(1);
    expect(scaleFromHandleDrag(1, -70, -70, 1, 1, 400, 300)).toBeLessThan(1);
    expect(scaleFromHandleDrag(1, -70, -70, -1, -1, 400, 300)).toBeGreaterThan(1);
  });
});

describe("physical tile output", () => {
  it("uses the PL70e native 203 DPI dimensions", () => {
    expect(printDimensions(101.6, 76.2)).toEqual({
      width: 812,
      height: 609,
    });
  });

  it("keeps feed and assembled orientation separate", () => {
    expect(designDimensions(101.6, 76.2, "as-fed")).toEqual({
      width: 101.6,
      height: 76.2,
    });
    expect(designDimensions(101.6, 76.2, "rotated")).toEqual({
      width: 76.2,
      height: 101.6,
    });
  });

  it("maps portrait and landscape choices onto the physical media feed", () => {
    expect(tileOrientationForMosaic(101.6, 152.4, "portrait")).toBe("as-fed");
    expect(tileOrientationForMosaic(101.6, 152.4, "landscape")).toBe("rotated");
    expect(tileOrientationForMosaic(101.6, 76.2, "landscape")).toBe("as-fed");
    expect(tileOrientationForMosaic(101.6, 76.2, "portrait")).toBe("rotated");
  });
});
