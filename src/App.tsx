import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { CameraDialog } from "./components/CameraDialog";
import { DemoScreen } from "./components/DemoScreen";
import { GlitchPanel } from "./components/GlitchPanel";
import { LabelsPanel } from "./components/LabelsPanel";
import { NfoDialog } from "./components/NfoDialog";
import { PhotoPanel } from "./components/PhotoPanel";
import { PrintPanel } from "./components/PrintPanel";
import { Stage, type View } from "./components/Stage";
import { TonePanel } from "./components/TonePanel";
import { cropBitmap, rotateClockwise, type Bitmap } from "./core/bitmap";
import { DEFAULT_FRAME, findLabel, layoutForSheet } from "./core/edit";
import { hasGlitch } from "./core/glitch";
import { tileOrigin, type FrameSettings, type MosaicLayout } from "./core/mosaic";
import { buildLabelPdf } from "./core/pdf";
import { buildTsplJob } from "./core/tspl";
import { useEditor } from "./hooks/useEditor";
import { useFitBox } from "./hooks/useFitBox";
import { usePrinter } from "./hooks/usePrinter";
import { useRenderer } from "./hooks/useRenderer";
import { openPhoto, type Photo } from "./photo";
import { hasNativeCamera } from "./platform";
import { createColorPng, saveFile } from "./save";

const TOOLS = [
  { id: "photo", name: "Photo" },
  { id: "glitch", name: "Glitch" },
  { id: "tone", name: "Tone" },
  { id: "labels", name: "Labels" },
  { id: "print", name: "Print" },
] as const;
type ToolId = (typeof TOOLS)[number]["id"];

const VIEWS = [
  { id: "color", name: "Color" },
  { id: "split", name: "Split" },
  { id: "print", name: "Print" },
] as const satisfies ReadonlyArray<{ id: View; name: string }>;

const HEAT_KEY = "rstrgltch:heat:v1";
const DEFAULT_HEAT = 8;

interface Message {
  kind: "info" | "error";
  text: string;
}

function loadHeat(): number {
  try {
    const saved = Number.parseInt(localStorage.getItem(HEAT_KEY) ?? "", 10);
    return saved >= 0 && saved <= 15 ? saved : DEFAULT_HEAT;
  } catch {
    return DEFAULT_HEAT;
  }
}

function allLabels(count: number): Set<number> {
  return new Set(Array.from({ length: count }, (_, index) => index));
}

/** One label's dots, facing the way the label feeds through the printer. */
function cutLabel(dots: Bitmap, layout: MosaicLayout, index: number): Bitmap {
  const { x, y } = tileOrigin(layout, index);
  const label = cropBitmap(dots, x, y, layout.tile.width, layout.tile.height);
  return layout.orientation === "rotated" ? rotateClockwise(label) : label;
}

function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLInputElement && target.type === "text")
  );
}

export default function App() {
  const { edit, change, replace, undo, redo, canUndo, canRedo } = useEditor();
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [tool, setTool] = useState<ToolId>("glitch");
  const [view, setView] = useState<View>("split");
  const [comparing, setComparing] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [nfoOpen, setNfoOpen] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [message, setMessage] = useState<Message | null>(null);
  const [heat, setHeat] = useState(loadHeat);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const stageAreaRef = useRef<HTMLDivElement>(null);

  const showError = useCallback(
    (text: string) => setMessage({ kind: "error", text }),
    [],
  );

  const layout = useMemo(() => layoutForSheet(edit.sheet), [edit.sheet]);
  const labelCount = layout.columns * layout.rows;
  const [selected, setSelected] = useState(() => allLabels(labelCount));
  const [sent, setSent] = useState<ReadonlySet<number>>(new Set());
  const gridShape = `${layout.columns}x${layout.rows}`;
  const [selectionShape, setSelectionShape] = useState(gridShape);
  if (selectionShape !== gridShape) {
    setSelectionShape(gridShape);
    setSelected(allLabels(labelCount));
    setSent(new Set());
  }
  const gridShapeRef = useRef(gridShape);
  useEffect(() => {
    gridShapeRef.current = gridShape;
  }, [gridShape]);

  const stageBox = useFitBox(
    stageAreaRef,
    layout.total.width / layout.total.height,
    12,
  );
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 3);
  const { result, isCurrent } = useRenderer(
    edit,
    photo?.canvas ?? null,
    Math.round(stageBox.width * pixelRatio),
    Math.round(stageBox.height * pixelRatio),
    showError,
  );

  const printer = usePrinter(
    useCallback(
      () => showError("The printer disconnected. Check that it's on and close by."),
      [showError],
    ),
  );

  const loadPhoto = useCallback(
    async (blob: Blob, name: string) => {
      try {
        const next = await openPhoto(blob, name);
        setPhoto(next);
        setSent(new Set());
        setZoomed(false);
        setMessage(null);
        replace((current) => ({
          ...current,
          turns: 0,
          mirrored: false,
          frame: DEFAULT_FRAME,
          sheet: {
            ...current.sheet,
            orientation: next.width >= next.height ? "landscape" : "portrait",
          },
        }));
      } catch (error) {
        showError(
          error instanceof Error ? error.message : "This photo couldn't be opened.",
        );
      }
    },
    [replace, showError],
  );

  const choosePhoto = useCallback(() => fileInputRef.current?.click(), []);
  const takePhoto = useCallback(() => {
    if (hasNativeCamera() || !navigator.mediaDevices) cameraInputRef.current?.click();
    else setCameraOpen(true);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(HEAT_KEY, String(heat));
    } catch {
      // Saving settings is a convenience. The app works without it.
    }
  }, [heat]);

  useEffect(() => {
    if (message?.kind !== "info") return;
    const timer = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      const file = [...(event.clipboardData?.files ?? [])].find((item) =>
        item.type.startsWith("image/"),
      );
      if (file) void loadPhoto(file, file.name || "Pasted photo");
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [loadPhoto]);

  const dialogOpen = cameraOpen || nfoOpen;
  const hasPhoto = photo !== null;
  useEffect(() => {
    if (dialogOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (event.metaKey || event.ctrlKey) {
        if (key !== "z" && key !== "y") return;
        event.preventDefault();
        if (key === "y" || event.shiftKey) redo();
        else undo();
        return;
      }
      const chosenTool = TOOLS[Number(key) - 1];
      if (chosenTool) setTool(chosenTool.id);
      if (!hasPhoto || event.repeat) return;
      if (key === "b") setComparing(true);
      if (key === "d") setZoomed((current) => !current);
      if (key === "g") setShowGrid((current) => !current);
      if (key === "v") {
        setView(
          (current) =>
            VIEWS[(VIEWS.findIndex(({ id }) => id === current) + 1) % VIEWS.length].id,
        );
      }
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "b") setComparing(false);
    };
    const stopComparing = () => setComparing(false);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", stopComparing);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", stopComparing);
    };
  }, [dialogOpen, hasPhoto, redo, undo]);

  const changeFrame = useCallback(
    (update: (frame: FrameSettings) => FrameSettings) =>
      change("frame", (current) => ({ ...current, frame: update(current.frame) })),
    [change],
  );

  async function connect(another: boolean) {
    setMessage(null);
    try {
      await printer.connect(another);
    } catch (error) {
      showError(
        error instanceof Error ? error.message : "The printer couldn't connect.",
      );
    }
  }

  async function print() {
    if (!result || !isCurrent) return;
    const { dots } = result;
    const label = findLabel(edit.sheet.labelId);
    const chosen = [...selected].sort((a, b) => a - b);
    setMessage(null);
    setSent(new Set());
    const outcome = await printer.print(
      chosen.map((index) => ({
        label: index,
        build: () =>
          buildTsplJob(cutLabel(dots, layout, index), {
            widthMm: label.widthMm,
            heightMm: label.heightMm,
            copies: 1,
            density: heat,
          }),
      })),
    );
    const done = new Set(outcome.sentLabels);
    const left = chosen.filter((index) => !done.has(index));
    if (gridShapeRef.current !== gridShape) {
      // The grid changed during the run, so these label numbers no longer apply.
      setSent(new Set());
      if (outcome.error) showError("Printing stopped before the last label.");
      return;
    }
    setSent(done);
    if (left.length > 0) {
      // Keep the unfinished labels selected, so Print picks up where it stopped.
      setSelected(new Set(left));
      const rest = `Labels still to print: ${left.map((index) => index + 1).join(", ")}. They're still selected.`;
      if (outcome.error) showError(`Printing stopped. ${rest}`);
      else setMessage({ kind: "info", text: rest });
      return;
    }
    setMessage({
      kind: "info",
      text:
        chosen.length === 1
          ? `Label ${chosen[0] + 1} sent to the printer.`
          : `All ${chosen.length} labels sent to the printer.`,
    });
  }

  async function savePdf() {
    if (!result || !isCurrent) return;
    const label = findLabel(edit.sheet.labelId);
    const labels = Array.from({ length: labelCount }, (_, index) =>
      cutLabel(result.dots, layout, index),
    );
    const pdf = buildLabelPdf(labels, label.widthMm, label.heightMm);
    await saveFile(
      new Blob([pdf], { type: "application/pdf" }),
      `rstrgltch-${layout.columns}x${layout.rows}.pdf`,
    );
  }

  async function savePng() {
    if (!result) return;
    try {
      await saveFile(await createColorPng(result.color, edit, layout), "rstrgltch.png");
    } catch (error) {
      showError(error instanceof Error ? error.message : "The picture couldn't be saved.");
    }
  }

  const panels: Record<ToolId, ReactNode> = {
    photo: (
      <PhotoPanel
        edit={edit}
        change={change}
        onTakePhoto={takePhoto}
        onChoosePhoto={choosePhoto}
      />
    ),
    glitch: <GlitchPanel edit={edit} change={change} thumbnails={result?.thumbnails} />,
    tone: <TonePanel edit={edit} change={change} />,
    labels: <LabelsPanel edit={edit} layout={layout} change={change} />,
    print: (
      <PrintPanel
        printer={printer}
        layout={layout}
        ready={isCurrent}
        selected={selected}
        sent={sent}
        heat={heat}
        onHeat={setHeat}
        onToggleLabel={(index) =>
          setSelected((current) => {
            const next = new Set(current);
            if (!next.delete(index)) next.add(index);
            return next;
          })
        }
        onSelectAll={() => setSelected(allLabels(labelCount))}
        onConnect={(another) => void connect(another)}
        onPrint={() => void print()}
        onSavePdf={() => void savePdf()}
        onSavePng={() => void savePng()}
      />
    ),
  };

  const toolName = TOOLS.find(({ id }) => id === tool)?.name;

  return (
    <div
      className={photo ? "app" : "app empty"}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setDropping(false);
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDropping(false);
        const file = event.dataTransfer.files[0];
        if (file) void loadPhoto(file, file.name);
      }}
    >
      <header className="top">
        <h1>rstrgltch</h1>
        <p className="file-name">{photo?.name}</p>
        <div className="top-actions">
          <button type="button" disabled={!canUndo} onClick={undo}>
            Undo
          </button>
          <button type="button" disabled={!canRedo} onClick={redo}>
            Redo
          </button>
          <button type="button" onClick={() => setNfoOpen(true)}>
            Info
          </button>
        </div>
        <div
          className="raster"
          aria-hidden="true"
          data-printing={printer.status === "printing"}
          style={{ "--fraction": printer.progress?.fraction ?? 0 } as CSSProperties}
        />
      </header>

      <main className="work">
        <section className="stage-column" aria-label="Picture">
          <div ref={stageAreaRef} className="stage-area">
            {photo && result && stageBox.width > 0 ? (
              <Stage
                result={result}
                edit={edit}
                layout={layout}
                width={stageBox.width}
                height={stageBox.height}
                view={view}
                comparing={comparing}
                zoomed={zoomed}
                showGrid={showGrid}
                isCurrent={isCurrent}
                onFrame={changeFrame}
              />
            ) : photo ? (
              <p className="opening" role="status">
                Opening photo…
              </p>
            ) : (
              <DemoScreen onTakePhoto={takePhoto} onChoosePhoto={choosePhoto} />
            )}
            {message ? (
              <div
                className={`message ${message.kind}`}
                role={message.kind === "error" ? "alert" : "status"}
              >
                <p>{message.text}</p>
                <button type="button" onClick={() => setMessage(null)}>
                  Close
                </button>
              </div>
            ) : null}
          </div>
          {photo ? (
            <div className="view-bar">
              <div className="view-switch" role="group" aria-label="View">
                {VIEWS.map(({ id, name }) => (
                  <button
                    type="button"
                    key={id}
                    aria-pressed={view === id}
                    onClick={() => setView(id)}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="before"
                aria-pressed={comparing}
                disabled={!hasGlitch(edit.glitch)}
                title="Hold to see the photo before glitches"
                onPointerDown={() => setComparing(true)}
                onPointerUp={() => setComparing(false)}
                onPointerCancel={() => setComparing(false)}
                onPointerLeave={() => setComparing(false)}
                onContextMenu={(event) => event.preventDefault()}
                onKeyDown={(event) => {
                  if (event.key === " " || event.key === "Enter") setComparing(true);
                }}
                onKeyUp={() => setComparing(false)}
              >
                Before
              </button>
              <button
                type="button"
                aria-pressed={zoomed}
                title="Zoom in to the printer dots"
                onClick={() => setZoomed((current) => !current)}
              >
                Dots
              </button>
              <button
                type="button"
                aria-pressed={showGrid}
                title="Show the label grid"
                onClick={() => setShowGrid((current) => !current)}
              >
                Grid
              </button>
            </div>
          ) : null}
        </section>

        {photo ? (
          <section className="panel window" aria-label={`${toolName} tools`}>
            <header className="window-title">
              <h2>{toolName}</h2>
            </header>
            {/* The key gives each tool its own scroll position, starting at the top. */}
            <div className="window-body" key={tool} data-tool={tool}>
              {panels[tool]}
            </div>
          </section>
        ) : null}
      </main>

      {photo ? (
        <nav className="keys" aria-label="Tools">
          {TOOLS.map(({ id, name }, index) => (
            <button
              type="button"
              key={id}
              aria-current={tool === id ? "true" : undefined}
              onClick={() => setTool(id)}
            >
              <span aria-hidden="true">{index + 1}</span>
              {name}
            </button>
          ))}
        </nav>
      ) : null}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        hidden
        data-testid="file-input"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void loadPhoto(file, file.name);
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void loadPhoto(file, "Camera photo");
        }}
      />

      {dropping ? <div className="drop-target">Drop the photo to open it</div> : null}
      {cameraOpen ? (
        <CameraDialog
          onClose={() => setCameraOpen(false)}
          onCapture={(blob) => {
            setCameraOpen(false);
            void loadPhoto(blob, "Camera photo");
          }}
        />
      ) : null}
      {nfoOpen ? <NfoDialog onClose={() => setNfoOpen(false)} /> : null}
    </div>
  );
}
