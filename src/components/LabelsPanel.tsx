import { useState } from "react";
import type { Edit, SheetSettings } from "../core/edit";
import { LABEL_PRESETS } from "../core/labels";
import {
  MAX_GRID_DIMENSION,
  MAX_OVERLAP_MM,
  type MosaicLayout,
  type MosaicOrientation,
} from "../core/mosaic";
import type { ChangeEdit } from "../hooks/useEditor";
import { Choice, Slider, Stepper } from "./controls";

interface LabelsPanelProps {
  edit: Edit;
  layout: MosaicLayout;
  change: ChangeEdit;
}

const ORIENTATIONS = [
  { id: "landscape", name: "Wide" },
  { id: "portrait", name: "Tall" },
] as const satisfies ReadonlyArray<{ id: MosaicOrientation; name: string }>;

const inches = (millimeters: number) => (millimeters / 25.4).toFixed(1).replace(".0", "");

export function LabelsPanel({ edit, layout, change }: LabelsPanelProps) {
  const { sheet } = edit;
  const [hovered, setHovered] = useState<{ columns: number; rows: number } | null>(null);
  const shown = hovered ?? sheet;
  const set = (control: string, update: Partial<SheetSettings>) =>
    change(`sheet:${control}`, (current) => ({
      ...current,
      sheet: { ...current.sheet, ...update },
    }));

  return (
    <>
      <div className="field">
        <label htmlFor="label-size">Label in the printer</label>
        <select
          id="label-size"
          value={sheet.labelId}
          onChange={(event) => set("label", { labelId: event.target.value })}
        >
          {LABEL_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name} {preset.note.toLowerCase()}
            </option>
          ))}
        </select>
      </div>
      <div className="grid-setup">
        {/* A shortcut for pointers. The steppers beside it do the same job for
            keyboards and screen readers. */}
        <div
          className="grid-picker"
          aria-hidden="true"
          onPointerLeave={() => setHovered(null)}
        >
          {Array.from({ length: MAX_GRID_DIMENSION ** 2 }, (_, index) => {
            const columns = (index % MAX_GRID_DIMENSION) + 1;
            const rows = Math.floor(index / MAX_GRID_DIMENSION) + 1;
            return (
              <button
                type="button"
                key={index}
                tabIndex={-1}
                data-on={columns <= shown.columns && rows <= shown.rows}
                onPointerEnter={(event) => {
                  if (event.pointerType === "mouse") setHovered({ columns, rows });
                }}
                onClick={() => {
                  setHovered(null);
                  set("grid", { columns, rows });
                }}
              />
            );
          })}
        </div>
        <div className="grid-numbers">
          <Stepper
            label="Across"
            value={sheet.columns}
            minimum={1}
            maximum={MAX_GRID_DIMENSION}
            onChange={(columns) => set("grid", { columns })}
          />
          <Stepper
            label="Down"
            value={sheet.rows}
            minimum={1}
            maximum={MAX_GRID_DIMENSION}
            onChange={(rows) => set("grid", { rows })}
          />
          {layout.tile.width === layout.tile.height ? null : (
            <Choice
              label="Label direction"
              hideLabel
              value={sheet.orientation}
              options={ORIENTATIONS}
              onChange={(orientation) => set("orientation", { orientation })}
            />
          )}
        </div>
      </div>
      <p className="readout" role="status">
        {sheet.columns * sheet.rows === 1
          ? "1 label"
          : `${sheet.columns * sheet.rows} labels`}
        , {inches(layout.totalMm.width)} × {inches(layout.totalMm.height)} inches when
        assembled
      </p>
      <Slider
        label="Overlap"
        value={sheet.overlapMm}
        minimum={0}
        maximum={MAX_OVERLAP_MM}
        step={1}
        disabled={sheet.columns * sheet.rows === 1}
        format={(value) => (value === 0 ? "None" : `${value} mm`)}
        onChange={(overlapMm) => set("overlap", { overlapMm })}
      />
      <p className="hint">
        Overlap repeats a strip of the picture on neighboring labels, so small gaps
        don't show when you stick them down.
      </p>
    </>
  );
}
