import type { ChangeEdit } from "../hooks/useEditor";
import { DEFAULT_FRAME, type Edit } from "../core/edit";
import { MAX_SCALE, MIN_SCALE, type FramingMode } from "../core/mosaic";
import { Choice, Row, Slider } from "./controls";

interface PhotoPanelProps {
  edit: Edit;
  change: ChangeEdit;
  onTakePhoto: () => void;
  onChoosePhoto: () => void;
}

const FRAMING = [
  { id: "fill", name: "Fill labels" },
  { id: "fit", name: "Whole photo" },
] as const satisfies ReadonlyArray<{ id: FramingMode; name: string }>;

// Zoom feels even across the slider when each step multiplies instead of adds.
const toSlider = (scale: number) => Math.round(Math.log2(scale) * 100);
const fromSlider = (position: number) =>
  Math.min(MAX_SCALE, Math.max(MIN_SCALE, 2 ** (position / 100)));

export function PhotoPanel({
  edit,
  change,
  onTakePhoto,
  onChoosePhoto,
}: PhotoPanelProps) {
  const { frame } = edit;
  return (
    <>
      <Row>
        <button type="button" onClick={onTakePhoto}>
          Take photo
        </button>
        <button type="button" onClick={onChoosePhoto}>
          Choose photo
        </button>
      </Row>
          <Choice
            label="Framing"
            hideLabel
            value={frame.mode}
            options={FRAMING}
            onChange={(mode) =>
              change("framing", (current) => ({
                ...current,
                frame: { ...DEFAULT_FRAME, mode },
              }))
            }
          />
          <Slider
            label="Zoom"
            value={toSlider(frame.scale)}
            minimum={toSlider(MIN_SCALE)}
            maximum={toSlider(MAX_SCALE)}
            step={5}
            origin={0}
            format={(position) => `${Math.round(fromSlider(position) * 100)}%`}
            onChange={(position) =>
              change("zoom", (current) => ({
                ...current,
                frame: { ...current.frame, scale: fromSlider(position) },
              }))
            }
          />
          <Row>
            <button
              type="button"
              onClick={() =>
                change("turn", (current) => ({
                  ...current,
                  turns: (current.turns + 1) % 4,
                }))
              }
            >
              Rotate
            </button>
            <button
              type="button"
              onClick={() =>
                change("mirror", (current) => ({
                  ...current,
                  mirrored: !current.mirrored,
                }))
              }
            >
              Mirror
            </button>
            <button
              type="button"
              onClick={() =>
                change("recenter", (current) => ({
                  ...current,
                  frame: { ...DEFAULT_FRAME, mode: current.frame.mode },
                }))
              }
            >
              Recenter
            </button>
          </Row>
          <p className="hint">Drag the photo to move it. Pinch or scroll to zoom.</p>
    </>
  );
}
