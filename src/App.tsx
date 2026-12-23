import {
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { LABEL_PRESETS } from "./labelPresets";
import {
  buildTsplJob,
  createThermalPreviewCanvas,
  discoverPrinter,
  isWebBluetoothSupported,
  sendJob,
  type PrinterConnection,
} from "./printer";
import {
  calculateImagePlacement,
  createMosaicTiles,
  DEFAULT_GRID_COLUMNS,
  DEFAULT_GRID_ROWS,
  designDimensions,
  focusForImagePosition,
  MAX_GRID_DIMENSION,
  printDimensions,
  scaleFromHandleDrag,
  tileOrientationForMosaic,
  type FrameSettings,
  type FramingMode,
  type MosaicOrientation,
  type MosaicTile,
  type TileOrientation,
} from "./mosaic";
import {
  applyGlitchEffect,
  type GlitchEffect,
  type GlitchSettings,
} from "./glitch";
import {
  applyLuminanceLevels,
  calculateAutoLevels,
  type LuminanceLevels,
} from "./thermalPhoto";

interface LoadedPhoto {
  image: HTMLImageElement;
  name: string;
  url: string;
}

interface PreparedPhoto {
  source: CanvasImageSource;
  width: number;
  height: number;
}

interface RenderedTile {
  design: HTMLCanvasElement;
  print: HTMLCanvasElement;
}

interface Notice {
  kind: "info" | "success" | "error";
  message: string;
}

type MobilePanel = "photo" | "labels" | "tone" | "print";

interface CameraDialogProps {
  onCapture: (blob: Blob) => Promise<void>;
  onClose: () => void;
}

interface TransformInteraction {
  kind: "move" | "scale";
  pointerId: number;
  startX: number;
  startY: number;
  initialFrame: FrameSettings;
  initialPlacement: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
  stageWidth: number;
  stageHeight: number;
  directionX: -1 | 1;
  directionY: -1 | 1;
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function normalizeGridDimension(value: number): number {
  return Math.min(
    MAX_GRID_DIMENSION,
    Math.max(1, Number.isFinite(value) ? Math.round(value) : 1),
  );
}

function drawPhotoTile(
  photo: CanvasImageSource,
  tile: MosaicTile,
  width: number,
  height: number,
  levels: LuminanceLevels | null,
): HTMLCanvasElement {
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create a label canvas.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(
    photo,
    tile.destination.x,
    tile.destination.y,
    tile.destination.width,
    tile.destination.height,
  );
  if (levels) {
    const image = context.getImageData(0, 0, width, height);
    applyLuminanceLevels(image.data, levels);
    context.putImageData(image, 0, 0);
  }
  return canvas;
}

function createRenderedTiles(
  photo: CanvasImageSource,
  tiles: MosaicTile[],
  mediaWidthMm: number,
  mediaHeightMm: number,
  orientation: TileOrientation,
  levels: LuminanceLevels | null,
): RenderedTile[] {
  const physical = printDimensions(mediaWidthMm, mediaHeightMm);
  const designMm = designDimensions(mediaWidthMm, mediaHeightMm, orientation);
  const design = printDimensions(designMm.width, designMm.height);

  return tiles.map((tile) => {
    const designCanvas = drawPhotoTile(
      photo,
      tile,
      design.width,
      design.height,
      levels,
    );
    if (orientation === "as-fed") {
      return { design: designCanvas, print: designCanvas };
    }

    const printCanvas = createCanvas(physical.width, physical.height);
    const context = printCanvas.getContext("2d");
    if (!context) throw new Error("Could not rotate a label for printing.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, physical.width, physical.height);
    context.translate(physical.width, 0);
    context.rotate(Math.PI / 2);
    context.drawImage(designCanvas, 0, 0, physical.height, physical.width);
    return { design: designCanvas, print: printCanvas };
  });
}

function preparePhoto(
  photo: HTMLImageElement,
  settings: GlitchSettings,
): PreparedPhoto {
  if (settings.effect === "none" || settings.intensity <= 0) {
    return {
      source: photo,
      width: photo.naturalWidth,
      height: photo.naturalHeight,
    };
  }

  const maximumDimension = 2048;
  const scale = Math.min(
    1,
    maximumDimension / Math.max(photo.naturalWidth, photo.naturalHeight),
  );
  const canvas = createCanvas(
    Math.max(1, Math.round(photo.naturalWidth * scale)),
    Math.max(1, Math.round(photo.naturalHeight * scale)),
  );
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not prepare the glitch effect.");
  context.drawImage(photo, 0, 0, canvas.width, canvas.height);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  image.data.set(
    applyGlitchEffect(image.data, canvas.width, canvas.height, settings),
  );
  context.putImageData(image, 0, 0);
  return { source: canvas, width: canvas.width, height: canvas.height };
}

function analyzePhotoLevels(photo: PreparedPhoto): LuminanceLevels {
  const maximumDimension = 512;
  const scale = Math.min(
    1,
    maximumDimension / Math.max(photo.width, photo.height),
  );
  const canvas = createCanvas(
    Math.max(1, Math.round(photo.width * scale)),
    Math.max(1, Math.round(photo.height * scale)),
  );
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not analyze the photo tones.");
  context.drawImage(photo.source, 0, 0, canvas.width, canvas.height);
  return calculateAutoLevels(
    context.getImageData(0, 0, canvas.width, canvas.height).data,
  );
}

function drawPrintedTileInDesignOrientation(
  context: CanvasRenderingContext2D,
  tile: HTMLCanvasElement,
  orientation: TileOrientation,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  if (orientation === "as-fed") {
    context.drawImage(tile, x, y, width, height);
    return;
  }

  context.save();
  context.translate(x, y + height);
  context.rotate(-Math.PI / 2);
  context.drawImage(tile, 0, 0, height, width);
  context.restore();
}

function drawThermalMosaic(
  canvas: HTMLCanvasElement,
  renderedTiles: RenderedTile[],
  orientation: TileOrientation,
  width: number,
  height: number,
  columns: number,
  rows: number,
  settings: {
    threshold: number;
    dither: boolean;
    invert: boolean;
  },
): void {
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create the thermal preview.");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, width, height);
  context.imageSmoothingEnabled = false;
  const cellWidth = width / columns;
  const cellHeight = height / rows;

  renderedTiles.forEach((tile, index) => {
    const thermal = createThermalPreviewCanvas(tile.print, settings);
    drawPrintedTileInDesignOrientation(
      context,
      thermal,
      orientation,
      (index % columns) * cellWidth,
      Math.floor(index / columns) * cellHeight,
      cellWidth,
      cellHeight,
    );
  });
}

function fitDimensionsWithinMaximum(
  width: number,
  height: number,
  maximum: number,
): { width: number; height: number } {
  const scale = Math.min(1, maximum / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("This image could not be opened by the browser."));
    image.src = url;
  });
}

function CameraDialog({ onCapture, onClose }: CameraDialogProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function stopCamera() {
    for (const track of streamRef.current?.getTracks() ?? []) track.stop();
    streamRef.current = null;
  }

  useEffect(() => {
    let active = true;

    async function startCamera() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError("This browser cannot open the camera.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        });
        if (!active) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        if (!videoRef.current) throw new Error("The camera preview could not be created.");
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      } catch (cameraError) {
        if (!active) return;
        setError(
          cameraError instanceof DOMException && cameraError.name === "NotAllowedError"
            ? "Camera access was denied. Allow it in Chrome and try again."
            : cameraError instanceof Error
              ? cameraError.message
              : "The camera could not be opened.",
        );
      }
    }

    void startCamera();
    return () => {
      active = false;
      stopCamera();
    };
  }, []);

  useEffect(() => {
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  async function capturePhoto() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setError("Wait for the camera image before taking a photo.");
      return;
    }
    setCapturing(true);
    const canvas = createCanvas(video.videoWidth, video.videoHeight);
    const context = canvas.getContext("2d");
    if (!context) {
      setCapturing(false);
      setError("The camera frame could not be captured.");
      return;
    }
    context.drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setCapturing(false);
          setError("The camera frame could not be encoded.");
          return;
        }
        void onCapture(blob)
          .then(() => {
            stopCamera();
            onClose();
          })
          .catch((captureError: unknown) => {
            setCapturing(false);
            setError(
              captureError instanceof Error
                ? captureError.message
                : "The photo could not be loaded.",
            );
          });
      },
      "image/jpeg",
      0.94,
    );
  }

  return (
    <div className="camera-backdrop">
      <section
        className="camera-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="camera-title"
      >
        <header>
          <div>
            <p>Mac camera</p>
            <h2 id="camera-title">Take a photo</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose} autoFocus>
            Close
          </button>
        </header>
        <div className="camera-screen">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            onLoadedMetadata={() => setReady(true)}
          />
          {!ready && !error ? <span>Starting camera…</span> : null}
          {error ? <p role="alert">{error}</p> : null}
        </div>
        <button
          type="button"
          className="shutter-button"
          onClick={capturePhoto}
          disabled={!ready || capturing || Boolean(error)}
        >
          <span aria-hidden="true" />
          {capturing ? "Capturing…" : "Take photo"}
        </button>
      </section>
    </div>
  );
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const thermalDialogCanvasRef = useRef<HTMLCanvasElement>(null);
  const photoUrlRef = useRef<string | null>(null);
  const transformInteractionRef = useRef<TransformInteraction | null>(null);
  const [photo, setPhoto] = useState<LoadedPhoto | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [mediaId, setMediaId] = useState("4x3");
  const [gridColumns, setGridColumns] = useState(DEFAULT_GRID_COLUMNS);
  const [gridRows, setGridRows] = useState(DEFAULT_GRID_ROWS);
  const [mosaicOrientation, setMosaicOrientation] =
    useState<MosaicOrientation>("landscape");
  const [frame, setFrame] = useState<FrameSettings>({
    mode: "fill",
    focusX: 0.5,
    focusY: 0.5,
    scale: 1,
  });
  const [previewMode, setPreviewMode] = useState<"photo" | "thermal">("photo");
  const [thermalPreviewOpen, setThermalPreviewOpen] = useState(false);
  const [renderedTiles, setRenderedTiles] = useState<RenderedTile[]>([]);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [density, setDensity] = useState(8);
  const [threshold, setThreshold] = useState(150);
  const [dither, setDither] = useState(true);
  const [invert, setInvert] = useState(false);
  const [autoOptimize, setAutoOptimize] = useState(true);
  const [glitchEffect, setGlitchEffect] = useState<GlitchEffect>("none");
  const [glitchIntensity, setGlitchIntensity] = useState(0.65);
  const [glitchSeed, setGlitchSeed] = useState(0xc0ffee);
  const [connection, setConnection] = useState<PrinterConnection | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [printTile, setPrintTile] = useState(0);
  const [printProgress, setPrintProgress] = useState(0);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [mobilePanel, setMobilePanel] = useState<MobilePanel>("photo");
  const [mobileEffectsOpen, setMobileEffectsOpen] = useState(false);

  const media = LABEL_PRESETS.find((preset) => preset.id === mediaId) ?? LABEL_PRESETS[1];
  const deferredFrame = useDeferredValue(frame);
  const orientation = tileOrientationForMosaic(
    media.widthMm,
    media.heightMm,
    mosaicOrientation,
  );
  const design = designDimensions(media.widthMm, media.heightMm, orientation);
  const designPixels = printDimensions(design.width, design.height);
  const gridCount = gridColumns * gridRows;
  const mosaicWidth = design.width * gridColumns;
  const mosaicHeight = design.height * gridRows;
  const mosaicAspect = mosaicWidth / mosaicHeight;
  const thermalPreviewSize = useMemo(
    () =>
      fitDimensionsWithinMaximum(
        designPixels.width * gridColumns,
        designPixels.height * gridRows,
        1800,
      ),
    [
      designPixels.height,
      designPixels.width,
      gridColumns,
      gridRows,
    ],
  );
  const preparedPhoto = useMemo(
    () =>
      photo
        ? preparePhoto(photo.image, {
            effect: glitchEffect,
            intensity: glitchIntensity,
            seed: glitchSeed,
          })
        : null,
    [glitchEffect, glitchIntensity, glitchSeed, photo],
  );
  const photoLevels = useMemo(
    () =>
      preparedPhoto && autoOptimize
        ? analyzePhotoLevels(preparedPhoto)
        : null,
    [autoOptimize, preparedPhoto],
  );
  const tiles = useMemo(
    () =>
      preparedPhoto
        ? createMosaicTiles(
            preparedPhoto.width,
            preparedPhoto.height,
            designPixels.width,
            designPixels.height,
            deferredFrame,
            gridColumns,
            gridRows,
          )
        : [],
    [
      deferredFrame,
      designPixels.height,
      designPixels.width,
      gridColumns,
      gridRows,
      preparedPhoto,
    ],
  );
  const displayPlacement = useMemo(
    () =>
      preparedPhoto && stageSize.width > 0 && stageSize.height > 0
        ? calculateImagePlacement(
            preparedPhoto.width,
            preparedPhoto.height,
            stageSize.width,
            stageSize.height,
            frame,
          )
        : null,
    [frame, preparedPhoto, stageSize.height, stageSize.width],
  );
  const transformBounds = useMemo(() => {
    if (!displayPlacement) return null;
    const left = Math.max(0, displayPlacement.x);
    const top = Math.max(0, displayPlacement.y);
    const right = Math.min(
      stageSize.width,
      displayPlacement.x + displayPlacement.width,
    );
    const bottom = Math.min(
      stageSize.height,
      displayPlacement.y + displayPlacement.height,
    );
    return right > left && bottom > top
      ? { left, top, width: right - left, height: bottom - top }
      : null;
  }, [displayPlacement, stageSize.height, stageSize.width]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const update = () => {
      setStageSize({ width: stage.clientWidth, height: stage.clientHeight });
    };
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    update();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    return () => {
      if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
    };
  }, []);

  useEffect(() => {
    if (!preparedPhoto || tiles.length !== gridCount) {
      setRenderedTiles([]);
      return;
    }
    try {
      setRenderedTiles(
        createRenderedTiles(
          preparedPhoto.source,
          tiles,
          media.widthMm,
          media.heightMm,
          orientation,
          photoLevels,
        ),
      );
      setPreviewError(null);
    } catch (error) {
      setRenderedTiles([]);
      setPreviewError(
        error instanceof Error
          ? error.message
          : `The ${gridCount} labels could not be prepared.`,
      );
    }
  }, [
    media.heightMm,
    media.widthMm,
    orientation,
    photoLevels,
    preparedPhoto,
    gridCount,
    tiles,
  ]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !preparedPhoto || tiles.length !== gridCount) return;
    if (previewMode === "photo") {
      const maximum = 900;
      canvas.width =
        mosaicAspect >= 1 ? maximum : Math.round(maximum * mosaicAspect);
      canvas.height =
        mosaicAspect >= 1 ? Math.round(maximum / mosaicAspect) : maximum;
    } else {
      canvas.width = thermalPreviewSize.width;
      canvas.height = thermalPreviewSize.height;
    }
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingEnabled = previewMode === "photo";
    context.imageSmoothingQuality = "high";

    if (previewMode === "photo") {
      const placement = calculateImagePlacement(
        preparedPhoto.width,
        preparedPhoto.height,
        canvas.width,
        canvas.height,
        frame,
      );
      context.drawImage(
        preparedPhoto.source,
        placement.x,
        placement.y,
        placement.width,
        placement.height,
      );
      return;
    }

    if (renderedTiles.length !== gridCount) return;
    try {
      drawThermalMosaic(
        canvas,
        renderedTiles,
        orientation,
        canvas.width,
        canvas.height,
        gridColumns,
        gridRows,
        {
          threshold,
          dither,
          invert,
        },
      );
      setPreviewError(null);
    } catch (error) {
      setPreviewError(
        error instanceof Error ? error.message : "The thermal preview could not be created.",
      );
    }
  }, [
    dither,
    frame,
    gridColumns,
    gridCount,
    gridRows,
    invert,
    mosaicAspect,
    orientation,
    preparedPhoto,
    previewMode,
    renderedTiles,
    thermalPreviewSize.height,
    thermalPreviewSize.width,
    threshold,
    tiles,
  ]);

  useEffect(() => {
    const canvas = thermalDialogCanvasRef.current;
    if (
      !thermalPreviewOpen ||
      !canvas ||
      renderedTiles.length !== gridCount
    ) {
      return;
    }
    try {
      drawThermalMosaic(
        canvas,
        renderedTiles,
        orientation,
        thermalPreviewSize.width,
        thermalPreviewSize.height,
        gridColumns,
        gridRows,
        { threshold, dither, invert },
      );
      setPreviewError(null);
    } catch (error) {
      setPreviewError(
        error instanceof Error ? error.message : "The thermal preview could not be created.",
      );
    }
  }, [
    dither,
    gridColumns,
    gridCount,
    gridRows,
    invert,
    orientation,
    renderedTiles,
    thermalPreviewSize.height,
    thermalPreviewSize.width,
    thermalPreviewOpen,
    threshold,
  ]);

  useEffect(() => {
    if (!thermalPreviewOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setThermalPreviewOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [thermalPreviewOpen]);

  async function setPhotoBlob(blob: Blob, name: string): Promise<void> {
    if (!blob.type.startsWith("image/")) {
      throw new Error("Choose an image file.");
    }
    const url = URL.createObjectURL(blob);
    try {
      const image = await loadImage(url);
      if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
      photoUrlRef.current = url;
      setPhoto({ image, name, url });
      setFrame({ mode: "fill", focusX: 0.5, focusY: 0.5, scale: 1 });
      setPreviewMode("photo");
      setMobilePanel("photo");
      setNotice({ kind: "success", message: `${name} is ready to tile.` });
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    void setPhotoBlob(file, file.name).catch((error: unknown) => {
      setNotice({
        kind: "error",
        message: error instanceof Error ? error.message : "The photo could not be loaded.",
      });
    });
  }

  function setFramingMode(mode: FramingMode) {
    setFrame({ mode, focusX: 0.5, focusY: 0.5, scale: 1 });
  }

  function selectMobilePanel(panel: MobilePanel) {
    setMobilePanel(panel);
    window.requestAnimationFrame(() => {
      const header = document.querySelector<HTMLElement>(".app-header");
      window.scrollTo({ top: header?.offsetHeight ?? 0, behavior: "auto" });
    });
  }

  function mutateGlitch() {
    setGlitchSeed((current) =>
      (Math.imul(current, 1664525) + 1013904223) >>> 0,
    );
  }

  function beginPhotoMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!displayPlacement) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    transformInteractionRef.current = {
      kind: "move",
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      initialFrame: frame,
      initialPlacement: displayPlacement,
      stageWidth: stageSize.width,
      stageHeight: stageSize.height,
      directionX: 1,
      directionY: 1,
    };
  }

  function beginPhotoScale(
    event: ReactPointerEvent<HTMLButtonElement>,
    directionX: -1 | 1,
    directionY: -1 | 1,
  ) {
    if (!displayPlacement) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    transformInteractionRef.current = {
      kind: "scale",
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      initialFrame: frame,
      initialPlacement: displayPlacement,
      stageWidth: stageSize.width,
      stageHeight: stageSize.height,
      directionX,
      directionY,
    };
  }

  function updatePhotoTransform(event: ReactPointerEvent<HTMLDivElement>) {
    const interaction = transformInteractionRef.current;
    if (!interaction || interaction.pointerId !== event.pointerId) return;
    event.preventDefault();
    const deltaX = event.clientX - interaction.startX;
    const deltaY = event.clientY - interaction.startY;

    if (interaction.kind === "move") {
      setFrame({
        ...interaction.initialFrame,
        focusX: focusForImagePosition(
          interaction.initialPlacement.x + deltaX,
          interaction.stageWidth,
          interaction.initialPlacement.width,
          interaction.initialFrame.focusX,
        ),
        focusY: focusForImagePosition(
          interaction.initialPlacement.y + deltaY,
          interaction.stageHeight,
          interaction.initialPlacement.height,
          interaction.initialFrame.focusY,
        ),
      });
      return;
    }

    setFrame({
      ...interaction.initialFrame,
      scale: scaleFromHandleDrag(
        interaction.initialFrame.scale,
        deltaX,
        deltaY,
        interaction.directionX,
        interaction.directionY,
        interaction.stageWidth,
        interaction.stageHeight,
      ),
    });
  }

  function finishPhotoTransform(event: ReactPointerEvent<HTMLDivElement>) {
    if (transformInteractionRef.current?.pointerId === event.pointerId) {
      transformInteractionRef.current = null;
    }
  }

  function nudgePhotoScale(delta: number) {
    setFrame((current) => ({
      ...current,
      scale: Math.min(4, Math.max(0.25, current.scale + delta)),
    }));
  }

  async function handleConnect() {
    setConnecting(true);
    setNotice({ kind: "info", message: "Choose your PL70e-BT in the browser prompt." });
    try {
      const next = await discoverPrinter(() => {
        setConnection(null);
        setNotice({ kind: "error", message: "Printer disconnected." });
      });
      setConnection(next);
      setNotice({
        kind: "success",
        message: `${next.device.name ?? "PL70e-BT"} is connected.`,
      });
    } catch (error) {
      setNotice({
        kind: "error",
        message: error instanceof Error ? error.message : "Could not connect to the printer.",
      });
    } finally {
      setConnecting(false);
    }
  }

  function handleDisconnect() {
    connection?.device.gatt?.disconnect();
    setConnection(null);
    setNotice({ kind: "info", message: "Printer disconnected." });
  }

  async function handlePrint() {
    if (!connection) {
      setNotice({ kind: "error", message: "Connect the printer first." });
      return;
    }
    if (!connection.device.gatt?.connected) {
      setConnection(null);
      setNotice({ kind: "error", message: "The printer disconnected. Connect it again." });
      return;
    }
    if (renderedTiles.length !== gridCount) {
      setNotice({ kind: "error", message: "Choose a photo before printing." });
      return;
    }

    setPrinting(true);
    setPrintTile(1);
    setPrintProgress(0);
    setNotice({
      kind: "info",
      message: `Preparing ${gridCount} print jobs…`,
    });
    try {
      const settings = {
        widthMm: media.widthMm,
        heightMm: media.heightMm,
        copies: 1,
        density,
        threshold,
        dither,
        invert,
      };
      const jobs = renderedTiles.map((tile) => buildTsplJob(tile.print, settings));
      const totalBytes = jobs.reduce((total, job) => total + job.length, 0);
      let completedBytes = 0;

      for (let index = 0; index < jobs.length; index += 1) {
        const job = jobs[index];
        setPrintTile(index + 1);
        setNotice({
          kind: "info",
          message: `Sending tile ${index + 1} of ${gridCount}…`,
        });
        await sendJob(connection.characteristic, job, (sent) => {
          setPrintProgress(
            Math.min(100, Math.round(((completedBytes + sent) / totalBytes) * 100)),
          );
        });
        completedBytes += job.length;
      }

      setPrintProgress(100);
      setNotice({
        kind: "success",
        message: `All ${gridCount} labels were sent. Assemble them left-to-right, top-to-bottom.`,
      });
    } catch (error) {
      setNotice({
        kind: "error",
        message:
          error instanceof Error
            ? error.message
            : `Printing stopped before all ${gridCount} labels.`,
      });
    } finally {
      setPrinting(false);
    }
  }

  const printerSupported = isWebBluetoothSupported();
  const canPrint =
    Boolean(photo) &&
    renderedTiles.length === gridCount &&
    Boolean(connection) &&
    !printing &&
    !previewError;

  return (
    <>
      <header className="app-header">
        <div
          className="brand-mark"
          aria-hidden="true"
          style={{ gridTemplateColumns: `repeat(${gridColumns}, 0.65rem)` }}
        >
          {Array.from({ length: gridCount }, (_, index) => (
            <span key={index} />
          ))}
        </div>
        <div className="header-copy">
          <span className="release-tag">[ GRID-RLS // LOCAL 0DAY ]</span>
          <h1>
            <span aria-hidden="true">▓█ </span>
            PHOTO GRID PRINTER
            <span aria-hidden="true"> █▓</span>
          </h1>
          <p>ONE PHOTO // {gridCount} LABELS // ZERO UPLOADS</p>
        </div>
        <div className="privacy-note">LOCALHOST SECURE // PHOTO DATA STAYS HERE</div>
        <div className="scene-ticker" aria-hidden="true">
          <span>
            ░▒▓ LOADING THERMAL MODULE ▓▒░ &nbsp; 203 DPI ONLINE &nbsp;
            PL70e LINK READY &nbsp; GREETS TO THE LABEL MAKERS &nbsp;
          </span>
        </div>
      </header>

      <main>
        <section className="workspace" aria-labelledby="photo-heading">
          <div
            id="mobile-panel-photo"
            className="section-heading mobile-workflow-panel"
            data-mobile-panel="photo"
            data-mobile-active={mobilePanel === "photo"}
          >
            <div>
              <span data-step="01">1</span>
              <div>
                <h2 id="photo-heading">Choose and frame the photo</h2>
                <p>
                  {gridColumns} × {gridRows} grid · prints left-to-right,
                  top-to-bottom.
                </p>
              </div>
            </div>
            <div className="photo-actions">
              <button type="button" onClick={() => setCameraOpen(true)}>
                Take photo
              </button>
              <button type="button" onClick={() => fileInputRef.current?.click()}>
                Choose photo
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFile}
                hidden
              />
            </div>
          </div>

          <div className="preview-dock">
            <div
              ref={stageRef}
              className={`mosaic-stage ${photo ? "has-photo" : ""}`}
              style={{
                aspectRatio: `${mosaicWidth} / ${mosaicHeight}`,
                width: `min(100%, 68rem, calc(var(--preview-max-height, 55vh) * ${mosaicWidth / mosaicHeight}))`,
              }}
            >
              {photo ? (
                <>
                  <canvas
                    ref={previewCanvasRef}
                    aria-label={
                      previewMode === "thermal"
                        ? `Black-and-white thermal preview of the ${gridCount}-label photo`
                        : `Photo framed across ${gridCount} labels`
                    }
                  />
                  {previewMode === "photo" && transformBounds ? (
                    <div
                      className="photo-transform-box"
                      role="group"
                      aria-label="Photo transform"
                      style={{
                        left: transformBounds.left,
                        top: transformBounds.top,
                        width: transformBounds.width,
                        height: transformBounds.height,
                      }}
                      onPointerDown={beginPhotoMove}
                      onPointerMove={updatePhotoTransform}
                      onPointerUp={finishPhotoTransform}
                      onPointerCancel={finishPhotoTransform}
                    >
                      {(
                        [
                          ["north-west", -1, -1],
                          ["north-east", 1, -1],
                          ["south-west", -1, 1],
                          ["south-east", 1, 1],
                        ] as const
                      ).map(([corner, directionX, directionY]) => (
                        <button
                          type="button"
                          key={corner}
                          className={`scale-handle ${corner}`}
                          aria-label={`Scale photo from ${corner}`}
                          onPointerDown={(event) =>
                            beginPhotoScale(event, directionX, directionY)
                          }
                          onKeyDown={(event) => {
                            if (event.key === "ArrowUp" || event.key === "ArrowRight") {
                              event.preventDefault();
                              nudgePhotoScale(0.05);
                            }
                            if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
                              event.preventDefault();
                              nudgePhotoScale(-0.05);
                            }
                          }}
                        />
                      ))}
                    </div>
                  ) : null}
                  <div
                    className="tile-overlay"
                    aria-hidden="true"
                    style={{
                      gridTemplateColumns: `repeat(${gridColumns}, 1fr)`,
                      gridTemplateRows: `repeat(${gridRows}, 1fr)`,
                    }}
                  >
                    {Array.from({ length: gridCount }, (_, index) => (
                      <span
                        key={index}
                        style={{
                          borderRight:
                            (index + 1) % gridColumns === 0 ? 0 : undefined,
                          borderBottom:
                            index >= gridCount - gridColumns ? 0 : undefined,
                        }}
                      >
                        {index + 1}
                      </span>
                    ))}
                  </div>
                  <i className="registration-mark top-left" />
                  <i className="registration-mark top-right" />
                  <i className="registration-mark bottom-left" />
                  <i className="registration-mark bottom-right" />
                </>
              ) : (
                <div className="empty-stage">
                  <div
                    className="empty-grid"
                    aria-hidden="true"
                    style={{
                      gridTemplateColumns: `repeat(${gridColumns}, 1fr)`,
                    }}
                  >
                    {Array.from({ length: gridCount }, (_, index) => (
                      <span key={index}>{index + 1}</span>
                    ))}
                  </div>
                  <h3>Start with a camera shot or image file</h3>
                  <p>Fill the grid edge-to-edge or fit the whole photo, then scale and position it.</p>
                </div>
              )}
            </div>

            <div className="preview-toolbar">
              <div className="segmented" aria-label="Preview type">
                <button
                  type="button"
                  aria-pressed={previewMode === "photo"}
                  onClick={() => setPreviewMode("photo")}
                  disabled={!photo}
                >
                  Photo
                </button>
                <button
                  type="button"
                  aria-pressed={previewMode === "thermal"}
                  onClick={() => setPreviewMode("thermal")}
                  disabled={!photo}
                >
                  Thermal preview
                </button>
              </div>
              {photo ? (
                <div className="preview-meta">
                  <span>DRAG PHOTO // PULL CORNER NODES TO SCALE</span>
                  <span>
                    {photo.name} · {photo.image.naturalWidth} × {photo.image.naturalHeight}
                  </span>
                </div>
              ) : null}
            </div>
          </div>

          <div
            className="crop-controls mobile-workflow-panel"
            data-mobile-panel="photo"
            data-mobile-active={mobilePanel === "photo"}
          >
            <div className="framing-mode">
              <span>Image sizing</span>
              <div className="segmented" aria-label="Image sizing">
                <button
                  type="button"
                  aria-pressed={frame.mode === "fill"}
                  onClick={() => setFramingMode("fill")}
                  disabled={!photo}
                >
                  Fill grid
                </button>
                <button
                  type="button"
                  aria-pressed={frame.mode === "fit"}
                  onClick={() => setFramingMode("fit")}
                  disabled={!photo}
                >
                  Fit to grid
                </button>
              </div>
            </div>
            <label>
              <span>Scale</span>
              <input
                type="range"
                min="0.25"
                max="4"
                step="0.05"
                value={frame.scale}
                disabled={!photo}
                onChange={(event) =>
                  setFrame((current) => ({
                    ...current,
                    scale: Number(event.target.value),
                  }))
                }
              />
              <output>{Math.round(frame.scale * 100)}%</output>
            </label>
            <label>
              <span>Left / right</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={frame.focusX}
                disabled={!photo}
                onChange={(event) =>
                  setFrame((current) => ({
                    ...current,
                    focusX: Number(event.target.value),
                  }))
                }
              />
            </label>
            <label>
              <span>Up / down</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={frame.focusY}
                disabled={!photo}
                onChange={(event) =>
                  setFrame((current) => ({
                    ...current,
                    focusY: Number(event.target.value),
                  }))
                }
              />
            </label>
            <button
              type="button"
              className="text-button"
              disabled={!photo}
              onClick={() =>
                setFrame((current) => ({
                  ...current,
                  focusX: 0.5,
                  focusY: 0.5,
                  scale: 1,
                }))
              }
            >
              Reset framing
            </button>
          </div>

          <section
            className="glitch-rack mobile-workflow-panel"
            aria-labelledby="glitch-heading"
            data-mobile-panel="photo"
            data-mobile-active={mobilePanel === "photo"}
          >
            <div className="glitch-heading">
              <div>
                <span>FX-RACK.01</span>
                <h3 id="glitch-heading">GLITCH MODULE</h3>
              </div>
              <p>Deterministic corruption. Preview and print use the same seed.</p>
              <button
                type="button"
                className="mobile-effects-toggle"
                aria-expanded={mobileEffectsOpen}
                onClick={() => setMobileEffectsOpen((current) => !current)}
              >
                {mobileEffectsOpen ? "Hide effects" : "Effects"}
              </button>
            </div>
            <div
              className="glitch-body"
              data-mobile-expanded={mobileEffectsOpen}
            >
              <div className="effect-grid" role="group" aria-label="Glitch effect">
                {(
                  [
                    ["none", "CLEAN"],
                    ["scanline-shred", "SCANLINE SHRED"],
                    ["data-blocks", "DATA BLOCKS"],
                    ["bit-crush", "BIT CRUSH"],
                    ["channel-slip", "CHANNEL SLIP"],
                  ] as const
                ).map(([effect, label]) => (
                  <button
                    type="button"
                    key={effect}
                    aria-pressed={glitchEffect === effect}
                    onClick={() => setGlitchEffect(effect)}
                    disabled={!photo}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="glitch-controls">
                <label>
                  <span>INTENSITY</span>
                  <input
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    value={glitchIntensity}
                    disabled={!photo || glitchEffect === "none"}
                    onChange={(event) =>
                      setGlitchIntensity(Number(event.target.value))
                    }
                  />
                  <output>{Math.round(glitchIntensity * 100)}%</output>
                </label>
                <button
                  type="button"
                  onClick={mutateGlitch}
                  disabled={!photo || glitchEffect === "none"}
                >
                  MUTATE PATTERN
                </button>
                <code>SEED:{glitchSeed.toString(16).padStart(8, "0").toUpperCase()}</code>
              </div>
            </div>
            <button
              type="button"
              className="mobile-next"
              onClick={() => selectMobilePanel("labels")}
            >
              Next: labels
            </button>
          </section>
        </section>

        <aside className="control-rail" data-mobile-panel-active={mobilePanel}>
          <section
            id="mobile-panel-labels"
            className="mobile-workflow-panel"
            aria-labelledby="labels-heading"
            data-mobile-panel="labels"
            data-mobile-active={mobilePanel === "labels"}
          >
            <div className="rail-heading">
              <span data-step="02">2</span>
              <div>
                <h2 id="labels-heading">Set up the labels</h2>
                <p>Use the size loaded in the printer.</p>
              </div>
            </div>
            <label className="field">
              <span>Label size</span>
              <select value={mediaId} onChange={(event) => setMediaId(event.target.value)}>
                {LABEL_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name} — {preset.note}
                  </option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend>Grid size</legend>
              <div className="grid-size-controls">
                <label>
                  <span>Columns</span>
                  <input
                    type="number"
                    min="1"
                    max={MAX_GRID_DIMENSION}
                    step="1"
                    value={gridColumns}
                    onChange={(event) =>
                      setGridColumns(
                        normalizeGridDimension(Number(event.target.value)),
                      )
                    }
                  />
                </label>
                <span aria-hidden="true">×</span>
                <label>
                  <span>Rows</span>
                  <input
                    type="number"
                    min="1"
                    max={MAX_GRID_DIMENSION}
                    step="1"
                    value={gridRows}
                    onChange={(event) =>
                      setGridRows(
                        normalizeGridDimension(Number(event.target.value)),
                      )
                    }
                  />
                </label>
                <output>{gridCount} labels</output>
              </div>
              <p className="orientation-note">
                Maximum {MAX_GRID_DIMENSION} × {MAX_GRID_DIMENSION}.
              </p>
            </fieldset>
            <fieldset>
              <legend>Mosaic orientation</legend>
              <div className="segmented orientation-switch">
                <button
                  type="button"
                  aria-pressed={mosaicOrientation === "portrait"}
                  onClick={() => setMosaicOrientation("portrait")}
                >
                  PORTRAIT
                </button>
                <button
                  type="button"
                  aria-pressed={mosaicOrientation === "landscape"}
                  onClick={() => setMosaicOrientation("landscape")}
                >
                  LANDSCAPE
                </button>
              </div>
              <p className="orientation-note">
                {orientation === "rotated"
                  ? "Each tile rotates 90° into the loaded media."
                  : "Each tile prints in the media feed direction."}
              </p>
            </fieldset>
            <button
              type="button"
              className="mobile-next"
              onClick={() => selectMobilePanel("tone")}
            >
              Next: tone
            </button>
          </section>

          <section
            id="mobile-panel-tone"
            className="mobile-workflow-panel"
            aria-labelledby="look-heading"
            data-mobile-panel="tone"
            data-mobile-active={mobilePanel === "tone"}
          >
            <div className="rail-heading">
              <span data-step="03">3</span>
              <div>
                <h2 id="look-heading">Tune the thermal print</h2>
                <p>Open Thermal preview to inspect these changes.</p>
              </div>
            </div>
            <label className="field">
              <span>Darkness <output>{density}</output></span>
              <input
                type="range"
                min="0"
                max="15"
                value={density}
                onChange={(event) => setDensity(Number(event.target.value))}
              />
            </label>
            <label className="field">
              <span>Black point <output>{threshold}</output></span>
              <input
                type="range"
                min="40"
                max="230"
                value={threshold}
                onChange={(event) => setThreshold(Number(event.target.value))}
              />
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={autoOptimize}
                onChange={(event) => setAutoOptimize(event.target.checked)}
              />
              Auto-optimize photo tones
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={dither}
                onChange={(event) => setDither(event.target.checked)}
              />
              Dither photo detail
            </label>
            <label className="check-row">
              <input
                type="checkbox"
                checked={invert}
                onChange={(event) => setInvert(event.target.checked)}
              />
              Invert black and white
            </label>
            <button
              type="button"
              className="thermal-preview-launch"
              onClick={() => setThermalPreviewOpen(true)}
              disabled={renderedTiles.length !== gridCount}
            >
              Thermal preview
            </button>
            <button
              type="button"
              className="mobile-next"
              onClick={() => selectMobilePanel("print")}
            >
              Next: print
            </button>
          </section>

          <section
            id="mobile-panel-print"
            className="mobile-workflow-panel"
            aria-labelledby="print-heading"
            data-mobile-panel="print"
            data-mobile-active={mobilePanel === "print"}
          >
            <div className="rail-heading">
              <span data-step="04">4</span>
              <div>
                <h2 id="print-heading">Print all {gridCount}</h2>
                <p>Chrome sends each label directly over Bluetooth.</p>
              </div>
            </div>

            {!printerSupported ? (
              <p className="browser-warning" role="alert">
                Open this localhost app in Chrome or Edge to connect to the PL70e-BT.
              </p>
            ) : null}

            <div className="printer-row">
              <span className={connection ? "printer-dot connected" : "printer-dot"} />
              <div>
                <strong>{connection?.device.name ?? "No printer connected"}</strong>
                <small>
                  {connection
                    ? `Ready for a ${gridCount}-label run`
                    : "PL70e-BT required"}
                </small>
              </div>
            </div>

            <div className="printer-actions">
              <button
                type="button"
                onClick={handleConnect}
                disabled={!printerSupported || connecting || printing}
              >
                {connecting ? "Connecting…" : connection ? "Change printer" : "Connect printer"}
              </button>
              {connection ? (
                <button
                  type="button"
                  className="text-button"
                  onClick={handleDisconnect}
                  disabled={printing}
                >
                  Disconnect
                </button>
              ) : null}
            </div>

            <button
              type="button"
              className="print-button"
              disabled={!canPrint}
              onClick={handlePrint}
            >
              {printing
                ? `Printing tile ${printTile} of ${gridCount} · ${printProgress}%`
                : `Print ${gridColumns} × ${gridRows} grid`}
            </button>
            {printing ? (
              <progress value={printProgress} max="100">
                {printProgress}%
              </progress>
            ) : null}
          </section>

          {previewError ? (
            <p className="notice error" role="alert">
              {previewError}
            </p>
          ) : notice ? (
            <p className={`notice ${notice.kind}`} role="status">
              {notice.message}
            </p>
          ) : (
            <p className="notice info">
              No upload occurs. The photo and all raster work remain in this browser tab.
            </p>
          )}
        </aside>
      </main>

      <nav className="mobile-workflow-nav" aria-label="Editing steps">
        {(
          [
            ["photo", "01", "Photo"],
            ["labels", "02", "Labels"],
            ["tone", "03", "Tone"],
            ["print", "04", "Print"],
          ] as const
        ).map(([panel, number, label]) => (
          <button
            type="button"
            key={panel}
            aria-pressed={mobilePanel === panel}
            aria-controls={`mobile-panel-${panel}`}
            onClick={() => selectMobilePanel(panel)}
          >
            <span>{number}</span>
            {label}
          </button>
        ))}
      </nav>

      {cameraOpen ? (
        <CameraDialog
          onClose={() => setCameraOpen(false)}
          onCapture={(blob) => setPhotoBlob(blob, "Camera photo")}
        />
      ) : null}

      {thermalPreviewOpen ? (
        <div className="thermal-preview-backdrop">
          <section
            className="thermal-preview-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="thermal-preview-title"
          >
            <header>
              <div>
                <p>Exact printer raster</p>
                <h2 id="thermal-preview-title">Thermal preview</h2>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setThermalPreviewOpen(false)}
                autoFocus
              >
                Close
              </button>
            </header>
            <p className="thermal-preview-detail">
              All {gridCount} labels after tone optimization, dithering,
              thresholding, inversion, and physical rotation. The preview is
              scaled to fit this window.
            </p>
            <div className="thermal-preview-canvas-frame">
              <canvas
                ref={thermalDialogCanvasRef}
                aria-label={`Exact black-and-white preview of all ${gridCount} printed labels`}
              />
            </div>
            <div className="thermal-preview-footer">
              <div
                className="print-order-key"
                aria-label="Print order"
                style={{
                  gridTemplateColumns: `repeat(${gridColumns}, 1fr)`,
                  width: `${Math.max(5, gridColumns * 1.2)}rem`,
                }}
              >
                {Array.from({ length: gridCount }, (_, index) => (
                  <span key={index}>{index + 1}</span>
                ))}
              </div>
              <p>
                Each cell is one label. Labels print left-to-right,
                top-to-bottom.
              </p>
            </div>
          </section>
        </div>
      ) : null}
    </>
  );
}
