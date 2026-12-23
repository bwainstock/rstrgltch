console.error(
  "Production deploys are triggered by commits to main through Cloudflare Workers Builds.",
);
console.error("Open a pull request and merge it after checks pass.");
process.exitCode = 1;
