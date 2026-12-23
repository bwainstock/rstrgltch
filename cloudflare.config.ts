import { defineConfig } from "cf/config";

export default defineConfig(({ isPreview }) => ({
  worker: {
    name: "rstrgltch",
    compatibilityDate: "2026-12-22",
    domains: isPreview ? [] : ["rstrgltch.b4rry.net"],
    workersDev: false,
    previewUrls: true,
    assets: {
      notFoundHandling: "single-page-application",
    },
  },
}));
