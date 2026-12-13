import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "zatsuni-dev",
    compatibilityDate: "2026-01-25",
    assets: {
      notFoundHandling: "404-page",
    },
  },
});
