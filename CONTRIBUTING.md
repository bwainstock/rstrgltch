# Contributing

## Setup

```bash
npm install
npm run dev
```

Open `http://localhost:5199` in Chrome or Edge for Web Bluetooth.

## Checks

```bash
npm run lint
npm test
npm run build
npx playwright install chromium webkit   # first time only
npm run test:e2e
```

Physically print when changing output, media, orientation, raster, glitch
processing, or Bluetooth behavior.

## Delivery

Open a pull request and include exact validation results. Merges to `main`
deploy production through Cloudflare Workers Builds.
