import { bindings, defineConfig, defineWorker } from "cf/config";
import { createWorkersResponseStoreServiceBindingConfig } from "@vinext/cloudflare/cache/config";

const responseStore = await createWorkersResponseStoreServiceBindingConfig({
  worker: {
    name: "chessflow-response-store",
    compatibilityDate: "2026-10-29",
    compatibilityFlags: ["nodejs_compat"],
  },
  bucket: "chessflow-response-store-cache-bodies",
});

export const responseStoreServiceBinding = responseStore.serviceBindingWorker;

export default defineConfig({
  worker: defineWorker({
    ...responseStore.applicationWorker,
    name: "chessflow",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-10-29",
    compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ...responseStore.applicationWorker.env,
      ASSETS: bindings.assets(),
      IMAGES: bindings.images(),
      // Non-secret SMTP settings. SMTP_USER and SMTP_PASS are secrets set in the dashboard.
      SMTP_HOST: bindings.text("postal.mimentbd.com"),
      SMTP_PORT: bindings.text("587"),
      SMTP_SECURE: bindings.text("false"),
      SMTP_FROM: bindings.text("Bengal Swiss <hello@mimentbd.com>"),
    },
    observability: {
      enabled: false,
      headSamplingRate: 1,
      redactQueryString: false,
      logs: {
        enabled: true,
        headSamplingRate: 1,
        invocationLogs: true,
        persist: true,
      },
      traces: {
        enabled: true,
        headSamplingRate: 1,
        persist: true,
      },
      issues: {
        enabled: true,
      },
    },
  }),
});
