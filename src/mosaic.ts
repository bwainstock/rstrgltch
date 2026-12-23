export const DEFAULT_GRID_COLUMNS = 3;
export const DEFAULT_GRID_ROWS = 3;
export const MAX_GRID_DIMENSION = 5;
export const PRINT_DOTS_PER_MM = 203 / 25.4;

export type TileOrientation = "as-fed" | "rotated";
export type FramingMode = "fill" | "fit";
export type MosaicOrientation = "portrait" | "landscape";

export interface Dimensions {
  width: number;
  height: number;
}

export interface Rect extends Dimensions {
  x: number;
  y: number;
}

export interface FrameSettings {
  mode: FramingMode;
  focusX: number;
  focusY: number;
  scale: number;
}

export interface MosaicTile {
  index: number;
  row: number;
  column: number;
  destination: Rect;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

function requirePositive(value: number, name: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${name} must be greater than zero.`);
  }
}

function requireGridDimension(value: number, name: string): void {
  if (
    !Number.isInteger(value) ||
    value < 1 ||
    value > MAX_GRID_DIMENSION
  ) {
    throw new Error(
      `${name} must be an integer from 1 to ${MAX_GRID_DIMENSION}.`,
    );
  }
}

export function designDimensions(
  mediaWidthMm: number,
  mediaHeightMm: number,
  orientation: TileOrientation,
): Dimensions {
  requirePositive(mediaWidthMm, "Media width");
  requirePositive(mediaHeightMm, "Media height");
  return orientation === "rotated"
    ? { width: mediaHeightMm, height: mediaWidthMm }
    : { width: mediaWidthMm, height: mediaHeightMm };
}

export function tileOrientationForMosaic(
  mediaWidthMm: number,
  mediaHeightMm: number,
  orientation: MosaicOrientation,
): TileOrientation {
  requirePositive(mediaWidthMm, "Media width");
  requirePositive(mediaHeightMm, "Media height");
  const mediaIsPortrait = mediaHeightMm >= mediaWidthMm;
  const mosaicIsPortrait = orientation === "portrait";
  return mediaIsPortrait === mosaicIsPortrait ? "as-fed" : "rotated";
}

export function printDimensions(
  mediaWidthMm: number,
  mediaHeightMm: number,
): Dimensions {
  requirePositive(mediaWidthMm, "Media width");
  requirePositive(mediaHeightMm, "Media height");
  return {
    width: Math.round(mediaWidthMm * PRINT_DOTS_PER_MM),
    height: Math.round(mediaHeightMm * PRINT_DOTS_PER_MM),
  };
}

export function calculateImagePlacement(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  settings: FrameSettings,
): Rect {
  requirePositive(sourceWidth, "Source width");
  requirePositive(sourceHeight, "Source height");
  requirePositive(targetWidth, "Target width");
  requirePositive(targetHeight, "Target height");

  const widthScale = targetWidth / sourceWidth;
  const heightScale = targetHeight / sourceHeight;
  const baseScale =
    settings.mode === "fit"
      ? Math.min(widthScale, heightScale)
      : Math.max(widthScale, heightScale);
  const manualScale = Number.isFinite(settings.scale)
    ? clamp(settings.scale, 0.25, 4)
    : 1;
  const width = sourceWidth * baseScale * manualScale;
  const height = sourceHeight * baseScale * manualScale;
  const focusX = clamp(settings.focusX, 0, 1);
  const focusY = clamp(settings.focusY, 0, 1);

  return {
    x: (targetWidth - width) * focusX,
    y: (targetHeight - height) * focusY,
    width,
    height,
  };
}

export function focusForImagePosition(
  position: number,
  targetSize: number,
  imageSize: number,
  fallback: number,
): number {
  requirePositive(targetSize, "Target size");
  requirePositive(imageSize, "Image size");
  const travel = targetSize - imageSize;
  return Math.abs(travel) < 0.001
    ? clamp(fallback, 0, 1)
    : clamp(position / travel, 0, 1);
}

export function scaleFromHandleDrag(
  initialScale: number,
  deltaX: number,
  deltaY: number,
  directionX: -1 | 1,
  directionY: -1 | 1,
  targetWidth: number,
  targetHeight: number,
): number {
  requirePositive(initialScale, "Initial scale");
  requirePositive(targetWidth, "Target width");
  requirePositive(targetHeight, "Target height");
  const outwardDistance =
    (deltaX * directionX + deltaY * directionY) / 2;
  const sensitivity = Math.max(
    80,
    Math.min(targetWidth, targetHeight) * 0.7,
  );
  return clamp(
    initialScale * Math.exp(outwardDistance / sensitivity),
    0.25,
    4,
  );
}

export function createMosaicTiles(
  sourceWidth: number,
  sourceHeight: number,
  tileWidth: number,
  tileHeight: number,
  settings: FrameSettings,
  columns = DEFAULT_GRID_COLUMNS,
  rows = DEFAULT_GRID_ROWS,
): MosaicTile[] {
  requirePositive(tileWidth, "Tile width");
  requirePositive(tileHeight, "Tile height");
  requireGridDimension(columns, "Grid columns");
  requireGridDimension(rows, "Grid rows");
  const placement = calculateImagePlacement(
    sourceWidth,
    sourceHeight,
    tileWidth * columns,
    tileHeight * rows,
    settings,
  );

  return Array.from({ length: columns * rows }, (_, index) => {
    const row = Math.floor(index / columns);
    const column = index % columns;
    return {
      index,
      row,
      column,
      destination: {
        x: placement.x - column * tileWidth,
        y: placement.y - row * tileHeight,
        width: placement.width,
        height: placement.height,
      },
    };
  });
}
