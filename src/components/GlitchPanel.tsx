import { useEffect, useRef, useState } from "react";
import {
  GLITCH_EFFECTS,
  hasGlitch,
  nextSeed,
  randomGlitchStack,
  type GlitchEffectId,
} from "../core/glitch";
import type { Edit } from "../core/edit";
import type { ChangeEdit } from "../hooks/useEditor";
import { Row, Slider } from "./controls";

interface GlitchPanelProps {
  edit: Edit;
  change: ChangeEdit;
  thumbnails: ImageData[] | undefined;
}

const STARTING_AMOUNT = 0.6;

function Thumbnail({ image }: { image: ImageData | undefined }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d")?.putImageData(image, 0, 0);
  }, [image]);
  return <canvas ref={canvasRef} width={1} height={1} aria-hidden="true" />;
}

export function GlitchPanel({ edit, change, thumbnails }: GlitchPanelProps) {
  const [selected, setSelected] = useState<GlitchEffectId>(
    () => GLITCH_EFFECTS.find(({ id }) => edit.glitch[id])?.id ?? "scanline-shred",
  );
  const active = GLITCH_EFFECTS.find(({ id }) => id === selected)!;
  const amount = edit.glitch[selected] ?? 0;
  const anyOn = hasGlitch(edit.glitch);

  function setAmount(id: GlitchEffectId, value: number) {
    change(`glitch:${id}`, (current) => ({
      ...current,
      glitch: { ...current.glitch, [id]: value },
    }));
  }

  function press(id: GlitchEffectId) {
    const isOn = (edit.glitch[id] ?? 0) > 0;
    // A second tap on the effect you're adjusting turns it off.
    if (isOn && id === selected) setAmount(id, 0);
    if (!isOn) setAmount(id, STARTING_AMOUNT);
    setSelected(id);
  }

  return (
    <>
      <div className="effects" role="group" aria-label="Glitches">
        {GLITCH_EFFECTS.map(({ id, name }, index) => {
          const value = edit.glitch[id] ?? 0;
          return (
            <button
              type="button"
              key={id}
              className="effect"
              aria-pressed={value > 0}
              data-selected={id === selected}
              onClick={() => press(id)}
            >
              <Thumbnail image={thumbnails?.[index]} />
              <span>{name}</span>
            </button>
          );
        })}
      </div>
      <Slider
        label={`${active.name} amount`}
        value={Math.round(amount * 100)}
        minimum={0}
        maximum={100}
        step={5}
        format={(value) => (value === 0 ? "Off" : `${value}%`)}
        onChange={(value) => setAmount(selected, value / 100)}
      />
      <Row>
        <button
          type="button"
          onClick={() => {
            const seed = nextSeed(edit.seed);
            const glitch = randomGlitchStack(seed);
            const first = GLITCH_EFFECTS.find(({ id }) => glitch[id]);
            if (first) setSelected(first.id);
            change(`chaos:${seed}`, (current) => ({ ...current, seed, glitch }));
          }}
        >
          Surprise me
        </button>
        <button
          type="button"
          disabled={!anyOn}
          onClick={() => {
            const seed = nextSeed(edit.seed);
            change(`seed:${seed}`, (current) => ({ ...current, seed }));
          }}
        >
          Reroll
        </button>
        <button
          type="button"
          disabled={!anyOn}
          onClick={() =>
            change("clear", (current) => ({ ...current, glitch: {} }))
          }
        >
          Clear
        </button>
      </Row>
      <p className="hint">
        {active.hint}. Stack as many as you like.
      </p>
    </>
  );
}
