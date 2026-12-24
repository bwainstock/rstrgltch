import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { bitmapToRgba, cropBitmap } from "../core/bitmap";
import type { Edit } from "../core/edit";
import {
  calculateImagePlacement,
  panFrame,
  tileOrigin,
  zoomFrame,
  type FrameSettings,
  type MosaicLayout,
} from "../core/mosaic";
import type { RenderResult } from "../render/renderer";

export type View = "color" | "split" | "print";

/** While zoomed in, one printer dot covers this many screen points. */
const DOT_POINTS = 2;

interface StageProps {
  result: RenderResult;
  edit: Edit;
  layout: MosaicLayout;
  width: number;
  height: number;
  view: View;
  comparing: boolean;
  zoomed: boolean;
  showGrid: boolean;
  isCurrent: boolean;
  onFrame: (update: (frame: FrameSettings) => FrameSettings) => void;
}

interface Point {
  x: number;
  y: number;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(maximum, Math.max(minimum, value));
}

export function Stage({
  result,
  edit,
  layout,
  width,
  height,
  view,
  comparing,
  zoomed,
  showGrid,
  isCurrent,
  onFrame,
}: StageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointersRef = useRef(new Map<number, Point>());
  const [splitAt, setSplitAt] = useState(0.5);
  const [center, setCenter] = useState<Point>({ x: 0.5, y: 0.5 });
  const [fontReady, setFontReady] = useState(false);
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 3);
  const magnification = zoomed
    ? Math.max(1, (layout.total.width * DOT_POINTS) / width)
    : 1;

  useEffect(() => {
    void document.fonts
      .load('16px "Departure Mono"')
      .then(() => setFontReady(true))
      .catch(() => undefined);
  }, []);

  const preview = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = result.preview.width;
    canvas.height = result.preview.height;
    canvas.getContext("2d")?.putImageData(result.preview, 0, 0);
    return canvas;
  }, [result.preview]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const pixelWidth = Math.round(width * pixelRatio);
    const pixelHeight = Math.round(height * pixelRatio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    // Everything below draws the assembled picture at `full` size, shifted by
    // `left` and `top`. Unzoomed, that is exactly the canvas.
    const full = { width: pixelWidth * magnification, height: pixelHeight * magnification };
    const left = clamp(center.x * full.width - pixelWidth / 2, 0, full.width - pixelWidth);
    const top = clamp(center.y * full.height - pixelHeight / 2, 0, full.height - pixelHeight);

    const drawColor = () => {
      const picture = comparing ? result.original : result.color;
      const place = calculateImagePlacement(
        picture.width,
        picture.height,
        full.width,
        full.height,
        edit.frame,
      );
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(picture, place.x - left, place.y - top, place.width, place.height);
    };

    const drawPrint = () => {
      if (magnification === 1) {
        context.imageSmoothingEnabled = preview.width > pixelWidth;
        context.drawImage(preview, 0, 0, pixelWidth, pixelHeight);
        return;
      }
      const dot = full.width / result.dots.width;
      const firstX = Math.floor(left / dot);
      const firstY = Math.floor(top / dot);
      const across = Math.ceil(pixelWidth / dot) + 1;
      const down = Math.ceil(pixelHeight / dot) + 1;
      const crop = document.createElement("canvas");
      crop.width = across;
      crop.height = down;
      const rgba = bitmapToRgba(
        cropBitmap(result.dots, firstX, firstY, across, down),
        across,
        down,
      );
      crop.getContext("2d")?.putImageData(new ImageData(rgba, across, down), 0, 0);
      context.imageSmoothingEnabled = false;
      context.drawImage(crop, firstX * dot - left, firstY * dot - top, across * dot, down * dot);
    };

    context.fillStyle = "#fff";
    context.fillRect(0, 0, pixelWidth, pixelHeight);
    if (comparing || view !== "print") drawColor();
    if (!comparing && view !== "color") {
      const from = view === "split" ? Math.round(splitAt * pixelWidth) : 0;
      context.save();
      context.beginPath();
      context.rect(from, 0, pixelWidth - from, pixelHeight);
      context.clip();
      context.fillRect(from, 0, pixelWidth - from, pixelHeight);
      drawPrint();
      context.restore();
    }

    if (showGrid) {
      const dot = full.width / layout.total.width;
      drawGrid(context, layout, dot, left, top, pixelRatio);
    }
  }, [
    center,
    comparing,
    edit.frame,
    fontReady,
    height,
    layout,
    magnification,
    pixelRatio,
    preview,
    result,
    showGrid,
    splitAt,
    view,
    width,
  ]);

  const source = result.color;
  const target = { width, height };

  function pan(deltaX: number, deltaY: number) {
    if (magnification > 1) {
      const halfX = 0.5 / magnification;
      const halfY = 0.5 / magnification;
      setCenter((current) => ({
        x: clamp(current.x - deltaX / (width * magnification), halfX, 1 - halfX),
        y: clamp(current.y - deltaY / (height * magnification), halfY, 1 - halfY),
      }));
      return;
    }
    onFrame((frame) => panFrame(frame, source, target, deltaX, deltaY));
  }

  function zoom(factor: number, x = width / 2, y = height / 2) {
    if (magnification > 1) return;
    onFrame((frame) => zoomFrame(frame, source, target, factor, x, y));
  }

  function localPoint(event: PointerEvent): Point {
    const box = canvasRef.current!.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  }

  function handlePointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 || pointersRef.current.size >= 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, localPoint(event));
  }

  function handlePointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const pointers = pointersRef.current;
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const next = localPoint(event);
    const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
    pointers.set(event.pointerId, next);
    if (!other) {
      pan(next.x - previous.x, next.y - previous.y);
      return;
    }
    const spread = (a: Point, b: Point) => Math.max(10, Math.hypot(a.x - b.x, a.y - b.y));
    zoom(
      spread(next, other) / spread(previous, other),
      (next.x + other.x) / 2,
      (next.y + other.y) / 2,
    );
    pan((next.x - previous.x) / 2, (next.y - previous.y) / 2);
  }

  function handlePointerEnd(event: PointerEvent<HTMLCanvasElement>) {
    pointersRef.current.delete(event.pointerId);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const distance = event.shiftKey ? 40 : 8;
    const moves: Record<string, () => void> = {
      ArrowLeft: () => pan(-distance, 0),
      ArrowRight: () => pan(distance, 0),
      ArrowUp: () => pan(0, -distance),
      ArrowDown: () => pan(0, distance),
      "+": () => zoom(1.1),
      "=": () => zoom(1.1),
      "-": () => zoom(1 / 1.1),
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    move();
  }

  // React listens for wheel events passively, which can't stop the browser
  // from zooming the whole page on a trackpad pinch.
  const zoomRef = useRef(zoom);
  useEffect(() => {
    zoomRef.current = zoom;
  });
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const box = canvas.getBoundingClientRect();
      const speed = event.ctrlKey ? 0.01 : 0.002;
      const distance = event.deltaMode === 1 ? event.deltaY * 30 : event.deltaY;
      zoomRef.current(
        Math.exp(-clamp(distance, -120, 120) * speed),
        event.clientX - box.left,
        event.clientY - box.top,
      );
    };
    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, []);

  function moveSplit(clientX: number) {
    const box = canvasRef.current!.getBoundingClientRect();
    setSplitAt(clamp((clientX - box.left) / box.width, 0.04, 0.96));
  }

  const splitting = view === "split" && !comparing;
  const description = comparing
    ? "Your photo without glitches"
    : view === "color"
      ? "Your photo in color"
      : view === "print"
        ? "Black-and-white preview of the printed labels"
        : "Your photo in color on the left and as printed on the right";

  return (
    <div className="stage" style={{ width, height }}>
      <canvas
        ref={canvasRef}
        data-testid="stage-canvas"
        tabIndex={0}
        role="img"
        aria-label={`${description}, on a grid ${layout.columns} across and ${layout.rows} down. Use arrow keys to move the photo, plus and minus to zoom.`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onKeyDown={handleKeyDown}
      />
      {splitting ? (
        <div
          className="split-handle"
          role="slider"
          tabIndex={0}
          aria-label="Split between color and print"
          aria-valuemin={4}
          aria-valuemax={96}
          aria-valuenow={Math.round(splitAt * 100)}
          style={{ left: `${splitAt * 100}%` }}
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              moveSplit(event.clientX);
            }
          }}
          onKeyDown={(event) => {
            const delta =
              event.key === "ArrowLeft" ? -0.02 : event.key === "ArrowRight" ? 0.02 : 0;
            if (!delta) return;
            event.preventDefault();
            setSplitAt((current) => clamp(current + delta, 0.04, 0.96));
          }}
        >
          <span aria-hidden="true">&lt;&gt;</span>
        </div>
      ) : null}
      {comparing ? <span className="stage-tag">Before</span> : null}
      {!isCurrent && view !== "color" && !comparing ? (
        <span className="stage-tag working">Rendering</span>
      ) : null}
    </div>
  );
}

function drawGrid(
  context: CanvasRenderingContext2D,
  layout: MosaicLayout,
  dot: number,
  left: number,
  top: number,
  pixelRatio: number,
): void {
  const { canvas } = context;
  const line = Math.max(1, Math.round(pixelRatio));
  const dash = 5 * pixelRatio;
  const right = layout.total.width * dot - left;
  const bottom = layout.total.height * dot - top;

  const seam = (x1: number, y1: number, x2: number, y2: number) => {
    // White dashes over black, so the seam shows on any photo.
    context.lineWidth = line;
    context.setLineDash([]);
    context.strokeStyle = "#000";
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
    context.setLineDash([dash, dash]);
    context.strokeStyle = "#fff";
    context.stroke();
  };

  const overlapX = (layout.tile.width - layout.step.width) * dot;
  const overlapY = (layout.tile.height - layout.step.height) * dot;
  context.save();
  context.fillStyle = "rgb(255 62 165 / 35%)";
  for (let column = 1; column < layout.columns; column += 1) {
    const x = Math.round(column * layout.step.width * dot - left) + 0.5;
    if (overlapX > 0) context.fillRect(x, -top, overlapX, bottom + top);
    seam(x, -top, x, bottom);
  }
  for (let row = 1; row < layout.rows; row += 1) {
    const y = Math.round(row * layout.step.height * dot - top) + 0.5;
    if (overlapY > 0) context.fillRect(-left, y, right + left, overlapY);
    seam(-left, y, right, y);
  }

  const count = layout.columns * layout.rows;
  if (count > 1) {
    const size = 11 * pixelRatio;
    const pad = 4 * pixelRatio;
    context.setLineDash([]);
    context.font = `${size}px "Departure Mono", monospace`;
    context.textBaseline = "top";
    for (let index = 0; index < count; index += 1) {
      const origin = tileOrigin(layout, index);
      const x = Math.round(origin.x * dot - left);
      const y = Math.round(origin.y * dot - top);
      if (x > canvas.width || y > canvas.height) continue;
      const text = String(index + 1);
      const textWidth = context.measureText(text).width;
      context.fillStyle = "#000";
      context.fillRect(x, y, textWidth + pad * 2, size + pad * 1.5);
      context.fillStyle = "#fff";
      context.fillText(text, x + pad, y + pad * 0.75);
    }
  }
  context.restore();
}
