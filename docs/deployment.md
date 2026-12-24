# Deployment

## Production

- Worker: `rstrgltch`
- Domain: `https://rstrgltch.b4rry.net`
- Production branch: `main`
- Hosting: Cloudflare Worker with Static Assets

## Workers Builds

Cloudflare connects directly to `bwainstock/rstrgltch`.

```text
Production build command: npm test && npm run build
Production deploy command: npm run deploy:prebuilt
Preview build command: leave empty
Preview deploy command: npm run deploy:preview
Root directory: /
```

Commits to `main` deploy production. Other branches receive isolated Worker
Previews.

## Security headers

`public/_headers` sets a content security policy that only lets the page talk to
its own origin, which backs up the promise that photos are never uploaded.
`npm run preview` sends the same headers.

## Verification

After a production build:

1. Fetch `/` and record the hashed JS and CSS assets.
2. Fetch a deep path and confirm the SPA fallback.
3. Open the site in Chrome or Edge.
4. Confirm photo selection, grid controls, the split and print views, and printer discovery.
5. Physically print after output or Bluetooth changes.

Do not commit tokens, account IDs, generated `.cloudflare` state, or build
output.
