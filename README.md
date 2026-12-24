# rstrgltch

Glitch a photo and print it big, across a grid of thermal labels, on a Nelko
PL70e-BT. It runs entirely in the browser. Photos are never uploaded.

- Take, choose, drop, or paste a photo. Drag to move it, pinch or scroll to zoom.
- Stack eight glitches, from VHS tracking to ASCII art.
- See color and print side by side while you edit, or zoom in to the printer dots.
- Use 4×6, 4×3, or 2×2 inch labels.
- Print 1×1 to 5×5 labels over Bluetooth. Skip, stop, resume, or reprint any label.
- Save the labels as a PDF with the same dots, or save the color picture.

## Where printing works

| Device                     | Browser                                                    |
| -------------------------- | ---------------------------------------------------------- |
| Mac, Windows PC, Android   | Chrome or Edge                                             |
| iPhone and iPad            | [Bluefy](https://apps.apple.com/us/app/bluefy-web-ble-browser/id1492822055), or save a PDF from any browser |

Safari has no Web Bluetooth, and neither does any browser on iOS built on it.

## Local development

Requires Node.js 22 or later.

```bash
npm install
npm run dev
```

Open `http://localhost:5199`. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for
checks and [`AGENTS.md`](AGENTS.md) for the rules the code has to keep.

## Deployment

Production is [rstrgltch.b4rry.net](https://rstrgltch.b4rry.net). Cloudflare
Workers Builds deploys merges to `main`; see
[`docs/deployment.md`](docs/deployment.md).
