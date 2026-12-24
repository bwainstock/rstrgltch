export const DEFAULT_GRID_COLUMNS = 3;
export const DEFAULT_GRID_ROWS = 3;
export const MAX_GRID_DIMENSION = 5;
export const MAX_OVERLAP_MM = 6;
export const MIN_SCALE = 0.25;
export const MAX_SCALE = 4;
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

export interface MosaicLayout {
  columns: number;
  rows: number;
  /** One assembled label, in printer dots. */
  tile: Dimensions;
  /** How far apart neighboring labels start, in dots. Smaller than the tile when they overlap. */
  step: Dimensions;
  /** The whole assembled picture, in printer dots. */
  total: Dimensions;
  /** The whole assembled picture, in millimeters. */
  totalMm: Dimensions;
  orientation: TileOrientation;
}

export interface MosaicOptions {
  mediaWidthMm: number;
  mediaHeightMm: number;
  columns: number;
  rows: number;
  orientation: MosaicOrientation;
  overlapMm: number;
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
  // Turning a square label changes nothing but the direction it prints in.
  if (mediaWidthMm === mediaHeightMm) return "as-fed";
  const mediaIsPortrait = mediaHeightMm > mediaWidthMm;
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
    ? clamp(settings.scale, MIN_SCALE, MAX_SCALE)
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

/** Zoom while keeping the same part of the photo under (anchorX, anchorY). */
export function zoomFrame(
  frame: FrameSettings,
  source: Dimensions,
  target: Dimensions,
  factor: number,
  anchorX: number,
  anchorY: number,
): FrameSettings {
  const before = calculateImagePlacement(
    source.width,
    source.height,
    target.width,
    target.height,
    frame,
  );
  const scale = clamp(frame.scale * factor, MIN_SCALE, MAX_SCALE);
  const ratio = scale / frame.scale;
  const width = before.width * ratio;
  const height = before.height * ratio;
  return {
    ...frame,
    scale,
    focusX: focusForImagePosition(
      anchorX - (anchorX - before.x) * ratio,
      target.width,
      width,
      frame.focusX,
    ),
    focusY: focusForImagePosition(
      anchorY - (anchorY - before.y) * ratio,
      target.height,
      height,
      frame.focusY,
    ),
  };
}

/** Move the photo by a distance measured in the target's own units. */
export function panFrame(
  frame: FrameSettings,
  source: Dimensions,
  target: Dimensions,
  deltaX: number,
  deltaY: number,
): FrameSettings {
  const placement = calculateImagePlacement(
    source.width,
    source.height,
    target.width,
    target.height,
    frame,
  );
  return {
    ...frame,
    focusX: focusForImagePosition(
      placement.x + deltaX,
      target.width,
      placement.width,
      frame.focusX,
    ),
    focusY: focusForImagePosition(
      placement.y + deltaY,
      target.height,
      placement.height,
      frame.focusY,
    ),
  };
}

export function createMosaicLayout(options: MosaicOptions): MosaicLayout {
  const { mediaWidthMm, mediaHeightMm, columns, rows } = options;
  requireGridDimension(columns, "Grid columns");
  requireGridDimension(rows, "Grid rows");
  const orientation = tileOrientationForMosaic(
    mediaWidthMm,
    mediaHeightMm,
    options.orientation,
  );
  const design = designDimensions(mediaWidthMm, mediaHeightMm, orientation);
  const tile = printDimensions(design.width, design.height);
  const overlap = Math.round(
    clamp(options.overlapMm, 0, MAX_OVERLAP_MM) * PRINT_DOTS_PER_MM,
  );
  const step = { width: tile.width - overlap, height: tile.height - overlap };
  const total = {
    width: tile.width + step.width * (columns - 1),
    height: tile.height + step.height * (rows - 1),
  };
  return {
    columns,
    rows,
    tile,
    step,
    total,
    totalMm: {
      width: total.width / PRINT_DOTS_PER_MM,
      height: total.height / PRINT_DOTS_PER_MM,
    },
    orientation,
  };
}

/** Where a label starts within the assembled picture. Index 0 is top left. */
export function tileOrigin(
  layout: MosaicLayout,
  index: number,
): { x: number; y: number } {
  return {
    x: (index % layout.columns) * layout.step.width,
    y: Math.floor(index / layout.columns) * layout.step.height,
  };
}
