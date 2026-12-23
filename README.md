# RSTRGLTCH

A client-side photo mosaic printer for the Nelko PL70e-BT with a 1990s
ANSI/NFO interface.

Choose or capture a photo, configure a 1×1 through 5×5 label grid, position and
scale it directly, optionally apply deterministic glitch effects, inspect the
exact thermal output, and print each tile over Bluetooth.

Photos never leave the browser.

## Local development

Requirements:

- Node.js 22+
- Chrome or Edge
- A powered-on PL70e-BT for printing

```bash
npm install
npm run dev
```

Open `http://localhost:5199`.

## Validation

```bash
npm test
npm run build
```

## Deployment

Production is served at [rstrgltch.b4rry.net](https://rstrgltch.b4rry.net).
Cloudflare Workers Builds deploys merges to `main`; see
[`docs/deployment.md`](docs/deployment.md).
