import { useState } from "react";
import type { Printer } from "../hooks/usePrinter";
import type { MosaicLayout } from "../core/mosaic";
import { isAppleMobile } from "../platform";
import { Row, Slider } from "./controls";

const BLUEFY_URL = "https://apps.apple.com/us/app/bluefy-web-ble-browser/id1492822055";

interface PrintPanelProps {
  printer: Printer;
  layout: MosaicLayout;
  /** False until the preview matches the latest settings. */
  ready: boolean;
  selected: ReadonlySet<number>;
  sent: ReadonlySet<number>;
  heat: number;
  onHeat: (heat: number) => void;
  onToggleLabel: (index: number) => void;
  onSelectAll: () => void;
  onConnect: (another: boolean) => void;
  onPrint: () => void;
  onSavePdf: () => void;
  onSavePng: () => void;
}

const countLabels = (count: number) => (count === 1 ? "1 label" : `${count} labels`);

export function PrintPanel({
  printer,
  layout,
  ready,
  selected,
  sent,
  heat,
  onHeat,
  onToggleLabel,
  onSelectAll,
  onConnect,
  onPrint,
  onSavePdf,
  onSavePng,
}: PrintPanelProps) {
  const { status, progress } = printer;
  const total = layout.columns * layout.rows;
  const printing = status === "printing";

  return (
    <>
      {printing ? (
        <div className="printing">
          <p role="status">
            {progress
              ? `Printing ${progress.sent + 1} of ${progress.total}`
              : "Starting…"}
          </p>
          <progress value={progress?.fraction ?? 0} max={1} aria-label="Print progress" />
          <button type="button" onClick={printer.stop} disabled={progress?.stopping}>
            {progress?.stopping ? "Stopping after this label" : "Stop"}
          </button>
        </div>
      ) : status === "unsupported" ? (
        <NoBluetooth />
      ) : status === "ready" ? (
        <button
          type="button"
          className="primary"
          disabled={!ready || selected.size === 0}
          onClick={onPrint}
        >
          {selected.size === 0
            ? "Pick a label to print"
            : `Print ${countLabels(selected.size)}`}
        </button>
      ) : (
        <button
          type="button"
          className="primary"
          disabled={status === "connecting"}
          onClick={() => onConnect(false)}
        >
          {status === "connecting" ? "Connecting…" : "Connect printer"}
        </button>
      )}

      {status !== "unsupported" ? (
        <>
          {total > 1 ? (
            <div className="label-map-row">
              <div
                className="label-map"
                role="group"
                aria-label="Labels to print"
                style={{ gridTemplateColumns: `repeat(${layout.columns}, 1fr)` }}
              >
                {Array.from({ length: total }, (_, index) => (
                  <button
                    type="button"
                    key={index}
                    aria-pressed={selected.has(index)}
                    aria-label={`Label ${index + 1}${sent.has(index) ? ", printed" : ""}`}
                    data-sent={sent.has(index)}
                    data-active={printing && progress?.label === index}
                    disabled={printing}
                    onClick={() => onToggleLabel(index)}
                  >
                    {index + 1}
                  </button>
                ))}
              </div>
              <div className="label-map-note">
                <p className="hint">
                  Tap labels to skip or reprint them. They print in number order.
                </p>
                <button
                  type="button"
                  disabled={printing || selected.size === total}
                  onClick={onSelectAll}
                >
                  Select all
                </button>
              </div>
            </div>
          ) : null}
          <Slider
            label="Printer heat"
            value={heat}
            minimum={0}
            maximum={15}
            step={1}
            disabled={printing}
            onChange={onHeat}
          />
          <p className="hint">
            More heat prints darker. It doesn't change the preview, so print one label
            to check.
          </p>
        </>
      ) : null}

      <Row>
        <button type="button" disabled={!ready} onClick={onSavePdf}>
          Save labels as PDF
        </button>
        <button type="button" disabled={!ready} onClick={onSavePng}>
          Save color picture
        </button>
      </Row>
      {status === "ready" ? (
        <div className="connected">
          <span>Connected to {printer.name}</span>
          <button type="button" onClick={() => onConnect(true)}>
            Switch
          </button>
          <button type="button" onClick={printer.disconnect}>
            Disconnect
          </button>
        </div>
      ) : null}
    </>
  );
}

function NoBluetooth() {
  const [copied, setCopied] = useState(false);
  if (!isAppleMobile()) {
    return (
      <p className="notice">
        This browser can't reach Bluetooth printers. Open this page in Chrome or Edge to
        print, or save the labels as a PDF.
      </p>
    );
  }
  return (
    <div className="notice">
      <p>
        Safari and Chrome can't reach Bluetooth printers on iPhone or iPad. Open this page
        in the <a href={BLUEFY_URL}>Bluefy browser</a> to print from here, or save the
        labels as a PDF.
      </p>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(location.href).then(
            () => setCopied(true),
            () => setCopied(false),
          );
        }}
      >
        {copied ? "Link copied" : "Copy link to this page"}
      </button>
    </div>
  );
}
