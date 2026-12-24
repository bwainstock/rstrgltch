import { useId, type CSSProperties, type ReactNode } from "react";

interface SliderProps {
  label: string;
  value: number;
  minimum: number;
  maximum: number;
  step: number;
  disabled?: boolean;
  /** Where the filled part starts. Use 0 for sliders that go both ways. */
  origin?: number;
  format?: (value: number) => string;
  onChange: (value: number) => void;
}

export function Slider({
  label,
  value,
  minimum,
  maximum,
  step,
  disabled,
  origin = minimum,
  format = String,
  onChange,
}: SliderProps) {
  const id = useId();
  const position = (point: number) => ((point - minimum) / (maximum - minimum)) * 100;
  const from = Math.min(position(value), position(origin));
  const to = Math.max(position(value), position(origin));
  return (
    <div className="slider">
      <label htmlFor={id}>{label}</label>
      <output htmlFor={id}>{format(value)}</output>
      <input
        id={id}
        type="range"
        min={minimum}
        max={maximum}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={format(value)}
        style={{ "--from": `${from}%`, "--to": `${to}%` } as CSSProperties}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </div>
  );
}

interface ChoiceProps<Value extends string> {
  label: string;
  value: Value;
  options: ReadonlyArray<{ id: Value; name: string }>;
  hideLabel?: boolean;
  disabled?: boolean;
  onChange: (value: Value) => void;
}

/** Pick one of a few options. Built on radio buttons, so arrow keys work. */
export function Choice<Value extends string>({
  label,
  value,
  options,
  hideLabel,
  disabled,
  onChange,
}: ChoiceProps<Value>) {
  const name = useId();
  return (
    <fieldset className="choice" disabled={disabled}>
      <legend className={hideLabel ? "visually-hidden" : undefined}>{label}</legend>
      <div className="choice-options">
        {options.map((option) => (
          <label key={option.id}>
            <input
              type="radio"
              name={name}
              checked={option.id === value}
              onChange={() => onChange(option.id)}
            />
            <span>{option.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface ToggleProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function Toggle({ label, checked, onChange }: ToggleProps) {
  return (
    <label className="toggle">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="toggle-box" aria-hidden="true" />
      {label}
    </label>
  );
}

interface StepperProps {
  label: string;
  value: number;
  minimum: number;
  maximum: number;
  onChange: (value: number) => void;
}

export function Stepper({ label, value, minimum, maximum, onChange }: StepperProps) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <button
        type="button"
        aria-label={`Fewer ${label.toLowerCase()}`}
        disabled={value <= minimum}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <output>{value}</output>
      <button
        type="button"
        aria-label={`More ${label.toLowerCase()}`}
        disabled={value >= maximum}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="row">{children}</div>;
}
