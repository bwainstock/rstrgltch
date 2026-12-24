# Repository Instructions

## Objective

Maintain RSTRGLTCH as a private-by-design, client-side photo mosaic editor and
direct Bluetooth printer for the Nelko PL70e-BT.

## Invariants

- Photos remain in the browser. Do not add upload, account, analytics, or backend paths.
- Grid dimensions support independent 1–5 rows and columns.
- Portrait and landscape composition remain separate from physical media feed direction.
- The canvas is always fully visible. The page never scrolls; only the tool panel does.
- The print preview, printed labels, and PDF all come from one 1-bit raster. Never rasterize separately for one of them.
- The whole picture is dithered once and then cut into labels, so dots line up across seams and overlaps.
- Glitches are deterministic: the same photo, amounts, and seed give the same pixels.
- Pixel work runs in the render worker, not on the page's main thread.
- PL70e bitmap polarity remains empirical: cleared bits print black.
- Bluetooth writes use the known PL70e channels and paced checkpoints.
- Printing stops only between labels. A job cut short corrupts the next one.
- Production is deployed from `main` by Cloudflare Workers Builds.
- Generated output, dependencies, credentials, and local Cloudflare state remain untracked.

## Layout

- `src/core`: pure image, layout, and printer-format code. No DOM.
- `src/render`: the pipeline, its worker, and the scheduler that drops stale renders.
- `src/printer`: Web Bluetooth.
- `src/hooks`, `src/components`: state and interface.

## Validation

Run:

```bash
npm run lint
npm test
npm run build
npm run test:e2e
```

`test:e2e` needs browsers once: `npx playwright install chromium webkit`.

Physically print after changing rasterization, tone, dithering, glitch output,
orientation, media sizing, TSPL, or Bluetooth transport.

## Deployment

Use pull requests for changes after the initial repository setup. Cloudflare
Workers Builds owns production and Preview deployments. See
`docs/deployment.md`.
