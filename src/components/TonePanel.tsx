import { DITHER_MODES } from "../core/dither";
import type { Edit } from "../core/edit";
import { DEFAULT_TONE, type ToneSettings } from "../core/tone";
import type { ChangeEdit } from "../hooks/useEditor";
import { Choice, Row, Slider, Toggle } from "./controls";

interface TonePanelProps {
  edit: Edit;
  change: ChangeEdit;
}

const signed = (value: number) => (value > 0 ? `+${value}` : String(value));

export function TonePanel({ edit, change }: TonePanelProps) {
  const { tone } = edit;
  const set = <Key extends keyof ToneSettings>(key: Key, value: ToneSettings[Key]) =>
    change(`tone:${key}`, (current) => ({
      ...current,
      tone: { ...current.tone, [key]: value },
    }));

  return (
    <>
      <Choice
        label="Dot pattern"
        value={tone.dither}
        options={DITHER_MODES}
        onChange={(dither) => set("dither", dither)}
      />
      <p className="hint">{DITHER_MODES.find(({ id }) => id === tone.dither)?.hint}</p>
      <div className="pair">
        <Slider
          label="Brightness"
          value={tone.brightness}
          minimum={-100}
          maximum={100}
          step={5}
          origin={0}
          format={signed}
          onChange={(value) => set("brightness", value)}
        />
        <Slider
          label="Contrast"
          value={tone.contrast}
          minimum={-100}
          maximum={100}
          step={5}
          origin={0}
          format={signed}
          onChange={(value) => set("contrast", value)}
        />
      </div>
      <Row>
        <Toggle
          label="Auto levels"
          checked={tone.auto}
          onChange={(checked) => set("auto", checked)}
        />
        <Toggle
          label="Invert"
          checked={tone.invert}
          onChange={(checked) => set("invert", checked)}
        />
        <button
          type="button"
          onClick={() =>
            change("tone:reset", (current) => ({ ...current, tone: DEFAULT_TONE }))
          }
        >
          Reset
        </button>
      </Row>
    </>
  );
}
