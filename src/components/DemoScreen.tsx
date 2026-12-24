import { useEffect, useRef } from "react";

/** The name in 5×7 blocks. */
const LETTERS: Record<string, readonly string[]> = {
  R: ["####.", "#...#", "#...#", "####.", "#.##.", "#..##", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".####"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
};
const NAME = "RSTRGLTCH";
const NAME_COLUMNS = NAME.length * 6 - 1;

const SCROLL_TEXT =
  "rstrgltch ... one photo, up to 25 stickers, zero uploads ... " +
  "no ink was harmed in the making of this mess ... " +
  "greets to everyone who ever waited for a jpeg to load top to bottom ... " +
  "rawr means i love you in thermal printer ...          ";

const BARS = ["#ff3ea5", "#7df3ff", "#c6ff2e", "#8d5cff", "#ff3ea5", "#7df3ff"];

function mix(color: string, brightness: number): string {
  const value = Number.parseInt(color.slice(1), 16);
  const channel = (shift: number) => {
    const base = (value >> shift) & 255;
    return brightness <= 1
      ? Math.round(base * brightness)
      : Math.round(base + (255 - base) * (brightness - 1));
  };
  return `rgb(${channel(16)} ${channel(8)} ${channel(0)})`;
}

/** Raster bars, stars, and a sine scroller: a cracktro for the empty stage. */
function drawDemo(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  seconds: number,
): void {
  context.fillStyle = "#000";
  context.fillRect(0, 0, width, height);

  for (let star = 0; star < 70; star += 1) {
    const depth = 1 + (star % 3);
    // Large multipliers scatter the stars so they don't line up in rows.
    const x = (((star * 7919) % 1009) / 1009) * width + seconds * 9 * depth;
    const y = (((star * 104729) % 997) / 997) * height;
    context.fillStyle = ["#443377", "#8877cc", "#ffffff"][depth - 1];
    context.fillRect(Math.floor(width - (x % width)), Math.floor(y), 1, 1);
  }

  const block = Math.max(1, Math.min(7, Math.floor((width - 12) / NAME_COLUMNS)));
  const nameWidth = NAME_COLUMNS * block;
  const nameHeight = 7 * block;
  const nameLeft = Math.floor((width - nameWidth) / 2);
  const nameTop = Math.floor(height * 0.27 - nameHeight / 2);

  const thickness = 5;
  const bars = BARS.map((color, index) => ({
    color,
    y:
      nameTop +
      nameHeight / 2 +
      Math.sin(seconds * 1.1 + index * 0.55) * nameHeight * 1.05,
    depth: Math.cos(seconds * 1.1 + index * 0.55),
  })).sort((a, b) => a.depth - b.depth);
  for (const bar of bars) {
    for (let line = -thickness; line <= thickness; line += 1) {
      const light = 1.7 * (1 - Math.abs(line) / (thickness + 1));
      context.fillStyle = mix(bar.color, light);
      context.fillRect(0, Math.round(bar.y + line), width, 1);
    }
  }

  // Every few seconds, some of the name's scanlines slip sideways.
  const beat = Math.floor(seconds * 9);
  const slipping = beat % 26 < 4;
  const slipOf = (line: number) =>
    slipping && (line * 7 + beat * 13) % 11 < 4
      ? ((((line >> 1) * 37 + beat * 17) % 13) - 6) * block
      : 0;
  const eachRun = (draw: (x: number, y: number, slipped: boolean) => void) => {
    for (let line = 0; line < nameHeight; line += 1) {
      const slip = slipOf(line);
      [...NAME].forEach((letter, index) => {
        const pattern = LETTERS[letter][Math.floor(line / block)];
        for (let column = 0; column < 5; column += 1) {
          if (pattern[column] === "#") {
            draw(nameLeft + (index * 6 + column) * block + slip, nameTop + line, slip !== 0);
          }
        }
      });
    }
  };
  context.fillStyle = "#000";
  eachRun((x, y) => context.fillRect(x - 1, y - 1, block + 3, 3));
  eachRun((x, y, slipped) => {
    context.fillStyle = slipped ? "#c6ff2e" : "#fff";
    context.fillRect(x, y, block, 1);
  });

  context.font = '11px "Departure Mono", monospace';
  context.textBaseline = "middle";
  const advance = 7;
  const length = SCROLL_TEXT.length * advance;
  const offset = (seconds * 42) % (length + width);
  const baseline = height - 18;
  for (let index = 0; index < SCROLL_TEXT.length; index += 1) {
    const x = Math.round(width - offset + index * advance);
    if (x < -advance || x > width) continue;
    const y = Math.round(baseline + Math.sin(x * 0.045 + seconds * 3) * 7);
    context.fillStyle = "#7df3ff";
    context.fillText(SCROLL_TEXT[index], x, y);
  }
}

interface DemoScreenProps {
  onTakePhoto: () => void;
  onChoosePhoto: () => void;
}

export function DemoScreen({ onTakePhoto, onChoosePhoto }: DemoScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    let lastDrawn = 0;

    const draw = (time: number) => {
      const scale = canvas.clientWidth < 600 ? 2 : 3;
      const width = Math.max(1, Math.ceil(canvas.clientWidth / scale));
      const height = Math.max(1, Math.ceil(canvas.clientHeight / scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      drawDemo(context, width, height, still.matches ? 5 : time / 1000);
    };
    const loop = (time: number) => {
      if (time - lastDrawn >= 32) {
        lastDrawn = time;
        draw(time);
      }
      if (!still.matches) frame = requestAnimationFrame(loop);
    };
    const restart = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(loop);
    };

    restart();
    still.addEventListener("change", restart);
    const observer = new ResizeObserver(() => draw(lastDrawn));
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      still.removeEventListener("change", restart);
      observer.disconnect();
    };
  }, []);

  return (
    <div className="demo">
      <canvas ref={canvasRef} aria-hidden="true" />
      <div className="demo-start">
        <button type="button" className="primary" onClick={onTakePhoto}>
          Take a photo
        </button>
        <button type="button" onClick={onChoosePhoto}>
          Choose a photo
        </button>
        <p>Or drop or paste one anywhere on this page.</p>
      </div>
    </div>
  );
}
