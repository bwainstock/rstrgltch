# Repository Instructions

## Objective

Maintain RSTRGLTCH as a private-by-design, client-side photo mosaic editor and
direct Bluetooth printer for the Nelko PL70e-BT.

## Invariants

- Photos remain in the browser. Do not add upload, account, analytics, or backend paths.
- Grid dimensions support independent 1–5 rows and columns.
- Portrait and landscape composition remain separate from physical media feed direction.
- Preview, glitch effects, thermal raster, and printed tiles share the same deterministic state.
- PL70e bitmap polarity remains empirical: cleared bits print black.
- Bluetooth writes use the known PL70e channels and paced checkpoints.
- Production is deployed from `main` by Cloudflare Workers Builds.
- Generated output, dependencies, credentials, and local Cloudflare state remain untracked.

## Validation

Run:

```bash
npm test
npm run build
```

Physically print after changing rasterization, auto-levels, glitch output,
orientation, media sizing, TSPL, or Bluetooth transport.

## Deployment

Use pull requests for changes after the initial repository setup. Cloudflare
Workers Builds owns production and Preview deployments. See
`docs/deployment.md`.
