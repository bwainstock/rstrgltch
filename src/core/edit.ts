import type { GlitchStack } from "./glitch";
import { LABEL_PRESETS, type LabelPreset } from "./labels";
import {
  createMosaicLayout,
  MAX_GRID_DIMENSION,
  MAX_OVERLAP_MM,
  type FrameSettings,
  type MosaicLayout,
  type MosaicOrientation,
} from "./mosaic";
import { DITHER_MODES } from "./dither";
import { DEFAULT_TONE, type ToneSettings } from "./tone";

export interface SheetSettings {
  labelId: string;
  columns: number;
  rows: number;
  orientation: MosaicOrientation;
  overlapMm: number;
}

/** Everything that decides what the picture looks like. Undo works on this. */
export interface Edit {
  /** Quarter turns clockwise. */
  turns: number;
  mirrored: boolean;
  frame: FrameSettings;
  glitch: GlitchStack;
  seed: number;
  tone: ToneSettings;
  sheet: SheetSettings;
}

export const DEFAULT_FRAME: FrameSettings = {
  mode: "fill",
  focusX: 0.5,
  focusY: 0.5,
  scale: 1,
};

export const DEFAULT_EDIT: Edit = {
  turns: 0,
  mirrored: false,
  frame: DEFAULT_FRAME,
  glitch: {},
  seed: 0xc0ffee,
  tone: DEFAULT_TONE,
  sheet: {
    labelId: "4x3",
    columns: 3,
    rows: 3,
    orientation: "landscape",
    overlapMm: 0,
  },
};

export function findLabel(id: string): LabelPreset {
  return LABEL_PRESETS.find((preset) => preset.id === id) ?? LABEL_PRESETS[1];
}

export function layoutForSheet(sheet: SheetSettings): MosaicLayout {
  const label = findLabel(sheet.labelId);
  return createMosaicLayout({
    mediaWidthMm: label.widthMm,
    mediaHeightMm: label.heightMm,
    columns: sheet.columns,
    rows: sheet.rows,
    orientation: sheet.orientation,
    overlapMm: sheet.overlapMm,
  });
}

function numberWithin(
  value: unknown,
  minimum: number,
  maximum: number,
  fallback: number,
): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(maximum, Math.max(minimum, value))
    : fallback;
}

/** Saved settings may be missing, damaged, or from an older version. */
export function restoreSettings(saved: unknown): Pick<Edit, "tone" | "sheet"> {
  const data = (saved ?? {}) as {
    tone?: Partial<ToneSettings>;
    sheet?: Partial<SheetSettings>;
  };
  const tone = data.tone ?? {};
  const sheet = data.sheet ?? {};
  const defaults = DEFAULT_EDIT.sheet;
  return {
    tone: {
      auto: typeof tone.auto === "boolean" ? tone.auto : DEFAULT_TONE.auto,
      brightness: numberWithin(tone.brightness, -100, 100, 0),
      contrast: numberWithin(tone.contrast, -100, 100, 0),
      invert: tone.invert === true,
      dither:
        DITHER_MODES.find(({ id }) => id === tone.dither)?.id ?? DEFAULT_TONE.dither,
    },
    sheet: {
      labelId: findLabel(sheet.labelId ?? defaults.labelId).id,
      columns: Math.round(
        numberWithin(sheet.columns, 1, MAX_GRID_DIMENSION, defaults.columns),
      ),
      rows: Math.round(
        numberWithin(sheet.rows, 1, MAX_GRID_DIMENSION, defaults.rows),
      ),
      orientation:
        sheet.orientation === "portrait" ? "portrait" : defaults.orientation,
      overlapMm: numberWithin(sheet.overlapMm, 0, MAX_OVERLAP_MM, 0),
    },
  };
}
